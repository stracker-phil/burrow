//! The menus' commands as the page's command palette lists them. Pure: it reads a `Plan`.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use super::plan::Plan;

/// A command of the menus, for a palette row. Keys in the stored form (`Mod+Shift+K`), the page's notation.
/// Crosses IPC in camelCase, the shape of `@burrow/ui`'s `MenuCommand`; with the `ts` feature an app's
/// generated types name it as `import("@burrow/ui").MenuCommand`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MenuCommand {
    /// The title of the bar's menu that holds the item, also for an item of a submenu.
    pub menu: String,
    pub label: String,
    pub command: String,
    /// The key the command has now: the owner's, which may be none, else the item's own.
    pub key: Option<String>,
    pub enabled: bool,
    /// A check item's state; left out for an item that is no checkbox.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checked: Option<bool>,
}

#[cfg(feature = "ts")]
impl ts_rs::TS for MenuCommand {
    type WithoutGenerics = Self;
    type OptionInnerType = Self;
    fn name(_: &ts_rs::Config) -> String {
        r#"import("@burrow/ui").MenuCommand"#.to_string()
    }
    fn inline(cfg: &ts_rs::Config) -> String {
        Self::name(cfg)
    }
}

impl Plan {
    /// Every command of the menus in menu order, disabled ones included, each once (as its first item); the
    /// app's own actions are left out. Keys read the same while they rest.
    pub fn commands(&self) -> Vec<MenuCommand> {
        let mut listed = BTreeSet::new();
        self.items()
            .filter(|(_, item)| listed.insert(item.command.as_str()))
            .map(|(menu, item)| MenuCommand {
                menu: menu.to_string(),
                label: item.label.clone(),
                command: item.command.clone(),
                key: item.key.clone(),
                enabled: item.enabled,
                checked: item.check.then_some(item.checked),
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use burrow_core::bus::CommandStatus;
    use serde_json::json;

    use super::*;
    use crate::menu::{Entry, Item, KeyOverrides, MenuSpec, PlanOptions, Submenu, plan, plan_with};

    struct Status {
        disabled: BTreeSet<&'static str>,
        checked: BTreeSet<&'static str>,
    }

    impl CommandStatus for Status {
        fn knows(&self, id: &str) -> bool {
            id != "unknown"
        }
        fn is_enabled(&self, id: &str) -> bool {
            !self.disabled.contains(id)
        }
        fn is_checked(&self, id: &str) -> bool {
            self.checked.contains(id)
        }
    }

    fn status() -> Status {
        Status {
            disabled: ["note:delete"].into(),
            checked: ["view:sidebar"].into(),
        }
    }

    fn menus() -> Vec<MenuSpec> {
        vec![
            MenuSpec::new(
                "File",
                [
                    Entry::Item(Item::new("New Note", "note:new").key("Mod+N")),
                    Entry::Item(Item::new("Delete Note", "note:delete").key("Mod+Backspace")),
                    Entry::Item(Item::new("Ghost", "unknown")),
                    Entry::Submenu(Submenu::new(
                        "export",
                        "Export",
                        [Entry::Item(Item::new("As Text", "note:export:text"))],
                    )),
                    Entry::Item(Item::action("Recent: Groceries", "recent:1")),
                ],
            ),
            MenuSpec::new(
                "View",
                [
                    Entry::Item(
                        Item::new("Sidebar", "view:sidebar")
                            .check()
                            .key("Mod+Ctrl+S"),
                    ),
                    Entry::Item(Item::new("New Note Again", "note:new")),
                ],
            ),
        ]
    }

    fn command(menu: &str, label: &str, id: &str, key: Option<&str>) -> MenuCommand {
        MenuCommand {
            menu: menu.into(),
            label: label.into(),
            command: id.into(),
            key: key.map(Into::into),
            enabled: true,
            checked: None,
        }
    }

    #[test]
    fn lists_every_command_once_in_menu_order_with_its_state() {
        let mut overrides = KeyOverrides::new();
        overrides.insert("note:new".into(), Some("Mod+Shift+N".into()));

        let commands = plan(&menus(), &status(), &overrides).commands();

        assert_eq!(
            commands,
            vec![
                command("File", "New Note", "note:new", Some("Mod+Shift+N")),
                MenuCommand {
                    enabled: false,
                    ..command("File", "Delete Note", "note:delete", Some("Mod+Backspace"))
                },
                command("File", "As Text", "note:export:text", None),
                MenuCommand {
                    checked: Some(true),
                    ..command("View", "Sidebar", "view:sidebar", Some("Mod+Ctrl+S"))
                },
            ]
        );
    }

    #[test]
    fn keys_read_the_same_while_they_rest() {
        let overrides = KeyOverrides::new();
        let paused = PlanOptions { keys_paused: true };
        assert_eq!(
            plan_with(&menus(), &status(), &overrides, paused).commands(),
            plan(&menus(), &status(), &overrides).commands()
        );
    }

    #[test]
    fn a_menu_command_crosses_ipc_in_camel_case_with_checked_only_for_a_checkbox() {
        let plain = command("File", "New Note", "note:new", Some("Mod+N"));
        assert_eq!(
            serde_json::to_value(&plain).unwrap(),
            json!({ "menu": "File", "label": "New Note", "command": "note:new", "key": "Mod+N", "enabled": true })
        );
        let check = MenuCommand {
            checked: Some(false),
            key: None,
            ..plain
        };
        assert_eq!(
            serde_json::to_value(&check).unwrap(),
            json!({ "menu": "File", "label": "New Note", "command": "note:new", "key": null, "enabled": true, "checked": false })
        );
    }

    #[cfg(feature = "ts")]
    #[test]
    fn the_typescript_type_is_named_by_its_burrow_ui_declaration() {
        use ts_rs::TS;

        assert_eq!(
            MenuCommand::name(&ts_rs::Config::default()),
            r#"import("@burrow/ui").MenuCommand"#
        );
    }
}
