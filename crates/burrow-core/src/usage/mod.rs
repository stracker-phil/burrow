//! The usage log (catalog `usage-log`): one JSON line per thing the owner did, in
//! `<dir>/usage-YYYY-MM.jsonl`, appended off the calling thread. Lines carry ids and kinds only: every
//! text field is cut to id characters on the way in.

mod event;
mod files;
mod writer;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

pub use event::{LaunchHow, OverlayAction, UsageEvent, UsageSource, Via, WindowAction, usage_id};
use writer::Writer;

/// An app's usage log; recording does nothing while it is switched off.
pub struct UsageLog {
    dir: PathBuf,
    source: UsageSource,
    enabled: AtomicBool,
    writer: Writer,
}

impl UsageLog {
    /// Starts the writer on `dir` and deletes the month files older than 12 months.
    pub fn start(dir: PathBuf, source: UsageSource, enabled: bool) -> Self {
        files::prune(&dir, chrono::Local::now().date_naive());
        Self {
            writer: Writer::start(dir.clone()),
            dir,
            source,
            enabled: AtomicBool::new(enabled),
        }
    }

    /// The folder of the month files; it may not exist before the first line.
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn set_enabled(&self, on: bool) {
        self.enabled.store(on, Ordering::Relaxed);
    }

    pub fn record(&self, event: UsageEvent) {
        if self.enabled.load(Ordering::Relaxed)
            && let Some(line) = event::line(self.source, &event.cleaned(), chrono::Local::now())
        {
            self.writer.send(line);
        }
    }

    /// What the page reports; launch, quit and window events are the Rust side's and are dropped.
    pub fn record_from_page(&self, event: UsageEvent) {
        if !event.rust_only() {
            self.record(event);
        }
    }

    /// Writes the queued events and ends the writer; called at quit. Later events are dropped.
    pub fn close(&self) {
        self.writer.close();
    }
}

#[cfg(feature = "ts")]
ts_from_burrow_ui!(
    UsageEvent => "UsageEvent",
    LaunchHow => "UsageLaunchHow",
    WindowAction => "UsageWindowAction",
    Via => "UsageVia",
    OverlayAction => "UsageOverlayAction",
);

#[cfg(test)]
mod tests;
