//! Runs other programs with a time limit, capped output and the usual tool folders on the `PATH`. Each run
//! gets its own process group, so a timeout stops what the program started too: `SIGTERM`, then `SIGKILL`
//! after a grace. `Run::start` keeps a program running and hands over its stdout (`running`).

mod running;
mod tools;

pub use running::Running;
pub use tools::{find_tool, is_executable, path_with_tools, user_tool_folders};

use std::collections::{BTreeMap, BTreeSet};
use std::ffi::{OsStr, OsString};
use std::fmt;
use std::io::{self, Read, Write};
use std::path::PathBuf;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::lock::MutexExt;

const DEFAULT_MAX_OUTPUT: usize = 4 * 1024 * 1024;
const POLL: Duration = Duration::from_millis(20);
const STOP_GRACE: Duration = Duration::from_secs(2);
/// How long the output of an ended program is still read: a background process it left running may hold
/// the pipe open for as long as it lives.
const OUTPUT_GRACE: Duration = Duration::from_millis(500);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Output {
    pub success: bool,
    /// `None` when a signal ended it.
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    /// Both pipes in the order they arrived (the order of two writes close together is the reader's).
    pub combined: String,
}

#[derive(Debug)]
pub enum RunError {
    Spawn {
        program: String,
        source: io::Error,
    },
    Wait {
        program: String,
        source: io::Error,
    },
    /// `output` is what the program printed until it was stopped.
    TimedOut {
        program: String,
        timeout: Duration,
        output: Box<Output>,
    },
}

impl fmt::Display for RunError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Spawn { program, source } => write!(f, "Couldn't start {program}: {source}"),
            Self::Wait { program, source } => write!(f, "Couldn't wait for {program}: {source}"),
            Self::TimedOut {
                program, timeout, ..
            } => write!(
                f,
                "{program} didn't finish within {} ms",
                timeout.as_millis()
            ),
        }
    }
}

impl std::error::Error for RunError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Spawn { source, .. } | Self::Wait { source, .. } => Some(source),
            _ => None,
        }
    }
}

/// One program to run: `Run::program(…)` without a shell, `Run::login_shell(…)` through `zsh -l -c`.
#[derive(Debug, Clone)]
pub struct Run {
    program: PathBuf,
    args: Vec<OsString>,
    cwd: Option<PathBuf>,
    env: BTreeMap<OsString, OsString>,
    env_removed: BTreeSet<OsString>,
    env_cleared: bool,
    timeout: Duration,
    max_output: usize,
    stdin: Option<Vec<u8>>,
}

impl Run {
    /// Runs `program` directly with a 10 second limit.
    pub fn program(program: impl Into<PathBuf>) -> Self {
        Self {
            program: program.into(),
            args: Vec::new(),
            cwd: None,
            env: BTreeMap::new(),
            env_removed: BTreeSet::new(),
            env_cleared: false,
            timeout: Duration::from_secs(10),
            max_output: DEFAULT_MAX_OUTPUT,
            stdin: None,
        }
    }

    /// Runs `command` in a login zsh, so the user's own `PATH` and shell setup apply.
    pub fn login_shell(command: &str) -> Self {
        Self::program("/bin/zsh").args(["-l", "-c", command])
    }

    pub fn args<I, S>(mut self, args: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        self.args
            .extend(args.into_iter().map(|arg| arg.as_ref().to_os_string()));
        self
    }

    pub fn cwd(mut self, dir: impl Into<PathBuf>) -> Self {
        self.cwd = Some(dir.into());
        self
    }

    /// Sets a variable; names and values need not be UTF-8.
    pub fn env(mut self, key: impl AsRef<OsStr>, value: impl AsRef<OsStr>) -> Self {
        let key = key.as_ref().to_os_string();
        self.env_removed.remove(&key);
        self.env.insert(key, value.as_ref().to_os_string());
        self
    }

    /// Leaves `key` out of the environment the program inherits, and drops an earlier `.env` of it.
    pub fn env_remove(mut self, key: impl AsRef<OsStr>) -> Self {
        let key = key.as_ref().to_os_string();
        self.env.remove(&key);
        self.env_removed.insert(key);
        self
    }

    /// Starts the program without the inherited environment: it sees only the `PATH` with the tool
    /// folders and what `.env` sets.
    pub fn env_clear(mut self) -> Self {
        self.env_cleared = true;
        self
    }

    pub fn timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    /// Keeps at most `bytes` of stdout and of stderr each; the rest is read and dropped.
    pub fn max_output(mut self, bytes: usize) -> Self {
        self.max_output = bytes;
        self
    }

    /// Writes `bytes` to the program's stdin, then closes it; without it, stdin is closed from the start.
    pub fn stdin(mut self, bytes: impl Into<Vec<u8>>) -> Self {
        self.stdin = Some(bytes.into());
        self
    }

    /// Runs it to its end, or stops it with its process group once the timeout passes.
    pub fn run(&self) -> Result<Output, RunError> {
        let name = self.name();
        let mut child = self.spawn_named(&name)?;
        let reading = Reading::start(&mut child, self.max_output);
        let status = match exit_by(&mut child, Instant::now() + self.timeout) {
            Ok(Some(status)) => status,
            Ok(None) => {
                let status = stop_group(&mut child);
                return Err(RunError::TimedOut {
                    program: name,
                    timeout: self.timeout,
                    output: Box::new(reading.finish(status)),
                });
            }
            Err(source) => {
                stop_group(&mut child);
                return Err(RunError::Wait {
                    program: name,
                    source,
                });
            }
        };
        Ok(reading.finish(Some(status)))
    }

    fn name(&self) -> String {
        self.program.display().to_string()
    }

    fn spawn_named(&self, name: &str) -> Result<Child, RunError> {
        let mut child = self.spawn().map_err(|source| RunError::Spawn {
            program: name.to_owned(),
            source,
        })?;
        if let (Some(bytes), Some(mut pipe)) = (self.stdin.clone(), child.stdin.take()) {
            // A thread writes it, so a program that never reads can't hold up the timeout.
            thread::spawn(move || {
                let _ = pipe.write_all(&bytes);
            });
        }
        Ok(child)
    }

    fn spawn(&self) -> io::Result<Child> {
        use std::os::unix::process::CommandExt;
        let mut command = Command::new(&self.program);
        if self.env_cleared {
            command.env_clear();
        }
        command.env("PATH", path_with_tools()).envs(&self.env);
        for key in &self.env_removed {
            command.env_remove(key);
        }
        command
            .args(&self.args)
            .stdin(if self.stdin.is_some() {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .process_group(0);
        if let Some(cwd) = &self.cwd {
            command.current_dir(cwd);
        }
        command.spawn()
    }
}

/// What a pipe printed so far, as bytes: a character can arrive in two reads, so the text is made at the end.
struct Printed {
    bytes: Bytes,
    reader: thread::JoinHandle<()>,
}

type Bytes = Arc<Mutex<Vec<u8>>>;

/// The readers of a program's stdout and stderr, each also writing to the combined text.
struct Reading {
    stdout: Printed,
    stderr: Printed,
    combined: Bytes,
}

impl Reading {
    fn start(child: &mut Child, max: usize) -> Self {
        let combined = Bytes::default();
        Self {
            stdout: read_capped(child.stdout.take(), max, combined.clone()),
            stderr: read_capped(child.stderr.take(), max, combined.clone()),
            combined,
        }
    }

    fn finish(self, status: Option<ExitStatus>) -> Output {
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
fn read_capped(pipe: Option<impl Read + Send + 'static>, max: usize, combined: Bytes) -> Printed {
    let bytes = Bytes::default();
    let target = bytes.clone();
    let reader = thread::spawn(move || {
        let Some(mut pipe) = pipe else { return };
        let mut buffer = [0u8; 8192];
        while let Ok(n) = pipe.read(&mut buffer) {
            if n == 0 {
                break;
            }
            let mut kept = target.lock_unpoisoned();
            let room = max.saturating_sub(kept.len()).min(n);
            kept.extend_from_slice(&buffer[..room]);
            combined
                .lock_unpoisoned()
                .extend_from_slice(&buffer[..room]);
        }
    });
    Printed { bytes, reader }
}

/// The text printed so far, after waiting at most `OUTPUT_GRACE` for the pipe to close.
fn finish_reading(printed: Printed) -> String {
    let deadline = Instant::now() + OUTPUT_GRACE;
    while !printed.reader.is_finished() && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(5));
    }
    text_of(&printed.bytes)
}

fn text_of(bytes: &Bytes) -> String {
    let bytes = std::mem::take(&mut *bytes.lock_unpoisoned());
    // A character may be cut at the cap, and not every tool prints UTF-8.
    String::from_utf8_lossy(&bytes).into_owned()
}

fn exit_by(child: &mut Child, deadline: Instant) -> io::Result<Option<ExitStatus>> {
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(Some(status));
        }
        if Instant::now() >= deadline {
            return Ok(None);
        }
        thread::sleep(POLL);
    }
}

fn signal_group(child: &Child, signal: libc::c_int) {
    // SAFETY: killpg only sends a signal; the group id is the child's own pid (`process_group(0)`).
    unsafe {
        libc::killpg(child.id() as libc::pid_t, signal);
    }
}

/// `SIGTERM` to the group, `SIGKILL` after `STOP_GRACE`; the status it ended with.
fn stop_group(child: &mut Child) -> Option<ExitStatus> {
    signal_group(child, libc::SIGTERM);
    if let Ok(Some(status)) = exit_by(child, Instant::now() + STOP_GRACE) {
        return Some(status);
    }
    signal_group(child, libc::SIGKILL);
    child.wait().ok()
}

#[cfg(test)]
mod tests;
