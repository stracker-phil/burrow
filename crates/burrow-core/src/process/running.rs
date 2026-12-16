//! A program that runs until it ends or is stopped, such as one that streams lines.

use std::process::{Child, ChildStdout, ExitStatus};
use std::time::{Duration, Instant};

use super::{
    Bytes, Output, Printed, Run, RunError, exit_by, finish_reading, read_capped, stop_group,
};

impl Run {
    /// Starts it and returns at once; the timeout does not apply. Its stdout is the caller's to read
    /// (`take_stdout`); stderr, and stdout the caller leaves, are kept up to `max_output`.
    pub fn start(&self) -> Result<Running, RunError> {
        let mut child = self.spawn_named(&self.name())?;
        let stdout = child.stdout.take();
        let stderr = read_alone(child.stderr.take(), self.max_output);
        Ok(Running {
            child: Some(child),
            stdout,
            stderr: Some(stderr),
            max_output: self.max_output,
        })
    }
}

/// A started program. `finish` ends it with its exit status and stderr; dropping it stops its group.
pub struct Running {
    child: Option<Child>,
    stdout: Option<ChildStdout>,
    stderr: Option<Printed>,
    max_output: usize,
}

impl Running {
    /// The program's stdout, once; wrap it in a `BufReader` to read lines.
    pub fn take_stdout(&mut self) -> Option<ChildStdout> {
        self.stdout.take()
    }

    /// Waits up to `grace` for the program to end on its own, then stops its process group. The output has
    /// its exit status and stderr; stdout is what was not taken, up to `max_output`.
    pub fn finish(mut self, grace: Duration) -> Output {
        // Drained during the grace, so a program that fills the pipe can still end on its own.
        let stdout = self
            .stdout
            .take()
            .map(|pipe| read_alone(Some(pipe), self.max_output));
        let status = self.end_within(grace);
        let stdout = stdout.map(finish_reading).unwrap_or_default();
        let stderr = self.stderr.take().map(finish_reading).unwrap_or_default();
        let combined = format!("{stdout}{stderr}");
        Output {
            success: status.is_some_and(|status| status.success()),
            code: status.and_then(|status| status.code()),
            stdout,
            stderr,
            combined,
        }
    }

    /// A wait that fails stops the group as a timeout would: either way the program is gone afterwards.
    fn end_within(&mut self, grace: Duration) -> Option<ExitStatus> {
        let mut child = self.child.take()?;
        match exit_by(&mut child, Instant::now() + grace) {
            Ok(Some(status)) => Some(status),
            _ => stop_group(&mut child),
        }
    }
}

/// A pipe read on its own, with no combined text beside it.
fn read_alone(pipe: Option<impl std::io::Read + Send + 'static>, max: usize) -> Printed {
    read_capped(pipe, max, Bytes::default())
}

impl Drop for Running {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            stop_group(&mut child);
        }
    }
}
