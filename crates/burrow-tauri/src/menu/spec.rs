//! The table an app writes its menu bar as.

/// One menu of the bar: its title and what it lists, in order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MenuSpec {
    pub title: String,
    pub entries: Vec<Entry>,
}

impl MenuSpec {
    /// A menu with its entries as written.
    pub fn new(title: impl Into<String>, entries: impl IntoIterator<Item = Entry>) -> Self {
        Self {
            title: title.into(),
            entries: entries.into_iter().collect(),
        }
    }

    /// Entries at the top level, without a menu title: a tray icon's menu (`MenuBar::tray`).
    pub fn flat(entries: impl IntoIterator<Item = Entry>) -> Self {
        Self::new("", entries)
    }

    /// A menu from groups of entries, with a separator between each two groups.
    pub fn grouped<G>(title: impl Into<String>, groups: impl IntoIterator<Item = G>) -> Self
    where
        G: IntoIterator<Item = Entry>,
    {
        let mut entries = Vec::new();
        for group in groups {
            if !entries.is_empty() {
                entries.push(Entry::Separator);
            }
            entries.extend(group);
        }
        Self::new(title, entries)
    }
}

/// One line of a menu.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Entry {
    /// An item that runs a command.
    Item(Item),
    /// A dividing line; `plan` drops one that would stand first, last or beside another.
    Separator,
    /// One of macOS's own items, with the app's text for it when the system's English one won't do.
    Native(Native, Option<String>),
    /// A menu inside the menu, usually a list that follows the app's data.
    Submenu(Submenu),
    /// A greyed line that runs nothing: a caption, or a list's "No Recent Items".
    Placeholder(String),
}

impl Entry {
    /// A greyed line that runs nothing.
    pub fn placeholder(text: impl Into<String>) -> Self {
        Self::Placeholder(text.into())
    }
}

impl From<Submenu> for Entry {
    fn from(submenu: Submenu) -> Self {
        Self::Submenu(submenu)
    }
}

impl From<Item> for Entry {
    fn from(item: Item) -> Self {
        Self::Item(item)
    }
}

impl From<Native> for Entry {
    fn from(native: Native) -> Self {
        Self::Native(native, None)
    }
}

/// A menu item that runs the command its id names.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Item {
    pub label: String,
    /// The command's id, which is also the native item's id.
    pub command: String,
    /// The default key binding, in the stored notation (`Mod+Shift+K`) or Tauri's (`CmdOrCtrl+Shift+K`).
    pub key: Option<String>,
    /// A checkbox item: the bus's checked check decides its checkmark, unless `checked` does.
    pub check: bool,
    /// The checkmark as the app's data gives it (the open project in a list); `None` asks the bus.
    pub checked: Option<bool>,
    /// Whether the item may have a key at all; false for one no single key press may run (Quit) and for
    /// the items of a list. Such an item ignores `key` and the owner's binding and is not offered for one.
    pub takes_key: bool,
    /// The command whose key the item shows and carries, the owner's binding included (`key_of`).
    pub key_of: Option<String>,
    /// Whether the item can be clicked, as the app's data gives it; `None` asks the bus.
    pub enabled: Option<bool>,
    /// An item the app handles itself (`Item::action`), not a bus command.
    pub action: bool,
}

impl Item {
    /// A plain item without a key.
    pub fn new(label: impl Into<String>, command: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            command: command.into(),
            key: None,
            check: false,
            checked: None,
            takes_key: true,
            key_of: None,
            enabled: None,
            action: false,
        }
    }

    /// A row the app handles on its own menu event under `id` (a tray's status line), not a bus command: it
    /// stays in the plan whatever the bus knows, takes no key and has no palette row.
    pub fn action(label: impl Into<String>, id: impl Into<String>) -> Self {
        Self {
            takes_key: false,
            action: true,
            ..Self::new(label, id)
        }
    }

    pub fn enabled(mut self, on: bool) -> Self {
        self.enabled = Some(on);
        self
    }

    /// Sets the default key binding; the owner's binding for the command replaces it.
    pub fn key(mut self, binding: impl Into<String>) -> Self {
        self.key = Some(binding.into());
        self
    }

    /// Makes it a checkbox item.
    pub fn check(mut self) -> Self {
        self.check = true;
        self
    }

    /// Makes it a checkbox item whose checkmark the app's data decides, not the bus.
    pub fn checked(mut self, on: bool) -> Self {
        self.check = true;
        self.checked = Some(on);
        self
    }

    /// Takes the item's key away for good: it shows none, and the owner cannot give it one.
    pub fn no_key(mut self) -> Self {
        self.takes_key = false;
        self
    }

    /// Shows and carries the key of the command `lender`, whatever the owner gives it: for a command that
    /// stands in for another while that one is off (their scopes never apply together), so macOS sends the key
    /// to whichever item is enabled. The item has no key of its own and is not offered for one. While the
    /// lender has no default key on the menu (a page command, or an item without one), the item's `key(…)`
    /// stands in for it. An item that takes no key (`no_key`, `action`) borrows none either.
    pub fn key_of(mut self, lender: impl Into<String>) -> Self {
        self.key_of = Some(lender.into());
        self
    }

    /// Whether the item has a key of its own: one it takes and does not borrow.
    pub(crate) fn owns_key(&self) -> bool {
        self.takes_key && self.key_of.is_none()
    }
}

/// A menu inside a menu. Its `id` names the native submenu, so a plan that differs only in its entries
/// replaces them in place instead of building the whole bar again.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Submenu {
    /// Unique among the bar's submenus and no command's id.
    pub id: String,
    pub title: String,
    pub entries: Vec<Entry>,
    /// The greyed line shown while no entry is left; without one an empty submenu is left out.
    pub empty: Option<String>,
}

impl Submenu {
    /// A submenu with its entries as written, left out while it has none.
    pub fn new(
        id: impl Into<String>,
        title: impl Into<String>,
        entries: impl IntoIterator<Item = Entry>,
    ) -> Self {
        Self {
            id: id.into(),
            title: title.into(),
            entries: entries.into_iter().collect(),
            empty: None,
        }
    }

    /// Keeps the submenu while it has no entries, showing `text` greyed instead ("No Recent Items").
    pub fn empty(mut self, text: impl Into<String>) -> Self {
        self.empty = Some(text.into());
        self
    }
}

/// The items macOS implements itself; they run no command and are never disabled or checked by the app.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Native {
    About,
    Services,
    Hide,
    HideOthers,
    ShowAll,
    Quit,
    Undo,
    Redo,
    Cut,
    Copy,
    Paste,
    SelectAll,
    Minimize,
    /// The Window menu's Zoom.
    Maximize,
    Fullscreen,
    BringAllToFront,
    CloseWindow,
}

impl Native {
    /// The item with the app's own text, for an app in another language.
    pub fn with_text(self, text: impl Into<String>) -> Entry {
        Entry::Native(self, Some(text.into()))
    }

    /// The key macOS gives the item, in the stored form; no app command can use it while the item is in
    /// the bar.
    pub fn key(self) -> Option<&'static str> {
        Some(match self {
            Self::Hide => "Mod+H",
            Self::HideOthers => "Mod+Alt+H",
            Self::Quit => "Mod+Q",
            Self::Undo => "Mod+Z",
            Self::Redo => "Mod+Shift+Z",
            Self::Cut => "Mod+X",
            Self::Copy => "Mod+C",
            Self::Paste => "Mod+V",
            Self::SelectAll => "Mod+A",
            Self::Minimize => "Mod+M",
            Self::Fullscreen => "Mod+Ctrl+F",
            Self::CloseWindow => "Mod+W",
            Self::About
            | Self::Services
            | Self::ShowAll
            | Self::Maximize
            | Self::BringAllToFront => {
                return None;
            }
        })
    }

    /// Its English name, as macOS shows it.
    pub fn name(self) -> &'static str {
        match self {
            Self::About => "About",
            Self::Services => "Services",
            Self::Hide => "Hide",
            Self::HideOthers => "Hide Others",
            Self::ShowAll => "Show All",
            Self::Quit => "Quit",
            Self::Undo => "Undo",
            Self::Redo => "Redo",
            Self::Cut => "Cut",
            Self::Copy => "Copy",
            Self::Paste => "Paste",
            Self::SelectAll => "Select All",
            Self::Minimize => "Minimize",
            Self::Maximize => "Zoom",
            Self::Fullscreen => "Enter Full Screen",
            Self::BringAllToFront => "Bring All to Front",
            Self::CloseWindow => "Close Window",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grouped_puts_separators_between_groups_only() {
        let menu = MenuSpec::grouped(
            "File",
            [
                vec![Entry::from(Item::new("New", "app:new"))],
                vec![
                    Entry::from(Item::new("Open", "app:open")),
                    Entry::from(Item::new("Close", "app:close")),
                ],
                vec![Entry::from(Native::Quit)],
            ],
        );

        assert_eq!(
            menu,
            MenuSpec::new(
                "File",
                [
                    Entry::from(Item::new("New", "app:new")),
                    Entry::Separator,
                    Entry::from(Item::new("Open", "app:open")),
                    Entry::from(Item::new("Close", "app:close")),
                    Entry::Separator,
                    Entry::from(Native::Quit),
                ]
            )
        );
    }

    #[test]
    fn a_flat_menu_has_an_empty_title_and_its_entries_in_order() {
        let menu = MenuSpec::flat([
            Entry::from(Item::new("New", "app:new")),
            Entry::Separator,
            Entry::from(Native::Quit),
        ]);

        assert_eq!(menu.title, "");
        assert_eq!(
            menu.entries,
            vec![
                Entry::from(Item::new("New", "app:new")),
                Entry::Separator,
                Entry::from(Native::Quit),
            ]
        );
    }

    #[test]
    fn item_builders_set_key_and_check() {
        let item = Item::new("Grid", "app:grid").key("Mod+G").check();

        assert_eq!(
            item,
            Item {
                label: "Grid".into(),
                command: "app:grid".into(),
                key: Some("Mod+G".into()),
                check: true,
                checked: None,
                takes_key: true,
                key_of: None,
                enabled: None,
                action: false,
            }
        );
    }

    #[test]
    fn an_action_item_takes_no_key_and_is_marked_as_an_action() {
        let item = Item::action("Status", "tray:status");

        assert_eq!(
            item,
            Item {
                takes_key: false,
                action: true,
                ..Item::new("Status", "tray:status")
            }
        );
        assert_eq!(item.enabled(false).enabled, Some(false));
    }

    #[test]
    fn key_of_names_the_command_whose_key_the_item_shows() {
        let item = Item::new("Rename", "app:rename").key_of("app:edit");

        assert_eq!(item.key_of.as_deref(), Some("app:edit"));
        assert_eq!(Item::new("Rename", "app:rename").key_of, None);
    }

    #[test]
    fn checked_makes_a_checkbox_whose_mark_the_app_decides() {
        let item = Item::new("Grid", "app:grid").checked(false);

        assert!(item.check);
        assert_eq!(item.checked, Some(false));
    }

    #[test]
    fn no_key_takes_the_key_away() {
        let item = Item::new("Quit", "app:quit").no_key();

        assert!(!item.takes_key);
    }

    #[test]
    fn a_native_item_has_no_text_unless_given_one() {
        assert_eq!(Entry::from(Native::Quit), Entry::Native(Native::Quit, None));
        assert_eq!(
            Native::Quit.with_text("Beenden"),
            Entry::Native(Native::Quit, Some("Beenden".into()))
        );
    }
}
