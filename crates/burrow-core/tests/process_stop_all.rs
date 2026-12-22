//! `process::stop_all` stops every live run of the process, so it gets a test binary of its own: in the
//! library's tests it would stop the runs of tests beside it.

use std::path::Path;
use std::thread;
use std::time::{Duration, Instant};

use burrow_core::process::{self, Run};

fn wait_for_pid(pid_file: &Path) -> libc::pid_t {
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        if let Some(pid) = std::fs::read_to_string(pid_file)
            .ok()
            .and_then(|text| text.trim().parse().ok())
        {
            return pid;
        }
        assert!(Instant::now() < deadline, "no pid in {pid_file:?}");
        thread::sleep(Duration::from_millis(10));
    }
}

/// An ended process may stay a zombie for a moment until launchd reaps it.
fn ends_soon(pid: libc::pid_t) -> bool {
    let deadline = Instant::now() + Duration::from_secs(1);
    // SAFETY: signal 0 only checks whether the process exists.
    while unsafe { libc::kill(pid, 0) } == 0 {
        if Instant::now() >= deadline {
            return false;
        }
        thread::sleep(Duration::from_millis(20));
    }
    true
}

/// A shell that starts `sleep 30` in the background, writes its pid and waits for it.
fn with_child(pid_file: &Path) -> Run {
    Run::program("/bin/sh").args([
        "-c",
        "sleep 30 & echo $! > \"$1\"; wait",
        "sh",
        pid_file.to_str().unwrap(),
    ])
}

#[test]
fn stop_all_stops_started_and_running_programs_with_what_they_started() {
    let folder = tempfile::tempdir().unwrap();
    let started_file = folder.path().join("started.pid");
    let run_file = folder.path().join("run.pid");
    let running = with_child(&started_file).start().unwrap();
    let run = {
        let run = with_child(&run_file).timeout(Duration::from_secs(60));
        thread::spawn(move || run.run())
    };
    let started_child = wait_for_pid(&started_file);
    let run_child = wait_for_pid(&run_file);
    let began = Instant::now();

    process::stop_all();

    assert!(began.elapsed() < Duration::from_secs(3));
    assert!(
        ends_soon(started_child),
        "{started_child} outlived stop_all"
    );
    assert!(ends_soon(run_child), "{run_child} outlived stop_all");
    let output = running.finish(Duration::from_secs(1));
    assert!(!output.success);
    let result = run.join().unwrap();
    assert!(
        matches!(&result, Ok(output) if !output.success),
        "{result:?}"
    );
}
