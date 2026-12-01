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
    /// A checkbox item: the bus's checked check decides its checkmark.
    pub check: bool,
}

impl Item {
    /// A plain item without a key.
    pub fn new(label: impl Into<String>, command: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            command: command.into(),
            key: None,
            check: false,
        }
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
    fn item_builders_set_key_and_check() {
        let item = Item::new("Grid", "app:grid").key("Mod+G").check();

        assert_eq!(
            item,
            Item {
                label: "Grid".into(),
                command: "app:grid".into(),
                key: Some("Mod+G".into()),
                check: true,
            }
        );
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
