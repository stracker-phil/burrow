//! How many events a minute the log keeps.

use std::sync::Mutex;

use crate::lock::MutexExt;

/// The most events one minute keeps; far above what a person does, low enough that a recorder stuck in a
/// loop costs a few kilobytes a minute.
pub const MAX_EVENTS_PER_MINUTE: usize = 300;

/// The events counted in the current minute.
#[derive(Default)]
pub(super) struct Budget {
    used: Mutex<(i64, usize)>,
}

impl Budget {
    /// Whether one more event of `minute` (minutes since the epoch) is kept.
    pub(super) fn take(&self, minute: i64) -> bool {
        let mut used = self.used.lock_unpoisoned();
        if used.0 != minute {
            *used = (minute, 0);
        }
        let kept = used.1 < MAX_EVENTS_PER_MINUTE;
        if used.1 == MAX_EVENTS_PER_MINUTE {
            log::warn!("The usage log drops events for the rest of this minute");
        }
        // Counts one past the budget at most, so the warning is logged once a minute.
        used.1 = (used.1 + 1).min(MAX_EVENTS_PER_MINUTE + 1);
        kept
    }
}
