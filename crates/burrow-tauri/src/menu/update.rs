//! The difference between the shown bar and the next plan, as the smallest change that gets there: states
//! item by item, a submenu's entries replaced inside it, and a new bar only for the rest. Pure.

use super::plan::{Plan, PlannedEntry, PlannedItem};

/// What it takes to turn the shown bar into another plan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Update {
    /// The same items and keys: only these states and texts changed (none, when the plans are equal).
    InPlace(Vec<ItemChange>),
    /// Outside of some submenus nothing but states changed: those submenus get new entries where they
    /// are, so the bar's titles are not drawn again when a list follows the app's data.
    Refill {
        /// For items outside the refilled submenus.
        states: Vec<ItemChange>,
        /// Outermost first; a submenu inside a refilled one is not listed.
        submenus: Vec<SubmenuChange>,
    },
    /// Items, keys or native items of a menu itself differ: the bar has to be built again.
    Rebuild,
}

/// The states of one command's item that changed; `None` leaves a state as it is.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub(crate) struct ItemChange {
    pub command: String,
    pub enabled: Option<bool>,
    pub checked: Option<bool>,
    /// What the item shows now (a timer's label, a key the menu cannot carry).
    pub text: Option<String>,
}

/// The entries the submenu with this id shows from now on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct SubmenuChange {
    pub id: String,
    pub entries: Vec<PlannedEntry>,
}

impl PlannedItem {
    /// Whether the native item of `other` could become this one by setting states and its text alone.
    fn same_item(&self, other: &Self) -> bool {
        self.command == other.command
            && self.accelerator == other.accelerator
            && self.check == other.check
    }

    fn change_from(&self, shown: &Self) -> Option<ItemChange> {
        let text = self.text();
        let change = ItemChange {
            command: self.command.clone(),
            enabled: (self.enabled != shown.enabled).then_some(self.enabled),
            checked: (self.checked != shown.checked).then_some(self.checked),
            text: (text != shown.text()).then_some(text),
        };
        (change.enabled.is_some() || change.checked.is_some() || change.text.is_some())
            .then_some(change)
    }
}

#[derive(Default)]
struct Found {
    states: Vec<ItemChange>,
    submenus: Vec<SubmenuChange>,
}

impl Found {
    /// Collects what turns `shown` into `entries`; false when the two lists differ in more than states
    /// and the entries of submenus, so whatever holds them has to be built again.
    fn diff(&mut self, entries: &[PlannedEntry], shown: &[PlannedEntry]) -> bool {
        entries.len() == shown.len()
            && entries
                .iter()
                .zip(shown)
                .all(|(entry, shown)| self.diff_entry(entry, shown))
    }

    fn diff_entry(&mut self, entry: &PlannedEntry, shown: &PlannedEntry) -> bool {
        match (entry, shown) {
            (PlannedEntry::Item(item), PlannedEntry::Item(shown)) if item.same_item(shown) => {
                self.states.extend(item.change_from(shown));
                true
            }
            (PlannedEntry::Submenu(submenu), PlannedEntry::Submenu(shown))
                if submenu.id == shown.id && submenu.title == shown.title =>
            {
                let (states, submenus) = (self.states.len(), self.submenus.len());
                if !self.diff(&submenu.entries, &shown.entries) {
                    // The new entries carry their own states and submenus.
                    self.states.truncate(states);
                    self.submenus.truncate(submenus);
                    self.submenus.push(SubmenuChange {
                        id: submenu.id.clone(),
                        entries: submenu.entries.clone(),
                    });
                }
                true
            }
            _ => entry == shown,
        }
    }
}

impl Plan {
    /// How the bar showing `shown` becomes this plan: state changes item by item when both hold the same
    /// menus, items, labels and keys in the same order; new entries for the submenus that hold other
    /// items when that is all that differs; else a rebuild.
    pub(crate) fn update_from(&self, shown: &Plan) -> Update {
        if self.menus.len() != shown.menus.len() {
            return Update::Rebuild;
        }
        let mut found = Found::default();
        for (menu, shown_menu) in self.menus.iter().zip(&shown.menus) {
            if menu.title != shown_menu.title || !found.diff(&menu.entries, &shown_menu.entries) {
                return Update::Rebuild;
            }
        }
        // Native items are found by command id, so a change can't tell two items of one command apart.
        if found
            .states
            .iter()
            .any(|change| self.count_items(&change.command) > 1)
        {
            return Update::Rebuild;
        }
        if found.submenus.is_empty() {
            return Update::InPlace(found.states);
        }
        Update::Refill {
            states: found.states,
            submenus: found.submenus,
        }
    }
}
