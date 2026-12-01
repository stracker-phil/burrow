//! The one place that touches the native menu bar. Everything here that calls a menu runs on the main
//! thread, gets its content as a finished `Plan`, and holds no lock while it calls.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use burrow_core::lock::MutexExt;
use tauri::menu::{
    AboutMetadata, CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, MenuItemKind,
    PredefinedMenuItem, Submenu, SubmenuBuilder,
};
use tauri::{AppHandle, Runtime};

use super::plan::{ItemChange, Plan, PlannedEntry, PlannedItem, Update};
use super::spec::Native;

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

    /// Makes the bar show `plan`, on the main thread: right away when called there, else queued without
    /// waiting. States are set item by item; the bar is built again only when `Plan::update_from` says
    /// so. A failure is logged and leaves the remembered plan as it was, so the next call tries again.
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
        let in_place = match (self.shown(), app.menu()) {
            (Some(shown), Some(menu)) => match plan.update_from(&shown) {
                Update::InPlace(changes) => Some((menu, changes)),
                Update::Rebuild => None,
            },
            _ => None,
        };
        match in_place {
            Some((_, changes)) if changes.is_empty() => {}
            Some((menu, changes)) => apply_changes(menu.items()?, &changes)?,
            None => {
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

fn apply_changes<R: Runtime>(
    items: Vec<MenuItemKind<R>>,
    changes: &[ItemChange],
) -> tauri::Result<()> {
    for item in items {
        let change = changes
            .iter()
            .find(|change| change.command == item.id().as_ref());
        match (&item, change) {
            (MenuItemKind::Submenu(submenu), _) => apply_changes(submenu.items()?, changes)?,
            (MenuItemKind::MenuItem(item), Some(change)) => {
                if let Some(enabled) = change.enabled {
                    item.set_enabled(enabled)?;
                }
            }
            (MenuItemKind::Check(item), Some(change)) => {
                if let Some(enabled) = change.enabled {
                    item.set_enabled(enabled)?;
                }
                if let Some(checked) = change.checked {
                    item.set_checked(checked)?;
                }
            }
            _ => {}
        }
    }
    Ok(())
}

fn build<R: Runtime>(app: &AppHandle<R>, plan: &Plan) -> tauri::Result<Menu<R>> {
    let mut bar = MenuBuilder::new(app);
    for menu in &plan.menus {
        bar = bar.item(&build_menu(app, &menu.title, &menu.entries)?);
    }
    bar.build()
}

fn build_menu<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    entries: &[PlannedEntry],
) -> tauri::Result<Submenu<R>> {
    let mut menu = SubmenuBuilder::new(app, title);
    for entry in entries {
        menu = match entry {
            PlannedEntry::Separator => menu.separator(),
            PlannedEntry::Native(native, text) => {
                menu.item(&build_native(app, *native, text.as_deref())?)
            }
            PlannedEntry::Item(item) => match build_item(app, item, item.accelerator.as_deref()) {
                Ok(built) => menu.item(&built),
                Err(e) if item.accelerator.is_some() => {
                    log::warn!("The menu item {} can't take its key: {e}", item.command);
                    menu.item(&build_item(app, item, None)?)
                }
                Err(e) => return Err(e),
            },
        };
    }
    menu.build()
}

fn build_item<R: Runtime>(
    app: &AppHandle<R>,
    item: &PlannedItem,
    accelerator: Option<&str>,
) -> tauri::Result<MenuItemKind<R>> {
    if item.check {
        let mut builder = CheckMenuItemBuilder::with_id(&item.command, &item.label)
            .enabled(item.enabled)
            .checked(item.checked);
        if let Some(accelerator) = accelerator {
            builder = builder.accelerator(accelerator);
        }
        return Ok(MenuItemKind::Check(builder.build(app)?));
    }
    let mut builder = MenuItemBuilder::with_id(&item.command, &item.label).enabled(item.enabled);
    if let Some(accelerator) = accelerator {
        builder = builder.accelerator(accelerator);
    }
    Ok(MenuItemKind::MenuItem(builder.build(app)?))
}

fn build_native<R: Runtime>(
    app: &AppHandle<R>,
    native: Native,
    text: Option<&str>,
) -> tauri::Result<PredefinedMenuItem<R>> {
    match native {
        Native::About => PredefinedMenuItem::about(app, text, Some(AboutMetadata::default())),
        Native::Services => PredefinedMenuItem::services(app, text),
        Native::Hide => PredefinedMenuItem::hide(app, text),
        Native::HideOthers => PredefinedMenuItem::hide_others(app, text),
        Native::ShowAll => PredefinedMenuItem::show_all(app, text),
        Native::Quit => PredefinedMenuItem::quit(app, text),
        Native::Undo => PredefinedMenuItem::undo(app, text),
        Native::Redo => PredefinedMenuItem::redo(app, text),
        Native::Cut => PredefinedMenuItem::cut(app, text),
        Native::Copy => PredefinedMenuItem::copy(app, text),
        Native::Paste => PredefinedMenuItem::paste(app, text),
        Native::SelectAll => PredefinedMenuItem::select_all(app, text),
        Native::Minimize => PredefinedMenuItem::minimize(app, text),
        Native::Maximize => PredefinedMenuItem::maximize(app, text),
        Native::Fullscreen => PredefinedMenuItem::fullscreen(app, text),
        Native::BringAllToFront => PredefinedMenuItem::bring_all_to_front(app, text),
        Native::CloseWindow => PredefinedMenuItem::close_window(app, text),
    }
}
