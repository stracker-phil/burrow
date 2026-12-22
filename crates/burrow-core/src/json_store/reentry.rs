//! Tells a call into a store from inside its own closure, which would wait for itself.

use std::cell::RefCell;

thread_local! {
    /// The stores this thread is inside of (a `read` or `update` closure), by address.
    static INSIDE: RefCell<Vec<usize>> = const { RefCell::new(Vec::new()) };
}

pub(super) struct Inside(usize);

impl Inside {
    pub fn enter(id: usize) -> Self {
        INSIDE.with(|inside| inside.borrow_mut().push(id));
        Self(id)
    }

    pub fn active(id: usize) -> bool {
        INSIDE.with(|inside| inside.borrow().contains(&id))
    }

    /// A writer entered from inside the same store would wait for itself forever.
    pub fn enter_writer(id: usize) -> Self {
        if cfg!(debug_assertions) && Self::active(id) {
            panic!(
                "JsonStore used from inside its own read or update closure: this deadlocks in a release build"
            );
        }
        Self::enter(id)
    }
}

impl Drop for Inside {
    fn drop(&mut self) {
        INSIDE.with(|inside| {
            let mut inside = inside.borrow_mut();
            if let Some(at) = inside.iter().rposition(|id| *id == self.0) {
                inside.remove(at);
            }
        });
    }
}
