//! The global logger: it keeps what is logged before the log plugin's setup (a warning from `run` before
//! `tauri::Builder`) and hands it, and everything after, to the plugin's logger once that exists.

use std::sync::{Mutex, OnceLock};

use burrow_core::lock::MutexExt;
use log::{Level, Log, Metadata, Record};

/// How many early records are kept; a launch that logs more before the builder runs is broken anyway.
const KEPT: usize = 500;

static SINK: OnceLock<Box<dyn Log>> = OnceLock::new();
static EARLY: Mutex<Early> = Mutex::new(Early {
    records: Vec::new(),
    dropped: 0,
});

struct Early {
    records: Vec<Kept>,
    dropped: usize,
}

struct Kept {
    level: Level,
    target: String,
    message: String,
    module_path: Option<String>,
    file: Option<String>,
    line: Option<u32>,
}

impl Kept {
    fn of(record: &Record) -> Self {
        Self {
            level: record.level(),
            target: record.target().to_string(),
            message: record.args().to_string(),
            module_path: record.module_path().map(str::to_string),
            file: record.file().map(str::to_string),
            line: record.line(),
        }
    }

    fn replay(&self, sink: &dyn Log) {
        sink.log(
            &Record::builder()
                .level(self.level)
                .target(&self.target)
                .args(format_args!("{}", self.message))
                .module_path(self.module_path.as_deref())
                .file(self.file.as_deref())
                .line(self.line)
                .build(),
        );
    }
}

struct Relay;

static RELAY: Relay = Relay;

impl Log for Relay {
    fn enabled(&self, metadata: &Metadata) -> bool {
        SINK.get().is_none_or(|sink| sink.enabled(metadata))
    }

    fn log(&self, record: &Record) {
        if let Some(sink) = SINK.get() {
            return sink.log(record);
        }
        let mut early = EARLY.lock_unpoisoned();
        // Checked again under the lock: `attach` replays under it, so a record is never left behind.
        if let Some(sink) = SINK.get() {
            drop(early);
            return sink.log(record);
        }
        if early.records.len() < KEPT {
            early.records.push(Kept::of(record));
        } else {
            early.dropped += 1;
        }
    }

    fn flush(&self) {
        if let Some(sink) = SINK.get() {
            sink.flush();
        }
    }
}

/// Makes the relay the global logger; false when another logger was set first.
pub(super) fn install() -> bool {
    log::set_logger(&RELAY).is_ok() || installed()
}

fn installed() -> bool {
    std::ptr::addr_eq(log::logger(), &RELAY)
}

/// Gives every record from now on to `sink`, after the ones kept so far; false when a sink is set already.
pub(super) fn attach(sink: Box<dyn Log>) -> bool {
    let mut early = EARLY.lock_unpoisoned();
    if SINK.set(sink).is_err() {
        return false;
    }
    let sink = SINK.get().expect("set above");
    for record in early.records.drain(..) {
        record.replay(sink.as_ref());
    }
    if early.dropped > 0 {
        log::warn!(
            "{} records logged before the log file opened were dropped",
            early.dropped
        );
    }
    true
}
