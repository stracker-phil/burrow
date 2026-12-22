//! The native menu bar, from a table of menus whose items name command ids.
//!
//! Three steps, the first two pure: the app writes its menus as a table (`MenuSpec`, `Item`, `Native`);
//! `plan` resolves the table against the bus and the owner's key bindings into what the bar shows
//! (`Plan`); `MenuBar::show` puts a plan up. A plan that differs from the shown one only in enabled and
//! checked states is applied item by item, and one whose submenus list other entries (a list that follows
//! the app's data) replaces those entries inside the submenu; the bar is built again only when a menu's own
//! items, labels or keys changed, because every new bar makes macOS redraw all menu titles.
//!
//! Keys: the owner's binding for a command always wins over the item's default. A menu item carries only a
//! key with ⌘ or ⌃ or a function key, so it never takes a typed character from a text field; any other key
//! is the page's to handle, and the item shows it after its label (`Copy Value (Y)`). While Settings records a shortcut the keys rest (`MenuBar::pause_keys`).
//!
//! Every native menu call happens inside `MenuBar`, on the main thread, from a finished `Plan`: a caller
//! computes the plan wherever it likes and never holds a menu object, so it cannot wait for the main
//! thread with a lock in its hand.

mod bar;
mod build;
mod keys;
mod palette;
mod plan;
mod shortcuts;
mod spec;
mod update;

pub use bar::{MenuBar, Turn};
pub use build::about_metadata;
pub use keys::{KeyOverrides, accelerator, effective_binding, menu_accelerator};
pub use palette::MenuCommand;
pub use plan::{
    Plan, PlanOptions, PlannedEntry, PlannedItem, PlannedMenu, PlannedSubmenu, plan, plan_with,
};
pub use shortcuts::{KeyRefusal, MenuShortcut};
pub use spec::{Entry, Item, MenuSpec, Native, Submenu};
