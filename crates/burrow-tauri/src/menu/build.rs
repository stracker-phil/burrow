//! Native menu objects from a plan. Called by `MenuBar` only, on the main thread.

use tauri::menu::{
    AboutMetadata, CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, MenuItemKind,
    PredefinedMenuItem, Submenu, SubmenuBuilder,
};
use tauri::{AppHandle, Runtime};

use super::plan::{ItemChange, Plan, PlannedEntry, PlannedItem, SubmenuChange};
use super::spec::Native;

/// Sets the changed states on the items of these commands, in submenus too.
pub(super) fn apply_changes<R: Runtime>(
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
                if let Some(text) = &change.text {
                    item.set_text(text)?;
                }
            }
            (MenuItemKind::Check(item), Some(change)) => {
                if let Some(enabled) = change.enabled {
                    item.set_enabled(enabled)?;
                }
                if let Some(text) = &change.text {
                    item.set_text(text)?;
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

/// A new bar for the plan; a menu without a title (`MenuSpec::flat`) puts its entries at the top level.
pub(super) fn build<R: Runtime>(app: &AppHandle<R>, plan: &Plan) -> tauri::Result<Menu<R>> {
    let mut bar = MenuBuilder::new(app);
    for menu in &plan.menus {
        if menu.title.is_empty() {
            for entry in &menu.entries {
                bar = bar.item(&build_entry(app, entry)?);
            }
        } else {
            bar = bar.item(&build_menu(app, &menu.title, &menu.entries)?);
        }
    }
    bar.build()
}

fn build_menu<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    entries: &[PlannedEntry],
) -> tauri::Result<Submenu<R>> {
    with_entries(app, SubmenuBuilder::new(app, title), entries)?.build()
}

fn with_entries<'m, R: Runtime>(
    app: &'m AppHandle<R>,
    mut menu: SubmenuBuilder<'m, R, AppHandle<R>>,
    entries: &[PlannedEntry],
) -> tauri::Result<SubmenuBuilder<'m, R, AppHandle<R>>> {
    for entry in entries {
        menu = menu.item(&build_entry(app, entry)?);
    }
    Ok(menu)
}

fn build_entry<R: Runtime>(
    app: &AppHandle<R>,
    entry: &PlannedEntry,
) -> tauri::Result<MenuItemKind<R>> {
    Ok(match entry {
        PlannedEntry::Separator => MenuItemKind::Predefined(PredefinedMenuItem::separator(app)?),
        PlannedEntry::Native(native, text) => {
            MenuItemKind::Predefined(build_native(app, *native, text.as_deref())?)
        }
        PlannedEntry::Placeholder(text) => {
            MenuItemKind::MenuItem(MenuItemBuilder::new(text).enabled(false).build(app)?)
        }
        PlannedEntry::Submenu(submenu) => {
            let builder = SubmenuBuilder::with_id(app, &submenu.id, &submenu.title);
            MenuItemKind::Submenu(with_entries(app, builder, &submenu.entries)?.build()?)
        }
        PlannedEntry::Item(item) => match build_item(app, item, item.accelerator.as_deref()) {
            Ok(built) => built,
            Err(e) if item.accelerator.is_some() => {
                log::warn!("The menu item {} can't take its key: {e}", item.command);
                build_item(app, item, None)?
            }
            Err(e) => return Err(e),
        },
    })
}

/// Gives the submenu its new entries where it is; a bar without that submenu stays as it is.
pub(super) fn refill<R: Runtime>(
    app: &AppHandle<R>,
    menu: &Menu<R>,
    change: &SubmenuChange,
) -> tauri::Result<()> {
    let Some(submenu) = find_submenu(menu.items()?, &change.id)? else {
        return Ok(());
    };
    // Built first, so a failure leaves the shown entries in place.
    let entries = change
        .entries
        .iter()
        .map(|entry| build_entry(app, entry))
        .collect::<tauri::Result<Vec<_>>>()?;
    for item in submenu.items()? {
        submenu.remove(&item)?;
    }
    for entry in &entries {
        submenu.append(entry)?;
    }
    Ok(())
}

fn find_submenu<R: Runtime>(
    mut pending: Vec<MenuItemKind<R>>,
    id: &str,
) -> tauri::Result<Option<Submenu<R>>> {
    while let Some(item) = pending.pop() {
        if let MenuItemKind::Submenu(submenu) = item {
            if submenu.id().as_ref() == id {
                return Ok(Some(submenu));
            }
            pending.extend(submenu.items()?);
        }
    }
    Ok(None)
}

fn build_item<R: Runtime>(
    app: &AppHandle<R>,
    item: &PlannedItem,
    accelerator: Option<&str>,
) -> tauri::Result<MenuItemKind<R>> {
    if item.check {
        let mut builder = CheckMenuItemBuilder::with_id(&item.command, item.text())
            .enabled(item.enabled)
            .checked(item.checked);
        if let Some(accelerator) = accelerator {
            builder = builder.accelerator(accelerator);
        }
        return Ok(MenuItemKind::Check(builder.build(app)?));
    }
    let mut builder = MenuItemBuilder::with_id(&item.command, item.text()).enabled(item.enabled);
    if let Some(accelerator) = accelerator {
        builder = builder.accelerator(accelerator);
    }
    Ok(MenuItemKind::MenuItem(builder.build(app)?))
}

/// The About panel reads "Version 1.4.0 (Burrow 0.12.0)": the app's version from its bundle, then the Burrow
/// release it is built on.
pub fn about_metadata() -> AboutMetadata<'static> {
    AboutMetadata {
        short_version: Some(format!("Burrow {}", burrow_core::VERSION)),
        ..AboutMetadata::default()
    }
}

fn build_native<R: Runtime>(
    app: &AppHandle<R>,
    native: Native,
    text: Option<&str>,
) -> tauri::Result<PredefinedMenuItem<R>> {
    match native {
        Native::About => PredefinedMenuItem::about(app, text, Some(about_metadata())),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_about_panel_names_the_burrow_release_and_leaves_the_apps_version_to_its_bundle() {
        let metadata = about_metadata();

        assert_eq!(
            metadata.short_version,
            Some(format!("Burrow {}", burrow_core::VERSION))
        );
        assert_eq!(metadata.version, None);
    }
}
