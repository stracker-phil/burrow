//! What a store knows of its file, to tell its own writes from someone else's.

use std::path::Path;
use std::time::SystemTime;

use serde_json::{Map, Value};

/// What the store knows of its file.
#[derive(Default)]
pub(super) struct Disk {
    /// What a save of the value in memory wrote or would write as the file stands; an update that
    /// serializes to the same bytes writes nothing.
    pub written: Option<Vec<u8>>,
    /// The file as the store last read or wrote it: a different one was changed by someone else.
    pub seen: Option<Stamp>,
    /// Top-level keys of the file the value does not know, kept for the build that wrote them.
    pub unknown: Map<String, Value>,
    /// A newer build wrote the file: it is never saved over.
    pub newer: bool,
    /// A coalescing store holds a change not yet written.
    pub pending: bool,
    /// A coalescing store's write is on its way.
    pub scheduled: bool,
}

/// Length, change time and inode: a save by anyone replaces or rewrites the file and changes one of them.
pub(super) type Stamp = (u64, SystemTime, u64);

pub(super) fn stamp(path: &Path) -> Option<Stamp> {
    use std::os::unix::fs::MetadataExt;
    let meta = std::fs::metadata(path)
        .ok()
        .filter(std::fs::Metadata::is_file)?;
    Some((meta.len(), meta.modified().ok()?, meta.ino()))
}
