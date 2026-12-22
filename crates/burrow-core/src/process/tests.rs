use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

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
    let on_path: Vec<PathBuf> = path
        .to_string_lossy()
        .split(':')
        .take(2)
        .map(PathBuf::from)
        .collect();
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
    assert!(
        path_with_tools()
            .to_string_lossy()
            .starts_with("/opt/homebrew/bin:/usr/local/bin:")
    );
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

fn wait_for_pid(pid_file: &Path) -> libc::pid_t {
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        if let Some(pid) = fs::read_to_string(pid_file)
            .ok()
            .and_then(|text| text.trim().parse().ok())
        {
            return pid;
        }
        assert!(Instant::now() < deadline, "no pid in {pid_file:?}");
        thread::sleep(Duration::from_millis(10));
    }
}

fn dies_within(pid: libc::pid_t, limit: Duration) -> bool {
    let deadline = Instant::now() + limit;
    while is_alive(pid) {
        if Instant::now() >= deadline {
            return false;
        }
        thread::sleep(Duration::from_millis(20));
    }
    true
}

#[test]
fn a_short_run_costs_far_less_than_a_poll() {
    // The fastest of twenty: a loaded machine slows some runs, not all of them, while polling every 20 ms
    // made each one take at least that long.
    let fastest = (0..20)
        .map(|_| {
            let started = Instant::now();
            assert!(Run::program("/usr/bin/true").run().unwrap().success);
            started.elapsed()
        })
        .min()
        .unwrap();

    assert!(fastest < Duration::from_millis(15), "{fastest:?}");
}

#[test]
fn a_timeout_kills_a_member_that_ignores_sigterm_after_the_leader_obeyed_it() {
    let folder = tempfile::tempdir().unwrap();
    let pid_file = folder.path().join("member.pid");
    let script =
        "sh -c 'trap \"\" TERM; echo $$ > \"$1\"; while :; do sleep 0.1; done' sh \"$1\" & wait";
    let started = Instant::now();

    let result = Run::program("/bin/sh")
        .args(["-c", script, "sh", pid_file.to_str().unwrap()])
        .timeout(Duration::from_millis(500))
        .run();

    timed_out(result);
    let pid = wait_for_pid(&pid_file);
    assert!(
        dies_within(pid, Duration::from_secs(1)),
        "the member {pid} outlived the stop"
    );
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[test]
fn the_pipe_closes_after_the_output_grace_while_a_left_process_still_holds_it() {
    let folder = tempfile::tempdir().unwrap();
    let failed = folder.path().join("write-failed");
    let script = "(trap '' PIPE; sleep 1.5; echo late || touch \"$1\") & echo started";

    let output = Run::program("/bin/sh")
        .args(["-c", script, "sh", failed.to_str().unwrap()])
        .run()
        .unwrap();

    assert_eq!(output.stdout, "started\n");
    let deadline = Instant::now() + Duration::from_secs(4);
    while !failed.exists() && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(50));
    }
    assert!(failed.exists(), "the late write still found a reader");
}

#[test]
fn the_longest_timeout_and_grace_mean_no_limit() {
    let output = Run::program("/bin/echo")
        .args(["done"])
        .timeout(Duration::MAX)
        .run()
        .unwrap();
    let finished = sh("exit 2").start().unwrap().finish(Duration::MAX);

    assert_eq!(output.stdout, "done\n");
    assert_eq!(finished.code, Some(2));
}
