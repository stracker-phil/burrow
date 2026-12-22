use std::io::{self, BufRead, BufReader, Write};
use std::os::unix::net::UnixListener;
use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::*;
use crate::instance::LaunchError;

const TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Message {
    Activate { hidden: bool },
    Status,
}

#[derive(Debug, Serialize, Deserialize)]
struct DemoError {
    kind: String,
    message: String,
}

impl std::fmt::Display for DemoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

fn demo_error() -> DemoError {
    DemoError {
        kind: "notFound".into(),
        message: "No note named Groceries".into(),
    }
}

fn status_text(_: &Message, result: &Value) -> Result<Option<String>, String> {
    Ok(Some(format!("running: {}", result["running"])))
}

fn silent(_: &Message, _: &Value) -> Result<Option<String>, String> {
    Ok(None)
}

/// A writer whose reader went away, as stdout under `| head`.
struct ClosedPipe;

impl Write for ClosedPipe {
    fn write(&mut self, _: &[u8]) -> io::Result<usize> {
        Err(io::Error::from(io::ErrorKind::BrokenPipe))
    }
    fn flush(&mut self) -> io::Result<()> {
        Err(io::Error::from(io::ErrorKind::BrokenPipe))
    }
}

fn text(bytes: Vec<u8>) -> String {
    String::from_utf8(bytes).unwrap()
}

/// A running app that answers one request with `answer(id)`.
fn serve_once(socket: &Path, answer: impl FnOnce(&str) -> String + Send + 'static) {
    let listener = UnixListener::bind(socket).unwrap();
    std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        let mut line = String::new();
        BufReader::new(&stream).read_line(&mut line).unwrap();
        let request: Value = serde_json::from_str(&line).unwrap();
        let reply = answer(request["id"].as_str().unwrap());
        (&stream)
            .write_all(format!("{reply}\n").as_bytes())
            .unwrap();
    });
}

#[test]
fn every_log_level_maps_to_its_filter_and_info_is_the_default() {
    for (level, filter) in [
        (LogLevel::Error, log::LevelFilter::Error),
        (LogLevel::Warn, log::LevelFilter::Warn),
        (LogLevel::Info, log::LevelFilter::Info),
        (LogLevel::Debug, log::LevelFilter::Debug),
        (LogLevel::Trace, log::LevelFilter::Trace),
    ] {
        assert_eq!(log::LevelFilter::from(level), filter, "{level:?}");
    }
    assert_eq!(LogLevel::default(), LogLevel::Info);
}

#[cfg(feature = "clap")]
#[test]
fn log_levels_are_typed_in_lower_case_on_the_command_line() {
    use clap::ValueEnum;

    for (word, level) in [
        ("error", LogLevel::Error),
        ("warn", LogLevel::Warn),
        ("info", LogLevel::Info),
        ("debug", LogLevel::Debug),
        ("trace", LogLevel::Trace),
    ] {
        assert_eq!(LogLevel::from_str(word, false), Ok(level), "{word}");
    }
    assert!(LogLevel::from_str("loud", false).is_err());
}

fn settle(
    outcome: CliOutcome<Message>,
    asked: Option<i32>,
) -> (Result<Start<Message>, i32>, String, String) {
    let (mut out, mut err) = (Vec::new(), Vec::new());
    let settled = outcome.settle(
        &mut out,
        &mut err,
        "Demo",
        |hidden| Message::Activate { hidden },
        |_, _| asked,
    );
    (settled, text(out), text(err))
}

#[test]
fn a_plain_run_starts_with_the_activation_and_the_options() {
    let (settled, out, err) = settle(
        CliOutcome::Run {
            hidden: true,
            log_level: Some(LogLevel::Debug),
        },
        None,
    );

    assert_eq!(
        settled,
        Ok(Start {
            message: Message::Activate { hidden: true },
            hidden: true,
            log_level: Some(LogLevel::Debug),
        })
    );
    assert_eq!((out.as_str(), err.as_str()), ("", ""));
}

#[test]
fn help_goes_to_stdout_and_a_usage_error_to_stderr_with_their_codes() {
    let (settled, out, err) = settle(
        CliOutcome::Exit {
            message: "Usage: demo\n".into(),
            code: 0,
        },
        None,
    );
    assert_eq!(
        (settled, out.as_str(), err.as_str()),
        (Err(0), "Usage: demo\n", "")
    );

    let (settled, out, err) = settle(
        CliOutcome::Exit {
            message: "error: unexpected argument\n".into(),
            code: 2,
        },
        None,
    );
    assert_eq!(
        (settled, out.as_str(), err.as_str()),
        (Err(2), "", "error: unexpected argument\n")
    );
}

#[test]
fn an_answered_request_exits_with_the_answers_code() {
    for outcome in [
        CliOutcome::Ask(CliRequest {
            message: Message::Status,
            json: false,
        }),
        CliOutcome::Remote(CliRequest {
            message: Message::Status,
            json: false,
        }),
    ] {
        assert_eq!(settle(outcome, Some(1)).0, Err(1));
    }
}

#[test]
fn a_request_only_the_running_app_answers_fails_when_none_runs() {
    let (settled, out, err) = settle(
        CliOutcome::Ask(CliRequest {
            message: Message::Status,
            json: true,
        }),
        None,
    );

    assert_eq!(settled, Err(2));
    assert_eq!(out, "");
    assert_eq!(err, "Demo isn't running\n");
}

#[test]
fn a_remote_request_without_a_running_app_starts_the_app_with_it() {
    let (settled, _, err) = settle(
        CliOutcome::Remote(CliRequest {
            message: Message::Status,
            json: false,
        }),
        None,
    );

    assert_eq!(
        settled,
        Ok(Start {
            message: Message::Status,
            hidden: false,
            log_level: None,
        })
    );
    assert_eq!(err, "");
}

#[test]
fn a_result_prints_as_json_or_as_the_rendered_text() {
    let result = json!({ "running": true });
    let mut out = Vec::new();
    print_result(&mut out, &Message::Status, &result, true, status_text).unwrap();
    print_result(&mut out, &Message::Status, &result, false, status_text).unwrap();

    assert_eq!(text(out), "{\"running\":true}\nrunning: true\n");
}

#[test]
fn a_null_result_or_an_empty_rendering_prints_nothing() {
    let mut out = Vec::new();
    print_result(&mut out, &Message::Status, &Value::Null, true, status_text).unwrap();
    print_result(&mut out, &Message::Status, &json!(1), false, silent).unwrap();

    assert_eq!(text(out), "");
}

#[test]
fn a_rendering_that_fails_is_returned() {
    let refuse = |_: &Message, _: &Value| Err("unexpected reply".to_string());
    let (mut out, mut err) = (Vec::new(), Vec::new());

    let answered = answer::<_, DemoError>(
        &mut out,
        &mut err,
        &Message::Status,
        Ok(json!({})),
        false,
        refuse,
    );

    assert_eq!(answered, Err("unexpected reply".to_string()));
}

#[test]
fn an_error_reply_prints_its_text_to_stderr_or_its_json_to_stdout_and_exits_with_1() {
    let (mut out, mut err) = (Vec::new(), Vec::new());
    let code = answer(
        &mut out,
        &mut err,
        &Message::Status,
        Err(demo_error()),
        false,
        silent,
    );
    assert_eq!(code, Ok(1));
    assert_eq!(
        (text(out), text(err)),
        (String::new(), "No note named Groceries\n".into())
    );

    let (mut out, mut err) = (Vec::new(), Vec::new());
    let code = answer(
        &mut out,
        &mut err,
        &Message::Status,
        Err(demo_error()),
        true,
        silent,
    );
    assert_eq!(code, Ok(1));
    let printed: Value = serde_json::from_str(&text(out)).unwrap();
    assert_eq!(
        printed,
        json!({ "kind": "notFound", "message": "No note named Groceries" })
    );
    assert_eq!(text(err), "");
}

#[test]
fn a_closed_pipe_ends_the_output_without_a_panic() {
    let code = answer::<_, DemoError>(
        &mut ClosedPipe,
        &mut ClosedPipe,
        &Message::Status,
        Ok(json!({ "running": true })),
        false,
        status_text,
    );
    assert_eq!(code, Ok(0));

    print_error(&mut ClosedPipe, &mut ClosedPipe, &demo_error(), true);
    print_error(&mut ClosedPipe, &mut ClosedPipe, &demo_error(), false);
}

#[test]
fn asking_without_a_running_app_is_none() {
    let dir = tempfile::tempdir().unwrap();

    let asked = ask::<_, DemoError>(
        &dir.path().join("demo.sock"),
        &Message::Status,
        true,
        TIMEOUT,
        silent,
    );

    assert!(matches!(asked, Ok(None)), "{asked:?}");
}

#[test]
fn asking_the_running_app_gives_the_replys_exit_code() {
    let dir = tempfile::tempdir().unwrap();
    let socket = dir.path().join("demo.sock");
    serve_once(&socket, |id| {
        json!({ "id": id, "ok": false, "error": { "kind": "notFound", "message": "gone" } })
            .to_string()
    });

    let asked = ask::<_, DemoError>(&socket, &Message::Status, false, TIMEOUT, silent);

    assert!(matches!(asked, Ok(Some(1))), "{asked:?}");
}

#[test]
fn an_answer_that_is_no_reply_says_the_running_app_is_older() {
    let dir = tempfile::tempdir().unwrap();
    let socket = dir.path().join("demo.sock");
    serve_once(&socket, |_| {
        json!({ "id": "other", "ok": true }).to_string()
    });

    let asked = ask::<_, DemoError>(&socket, &Message::Status, false, TIMEOUT, silent);

    let error = asked.expect_err("a reply with another id is no reply");
    assert!(matches!(error, AskError::Older), "{error:?}");
    assert_eq!(
        error.sentence("Demo"),
        "The running Demo is older than this command; quit it and start it again"
    );
}

#[test]
fn ask_failures_name_the_app() {
    let unreachable = AskError::Unreachable(io::Error::from(io::ErrorKind::TimedOut));
    assert!(
        unreachable
            .sentence("Demo")
            .starts_with("Could not reach the running Demo: ")
    );
    assert_eq!(
        AskError::Render("bad reply".into()).sentence("Demo"),
        "bad reply"
    );
}

#[test]
fn every_launch_failure_has_its_own_sentence_naming_the_app() {
    let texts: Vec<String> = [
        LaunchError::Rejected,
        LaunchError::Unreachable(io::Error::other("refused")),
        LaunchError::Lock(io::Error::other("denied")),
        LaunchError::NoAnswer,
    ]
    .iter()
    .map(|e| launch_failure(e, "Demo"))
    .collect();

    for text in &texts {
        assert!(text.contains("Demo"), "{text}");
    }
    let mut distinct = texts.clone();
    distinct.sort();
    distinct.dedup();
    assert_eq!(distinct.len(), texts.len(), "{texts:?}");
}

#[test]
fn the_config_dir_is_the_identifiers_folder_in_application_support() {
    let dir = config_dir("com.example.demo").expect("a home folder");

    assert!(
        dir.ends_with("Library/Application Support/com.example.demo"),
        "{dir:?}"
    );
    assert_eq!(
        Some(dir.parent().unwrap().parent().unwrap().parent().unwrap()),
        std::env::home_dir().as_deref()
    );
}
