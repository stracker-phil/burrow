//! The native menu bar, from a table of menus whose items name command ids.
//!
//! Three steps, the first two pure: the app writes its menus as a table (`MenuSpec`, `Item`, `Native`);
//! `plan` resolves the table against the bus and the owner's key bindings into what the bar shows
//! (`Plan`); `MenuBar::show` puts a plan up. A plan that differs from the shown one only in enabled and
//! checked states is applied item by item; the bar is built again only when its items, labels or keys
//! changed, because every new bar makes macOS redraw all menu titles.
//!
//! Every native menu call happens inside `MenuBar`, on the main thread, from a finished `Plan`: a caller
//! computes the plan wherever it likes and never holds a menu object, so it cannot wait for the main
//! thread with a lock in its hand.

mod bar;
mod keys;
mod plan;
mod spec;

pub use bar::{MenuBar, Turn};
pub use keys::{KeyOverrides, accelerator, effective_binding, menu_accelerator};
pub use plan::{ItemChange, Plan, PlannedEntry, PlannedItem, PlannedMenu, Update, plan};
pub use spec::{Entry, Item, MenuSpec, Native};
