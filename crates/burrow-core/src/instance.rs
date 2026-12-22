//! A new process and the running app: handing a launch over or taking the instance lock, so one process
//! at a time owns the app's data.

use std::fmt;
use std::fs::File;
use std::io;
use std::path::Path;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::ipc::{self, Attempt};

const LOCK_POLL: Duration = Duration::from_millis(200);

/// Proof that this process is the app's one instance; the lock is released when it is dropped, so the
/// app keeps it for its lifetime.
#[derive(Debug)]
pub struct InstanceLock(#[allow(dead_code)] File);

/// How a launch ended.
#[derive(Debug)]
pub enum Launch {
    /// A running instance took the message; this process has nothing left to do.
    Forwarded,
    /// No instance runs; this process is the app and keeps the lock.
    Owner(InstanceLock),
}

/// Why a launch can neither hand its message over nor become the app.
#[derive(Debug)]
pub enum LaunchError {
    /// A running instance listens but did not accept the message.
    Rejected,
    /// A running instance listens but could not be asked (it may hang).
    Unreachable(io::Error),
    /// The lock file could not be opened or locked; starting anyway would put a second owner beside
    /// a running app.
    Lock(io::Error),
    /// Another process holds the lock but never listened, or kept closing the connection unanswered,
    /// within the startup wait.
    NoAnswer,
}

impl fmt::Display for LaunchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Rejected => write!(f, "the running instance did not accept the request"),
            Self::Unreachable(e) => write!(f, "could not reach the running instance: {e}"),
            Self::Lock(e) => write!(f, "cannot lock the instance: {e}"),
            Self::NoAnswer => write!(f, "another instance is starting but does not answer"),
        }
    }
}

impl std::error::Error for LaunchError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Unreachable(e) | Self::Lock(e) => Some(e),
            Self::Rejected | Self::NoAnswer => None,
        }
    }
}

/// How long a launch waits for the other process.
#[derive(Debug, Clone, Copy)]
pub struct Timeouts {
    /// For a listening instance to acknowledge the message.
    pub reply: Duration,
    /// For a lock holder that does not listen yet (starting) or is on its way out (quitting).
    pub startup: Duration,
}

/// Takes the instance lock on `<config_dir>/<lock_name>`; `None` when another process holds it. The folder
/// must exist: a missing one is an `Err` (`NotFound`), never a launch without the lock.
pub fn lock(config_dir: &Path, lock_name: &str) -> io::Result<Option<InstanceLock>> {
    let file = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(config_dir.join(lock_name))?;
    match file.try_lock() {
        Ok(()) => Ok(Some(InstanceLock(file))),
        Err(std::fs::TryLockError::WouldBlock) => Ok(None),
        Err(std::fs::TryLockError::Error(e)) => Err(e),
    }
}

/// Hands `message` to a running instance, or makes this process the instance. While another process
/// holds the lock without listening, or closes the connection unanswered (it is quitting), both are tried
/// again until `timeouts.startup` is over. A lock
/// that fails with an error ends the launch; it never goes on unlocked.
pub fn forward_or_lock<M: Serialize>(
    config_dir: &Path,
    lock_name: &str,
    socket: &Path,
    message: &M,
    timeouts: Timeouts,
) -> Result<Launch, LaunchError> {
    let give_up = Instant::now() + timeouts.startup;
    loop {
        if forwarded(socket, message, timeouts.reply)? {
            return Ok(Launch::Forwarded);
        }
        if let Some(lock) = lock(config_dir, lock_name).map_err(LaunchError::Lock)? {
            return Ok(Launch::Owner(lock));
        }
        let left = give_up.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(LaunchError::NoAnswer);
        }
        std::thread::sleep(left.min(LOCK_POLL));
    }
}

/// False when nothing listens or the instance closed the connection unanswered.
fn forwarded<M: Serialize>(
    socket: &Path,
    message: &M,
    timeout: Duration,
) -> Result<bool, LaunchError> {
    match ipc::attempt_forward(socket, message, timeout) {
        Ok(Attempt::Delivered) => Ok(true),
        Ok(Attempt::NoInstance | Attempt::Closed) => Ok(false),
        Ok(Attempt::Rejected) => Err(LaunchError::Rejected),
        Err(e) => Err(LaunchError::Unreachable(e)),
    }
}
