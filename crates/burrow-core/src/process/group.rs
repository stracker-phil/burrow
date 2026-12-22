//! A run's process group: its leader waited for without polling, the whole group stopped, and the
//! registry of live groups `stop_all` stops at quit.
//!
//! A group's id is its leader's pid, so it is signalled only while the leader is unreaped: until then
//! the pid cannot go to another process. A leader stays in the registry until it is reaped.

use std::collections::BTreeMap;
use std::io;
use std::process::{Child, ExitStatus};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::thread;
use std::time::{Duration, Instant};

use crate::lock::MutexExt;

const STOP_GRACE: Duration = Duration::from_secs(2);
/// Nothing reports when the last member of a group ends, so that alone is polled.
const MEMBER_POLL: Duration = Duration::from_millis(10);

/// Unreaped leaders by group id, each with whether `stop_all` asked it to stop.
static LIVE: Mutex<BTreeMap<libc::pid_t, bool>> = Mutex::new(BTreeMap::new());

/// The first process of a run, leading the group of everything it starts.
pub(super) struct Leader {
    child: Child,
    group: libc::pid_t,
    /// Disconnects once the leader exited; it is not reaped by that.
    exit: Receiver<()>,
    exited: bool,
    reaped: bool,
}

impl Leader {
    /// Takes over a child spawned with `process_group(0)`.
    pub(super) fn new(child: Child) -> Self {
        let group = child.id() as libc::pid_t;
        LIVE.lock_unpoisoned().insert(group, false);
        let (exited, exit) = channel::<()>();
        thread::spawn(move || {
            wait_for_exit(group);
            drop(exited);
        });
        Self {
            child,
            group,
            exit,
            exited: false,
            reaped: false,
        }
    }

    pub(super) fn child(&mut self) -> &mut Child {
        &mut self.child
    }

    /// Whether the leader exited by `deadline`; `None` waits as long as it takes.
    pub(super) fn exited_by(&mut self, deadline: Option<Instant>) -> bool {
        if !self.exited {
            let waited = match deadline {
                Some(deadline) => self
                    .exit
                    .recv_timeout(deadline.saturating_duration_since(Instant::now())),
                None => self.exit.recv().map_err(|_| RecvTimeoutError::Disconnected),
            };
            self.exited = matches!(waited, Err(RecvTimeoutError::Disconnected));
        }
        self.exited
    }

    /// `SIGTERM` to the group, `SIGKILL` to whatever is left of it after `STOP_GRACE`; the status the
    /// leader ended with.
    pub(super) fn stop(&mut self) -> Option<ExitStatus> {
        let deadline = Instant::now() + STOP_GRACE;
        self.signal(libc::SIGTERM);
        if !(self.exited_by(Some(deadline)) && self.emptied_by(deadline)) {
            self.signal(libc::SIGKILL);
            self.exited_by(None);
        }
        self.reap().ok()
    }

    /// The leader's status once it exited. A group `stop_all` stopped is emptied first.
    pub(super) fn reap(&mut self) -> io::Result<ExitStatus> {
        let stopping = LIVE.lock_unpoisoned().remove(&self.group) == Some(true);
        if stopping && !self.emptied_by(Instant::now() + STOP_GRACE) {
            self.signal(libc::SIGKILL);
        }
        self.reaped = true;
        self.child.wait()
    }

    /// Whether no member of the group is alive by `deadline`, the exited leader aside.
    fn emptied_by(&self, deadline: Instant) -> bool {
        loop {
            if !has_live_members(self.group) {
                return true;
            }
            if Instant::now() >= deadline {
                return false;
            }
            thread::sleep(MEMBER_POLL);
        }
    }

    fn signal(&self, signal: libc::c_int) {
        if !self.reaped {
            signal_group(self.group, signal);
        }
    }
}

impl Drop for Leader {
    fn drop(&mut self) {
        if !self.reaped {
            self.stop();
        }
    }
}

/// Stops every program a `Run` started that is still running, with what each started: `SIGTERM`, then
/// `SIGKILL` to what is left after 2 s. For the app's quit, beside `UsageLog::close`; it blocks until the
/// groups are gone or the grace is over. Each `run` then returns an unsuccessful `Output`.
pub fn stop_all() {
    let deadline = Instant::now() + STOP_GRACE;
    for (&group, stopping) in LIVE.lock_unpoisoned().iter_mut() {
        *stopping = true;
        signal_group(group, libc::SIGTERM);
    }
    loop {
        let live = LIVE.lock_unpoisoned();
        if !live.keys().any(|&group| has_live_members(group)) {
            return;
        }
        if Instant::now() >= deadline {
            for &group in live.keys() {
                signal_group(group, libc::SIGKILL);
            }
            return;
        }
        drop(live);
        thread::sleep(MEMBER_POLL);
    }
}

/// Waits until `pid` exited without reaping it (`WNOWAIT`), so its group id stays its own.
fn wait_for_exit(pid: libc::pid_t) {
    loop {
        // SAFETY: waitid only writes the zeroed `info` it is given.
        let done = unsafe {
            let mut info: libc::siginfo_t = std::mem::zeroed();
            libc::waitid(
                libc::P_PID,
                pid as libc::id_t,
                &mut info,
                libc::WEXITED | libc::WNOWAIT,
            )
        };
        if done == 0 || io::Error::last_os_error().kind() != io::ErrorKind::Interrupted {
            return;
        }
    }
}

/// macOS answers signal 0 to a group whose only member is an exited, unreaped leader with `EPERM`.
fn has_live_members(group: libc::pid_t) -> bool {
    // SAFETY: signal 0 only checks whether the group has a member it may signal.
    unsafe { libc::killpg(group, 0) == 0 }
}

fn signal_group(group: libc::pid_t, signal: libc::c_int) {
    // SAFETY: killpg only sends a signal; callers pass the group of an unreaped leader.
    unsafe {
        libc::killpg(group, signal);
    }
}
