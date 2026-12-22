//! The one place that touches the native menu bar, or a tray icon's menu. Everything here that calls a menu
//! runs on the main thread, gets its content as a finished `Plan`, and holds no lock while it calls.

#[cfg(feature = "tray")]
use std::any::Any;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};

use burrow_core::bus::CommandStatus;
use burrow_core::lock::{MutexExt, RwLockExt};
use tauri::menu::Menu;
use tauri::{AppHandle, Runtime, WindowEvent};

use super::build::{apply_changes, build, refill};
use super::keys::KeyOverrides;
use super::plan::{ItemChange, Plan, PlanOptions, Update, plan_with};
use super::spec::MenuSpec;

/// Where a bar reads the owner's key bindings each time it plans.
type KeySource = Box<dyn Fn() -> KeyOverrides + Send + Sync>;

/// The app's menu bar, or a tray icon's menu, and what it was last built from; the app keeps one per menu
/// (clones share it) and shows every new state through it.
#[derive(Clone, Default)]
pub struct MenuBar {
    inner: Arc<Inner>,
}

#[derive(Default)]
struct Inner {
    target: Target,
    /// What the bar shows. Locked only to copy the plan out or to store one, never across a menu call.
    shown: Mutex<Option<Plan>>,
    turns: AtomicU64,
    /// The turn of the plan the bar shows.
    applied: AtomicU64,
    keys_paused: AtomicBool,
    /// `None`: every item keeps its own key.
    keys: RwLock<Option<KeySource>>,
}

#[derive(Default)]
enum Target {
    #[default]
    Bar,
    /// The tray icon's id, and the menu built for it (a `Menu<R>`), which Tauri gives no getter for.
    #[cfg(feature = "tray")]
    Tray {
        id: String,
        built: Mutex<Option<Box<dyn Any + Send + Sync>>>,
    },
}

/// A place in the order of updates, taken before the plan is computed: a plan whose turn is older than
/// the shown one's is dropped, so a slow computation never puts an outdated bar up.
#[derive(Debug)]
pub struct Turn(u64);

impl MenuBar {
    /// A bar that shows nothing yet; the first `show` builds it. Its items keep the keys the table gives them
    /// until `with_keys` names where the owner's bindings come from.
    pub fn new() -> Self {
        Self::default()
    }

    /// The menu of the tray icon with this id, which the app built (feature `tray`); the first `show` gives
    /// it its menu. A label that changes (a timer) changes in place, so an open menu stays open.
    #[cfg(feature = "tray")]
    pub fn tray(id: impl Into<String>) -> Self {
        Self {
            inner: Arc::new(Inner {
                target: Target::Tray {
                    id: id.into(),
                    built: Mutex::default(),
                },
                ..Inner::default()
            }),
        }
    }

    /// Plans with the owner's bindings from `source`, read on every `plan` (e.g. a closure that copies the
    /// keybindings store): the bar of an app whose owner can rebind keys.
    pub fn with_keys(self, source: impl Fn() -> KeyOverrides + Send + Sync + 'static) -> Self {
        *self.inner.keys.write_unpoisoned() = Some(Box::new(source));
        self
    }

    /// What this bar shows for `menus` now: `plan_with` with the owner's bindings (`with_keys`) and the keys
    /// resting while Settings records a shortcut (`pause_keys`), so a refresh can forget neither.
    pub fn plan(&self, menus: &[MenuSpec], commands: &dyn CommandStatus) -> Plan {
        let keys = self.inner.keys.read_unpoisoned();
        let overrides = keys.as_ref().map(|source| source()).unwrap_or_default();
        let options = PlanOptions {
            keys_paused: self.keys_paused(),
        };
        plan_with(menus, commands, &overrides, options)
    }

    /// Takes the next turn; call it before reading the state the plan is computed from.
    pub fn begin(&self) -> Turn {
        Turn(self.inner.turns.fetch_add(1, Ordering::Relaxed) + 1)
    }

    /// Rests or wakes the menu's keys, for the time Settings records a shortcut. True when that changed
    /// something: the app then plans again (`plan`) and shows the plan.
    pub fn pause_keys(&self, paused: bool) -> bool {
        self.inner.keys_paused.swap(paused, Ordering::Relaxed) != paused
    }

    /// The backstop for a recording that never said it ended (the page reloaded, an invoke failed): a window
    /// that loses the focus, is asked to close or is gone wakes resting keys. Called from the app's window
    /// events; true when it woke them, and the app then plans and shows the bar again.
    pub fn wake_keys_on(&self, event: &WindowEvent) -> bool {
        let recording_over = matches!(
            event,
            WindowEvent::Focused(false)
                | WindowEvent::CloseRequested { .. }
                | WindowEvent::Destroyed
        );
        recording_over && self.pause_keys(false)
    }

    /// Whether the keys rest.
    pub fn keys_paused(&self) -> bool {
        self.inner.keys_paused.load(Ordering::Relaxed)
    }

    /// Makes the bar show `plan`, on the main thread: right away when called there, else queued without
    /// waiting. States are set item by item and a submenu's entries replaced inside it; the bar is built
    /// again only when `Plan::update_from` says so. A failure is logged, and the next `show` builds the
    /// menu again.
    pub fn show<R: Runtime>(&self, app: &AppHandle<R>, turn: Turn, plan: Plan) {
        let bar = self.clone();
        on_main_thread(app, move |app| {
            bar.forget_on_error(bar.apply(app, turn, plan))
        });
    }

    /// Tells the bar that the item of command `id` was clicked. macOS has already flipped a checkbox
    /// item's checkmark by then; this puts back what the last plan said, so only the bus decides it. A command
    /// with several items gets the bar built again, as its items can't be told apart.
    pub fn clicked<R: Runtime>(&self, app: &AppHandle<R>, id: &str) {
        let bar = self.clone();
        let id = id.to_string();
        // Read on the main thread, after any `show` queued before the click.
        on_main_thread(app, move |app| {
            bar.forget_on_error(bar.restore_check(app, &id))
        });
    }

    /// Main thread only.
    fn restore_check<R: Runtime>(&self, app: &AppHandle<R>, id: &str) -> tauri::Result<()> {
        let Some(shown) = self.shown() else {
            return Ok(());
        };
        let Some(checked) = shown
            .item(id)
            .filter(|item| item.check)
            .map(|item| item.checked)
        else {
            return Ok(());
        };
        if shown.count_items(id) > 1 {
            return self.set_menu(app, build(app, &shown)?);
        }
        let change = ItemChange {
            command: id.to_string(),
            checked: Some(checked),
            ..ItemChange::default()
        };
        match self.menu(app) {
            Some(menu) => apply_changes(menu.items()?, &[change]),
            None => Ok(()),
        }
    }

    /// A native call that failed may have changed part of the menu, so the remembered plan no longer says
    /// what it shows: forgetting it makes the next `show` build the menu again.
    fn forget_on_error(&self, result: tauri::Result<()>) -> tauri::Result<()> {
        if result.is_err() {
            *self.inner.shown.lock_unpoisoned() = None;
        }
        result
    }

    fn shown(&self) -> Option<Plan> {
        self.inner.shown.lock_unpoisoned().clone()
    }

    /// The menu shown now, if one was set.
    fn menu<R: Runtime>(&self, app: &AppHandle<R>) -> Option<Menu<R>> {
        match &self.inner.target {
            Target::Bar => app.menu(),
            #[cfg(feature = "tray")]
            Target::Tray { built, .. } => {
                let built = built.lock_unpoisoned();
                built.as_ref()?.downcast_ref::<Menu<R>>().cloned()
            }
        }
    }

    /// Main thread only.
    fn set_menu<R: Runtime>(&self, app: &AppHandle<R>, menu: Menu<R>) -> tauri::Result<()> {
        match &self.inner.target {
            Target::Bar => {
                app.set_menu(menu)?;
            }
            #[cfg(feature = "tray")]
            Target::Tray { id, built } => match app.tray_by_id(id) {
                Some(tray) => {
                    tray.set_menu(Some(menu.clone()))?;
                    *built.lock_unpoisoned() = Some(Box::new(menu));
                }
                None => log::warn!("There is no tray icon {id} for the menu"),
            },
        }
        Ok(())
    }

    /// Main thread only.
    fn apply<R: Runtime>(&self, app: &AppHandle<R>, turn: Turn, plan: Plan) -> tauri::Result<()> {
        if turn.0 < self.inner.applied.load(Ordering::Relaxed) {
            return Ok(());
        }
        let update = match (self.shown(), self.menu(app)) {
            (Some(shown), Some(menu)) => Some((menu, plan.update_from(&shown))),
            _ => None,
        };
        match update {
            Some((menu, Update::InPlace(states))) => apply_changes(menu.items()?, &states)?,
            Some((menu, Update::Refill { states, submenus })) => {
                apply_changes(menu.items()?, &states)?;
                for change in &submenus {
                    refill(app, &menu, change)?;
                }
            }
            Some((_, Update::Rebuild)) | None => self.set_menu(app, build(app, &plan)?)?,
        }
        *self.inner.shown.lock_unpoisoned() = Some(plan);
        self.inner.applied.store(turn.0, Ordering::Relaxed);
        Ok(())
    }
}

/// Runs a menu change on the main thread: right away when called there, else queued in call order.
fn on_main_thread<R: Runtime>(
    app: &AppHandle<R>,
    change: impl FnOnce(&AppHandle<R>) -> tauri::Result<()> + Send + 'static,
) {
    let handle = app.clone();
    let queued = app.run_on_main_thread(move || {
        if let Err(e) = change(&handle) {
            log::warn!("Couldn't update the menu bar: {e}");
        }
    });
    if let Err(e) = queued {
        log::warn!("Couldn't update the menu bar: {e}");
    }
}

#[cfg(test)]
mod tests;
