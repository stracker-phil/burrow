//! The one place that touches the native menu bar. Everything here that calls a menu runs on the main
//! thread, gets its content as a finished `Plan`, and holds no lock while it calls.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use burrow_core::lock::MutexExt;
use tauri::{AppHandle, Runtime};

use super::build::{apply_changes, build, refill};
use super::plan::{ItemChange, Plan, Update};

/// The app's menu bar and what it was last built from; the app keeps one (clones share it) and shows
/// every new state through it.
#[derive(Clone, Default)]
pub struct MenuBar {
    inner: Arc<Inner>,
}

#[derive(Default)]
struct Inner {
    /// What the bar shows. Locked only to copy the plan out or to store one, never across a menu call.
    shown: Mutex<Option<Plan>>,
    turns: AtomicU64,
    /// The turn of the plan the bar shows.
    applied: AtomicU64,
    keys_paused: AtomicBool,
}

/// A place in the order of updates, taken before the plan is computed: a plan whose turn is older than
/// the shown one's is dropped, so a slow computation never puts an outdated bar up.
#[derive(Debug)]
pub struct Turn(u64);

impl MenuBar {
    /// A bar that shows nothing yet; the first `show` builds it.
    pub fn new() -> Self {
        Self::default()
    }

    /// Takes the next turn; call it before reading the state the plan is computed from.
    pub fn begin(&self) -> Turn {
        Turn(self.inner.turns.fetch_add(1, Ordering::Relaxed) + 1)
    }

    /// Rests or wakes the menu's keys, for the time Settings records a shortcut. True when that changed
    /// something: the app then plans again with `PlanOptions::keys_paused` and shows the plan.
    pub fn pause_keys(&self, paused: bool) -> bool {
        self.inner.keys_paused.swap(paused, Ordering::Relaxed) != paused
    }

    /// Whether the keys rest; what the app passes as `PlanOptions::keys_paused`.
    pub fn keys_paused(&self) -> bool {
        self.inner.keys_paused.load(Ordering::Relaxed)
    }

    /// Makes the bar show `plan`, on the main thread: right away when called there, else queued without
    /// waiting. States are set item by item and a submenu's entries replaced inside it; the bar is built
    /// again only when `Plan::update_from` says so. A failure is logged and leaves the remembered plan as it was, so the next call tries again.
    pub fn show<R: Runtime>(&self, app: &AppHandle<R>, turn: Turn, plan: Plan) {
        let bar = self.clone();
        on_main_thread(app, move |app| bar.apply(app, turn, plan));
    }

    /// Tells the bar that the item of command `id` was clicked. macOS has already flipped a checkbox
    /// item's checkmark by then; this puts back what the last plan said, so only the bus decides it.
    pub fn clicked<R: Runtime>(&self, app: &AppHandle<R>, id: &str) {
        let Some(checked) = self.shown_check(id) else {
            return;
        };
        let change = ItemChange {
            command: id.to_string(),
            enabled: None,
            checked: Some(checked),
        };
        on_main_thread(app, move |app| match app.menu() {
            Some(menu) => apply_changes(menu.items()?, &[change]),
            None => Ok(()),
        });
    }

    /// The checkmark the shown plan gives the checkbox item of `id`.
    fn shown_check(&self, id: &str) -> Option<bool> {
        let shown = self.inner.shown.lock_unpoisoned();
        let item = shown.as_ref()?.item(id)?;
        item.check.then_some(item.checked)
    }

    fn shown(&self) -> Option<Plan> {
        self.inner.shown.lock_unpoisoned().clone()
    }

    /// Main thread only.
    fn apply<R: Runtime>(&self, app: &AppHandle<R>, turn: Turn, plan: Plan) -> tauri::Result<()> {
        if turn.0 < self.inner.applied.load(Ordering::Relaxed) {
            return Ok(());
        }
        let update = match (self.shown(), app.menu()) {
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
            Some((_, Update::Rebuild)) | None => {
                app.set_menu(build(app, &plan)?)?;
            }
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
