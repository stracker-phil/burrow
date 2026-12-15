//! The monthly files: their names and the cleanup of old ones.

use std::path::Path;

use chrono::{Datelike, NaiveDate};

/// How many months back a file is kept, besides the current one.
const KEPT_MONTHS: i32 = 12;

/// `usage-2026-12.jsonl` for any day in December 2026.
pub(super) fn file_name(day: NaiveDate) -> String {
    format!("usage-{:04}-{:02}.jsonl", day.year(), day.month())
}

/// Whether a file of the usage folder is past keeping on `today`; names that aren't a month's file stay.
fn expired(name: &str, today: NaiveDate) -> bool {
    let Some((year, month)) = name
        .strip_prefix("usage-")
        .and_then(|rest| rest.strip_suffix(".jsonl"))
        .and_then(|month| month.split_once('-'))
    else {
        return false;
    };
    let (Ok(year), Ok(month)) = (year.parse::<i32>(), month.parse::<i32>()) else {
        return false;
    };
    let age = (today.year() * 12 + today.month() as i32) - (year * 12 + month);
    age > KEPT_MONTHS
}

/// Deletes the month files older than `KEPT_MONTHS`; a failure only leaves the file.
pub(super) fn prune(dir: &Path, today: NaiveDate) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if expired(&entry.file_name().to_string_lossy(), today)
            && let Err(e) = std::fs::remove_file(entry.path())
        {
            log::warn!("An old usage file wasn't deleted: {:?}", e.kind());
        }
    }
}
