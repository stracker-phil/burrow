//! The undo and redo history of one app run: entries, newest last, bounded. An entry leaves its list only
//! once its revert worked, so a revert that fails keeps it where it was:
//!
//! ```ignore
//! let Some(entry) = stack.last_done().cloned() else { return Ok(None) };
//! apply(&entry.op.inverse())?; // on an error the entry stays undoable
//! stack.mark_undone();
//! ```

use std::collections::VecDeque;

/// How many changes a stack keeps unless the app asks for another bound.
pub const DEFAULT_LIMIT: usize = 100;

/// `T` is the app's entry: the change and what to call it (`"Rename Project"`).
#[derive(Debug, Clone)]
pub struct UndoStack<T> {
    done: VecDeque<T>,
    undone: Vec<T>,
    limit: usize,
}

impl<T> Default for UndoStack<T> {
    fn default() -> Self {
        Self::with_limit(DEFAULT_LIMIT)
    }
}

impl<T> UndoStack<T> {
    /// A stack that keeps at most `limit` changes to undo (at least one).
    pub fn with_limit(limit: usize) -> Self {
        Self {
            done: VecDeque::new(),
            undone: Vec::new(),
            limit: limit.max(1),
        }
    }

    /// A new change: undoable, and nothing is left to redo. Past the limit the oldest change goes.
    pub fn push(&mut self, entry: T) {
        self.undone.clear();
        self.push_done(entry);
    }

    /// The change an undo takes back.
    pub fn last_done(&self) -> Option<&T> {
        self.done.back()
    }

    /// The change a redo applies again.
    pub fn last_undone(&self) -> Option<&T> {
        self.undone.last()
    }

    /// Moves the last change to the redo list, once its revert was applied.
    pub fn mark_undone(&mut self) {
        if let Some(entry) = self.done.pop_back() {
            self.undone.push(entry);
        }
    }

    /// Moves the last undone change back, once it was applied again; what is left to redo stays.
    pub fn mark_redone(&mut self) {
        if let Some(entry) = self.undone.pop() {
            self.push_done(entry);
        }
    }

    /// Forgets every change (a reload from disk, a profile switch).
    pub fn clear(&mut self) {
        self.done.clear();
        self.undone.clear();
    }

    fn push_done(&mut self, entry: T) {
        self.done.push_back(entry);
        if self.done.len() > self.limit {
            self.done.pop_front();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn labels(stack: &UndoStack<String>) -> (Option<&str>, Option<&str>) {
        (
            stack.last_done().map(String::as_str),
            stack.last_undone().map(String::as_str),
        )
    }

    /// Undoes everything and returns the entries, newest first.
    fn drain(stack: &mut UndoStack<String>) -> Vec<String> {
        let mut names = Vec::new();
        while let Some(entry) = stack.last_done().cloned() {
            names.push(entry);
            stack.mark_undone();
        }
        names
    }

    fn stack_of(entries: &[&str]) -> UndoStack<String> {
        let mut stack = UndoStack::default();
        for entry in entries {
            stack.push((*entry).to_string());
        }
        stack
    }

    #[test]
    fn an_empty_stack_has_nothing_to_undo_or_redo() {
        let mut stack = UndoStack::<String>::default();

        stack.mark_undone();
        stack.mark_redone();

        assert_eq!(labels(&stack), (None, None));
    }

    #[test]
    fn undoing_moves_the_last_change_to_the_redo_list_and_redoing_moves_it_back() {
        let mut stack = stack_of(&["first", "second"]);
        assert_eq!(labels(&stack), (Some("second"), None));

        stack.mark_undone();
        assert_eq!(labels(&stack), (Some("first"), Some("second")));
        stack.mark_undone();
        assert_eq!(labels(&stack), (None, Some("first")));

        stack.mark_redone();
        assert_eq!(labels(&stack), (Some("first"), Some("second")));
        stack.mark_redone();
        assert_eq!(labels(&stack), (Some("second"), None));
    }

    #[test]
    fn a_revert_that_fails_leaves_the_entry_undoable() {
        let mut stack = stack_of(&["Rename Project"]);

        let entry = stack.last_done().cloned();
        let reverted: Result<(), &str> = Err("disk full");
        if reverted.is_ok() {
            stack.mark_undone();
        }

        assert_eq!(entry.as_deref(), Some("Rename Project"));
        assert_eq!(labels(&stack), (Some("Rename Project"), None));
    }

    #[test]
    fn a_new_change_clears_the_redo_list() {
        let mut stack = stack_of(&["first", "second"]);
        stack.mark_undone();

        stack.push("third".into());

        assert_eq!(labels(&stack), (Some("third"), None));
        assert_eq!(drain(&mut stack), ["third", "first"]);
    }

    #[test]
    fn redoing_keeps_the_rest_of_the_redo_list() {
        let mut stack = stack_of(&["first", "second", "third"]);
        stack.mark_undone();
        stack.mark_undone();

        stack.mark_redone();

        assert_eq!(labels(&stack), (Some("second"), Some("third")));
    }

    #[test]
    fn the_stack_is_bounded_at_100_and_drops_the_oldest() {
        let mut stack = UndoStack::default();
        for i in 0..101 {
            stack.push(format!("op {i}"));
        }

        let undone = drain(&mut stack);

        assert_eq!(undone.len(), 100);
        assert_eq!(undone.first().map(String::as_str), Some("op 100"));
        assert_eq!(undone.last().map(String::as_str), Some("op 1"));
    }

    #[test]
    fn a_stack_keeps_its_own_limit_and_at_least_one_change() {
        let mut two = UndoStack::with_limit(2);
        let mut none = UndoStack::with_limit(0);
        for entry in ["a", "b", "c"] {
            two.push(entry.to_string());
            none.push(entry.to_string());
        }

        assert_eq!(drain(&mut two), ["c", "b"]);
        assert_eq!(drain(&mut none), ["c"]);
    }

    #[test]
    fn clearing_forgets_both_lists() {
        let mut stack = stack_of(&["first", "second"]);
        stack.mark_undone();

        stack.clear();

        assert_eq!(labels(&stack), (None, None));
    }
}
