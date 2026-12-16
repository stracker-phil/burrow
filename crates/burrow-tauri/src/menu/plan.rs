//! What the menu bar shows, as plain data: the table resolved against the bus and the key bindings. The
//! difference between two such states is in `update`, the Shortcuts page's view of one in `shortcuts`.

use std::collections::HashMap;

use burrow_core::bus::CommandStatus;
use burrow_core::keys::{binding_label, normalize};

use super::keys::{KeyOverrides, effective_binding, menu_accelerator};
use super::spec::{Entry, Item, MenuSpec, Native, Submenu};
pub(crate) use super::update::{ItemChange, SubmenuChange, Update};

/// The whole bar as it is shown: what `MenuBar::show` takes and remembers.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Plan {
    pub menus: Vec<PlannedMenu>,
    /// macOS's own items in the table that carry a key, also while the keys rest and they are left out of
    /// `menus`: their keys are no command's (`check_key`).
    pub reserved: Vec<Native>,
}

/// One menu of a plan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedMenu {
    pub title: String,
    pub entries: Vec<PlannedEntry>,
}

/// One line of a planned menu.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlannedEntry {
    Item(PlannedItem),
    Separator,
    Native(Native, Option<String>),
    Submenu(PlannedSubmenu),
    /// A greyed line that runs nothing.
    Placeholder(String),
}

/// A submenu of a plan; never empty.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedSubmenu {
    /// The native submenu's id.
    pub id: String,
    pub title: String,
    pub entries: Vec<PlannedEntry>,
}

/// A command's item with everything the native item is built from, and its state. Read by the app; only
/// the plan builds one, so a new field is no breaking change.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct PlannedItem {
    pub command: String,
    /// As the table wrote it; `text` is what the native item shows.
    pub label: String,
    /// In Tauri's notation (`CmdOrCtrl+Shift+K`); `None` for no key, one a menu item may not take, or
    /// while the keys rest.
    pub accelerator: Option<String>,
    pub check: bool,
    pub enabled: bool,
    /// Always false for an item that is no checkbox.
    pub checked: bool,
    /// A key the menu cannot carry, as macOS writes it (`⇧Y`); shown after the label, since the page still
    /// handles it.
    pub key_hint: Option<String>,
    /// Whether the item has a key of its own the owner may change; false for `no_key`, `action` and
    /// `key_of` items.
    pub owns_key: bool,
    /// The item's own key in the stored form (`Mod+Shift+K`).
    pub default_key: Option<String>,
    /// The key the command has now, in the stored form, whether or not the menu can carry it.
    pub key: Option<String>,
    /// The app handles the click itself (`Item::action`); the item is no bus command.
    pub action: bool,
}

impl PlannedItem {
    /// What the native item shows: the label, and in brackets a key the menu cannot carry (`Copy Value (Y)`).
    pub fn text(&self) -> String {
        match &self.key_hint {
            Some(keys) => format!("{} ({keys})", self.label),
            None => self.label.clone(),
        }
    }
}

/// How `plan_with` resolves keys.
#[derive(Clone, Copy, Default)]
pub struct PlanOptions {
    /// No item carries an accelerator and macOS's own items, which always carry theirs, are left out, so
    /// every key press reaches the page: set while Settings records a shortcut (`MenuBar::keys_paused`).
    pub keys_paused: bool,
}

/// Resolves the table into what the bar shows now: items of commands the bus doesn't know are left out,
/// then separators that stand first, last or doubled and menus left empty; each item gets its state from
/// the bus and its accelerator from the owner's binding, else the item's default.
pub fn plan(menus: &[MenuSpec], commands: &dyn CommandStatus, overrides: &KeyOverrides) -> Plan {
    plan_with(menus, commands, overrides, PlanOptions::default())
}

/// `plan` with options. The owner's binding always wins over the item's default: one the menu cannot
/// carry (no ⌘ or ⌃ and no function key) leaves the item without an accelerator instead of bringing the
/// default back.
pub fn plan_with(
    menus: &[MenuSpec],
    commands: &dyn CommandStatus,
    overrides: &KeyOverrides,
    options: PlanOptions,
) -> Plan {
    let mut default_keys = HashMap::new();
    for menu in menus {
        collect_default_keys(&menu.entries, &mut default_keys);
    }
    let resolver = Resolver {
        commands,
        overrides,
        options,
        default_keys,
    };
    let menus_spec = menus;
    let menus = menus
        .iter()
        .map(|menu| PlannedMenu {
            title: menu.title.clone(),
            entries: resolver.entries(&menu.entries),
        })
        .zip(menus)
        .filter(|(planned, menu)| !planned.entries.is_empty() || resolver.rests(menu))
        .map(|(planned, _)| planned)
        .collect();
    let mut reserved = Vec::new();
    for menu in menus_spec {
        collect_reserved(&menu.entries, &mut reserved);
    }
    Plan { menus, reserved }
}

/// The default key of every item that owns one, by command (the first wins): what an item with `key_of`
/// falls back to.
fn collect_default_keys<'a>(entries: &'a [Entry], keys: &mut HashMap<&'a str, &'a str>) {
    for entry in entries {
        match entry {
            Entry::Item(item) if item.owns_key() => {
                if let Some(key) = &item.key {
                    keys.entry(item.command.as_str()).or_insert(key.as_str());
                }
            }
            Entry::Submenu(submenu) => collect_default_keys(&submenu.entries, keys),
            _ => {}
        }
    }
}

fn collect_reserved(entries: &[Entry], reserved: &mut Vec<Native>) {
    for entry in entries {
        match entry {
            Entry::Native(native, _) if native.key().is_some() && !reserved.contains(native) => {
                reserved.push(*native);
            }
            Entry::Submenu(submenu) => collect_reserved(&submenu.entries, reserved),
            _ => {}
        }
    }
}

struct Resolver<'a> {
    commands: &'a dyn CommandStatus,
    overrides: &'a KeyOverrides,
    options: PlanOptions,
    default_keys: HashMap<&'a str, &'a str>,
}

impl Resolver<'_> {
    /// Whether the menu is empty only because its native items rest: it keeps its place then, so the
    /// bar's titles don't jump while a key is recorded.
    fn rests(&self, menu: &MenuSpec) -> bool {
        let native = |entry: &Entry| matches!(entry, Entry::Native(..));
        self.options.keys_paused && menu.entries.iter().any(native)
    }

    fn entries(&self, entries: &[Entry]) -> Vec<PlannedEntry> {
        let mut planned: Vec<PlannedEntry> = Vec::new();
        for entry in entries {
            match entry {
                Entry::Item(item) if item.action || self.commands.knows(&item.command) => {
                    planned.push(PlannedEntry::Item(self.item(item)));
                }
                Entry::Item(_) => {}
                Entry::Separator => {
                    if !matches!(planned.last(), None | Some(PlannedEntry::Separator)) {
                        planned.push(PlannedEntry::Separator);
                    }
                }
                Entry::Native(..) if self.options.keys_paused => {}
                Entry::Native(native, text) => {
                    planned.push(PlannedEntry::Native(*native, text.clone()));
                }
                Entry::Submenu(submenu) => {
                    planned.extend(self.submenu(submenu).map(PlannedEntry::Submenu));
                }
                Entry::Placeholder(text) => planned.push(PlannedEntry::Placeholder(text.clone())),
            }
        }
        if planned.last() == Some(&PlannedEntry::Separator) {
            planned.pop();
        }
        planned
    }

    fn submenu(&self, submenu: &Submenu) -> Option<PlannedSubmenu> {
        let mut entries = self.entries(&submenu.entries);
        if entries.is_empty() {
            entries.push(PlannedEntry::Placeholder(submenu.empty.clone()?));
        }
        Some(PlannedSubmenu {
            id: submenu.id.clone(),
            title: submenu.title.clone(),
            entries,
        })
    }

    fn item(&self, item: &Item) -> PlannedItem {
        let binding = match &item.key_of {
            _ if !item.takes_key => None,
            Some(lender) => {
                let default = self
                    .default_keys
                    .get(lender.as_str())
                    .copied()
                    .or(item.key.as_deref());
                effective_binding(lender, default, self.overrides)
            }
            None => effective_binding(&item.command, item.key.as_deref(), self.overrides),
        };
        let own_key = item.owns_key();
        let on_menu = binding.and_then(menu_accelerator);
        let key_hint = match (&on_menu, binding) {
            (None, Some(binding)) => Some(binding_label(binding)).filter(|label| !label.is_empty()),
            _ => None,
        };
        let checked = item
            .checked
            .unwrap_or_else(|| self.commands.is_checked(&item.command));
        PlannedItem {
            command: item.command.clone(),
            label: item.label.clone(),
            accelerator: on_menu.filter(|_| !self.options.keys_paused),
            check: item.check,
            enabled: item
                .enabled
                .unwrap_or_else(|| item.action || self.commands.is_enabled(&item.command)),
            checked: item.check && checked,
            key_hint,
            owns_key: own_key,
            default_key: item.key.as_deref().filter(|_| own_key).and_then(normalize),
            key: binding.and_then(normalize),
            action: item.action,
        }
    }
}

impl Plan {
    /// Every command item in menu order, those of submenus included, with its menu's title: the palette's
    /// list of the menus. The app's own actions are left out.
    pub fn items(&self) -> impl Iterator<Item = (&str, &PlannedItem)> {
        self.all_items().filter(|(_, item)| !item.action)
    }

    /// The first item that runs `command`, an action included.
    pub fn item(&self, command: &str) -> Option<&PlannedItem> {
        self.all_items()
            .map(|(_, item)| item)
            .find(|item| item.command == command)
    }

    /// How many items run `command`, actions included.
    pub(crate) fn count_items(&self, command: &str) -> usize {
        self.all_items()
            .filter(|(_, item)| item.command == command)
            .count()
    }

    fn all_items(&self) -> impl Iterator<Item = (&str, &PlannedItem)> {
        self.menus.iter().flat_map(|menu| {
            let mut found = Vec::new();
            collect_items(&menu.entries, &mut found);
            found.into_iter().map(|item| (menu.title.as_str(), item))
        })
    }
}

fn collect_items<'a>(entries: &'a [PlannedEntry], found: &mut Vec<&'a PlannedItem>) {
    for entry in entries {
        match entry {
            PlannedEntry::Item(item) => found.push(item),
            PlannedEntry::Submenu(submenu) => collect_items(&submenu.entries, found),
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests;
