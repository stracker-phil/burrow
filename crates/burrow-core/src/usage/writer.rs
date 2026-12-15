//! A thread that appends the queued lines to the month's file, so recording never waits on the disk.

use std::fs::OpenOptions;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, Sender, channel};
use std::thread::JoinHandle;

use super::files::file_name;
use crate::fs::create_private_dir;
use crate::lock::MutexExt;

pub(super) struct Writer {
    /// `None` once closed, or when the thread didn't start.
    worker: Mutex<Option<Worker>>,
}

struct Worker {
    queue: Sender<String>,
    thread: JoinHandle<()>,
}

impl Writer {
    pub(super) fn start(dir: PathBuf) -> Self {
        let (queue, receive) = channel();
        let thread = std::thread::Builder::new()
            .name("usage-log".into())
            .spawn(move || write_until_closed(&dir, &receive));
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
    pub(super) fn send(&self, line: String) {
        if let Some(worker) = &*self.worker.lock_unpoisoned() {
            let _ = worker.queue.send(line);
        }
    }

    /// Ends the thread once it wrote what is queued.
    pub(super) fn close(&self) {
        let worker = self.worker.lock_unpoisoned().take();
        if let Some(Worker { queue, thread }) = worker {
            drop(queue);
            let _ = thread.join();
        }
    }
}

/// Each wake-up writes everything queued by then in one append; a failed write drops those lines.
fn write_until_closed(dir: &Path, receive: &Receiver<String>) {
    while let Ok(first) = receive.recv() {
        let mut batch = first + "\n";
        for line in receive.try_iter() {
            batch.push_str(&line);
            batch.push('\n');
        }
        if let Err(e) = append(dir, &batch) {
            log::debug!("Usage lines were dropped: {:?}", e.kind());
        }
    }
}

/// `O_NOFOLLOW`: a link planted under the month's name is refused, never written through.
fn append(dir: &Path, text: &str) -> std::io::Result<()> {
    create_private_dir(dir)?;
    OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW)
        .open(dir.join(file_name(chrono::Local::now().date_naive())))?
        .write_all(text.as_bytes())
}
