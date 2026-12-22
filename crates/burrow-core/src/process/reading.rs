//! The readers of a program's pipes: output capped, read past the cap, and ended with the run.

use std::fs::File;
use std::io::Read;
use std::os::fd::{AsRawFd, OwnedFd};
use std::os::unix::net::UnixStream;
use std::process::{Child, ExitStatus};
use std::sync::mpsc::{Receiver, channel};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use super::Output;
use crate::lock::MutexExt;

/// How long the output of an ended program is still read: a background process it left running may hold
/// the pipe open for as long as it lives.
const OUTPUT_GRACE: Duration = Duration::from_millis(500);

pub(super) type Bytes = Arc<Mutex<Vec<u8>>>;

/// What a pipe printed so far, as bytes: a character can arrive in two reads, so the text is made at the end.
/// Dropping it ends its reader and closes the pipe.
pub(super) struct Printed {
    bytes: Bytes,
    /// Disconnects once the reader ended.
    ended: Receiver<()>,
    /// Dropping it wakes the reader to end.
    _stop: Option<UnixStream>,
}

/// The readers of a program's stdout and stderr, each also writing to the combined text.
pub(super) struct Reading {
    stdout: Printed,
    stderr: Printed,
    combined: Bytes,
}

impl Reading {
    pub(super) fn start(child: &mut Child, max: usize) -> Self {
        let combined = Bytes::default();
        Self {
            stdout: read_capped(child.stdout.take(), max, combined.clone()),
            stderr: read_capped(child.stderr.take(), max, combined.clone()),
            combined,
        }
    }

    pub(super) fn finish(self, status: Option<ExitStatus>) -> Output {
        let stdout = finish_reading(self.stdout);
        let stderr = finish_reading(self.stderr);
        Output {
            success: status.is_some_and(|status| status.success()),
            code: status.and_then(|status| status.code()),
            stdout,
            stderr,
            combined: text_of(&self.combined),
        }
    }
}

/// Keeps up to `max` bytes, in its own buffer and in `combined` (which holds up to twice that), and reads
/// on past that, so a chatty program never blocks on a full pipe.
pub(super) fn read_capped(
    pipe: Option<impl Into<OwnedFd>>,
    max: usize,
    combined: Bytes,
) -> Printed {
    let bytes = Bytes::default();
    let target = bytes.clone();
    let (ended_tx, ended) = channel::<()>();
    // Without a stop pair the reader still ends when the pipe closes.
    let (stop, stopped) =
        UnixStream::pair().map_or((None, None), |(stop, stopped)| (Some(stop), Some(stopped)));
    if let Some(pipe) = pipe.map(|pipe| File::from(pipe.into())) {
        thread::spawn(move || {
            read_until(pipe, stopped.as_ref(), max, &target, &combined);
            drop(ended_tx);
        });
    }
    Printed {
        bytes,
        ended,
        _stop: stop,
    }
}

/// Reads until the pipe closes or `stop`'s other end is dropped.
fn read_until(
    mut pipe: File,
    stop: Option<&UnixStream>,
    max: usize,
    target: &Bytes,
    combined: &Bytes,
) {
    let mut buffer = [0u8; 8192];
    while readable(&pipe, stop) {
        let Ok(n) = pipe.read(&mut buffer) else {
            return;
        };
        if n == 0 {
            return;
        }
        let mut kept = target.lock_unpoisoned();
        let room = max.saturating_sub(kept.len()).min(n);
        kept.extend_from_slice(&buffer[..room]);
        combined
            .lock_unpoisoned()
            .extend_from_slice(&buffer[..room]);
    }
}

/// Waits until the pipe has bytes or has closed; false once `stop` fires first.
fn readable(pipe: &File, stop: Option<&UnixStream>) -> bool {
    let Some(stop) = stop else { return true };
    let mut fds = [
        libc::pollfd {
            fd: pipe.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        },
        libc::pollfd {
            fd: stop.as_raw_fd(),
            events: libc::POLLIN,
            revents: 0,
        },
    ];
    loop {
        // SAFETY: `fds` is a valid array of two pollfd for the length passed.
        let ready = unsafe { libc::poll(fds.as_mut_ptr(), 2, -1) };
        if ready > 0 {
            return fds[1].revents == 0;
        }
        if std::io::Error::last_os_error().kind() != std::io::ErrorKind::Interrupted {
            return true;
        }
    }
}

/// The text printed so far, after waiting at most `OUTPUT_GRACE` for the pipe to close; the reader ends
/// with it, so a process left holding the pipe keeps no thread or buffer of this run.
pub(super) fn finish_reading(printed: Printed) -> String {
    let _ = printed.ended.recv_timeout(OUTPUT_GRACE);
    text_of(&printed.bytes)
}

fn text_of(bytes: &Bytes) -> String {
    let bytes = std::mem::take(&mut *bytes.lock_unpoisoned());
    // A character may be cut at the cap, and not every tool prints UTF-8.
    String::from_utf8_lossy(&bytes).into_owned()
}
