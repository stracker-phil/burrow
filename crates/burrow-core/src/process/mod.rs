//! Runs other programs with a time limit, capped output and the usual tool folders on the `PATH`. Each run
//! gets its own process group, so a timeout stops what the program started too: `SIGTERM`, then `SIGKILL`
//! after a grace. `Run::start` keeps a program running and hands over its stdout (`running`); `stop_all`
//! stops every run still going at the app's quit.

mod group;
mod reading;
mod running;
mod tools;

pub use group::stop_all;
pub use running::Running;
pub use tools::{find_tool, is_executable, path_with_tools, user_tool_folders};

use std::collections::{BTreeMap, BTreeSet};
use std::ffi::{OsStr, OsString};
use std::fmt;
use std::io::{self, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

use group::Leader;
use reading::Reading;

const DEFAULT_MAX_OUTPUT: usize = 4 * 1024 * 1024;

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

    /// Runs `command` in a login zsh, so the `PATH` of the user's `.zprofile` applies; `.zshrc`, where
    /// version managers often set theirs, is not read.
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
        let mut leader = self.spawn_named(&name)?;
        let reading = Reading::start(leader.child(), self.max_output);
        // A timeout too long for the clock is no limit.
        if !leader.exited_by(Instant::now().checked_add(self.timeout)) {
            let status = leader.stop();
            return Err(RunError::TimedOut {
                program: name,
                timeout: self.timeout,
                output: Box::new(reading.finish(status)),
            });
        }
        match leader.reap() {
            Ok(status) => Ok(reading.finish(Some(status))),
            Err(source) => Err(RunError::Wait {
                program: name,
                source,
            }),
        }
    }

    fn name(&self) -> String {
        self.program.display().to_string()
    }

    fn spawn_named(&self, name: &str) -> Result<Leader, RunError> {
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
        Ok(Leader::new(child))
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

#[cfg(test)]
mod tests;
