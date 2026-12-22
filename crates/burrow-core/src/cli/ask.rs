//! A subcommand's question to the running app and how its answer is printed. Every write ignores a closed
//! pipe (`app status | head`): the output ends, the process does not panic.

use std::fmt::{self, Display};
use std::io::{self, Write};
use std::path::Path;
use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

use crate::instance::LaunchError;
use crate::ipc;

/// Why a subcommand got no answer it could print.
#[derive(Debug)]
pub enum AskError {
    /// The socket failed or timed out.
    Unreachable(io::Error),
    /// The running app answered with something that is no reply: it is older than this command.
    Older,
    /// The app's renderer could not show the reply as text.
    Render(String),
}

impl AskError {
    /// The sentence a launch prints before it fails, naming the app (`fail(&e.sentence("Demo"))`).
    pub fn sentence(&self, app_name: &str) -> String {
        match self {
            Self::Unreachable(e) => format!("Could not reach the running {app_name}: {e}"),
            Self::Older => format!(
                "The running {app_name} is older than this command; quit it and start it again"
            ),
            Self::Render(message) => message.clone(),
        }
    }
}

impl Display for AskError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.sentence("app"))
    }
}

impl std::error::Error for AskError {}

/// The sentence a launch prints when it can neither hand its message over nor become the app.
pub fn launch_failure(error: &LaunchError, app_name: &str) -> String {
    match error {
        LaunchError::Rejected => format!("The running {app_name} did not accept the request"),
        LaunchError::Unreachable(e) => format!("Could not reach the running {app_name}: {e}"),
        LaunchError::Lock(e) => format!("Cannot lock the {app_name} instance: {e}"),
        LaunchError::NoAnswer => format!("Another {app_name} is starting but does not answer"),
    }
}

/// Asks the running app and prints its answer on stdout and stderr; the exit code (0, or 1 for an error
/// reply), `None` when nothing listens. `render` shows a result as text for the message it answers
/// (`Ok(None)` prints nothing); with `json` the result is printed as it came. `E` is the app's IPC error.
pub fn ask<M, E>(
    socket: &Path,
    message: &M,
    json: bool,
    timeout: Duration,
    render: impl FnOnce(&M, &Value) -> Result<Option<String>, String>,
) -> Result<Option<i32>, AskError>
where
    M: Serialize,
    E: DeserializeOwned + Serialize + Display,
{
    let outcome = match ipc::request::<M, Value, E>(socket, message, timeout) {
        Ok(Some(outcome)) => outcome,
        Ok(None) => return Ok(None),
        Err(e) if ipc::is_unusable_reply(&e) => return Err(AskError::Older),
        Err(e) => return Err(AskError::Unreachable(e)),
    };
    answer(
        &mut io::stdout(),
        &mut io::stderr(),
        message,
        outcome,
        json,
        render,
    )
    .map(Some)
    .map_err(AskError::Render)
}

/// Prints a reply, from the running app or answered in this process: a result on `out` (exit code 0), an
/// error on `err` as its text or on `out` as JSON (exit code 1). `Err` when `render` refused the result.
pub fn answer<M, E: Serialize + Display>(
    out: &mut impl Write,
    err: &mut impl Write,
    message: &M,
    outcome: Result<Value, E>,
    json: bool,
    render: impl FnOnce(&M, &Value) -> Result<Option<String>, String>,
) -> Result<i32, String> {
    match outcome {
        Ok(result) => print_result(out, message, &result, json, render).map(|()| 0),
        Err(error) => {
            print_error(out, err, &error, json);
            Ok(1)
        }
    }
}

/// A result as JSON (nothing for `null`) or as the text `render` makes of it.
pub fn print_result<M>(
    out: &mut impl Write,
    message: &M,
    result: &Value,
    json: bool,
    render: impl FnOnce(&M, &Value) -> Result<Option<String>, String>,
) -> Result<(), String> {
    let text = if json {
        (!result.is_null()).then(|| result.to_string())
    } else {
        render(message, result)?
    };
    if let Some(text) = text {
        let _ = writeln!(out, "{text}");
    }
    Ok(())
}

/// An error reply: its JSON on `out`, or its text on `err`.
pub fn print_error<E: Serialize + Display>(
    out: &mut impl Write,
    err: &mut impl Write,
    error: &E,
    json: bool,
) {
    let _ = if json {
        let value = serde_json::to_value(error).unwrap_or_default();
        writeln!(out, "{value}")
    } else {
        writeln!(err, "{error}")
    };
}
