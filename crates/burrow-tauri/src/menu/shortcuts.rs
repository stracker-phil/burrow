//! The menu's keys as Settings → Shortcuts lists them, and the check a recorded key passes before the app
//! stores it. Pure: both read a `Plan`.

use std::collections::BTreeSet;
use std::fmt;

use burrow_core::keys::normalize;
use serde::{Deserialize, Serialize};

use super::keys::menu_accelerator;
use super::plan::Plan;
use super::spec::Native;

/// A menu item whose key the owner can change; keys in the stored form (`Mod+Shift+K`). Crosses IPC in
/// camelCase, the shape of `@burrow/ui`'s `MenuShortcut`; with the `ts` feature an app's generated types
/// name it as `import("@burrow/ui").MenuShortcut`, so no file of Burrow's lands in the app's export folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MenuShortcut {
    /// The title of the bar's menu that holds the item, also for an item of a submenu.
    pub menu: String,
    pub label: String,
    pub command: String,
    /// The item's own key.
    pub default_key: Option<String>,
    /// The key the command has now: the owner's, which may be none, else the default.
    pub key: Option<String>,
}

#[cfg(feature = "ts")]
impl ts_rs::TS for MenuShortcut {
    type WithoutGenerics = Self;
    type OptionInnerType = Self;
    fn name(_: &ts_rs::Config) -> String {
        r#"import("@burrow/ui").MenuShortcut"#.to_string()
    }
    fn inline(cfg: &ts_rs::Config) -> String {
        Self::name(cfg)
    }
}

/// Why a key cannot go on a command's menu item.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum KeyRefusal {
    /// The text names no single key.
    Unreadable,
    /// The command's item takes no key at all (`Item::no_key`).
    TakesNoKey,
    /// A real key, here in its stored form, that a menu item may not carry: it has no ⌘ or ⌃ and is no
    /// function key, or Tauri has no name for it. An app whose page handles the key may store it anyway;
    /// the item then shows it after its label.
    NotOnMenu(String),
    /// macOS's own item in the bar carries the key (⌘H Hide, ⌘M Minimize, ⌃⌘F Enter Full Screen).
    Reserved(Native),
}

impl fmt::Display for KeyRefusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreadable => write!(f, "This is not a key."),
            Self::TakesNoKey => write!(f, "This menu item takes no shortcut."),
            Self::NotOnMenu(_) => write!(f, "A menu shortcut needs ⌘ or ⌃, or is a function key."),
            Self::Reserved(native) => write!(f, "macOS keeps this key for {}.", native.name()),
        }
    }
}

impl std::error::Error for KeyRefusal {}

impl Plan {
    /// Every item that takes a key, enabled or not, in menu order, with its default and its current key.
    /// A command with several items is listed once, as its first item. It reads the same while the keys
    /// rest.
    pub fn shortcuts(&self) -> Vec<MenuShortcut> {
        let mut listed = BTreeSet::new();
        self.items()
            .filter(|(_, item)| item.takes_key && listed.insert(item.command.as_str()))
            .map(|(menu, item)| MenuShortcut {
                menu: menu.to_string(),
                label: item.label.clone(),
                command: item.command.clone(),
                default_key: item.default_key.clone(),
                key: item.key.clone(),
            })
            .collect()
    }

    /// The stored form of a key recorded for `command`, or why its menu item cannot carry it. A command
    /// without an item (one only the page runs) may take any key macOS's own items leave free.
    pub fn check_key(&self, command: &str, binding: &str) -> Result<String, KeyRefusal> {
        let stored = normalize(binding).ok_or(KeyRefusal::Unreadable)?;
        let held =
            |native: &&Native| native.key().and_then(normalize).as_deref() == Some(stored.as_str());
        if let Some(native) = self.reserved.iter().find(held) {
            return Err(KeyRefusal::Reserved(*native));
        }
        // The item `shortcuts` lists for the command decides, as the page offers that one.
        let keyed = self
            .items()
            .any(|(_, item)| item.command == command && item.takes_key);
        match self.item(command) {
            None => Ok(stored),
            Some(_) if !keyed => Err(KeyRefusal::TakesNoKey),
            Some(_) if menu_accelerator(&stored).is_none() => Err(KeyRefusal::NotOnMenu(stored)),
            Some(_) => Ok(stored),
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn shortcut() -> MenuShortcut {
        MenuShortcut {
            menu: "File".into(),
            label: "New Note".into(),
            command: "new-note".into(),
            default_key: Some("Mod+N".into()),
            key: None,
        }
    }

    #[test]
    fn a_menu_shortcut_crosses_ipc_in_camel_case() {
        assert_eq!(
            serde_json::to_value(shortcut()).unwrap(),
            json!({
                "menu": "File",
                "label": "New Note",
                "command": "new-note",
                "defaultKey": "Mod+N",
                "key": null,
            })
        );
    }

    #[cfg(feature = "ts")]
    #[test]
    fn the_typescript_type_is_named_by_its_burrow_ui_declaration() {
        use ts_rs::TS;

        assert_eq!(
            MenuShortcut::name(&ts_rs::Config::default()),
            r#"import("@burrow/ui").MenuShortcut"#
        );
    }

    #[cfg(feature = "ts")]
    #[test]
    fn an_app_type_holding_shortcuts_names_them_and_exports_no_burrow_file() {
        use ts_rs::TS;

        #[derive(TS)]
        #[allow(dead_code)]
        struct Page {
            shortcuts: Vec<MenuShortcut>,
        }

        let cfg = ts_rs::Config::default();
        let decl = Page::decl(&cfg);
        assert!(
            decl.contains(r#"import("@burrow/ui").MenuShortcut"#),
            "{decl}"
        );
        assert!(Page::dependencies(&cfg).is_empty());
    }
}
