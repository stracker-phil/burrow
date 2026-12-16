//! Runs other programs with a time limit, capped output and the usual tool folders on the `PATH`. Each run
//! gets its own process group, so a timeout stops what the program started too: `SIGTERM`, then `SIGKILL`
//! after a grace. `Run::start` keeps a program running and hands over its stdout (`running`).

mod running;

pub use running::Running;

use std::collections::{BTreeMap, BTreeSet};
use std::ffi::{OsStr, OsString};
use std::fmt;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::lock::MutexExt;

/// Apple Silicon's Homebrew ahead of the Intel one's, so both lookups pick the same copy of a tool.
const HOMEBREW_PATH: [&str; 2] = ["/opt/homebrew/bin", "/usr/local/bin"];

/// An app started from Finder has a bare `PATH`; Homebrew's and the system's folders go ahead of it.
const EXTRA_PATH: &[&str] = &[
    HOMEBREW_PATH[0],
    HOMEBREW_PATH[1],
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
];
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

/// Homebrew's and the system's folders ahead of the inherited `PATH`.
pub fn path_with_tools() -> String {
    let inherited = std::env::var("PATH").unwrap_or_default();
    EXTRA_PATH
        .iter()
        .copied()
        .chain(Some(inherited.as_str()).filter(|p| !p.is_empty()))
        .collect::<Vec<_>>()
        .join(":")
}

/// Where command line tools of the user's own apps live: `~/.local/bin`, then Homebrew's folders.
pub fn user_tool_folders() -> Vec<PathBuf> {
    std::env::home_dir()
        .map(|home| home.join(".local/bin"))
        .into_iter()
        .chain(HOMEBREW_PATH.map(PathBuf::from))
        .collect()
}

/// The first executable `name` in `folders`.
pub fn find_tool(folders: &[PathBuf], name: &str) -> Option<PathBuf> {
    folders
        .iter()
        .map(|folder| folder.join(name))
        .find(|tool| is_executable(tool))
}

/// A regular file with an execute bit.
pub fn is_executable(file: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(file)
        .is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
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
mod tests {
    use std::fs;
    use std::os::unix::fs::PermissionsExt;

    use super::*;

    fn sh(script: &str) -> Run {
        Run::program("/bin/sh").args(["-c", script])
    }

    fn file_with_mode(folder: &Path, name: &str, mode: u32) -> PathBuf {
        let file = folder.join(name);
        fs::write(&file, "#!/bin/sh\n").unwrap();
        fs::set_permissions(&file, fs::Permissions::from_mode(mode)).unwrap();
        file
    }

    fn output(stdout: &str, stderr: &str) -> Output {
        Output {
            success: false,
            code: None,
            stdout: stdout.into(),
            stderr: stderr.into(),
            combined: format!("{stdout}{stderr}"),
        }
    }

    fn timed_out(result: Result<Output, RunError>) -> (String, Duration) {
        let (program, timeout, _) = timed_out_with_output(result);
        (program, timeout)
    }

    fn timed_out_with_output(result: Result<Output, RunError>) -> (String, Duration, Output) {
        match result {
            Err(RunError::TimedOut {
                program,
                timeout,
                output,
            }) => (program, timeout, *output),
            other => panic!("expected a timeout, got {other:?}"),
        }
    }

    fn is_alive(pid: libc::pid_t) -> bool {
        // SAFETY: signal 0 only checks whether the process exists.
        unsafe { libc::kill(pid, 0) == 0 }
    }

    #[test]
    fn a_succeeding_program_returns_its_stdout() {
        let output = Run::program("/bin/echo").args(["hello"]).run().unwrap();

        assert_eq!(
            output,
            Output {
                success: true,
                code: Some(0),
                stdout: "hello\n".into(),
                stderr: String::new(),
                combined: "hello\n".into(),
            }
        );
    }

    #[test]
    fn a_failing_program_reports_its_exit_code_and_stderr() {
        let output = sh("echo out; echo oops >&2; exit 3").run().unwrap();

        assert!(!output.success);
        assert_eq!(output.code, Some(3));
        assert_eq!(output.stdout, "out\n");
        assert_eq!(output.stderr, "oops\n");
    }

    #[test]
    fn combined_holds_stdout_and_stderr_in_the_order_they_arrived() {
        let output = sh("printf a; sleep 0.1; printf b >&2; sleep 0.1; printf c")
            .run()
            .unwrap();

        assert_eq!(output.combined, "abc");
        assert_eq!(output.stdout, "ac");
        assert_eq!(output.stderr, "b");
    }

    #[test]
    fn a_timed_out_program_carries_what_it_printed_before_the_timeout() {
        let result = sh("printf started; sleep 5")
            .timeout(Duration::from_millis(300))
            .run();

        let (_, _, output) = timed_out_with_output(result);
        assert!(!output.success);
        assert_eq!(output.stdout, "started");
        assert_eq!(output.combined, "started");
    }

    #[test]
    fn stdin_bytes_reach_the_program_as_written() {
        let output = Run::program("/bin/cat")
            .stdin("héllo wörld ✓\n")
            .run()
            .unwrap();

        assert_eq!(output.stdout, "héllo wörld ✓\n");
    }

    #[test]
    fn without_stdin_the_program_reads_an_empty_input() {
        let output = Run::program("/bin/cat").run().unwrap();

        assert!(output.success);
        assert_eq!(output.stdout, "");
    }

    #[test]
    fn a_program_that_never_reads_its_stdin_still_times_out() {
        let started = Instant::now();
        let result = sh("sleep 5")
            .stdin(vec![b'x'; 1024 * 1024])
            .timeout(Duration::from_millis(200))
            .run();

        timed_out(result);
        assert!(started.elapsed() < Duration::from_secs(4));
    }

    #[test]
    fn a_started_program_streams_its_stdout_and_finish_stops_it_without_waiting() {
        use std::io::{BufRead, BufReader};

        let started = Instant::now();
        let mut running = sh("echo one; echo two; sleep 5").start().unwrap();
        let lines: Vec<String> = BufReader::new(running.take_stdout().unwrap())
            .lines()
            .take(2)
            .map(Result::unwrap)
            .collect();
        let output = running.finish(Duration::from_millis(100));

        assert_eq!(lines, ["one", "two"]);
        assert!(!output.success);
        assert!(started.elapsed() < Duration::from_secs(4));
    }

    #[test]
    fn stdout_can_be_taken_only_once() {
        let mut running = sh("sleep 5").start().unwrap();

        assert!(running.take_stdout().is_some());
        assert!(running.take_stdout().is_none());
    }

    #[test]
    fn finishing_a_program_that_ends_on_its_own_returns_its_code_and_stderr() {
        let running = sh("echo out; echo oops >&2; exit 4").start().unwrap();

        let output = running.finish(Duration::from_secs(5));

        assert!(!output.success);
        assert_eq!(output.code, Some(4));
        assert_eq!(output.stdout, "out\n");
        assert_eq!(output.stderr, "oops\n");
    }

    #[test]
    fn dropping_a_running_program_stops_the_processes_it_started() {
        let folder = tempfile::tempdir().unwrap();
        let pid_file = folder.path().join("child.pid");
        let running = Run::program("/bin/sh")
            .args([
                "-c",
                "sleep 30 & echo $! > \"$1\"; wait",
                "sh",
                pid_file.to_str().unwrap(),
            ])
            .start()
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while !pid_file.exists() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(20));
        }
        thread::sleep(Duration::from_millis(50));
        let pid: libc::pid_t = fs::read_to_string(&pid_file)
            .unwrap()
            .trim()
            .parse()
            .unwrap();
        assert!(is_alive(pid));

        drop(running);

        let deadline = Instant::now() + Duration::from_secs(3);
        while is_alive(pid) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(50));
        }
        assert!(!is_alive(pid), "the child {pid} outlived the Running");
    }

    #[test]
    fn a_missing_program_fails_to_start_and_names_it() {
        let result = Run::program("/nonexistent/demo-tool").start();

        assert!(matches!(
            result,
            Err(RunError::Spawn { ref program, .. }) if program == "/nonexistent/demo-tool"
        ));
    }

    #[test]
    fn invalid_utf8_output_keeps_its_valid_text_with_replacement_characters() {
        let output = sh("printf 'ok\\377'").run().unwrap();

        assert_eq!(output.stdout, "ok\u{FFFD}");
    }

    #[test]
    fn a_program_past_its_timeout_fails_with_that_timeout() {
        let started = Instant::now();
        let result = Run::program("/bin/sleep")
            .args(["30"])
            .timeout(Duration::from_millis(100))
            .run();

        let (program, timeout) = timed_out(result);
        assert_eq!(program, "/bin/sleep");
        assert_eq!(timeout, Duration::from_millis(100));
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_program_that_ignores_sigterm_is_killed_after_the_grace() {
        let started = Instant::now();
        let result = sh("trap '' TERM; while true; do sleep 0.2; done")
            .timeout(Duration::from_millis(300))
            .run();

        timed_out(result);
        assert!(started.elapsed() < Duration::from_secs(6));
    }

    #[test]
    fn a_timeout_also_stops_the_processes_the_program_started() {
        let folder = tempfile::tempdir().unwrap();
        let pid_file = folder.path().join("child.pid");
        let result = Run::program("/bin/sh")
            .args([
                "-c",
                "sleep 30 & echo $! > \"$1\"; wait",
                "sh",
                pid_file.to_str().unwrap(),
            ])
            .timeout(Duration::from_secs(1))
            .run();
        timed_out(result);

        let pid: libc::pid_t = fs::read_to_string(&pid_file)
            .unwrap()
            .trim()
            .parse()
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        let mut alive = true;
        while alive && Instant::now() < deadline {
            // SAFETY: signal 0 only checks whether the process exists.
            alive = unsafe { libc::kill(pid, 0) } == 0;
            thread::sleep(Duration::from_millis(50));
        }
        assert!(!alive, "the child {pid} outlived the timeout");
    }

    #[test]
    fn a_program_that_leaves_a_background_process_returns_without_waiting_for_it() {
        let started = Instant::now();
        let output = sh("sleep 3 & echo started").run().unwrap();

        assert_eq!(output.stdout, "started\n");
        assert!(output.success);
        assert!(started.elapsed() < Duration::from_millis(2500));
    }

    #[test]
    fn a_missing_program_fails_to_spawn_and_names_it() {
        let result = Run::program("/nonexistent/demo-tool").run();

        assert!(matches!(
            result,
            Err(RunError::Spawn { ref program, .. }) if program == "/nonexistent/demo-tool"
        ));
    }

    #[test]
    fn max_output_caps_stdout_while_a_large_output_still_finishes() {
        let output = sh("yes | head -c 1000000").max_output(10).run().unwrap();

        assert_eq!(output.stdout, "y\n".repeat(5));
        assert!(output.success);
    }

    #[test]
    fn a_started_program_with_a_large_untaken_stdout_finishes_on_its_own_with_capped_output() {
        let running = sh("yes | head -c 200000").max_output(10).start().unwrap();

        let output = running.finish(Duration::from_secs(2));

        assert!(output.success);
        assert_eq!(output.stdout, "y\n".repeat(5));
    }

    #[test]
    fn user_tool_folders_keep_the_homebrew_order_of_the_path() {
        let path = path_with_tools();
        let on_path: Vec<PathBuf> = path.split(':').take(2).map(PathBuf::from).collect();
        let folders = user_tool_folders();

        assert_eq!(folders[folders.len() - 2..], on_path[..]);
    }

    #[test]
    fn the_working_directory_reaches_the_program() {
        let folder = tempfile::tempdir().unwrap();
        let output = Run::program("/bin/pwd").cwd(folder.path()).run().unwrap();

        assert_eq!(
            fs::canonicalize(output.stdout.trim_end()).unwrap(),
            fs::canonicalize(folder.path()).unwrap()
        );
    }

    #[test]
    fn environment_variables_reach_the_program() {
        let output = sh("echo $DEMO_VALUE")
            .env("DEMO_VALUE", "token-1")
            .run()
            .unwrap();

        assert_eq!(output.stdout, "token-1\n");
    }

    fn env_lines(run: Run) -> Vec<String> {
        run.run()
            .unwrap()
            .stdout
            .lines()
            .map(String::from)
            .collect()
    }

    #[test]
    fn env_remove_hides_a_variable_set_before_it() {
        let lines = env_lines(
            Run::program("/usr/bin/env")
                .env("BURROW_DEMO_KEY", "token-1")
                .env_remove("BURROW_DEMO_KEY"),
        );

        assert!(
            !lines.iter().any(|l| l.starts_with("BURROW_DEMO_KEY=")),
            "{lines:?}"
        );
    }

    #[test]
    fn an_environment_value_with_invalid_utf8_reaches_the_program_byte_for_byte() {
        use std::os::unix::ffi::OsStrExt;

        let output = sh("printf %s \"$DEMO_VALUE\" | od -An -tx1")
            .env("DEMO_VALUE", OsStr::from_bytes(b"f\xffo"))
            .run()
            .unwrap();

        let bytes: Vec<&str> = output.stdout.split_whitespace().collect();
        assert_eq!(bytes, ["66", "ff", "6f"]);
    }

    #[test]
    fn env_remove_hides_a_variable_whose_name_is_not_utf8() {
        use std::os::unix::ffi::OsStrExt;

        let name = OsString::from(OsStr::from_bytes(b"BURROW_DEMO_\xff"));
        let shown = env_lines(Run::program("/usr/bin/env").env(&name, "token-1"));
        let hidden = env_lines(
            Run::program("/usr/bin/env")
                .env(&name, "token-1")
                .env_remove(&name),
        );

        assert!(
            shown.iter().any(|l| l.starts_with("BURROW_DEMO_")),
            "{shown:?}"
        );
        assert!(
            !hidden.iter().any(|l| l.starts_with("BURROW_DEMO_")),
            "{hidden:?}"
        );
    }

    #[test]
    fn env_set_after_env_remove_comes_back() {
        let lines = env_lines(
            Run::program("/usr/bin/env")
                .env_remove("BURROW_DEMO_KEY")
                .env("BURROW_DEMO_KEY", "token-2"),
        );

        assert!(
            lines.contains(&"BURROW_DEMO_KEY=token-2".to_string()),
            "{lines:?}"
        );
    }

    #[test]
    fn env_clear_leaves_only_path_and_the_variables_set_with_env() {
        let lines = env_lines(
            Run::program("/usr/bin/env")
                .env_clear()
                .env("BURROW_DEMO_KEY", "token-3"),
        );

        let mut keys: Vec<&str> = lines
            .iter()
            .filter_map(|l| l.split_once('=').map(|(key, _)| key))
            .collect();
        keys.sort();
        assert_eq!(keys, ["BURROW_DEMO_KEY", "PATH"], "{lines:?}");
    }

    #[test]
    fn args_accept_os_strings_and_paths() {
        let output = Run::program("/bin/echo")
            .args([OsString::from("hi")])
            .args([PathBuf::from("there")])
            .run()
            .unwrap();

        assert_eq!(output.stdout, "hi there\n");
    }

    #[test]
    fn a_login_shell_runs_the_command_through_zsh() {
        let output = Run::login_shell("echo hi").run().unwrap();

        assert!(output.success);
        assert!(output.stdout.ends_with("hi\n"), "{:?}", output.stdout);
    }

    #[test]
    fn the_path_starts_with_the_homebrew_and_usr_local_folders() {
        assert!(path_with_tools().starts_with("/opt/homebrew/bin:/usr/local/bin:"));
    }

    #[test]
    fn user_tool_folders_end_with_the_homebrew_folders_in_path_order() {
        let folders = user_tool_folders();

        assert_eq!(
            folders[folders.len() - 2..],
            [
                PathBuf::from("/opt/homebrew/bin"),
                PathBuf::from("/usr/local/bin")
            ]
        );
    }

    #[test]
    fn only_a_regular_file_with_an_execute_bit_is_executable() {
        let folder = tempfile::tempdir().unwrap();
        let runnable = file_with_mode(folder.path(), "runnable", 0o755);
        let plain = file_with_mode(folder.path(), "plain", 0o644);
        let subfolder = folder.path().join("sub");
        fs::create_dir(&subfolder).unwrap();

        assert!(is_executable(&runnable));
        assert!(!is_executable(&plain));
        assert!(!is_executable(&subfolder));
        assert!(!is_executable(&folder.path().join("missing")));
    }

    #[test]
    fn find_tool_returns_the_first_folders_executable_match() {
        let first = tempfile::tempdir().unwrap();
        let second = tempfile::tempdir().unwrap();
        let expected = file_with_mode(first.path(), "demo-tool", 0o755);
        file_with_mode(second.path(), "demo-tool", 0o755);
        let folders = [first.path().to_path_buf(), second.path().to_path_buf()];

        assert_eq!(find_tool(&folders, "demo-tool"), Some(expected));
    }

    #[test]
    fn find_tool_skips_a_match_that_is_not_executable() {
        let first = tempfile::tempdir().unwrap();
        let second = tempfile::tempdir().unwrap();
        file_with_mode(first.path(), "demo-tool", 0o644);
        let expected = file_with_mode(second.path(), "demo-tool", 0o755);
        let folders = [first.path().to_path_buf(), second.path().to_path_buf()];

        assert_eq!(find_tool(&folders, "demo-tool"), Some(expected));
    }

    #[test]
    fn find_tool_is_none_for_a_missing_tool_or_no_folders() {
        let empty = tempfile::tempdir().unwrap();
        let folders = [empty.path().to_path_buf(), PathBuf::from("/nonexistent")];

        assert_eq!(find_tool(&folders, "demo-tool"), None);
        assert_eq!(find_tool(&[], "demo-tool"), None);
    }

    #[test]
    fn run_errors_say_which_program_and_what_went_wrong() {
        let cases = [
            (
                RunError::Spawn {
                    program: "demo-tool".into(),
                    source: io::Error::other("no such thing"),
                },
                "Couldn't start demo-tool: no such thing",
            ),
            (
                RunError::Wait {
                    program: "demo-tool".into(),
                    source: io::Error::other("no such thing"),
                },
                "Couldn't wait for demo-tool: no such thing",
            ),
            (
                RunError::TimedOut {
                    program: "demo-tool".into(),
                    timeout: Duration::from_millis(1500),
                    output: Box::new(output("", "")),
                },
                "demo-tool didn't finish within 1500 ms",
            ),
        ];
        for (error, expected) in cases {
            assert_eq!(error.to_string(), expected);
        }
    }
}
