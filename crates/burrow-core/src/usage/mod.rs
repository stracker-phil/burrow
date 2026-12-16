//! The usage log (catalog `usage-log`): one JSON line per thing the owner did, in
//! `<dir>/usage-YYYY-MM.jsonl`, appended off the calling thread. Lines carry ids and kinds only: every
//! text field is cut to id characters on the way in.

mod event;
mod files;
mod writer;

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicBool, Ordering};

pub use event::{LaunchHow, OverlayAction, UsageEvent, UsageSource, Via, WindowAction, usage_id};
use writer::Writer;

/// An app's usage log; recording does nothing while it is switched off.
pub struct UsageLog {
    dir: PathBuf,
    source: UsageSource,
    enabled: AtomicBool,
    command_names: OnceLock<CommandNames>,
    writer: Writer,
}

type CommandNames = Box<dyn Fn(&str) -> Option<String> + Send + Sync>;

impl UsageLog {
    /// Starts the writer on `dir` and deletes the month files older than 12 months, now and whenever a
    /// new month begins.
    pub fn start(dir: PathBuf, source: UsageSource, enabled: bool) -> Self {
        let today = chrono::Local::now().date_naive();
        files::prune(&dir, today);
        Self {
            writer: Writer::start(dir.clone(), today),
            dir,
            source,
            enabled: AtomicBool::new(enabled),
            command_names: OnceLock::new(),
        }
    }

    /// The folder of the month files; it may not exist before the first line.
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn set_enabled(&self, on: bool) {
        self.enabled.store(on, Ordering::Relaxed);
    }

    /// Names every recorded command through `name` from now on: the id it is registered under
    /// (`CommandBus::registered_id`), or `None` for an id that isn't recorded. Without it a command keeps
    /// `usage_id`'s cut. Once per log; a second call is ignored.
    pub fn name_commands_by(&self, name: impl Fn(&str) -> Option<String> + Send + Sync + 'static) {
        let _ = self.command_names.set(Box::new(name));
    }

    pub fn record(&self, event: UsageEvent) {
        if !self.enabled.load(Ordering::Relaxed) {
            return;
        }
        let at = chrono::Local::now();
        if let Some(event) = self.named(event)
            && let Some(line) = event::line(self.source, &event.cleaned(), at)
        {
            self.writer.send(at.date_naive(), line);
        }
    }

    /// A command under the name `name_commands_by` gives it; `None` when that refuses it.
    fn named(&self, event: UsageEvent) -> Option<UsageEvent> {
        match (event, self.command_names.get()) {
            (UsageEvent::Command { id, via }, Some(name)) => {
                name(&id).map(|named| UsageEvent::Command { id: named, via })
            }
            (other, _) => Some(other),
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
