//! What the menu bar shows, as plain data: the table resolved against the bus and the key bindings, and
//! the difference between two such states.

use burrow_core::bus::CommandStatus;

use super::keys::{KeyOverrides, effective_binding, menu_accelerator};
use super::spec::{Entry, Item, MenuSpec, Native};

/// The whole bar as it is shown: what `MenuBar::show` takes and remembers.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Plan {
    pub menus: Vec<PlannedMenu>,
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
}

/// A command's item with everything the native item is built from, and its state.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlannedItem {
    pub command: String,
    pub label: String,
    /// In Tauri's notation (`CmdOrCtrl+Shift+K`); `None` for no key or one a menu item may not take.
    pub accelerator: Option<String>,
    pub check: bool,
    pub enabled: bool,
    /// Always false for an item that is no checkbox.
    pub checked: bool,
}

/// What it takes to turn the shown bar into another plan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Update {
    /// The same items, labels and keys: only these states changed (none, when the plans are equal).
    InPlace(Vec<ItemChange>),
    /// Items, labels, keys or native items differ: the bar has to be built again.
    Rebuild,
}

/// The states of one command's item that changed; `None` leaves a state as it is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ItemChange {
    pub command: String,
    pub enabled: Option<bool>,
    pub checked: Option<bool>,
}

/// Resolves the table into what the bar shows now: items of commands the bus doesn't know are left out,
/// then separators that stand first, last or doubled and menus left empty; each item gets its state from
/// the bus and its accelerator from the owner's binding, else the item's default.
pub fn plan(menus: &[MenuSpec], commands: &dyn CommandStatus, overrides: &KeyOverrides) -> Plan {
    let menus = menus
        .iter()
        .map(|menu| PlannedMenu {
            title: menu.title.clone(),
            entries: planned_entries(&menu.entries, commands, overrides),
        })
        .filter(|menu| !menu.entries.is_empty())
        .collect();
    Plan { menus }
}

fn planned_entries(
    entries: &[Entry],
    commands: &dyn CommandStatus,
    overrides: &KeyOverrides,
) -> Vec<PlannedEntry> {
    let mut planned: Vec<PlannedEntry> = Vec::new();
    for entry in entries {
        match entry {
            Entry::Item(item) if commands.knows(&item.command) => {
                planned.push(PlannedEntry::Item(planned_item(item, commands, overrides)));
            }
            Entry::Item(_) => {}
            Entry::Separator => {
                if !matches!(planned.last(), None | Some(PlannedEntry::Separator)) {
                    planned.push(PlannedEntry::Separator);
                }
            }
            Entry::Native(native, text) => {
                planned.push(PlannedEntry::Native(*native, text.clone()));
            }
        }
    }
    if planned.last() == Some(&PlannedEntry::Separator) {
        planned.pop();
    }
    planned
}

fn planned_item(
    item: &Item,
    commands: &dyn CommandStatus,
    overrides: &KeyOverrides,
) -> PlannedItem {
    let binding = effective_binding(&item.command, item.key.as_deref(), overrides);
    PlannedItem {
        command: item.command.clone(),
        label: item.label.clone(),
        accelerator: binding.and_then(menu_accelerator),
        check: item.check,
        enabled: commands.is_enabled(&item.command),
        checked: item.check && commands.is_checked(&item.command),
    }
}

impl PlannedItem {
    /// Whether the native item of `other` could become this one by setting states alone.
    fn same_item(&self, other: &Self) -> bool {
        self.command == other.command
            && self.label == other.label
            && self.accelerator == other.accelerator
            && self.check == other.check
    }

    fn change_from(&self, shown: &Self) -> Option<ItemChange> {
        let enabled = (self.enabled != shown.enabled).then_some(self.enabled);
        let checked = (self.checked != shown.checked).then_some(self.checked);
        (enabled.is_some() || checked.is_some()).then(|| ItemChange {
            command: self.command.clone(),
            enabled,
            checked,
        })
    }
}

impl Plan {
    /// Every command item in menu order with its menu's title: the palette's list of the menus.
    pub fn items(&self) -> impl Iterator<Item = (&str, &PlannedItem)> {
        self.menus.iter().flat_map(|menu| {
            menu.entries.iter().filter_map(|entry| match entry {
                PlannedEntry::Item(item) => Some((menu.title.as_str(), item)),
                _ => None,
            })
        })
    }

    /// The first item that runs `command`.
    pub fn item(&self, command: &str) -> Option<&PlannedItem> {
        self.items()
            .map(|(_, item)| item)
            .find(|item| item.command == command)
    }

    /// How the bar showing `shown` becomes this plan: state changes item by item when both hold the same
    /// menus, items, labels and keys in the same order, else a rebuild.
    pub fn update_from(&self, shown: &Plan) -> Update {
        if self.menus.len() != shown.menus.len() {
            return Update::Rebuild;
        }
        let mut changes = Vec::new();
        for (menu, shown_menu) in self.menus.iter().zip(&shown.menus) {
            if menu.title != shown_menu.title || menu.entries.len() != shown_menu.entries.len() {
                return Update::Rebuild;
            }
            for pair in menu.entries.iter().zip(&shown_menu.entries) {
                match pair {
                    (PlannedEntry::Item(item), PlannedEntry::Item(shown_item))
                        if item.same_item(shown_item) =>
                    {
                        changes.extend(item.change_from(shown_item));
                    }
                    (entry, shown_entry) if entry == shown_entry => {}
                    _ => return Update::Rebuild,
                }
            }
        }
        Update::InPlace(changes)
    }
}

#[cfg(test)]
mod tests;
