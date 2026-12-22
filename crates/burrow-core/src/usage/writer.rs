//! A thread that appends the queued lines to their month's file, so recording never waits on the disk.

use std::fs::OpenOptions;
use std::io::Write;
use std::os::unix::fs::{FileExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::thread::JoinHandle;

use chrono::{Datelike, NaiveDate};

use super::files::{file_name, prune};
use crate::fs::create_private_dir;
use crate::lock::MutexExt;

/// A line and the day it was recorded on, which picks its file.
type Queued = (NaiveDate, String);

pub(super) struct Writer {
    /// `None` once closed, or when the thread didn't start.
    worker: Mutex<Option<Worker>>,
}

struct Worker {
    queue: Sender<Queued>,
    thread: JoinHandle<()>,
}

impl Writer {
    pub(super) fn start(dir: PathBuf, last_pruned: NaiveDate) -> Self {
        let (queue, receive) = channel();
        let thread = std::thread::Builder::new()
            .name("usage-log".into())
            .spawn(move || write_until_closed(&dir, &receive, last_pruned));
        let worker = match thread {
            Ok(thread) => Some(Worker { queue, thread }),
            Err(e) => {
                log::warn!("The usage log doesn't record: {:?}", e.kind());
                None
            }
        };
        Self {
            worker: Mutex::new(worker),
        }
    }

    /// After `close`, or once the thread ended, the line is dropped like a failed write.
    pub(super) fn send(&self, day: NaiveDate, line: String) {
        if let Some(worker) = &*self.worker.lock_unpoisoned() {
            let _ = worker.queue.send((day, line));
        }
    }

    /// Ends the thread once it wrote what is queued; dropping the writer does the same.
    pub(super) fn close(&self) {
        let worker = self.worker.lock_unpoisoned().take();
        if let Some(Worker { queue, thread }) = worker {
            drop(queue);
            let _ = thread.join();
        }
    }
}

impl Drop for Writer {
    fn drop(&mut self) {
        self.close();
    }
}

/// Each wake-up writes everything queued by then, one append per month; a failed write drops those
/// lines. A new month prunes the folder, so a log that stays open keeps no more than one that restarts.
fn write_until_closed(dir: &Path, receive: &Receiver<Queued>, last_pruned: NaiveDate) {
    let mut pruned_month = month_of(last_pruned);
    while let Ok(first) = receive.recv() {
        let queued = std::iter::once(first).chain(receive.try_iter());
        for (day, batch) in by_month(queued) {
            prune_on_new_month(dir, day, &mut pruned_month);
            if let Err(e) = append(dir, day, &batch) {
                log::debug!("Usage lines were dropped: {:?}", e.kind());
            }
        }
    }
}

fn prune_on_new_month(dir: &Path, day: NaiveDate, pruned_month: &mut (i32, u32)) {
    if month_of(day) > *pruned_month {
        prune(dir, day);
        *pruned_month = month_of(day);
    }
}

fn month_of(day: NaiveDate) -> (i32, u32) {
    (day.year(), day.month())
}

/// Consecutive lines of one month joined into one text, keyed by the first line's day.
fn by_month(queued: impl Iterator<Item = Queued>) -> Vec<(NaiveDate, String)> {
    let mut batches: Vec<(NaiveDate, String)> = Vec::new();
    for (day, line) in queued {
        match batches.last_mut() {
            Some((first, text)) if month_of(*first) == month_of(day) => {
                text.push_str(&line);
                text.push('\n');
            }
            _ => batches.push((day, line + "\n")),
        }
    }
    batches
}

/// `O_NOFOLLOW`: a link planted under the month's name is refused, never written through. A line a crash
/// left without its line break is ended first, so it does not swallow the next one.
fn append(dir: &Path, day: NaiveDate, text: &str) -> std::io::Result<()> {
    create_private_dir(dir)?;
    let mut file = OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW)
        .open(dir.join(file_name(day)))?;
    let len = file.metadata()?.len();
    let mut last = *b"\n";
    if len > 0 {
        file.read_exact_at(&mut last, len - 1)?;
    }
    if last[0] != b'\n' {
        file.write_all(b"\n")?;
    }
    file.write_all(text.as_bytes())
}
