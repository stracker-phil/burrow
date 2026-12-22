//! The IPC socket and the instance lock end to end, on a temp folder: a real server on its own thread and
//! runtime, the blocking client on the test thread.

use std::fmt;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use burrow_core::instance::{self, InstanceLock, Launch, LaunchError, Timeouts};
use burrow_core::ipc::{self, Forward, Handler, KeepOpen, MAX_CONNECTIONS, MAX_MESSAGE_BYTES};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;

const LOCK_NAME: &str = "app.lock";
const LONG: Duration = Duration::from_secs(5);

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Msg {
    Echo { text: String },
    Fail,
    Stream,
    StreamFail,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct TestError {
    kind: String,
    message: String,
}

impl fmt::Display for TestError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.kind, self.message)
    }
}

fn failed() -> TestError {
    TestError {
        kind: "failed".into(),
        message: "it failed".into(),
    }
}

#[derive(Clone, Default)]
struct TestHandler {
    seen: Arc<Mutex<Vec<Msg>>>,
    hook_ran: Arc<AtomicBool>,
    delay: Duration,
}

impl TestHandler {
    fn seen(&self) -> Vec<Msg> {
        self.seen.lock().unwrap().clone()
    }

    fn hook_ran(&self) -> bool {
        self.hook_ran.load(Ordering::SeqCst)
    }
}

impl Handler for TestHandler {
    type Message = Msg;
    type Result = String;
    type Error = TestError;

    fn kind(message: &Msg) -> &'static str {
        match message {
            Msg::Echo { .. } => "echo",
            Msg::Fail => "fail",
            Msg::Stream => "stream",
            Msg::StreamFail => "streamFail",
        }
    }

    async fn handle(&self, message: Msg) -> Result<String, TestError> {
        self.seen.lock().unwrap().push(message.clone());
        if !self.delay.is_zero() {
            tokio::time::sleep(self.delay).await;
        }
        match message {
            Msg::Echo { text } => Ok(format!("echo:{text}")),
            Msg::Stream => Ok("streaming".into()),
            Msg::Fail | Msg::StreamFail => Err(failed()),
        }
    }

    fn malformed(&self) -> TestError {
        TestError {
            kind: "invalid_input".into(),
            message: "unknown request".into(),
        }
    }

    fn keep_open(&self, message: &Msg) -> Option<KeepOpen> {
        if !matches!(message, Msg::Stream | Msg::StreamFail) {
            return None;
        }
        let hook_ran = Arc::clone(&self.hook_ran);
        Some(Box::new(move |mut stream: tokio::net::UnixStream| {
            Box::pin(async move {
                hook_ran.store(true, Ordering::SeqCst);
                stream.write_all(b"one\ntwo\n").await.unwrap();
            })
        }))
    }
}

struct Server {
    stop: Option<tokio::sync::oneshot::Sender<()>>,
    thread: Option<thread::JoinHandle<()>>,
}

impl Drop for Server {
    fn drop(&mut self) {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
        if let Some(thread) = self.thread.take() {
            thread.join().unwrap();
        }
    }
}

fn serve_on(
    socket: &Path,
    lock: &InstanceLock,
    handler: TestHandler,
    read_timeout: Duration,
) -> Server {
    let listener = ipc::bind(socket, lock).expect("bind the socket");
    let (stop, stopped) = tokio::sync::oneshot::channel();
    let thread = thread::spawn(move || {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(async {
            tokio::select! {
                _ = ipc::serve(listener, handler, read_timeout) => {}
                _ = stopped => {}
            }
        });
    });
    Server {
        stop: Some(stop),
        thread: Some(thread),
    }
}

struct Fixture {
    dir: tempfile::TempDir,
    socket: PathBuf,
    lock: InstanceLock,
    handler: TestHandler,
    _server: Server,
}

fn fixture() -> Fixture {
    fixture_with(Duration::ZERO, LONG)
}

fn fixture_with(delay: Duration, read_timeout: Duration) -> Fixture {
    let dir = tempfile::tempdir().expect("temp dir");
    let socket = dir.path().join("app.sock");
    let lock = instance::lock(dir.path(), LOCK_NAME)
        .expect("lock file")
        .expect("lock is free");
    let handler = TestHandler {
        delay,
        ..TestHandler::default()
    };
    let server = serve_on(&socket, &lock, handler.clone(), read_timeout);
    Fixture {
        dir,
        socket,
        lock,
        handler,
        _server: server,
    }
}

fn echo(
    socket: &Path,
    text: &str,
    timeout: Duration,
) -> io::Result<Option<Result<String, TestError>>> {
    ipc::request(socket, &Msg::Echo { text: text.into() }, timeout)
}

fn raw(socket: &Path) -> UnixStream {
    let stream = UnixStream::connect(socket).expect("connect");
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .unwrap();
    stream
}

fn send(stream: &mut UnixStream, bytes: &[u8]) {
    let _ = stream.write_all(bytes);
}

/// Everything the server wrote until it closed; a reset on close counts as the end.
fn read_all(stream: &mut UnixStream) -> String {
    let mut out = Vec::new();
    match stream.read_to_end(&mut out) {
        Ok(_) => {}
        Err(e) if e.kind() == io::ErrorKind::ConnectionReset => {}
        Err(e) => panic!("read failed: {e}"),
    }
    String::from_utf8(out).unwrap()
}

fn wait_until(what: &str, mut condition: impl FnMut() -> bool) {
    let end = Instant::now() + Duration::from_secs(10);
    while !condition() {
        assert!(Instant::now() < end, "timed out waiting for {what}");
        thread::sleep(Duration::from_millis(10));
    }
}

fn id_of(line: &str) -> String {
    serde_json::from_str::<Value>(line).unwrap()["id"]
        .as_str()
        .unwrap()
        .to_string()
}

/// Accepts one connection, reads its line and answers with `reply(line)`; no answer for `None`.
fn fake_listener(
    socket: &Path,
    reply: impl FnOnce(&str) -> Option<String> + Send + 'static,
) -> thread::JoinHandle<()> {
    let listener = UnixListener::bind(socket).expect("bind fake listener");
    thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        match reply(&line) {
            Some(answer) => writeln!(reader.get_mut(), "{answer}").unwrap(),
            None => {
                let mut rest = Vec::new();
                let _ = reader.read_to_end(&mut rest);
            }
        }
    })
}

fn timeouts(reply_ms: u64, startup_ms: u64) -> Timeouts {
    Timeouts {
        reply: Duration::from_millis(reply_ms),
        startup: Duration::from_millis(startup_ms),
    }
}

fn mode(path: &Path) -> u32 {
    std::fs::metadata(path).unwrap().permissions().mode() & 0o777
}

fn echo_line_of_length(total: u64) -> (String, String) {
    let prefix = r#"{"type":"echo","text":""#;
    let suffix = "\"}\n";
    let filler = total as usize - prefix.len() - suffix.len();
    let text = "a".repeat(filler);
    (format!("{prefix}{text}{suffix}"), text)
}

mod plain_path {
    use super::*;

    #[test]
    fn a_one_way_message_is_delivered_to_the_handler() {
        let f = fixture();
        let message = Msg::Echo { text: "hi".into() };

        let forwarded = ipc::try_forward(&f.socket, &message, LONG).unwrap();

        assert_eq!(forwarded, Forward::Delivered);
        wait_until("the handler", || f.handler.seen() == vec![message.clone()]);
    }

    #[test]
    fn a_request_gets_the_handlers_result() {
        let f = fixture();

        let outcome = echo(&f.socket, "hi", LONG).unwrap();

        assert_eq!(outcome, Some(Ok("echo:hi".to_string())));
    }

    #[test]
    fn a_handler_error_reaches_the_client_with_the_apps_kind_and_message() {
        let f = fixture();

        let outcome = ipc::request::<Msg, String, TestError>(&f.socket, &Msg::Fail, LONG).unwrap();

        assert_eq!(outcome, Some(Err(failed())));
    }

    #[test]
    fn without_a_socket_file_nothing_is_listening() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");

        assert_eq!(
            ipc::try_forward(&socket, &Msg::Fail, LONG).unwrap(),
            Forward::NoInstance
        );
        assert_eq!(echo(&socket, "hi", LONG).unwrap(), None);
    }

    #[test]
    fn a_stale_socket_file_without_a_listener_is_no_instance() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");
        drop(UnixListener::bind(&socket).unwrap());

        assert_eq!(
            ipc::try_forward(&socket, &Msg::Fail, LONG).unwrap(),
            Forward::NoInstance
        );
        assert_eq!(echo(&socket, "hi", LONG).unwrap(), None);
    }

    #[test]
    fn a_one_way_message_the_server_cannot_parse_is_rejected() {
        let f = fixture();

        let forwarded = ipc::try_forward(&f.socket, &json!({ "type": "nope" }), LONG).unwrap();

        assert_eq!(forwarded, Forward::Rejected);
        assert_eq!(f.handler.seen(), Vec::<Msg>::new());
    }

    #[test]
    fn an_answer_that_is_no_reply_to_the_request_is_invalid_data() {
        type Answer = Box<dyn FnOnce(&str) -> String + Send>;
        let cases: [(&str, Answer); 3] = [
            (
                "wrong id",
                Box::new(|_| {
                    json!({ "id": "someone-else", "ok": true, "result": "x", "error": null })
                        .to_string()
                }),
            ),
            ("garbage", Box::new(|_| "garbage".to_string())),
            (
                "failure without an error",
                Box::new(|line| {
                    json!({ "id": id_of(line), "ok": false, "result": null, "error": null })
                        .to_string()
                }),
            ),
        ];
        for (name, answer) in cases {
            let dir = tempfile::tempdir().unwrap();
            let socket = dir.path().join("app.sock");
            let fake = fake_listener(&socket, move |line| Some(answer(line)));

            let err = echo(&socket, "hi", LONG).unwrap_err();

            assert_eq!(err.kind(), io::ErrorKind::InvalidData, "{name}");
            fake.join().unwrap();
        }
    }

    #[test]
    fn a_handler_slower_than_the_client_timeout_is_an_error_until_the_timeout_is_longer() {
        let f = fixture_with(Duration::from_millis(300), LONG);

        assert!(echo(&f.socket, "hi", Duration::from_millis(100)).is_err());
        assert_eq!(
            echo(&f.socket, "hi", LONG).unwrap(),
            Some(Ok("echo:hi".to_string()))
        );
    }
}

mod unparsable_oversized_and_slow {
    use super::*;

    #[test]
    fn an_unknown_request_gets_an_error_reply_with_its_id_and_no_handler_call() {
        let f = fixture();
        let mut stream = raw(&f.socket);

        send(
            &mut stream,
            b"{\"id\":\"7\",\"message\":{\"type\":\"nope\"}}\n",
        );
        let answer = read_all(&mut stream);

        let reply: Value = serde_json::from_str(&answer).unwrap();
        assert_eq!(
            reply,
            json!({
                "id": "7",
                "ok": false,
                "result": null,
                "error": { "kind": "invalid_input", "message": "unknown request" },
            })
        );
        assert_eq!(f.handler.seen(), Vec::<Msg>::new());
    }

    #[test]
    fn a_non_json_line_gets_an_error_reply_without_an_id_and_the_server_goes_on() {
        let f = fixture();
        let mut stream = raw(&f.socket);

        send(&mut stream, b"this is not json\n");
        let answer = read_all(&mut stream);

        let reply: Value = serde_json::from_str(&answer).unwrap();
        assert_eq!(
            reply,
            json!({
                "id": "",
                "ok": false,
                "result": null,
                "error": { "kind": "invalid_input", "message": "unknown request" },
            })
        );
        assert_eq!(
            echo(&f.socket, "next", LONG).unwrap(),
            Some(Ok("echo:next".to_string()))
        );
    }

    #[test]
    fn a_line_of_exactly_the_maximum_size_is_handled() {
        let f = fixture();
        let (line, text) = echo_line_of_length(MAX_MESSAGE_BYTES);
        assert_eq!(line.len() as u64, MAX_MESSAGE_BYTES);
        let mut stream = raw(&f.socket);

        send(&mut stream, line.as_bytes());
        let answer = read_all(&mut stream);

        assert_eq!(answer, "ok\n");
        wait_until("the handler", || {
            f.handler.seen() == vec![Msg::Echo { text: text.clone() }]
        });
    }

    #[test]
    fn a_line_one_byte_over_the_maximum_gets_no_answer_and_no_handler_call() {
        let f = fixture();
        let (line, _) = echo_line_of_length(MAX_MESSAGE_BYTES + 1);
        let mut stream = raw(&f.socket);

        send(&mut stream, line.as_bytes());
        let answer = read_all(&mut stream);

        assert_eq!(answer, "");
        assert_eq!(f.handler.seen(), Vec::<Msg>::new());
    }

    #[test]
    fn a_line_without_a_line_break_gets_no_answer() {
        let f = fixture();
        let mut stream = raw(&f.socket);

        send(&mut stream, br#"{"type":"fail"}"#);
        stream.shutdown(std::net::Shutdown::Write).unwrap();
        let answer = read_all(&mut stream);

        assert_eq!(answer, "");
        assert_eq!(f.handler.seen(), Vec::<Msg>::new());
    }

    #[test]
    fn a_silent_client_is_closed_after_the_read_timeout_and_the_server_goes_on() {
        let f = fixture_with(Duration::ZERO, Duration::from_millis(150));
        let mut stream = raw(&f.socket);

        let answer = read_all(&mut stream);

        assert_eq!(answer, "");
        assert_eq!(
            echo(&f.socket, "next", LONG).unwrap(),
            Some(Ok("echo:next".to_string()))
        );
    }
}

mod connection_cap {
    use super::*;

    /// Echoes until a slot is free: the server frees one on its own time, which a loaded machine stretches.
    fn echo_once_free(socket: &Path) -> Option<Result<String, TestError>> {
        let end = Instant::now() + Duration::from_secs(10);
        loop {
            let outcome = echo(socket, "hi", Duration::from_millis(500));
            if matches!(outcome, Ok(Some(_))) || Instant::now() > end {
                return outcome.unwrap();
            }
            thread::sleep(Duration::from_millis(20));
        }
    }

    #[test]
    fn connections_over_the_cap_get_no_answer_until_one_is_closed() {
        let f = fixture_with(Duration::ZERO, Duration::from_secs(30));
        let mut idle: Vec<UnixStream> = (0..MAX_CONNECTIONS).map(|_| raw(&f.socket)).collect();

        let mut over = raw(&f.socket);
        send(&mut over, b"{\"type\":\"fail\"}\n");
        assert_eq!(read_all(&mut over), "");

        drop(idle.pop());

        assert_eq!(echo_once_free(&f.socket), Some(Ok("echo:hi".to_string())));
    }

    #[test]
    fn clients_that_never_read_a_large_reply_free_their_slots_after_the_timeout() {
        let f = fixture_with(Duration::ZERO, Duration::from_millis(200));
        let request = json!({
            "id": "stuck",
            "message": { "type": "echo", "text": "a".repeat(60_000) },
        });
        let _stuck: Vec<UnixStream> = (0..MAX_CONNECTIONS)
            .map(|_| {
                let mut stream = raw(&f.socket);
                send(&mut stream, format!("{request}\n").as_bytes());
                stream
            })
            .collect();

        assert_eq!(echo_once_free(&f.socket), Some(Ok("echo:hi".to_string())));
    }
}

mod oversized_from_the_client {
    use super::*;

    fn too_long() -> Msg {
        Msg::Echo {
            text: "a".repeat(MAX_MESSAGE_BYTES as usize),
        }
    }

    #[test]
    fn a_one_way_message_over_the_limit_is_invalid_input_and_never_sent() {
        let f = fixture();

        let err = ipc::try_forward(&f.socket, &too_long(), LONG).unwrap_err();

        assert_eq!(err.kind(), io::ErrorKind::InvalidInput);
        assert!(f.handler.seen().is_empty());
    }

    #[test]
    fn a_request_over_the_limit_is_invalid_input() {
        let f = fixture();

        let err = ipc::request::<_, String, TestError>(&f.socket, &too_long(), LONG).unwrap_err();

        assert_eq!(err.kind(), io::ErrorKind::InvalidInput);
    }

    #[test]
    fn with_nothing_listening_an_oversized_message_is_no_instance() {
        let dir = tempfile::tempdir().unwrap();

        let forward = ipc::try_forward(&dir.path().join("app.sock"), &too_long(), LONG);

        assert_eq!(forward.unwrap(), Forward::NoInstance);
    }
}

mod bind {
    use super::*;

    #[test]
    fn a_fresh_socket_is_private_in_a_private_folder() {
        let dir = tempfile::tempdir().unwrap();
        let lock = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let folder = dir.path().join("run");
        let socket = folder.join("app.sock");

        let _listener = ipc::bind(&socket, &lock).unwrap();

        assert_eq!(mode(&socket), 0o600);
        assert_eq!(mode(&folder), 0o700);
    }

    #[test]
    fn a_stale_socket_file_is_replaced_and_served() {
        let dir = tempfile::tempdir().unwrap();
        let lock = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let socket = dir.path().join("app.sock");
        drop(UnixListener::bind(&socket).unwrap());
        assert!(socket.exists());

        let _server = serve_on(&socket, &lock, TestHandler::default(), LONG);

        assert_eq!(
            echo(&socket, "hi", LONG).unwrap(),
            Some(Ok("echo:hi".to_string()))
        );
    }

    #[test]
    fn a_live_listener_is_never_replaced() {
        let f = fixture();

        let err = ipc::bind(&f.socket, &f.lock).unwrap_err();

        assert_eq!(err.kind(), io::ErrorKind::AddrInUse);
        assert_eq!(
            echo(&f.socket, "hi", LONG).unwrap(),
            Some(Ok("echo:hi".to_string()))
        );
    }

    #[test]
    fn a_regular_file_at_the_path_is_an_error_and_stays_untouched() {
        let dir = tempfile::tempdir().unwrap();
        let lock = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let path = dir.path().join("app.sock");
        std::fs::write(&path, "keep me").unwrap();

        assert!(ipc::bind(&path, &lock).is_err());

        assert_eq!(std::fs::read_to_string(&path).unwrap(), "keep me");
    }
}

mod instance_launch {
    use super::*;

    fn message() -> Msg {
        Msg::Echo {
            text: "open".into(),
        }
    }

    #[test]
    fn the_lock_is_exclusive_until_its_holder_is_dropped() {
        let dir = tempfile::tempdir().unwrap();

        let first = instance::lock(dir.path(), LOCK_NAME).unwrap();
        assert!(first.is_some());
        assert!(instance::lock(dir.path(), LOCK_NAME).unwrap().is_none());

        drop(first);
        assert!(instance::lock(dir.path(), LOCK_NAME).unwrap().is_some());
    }

    #[test]
    fn locking_in_a_missing_folder_is_a_not_found_error() {
        let dir = tempfile::tempdir().unwrap();

        let err = instance::lock(&dir.path().join("missing"), LOCK_NAME).unwrap_err();

        assert_eq!(err.kind(), std::io::ErrorKind::NotFound);
    }

    #[test]
    fn an_empty_folder_makes_the_launch_the_owner_and_creates_the_lock_file() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(100, 300),
        );

        assert!(matches!(launch, Ok(Launch::Owner(_))), "{launch:?}");
        assert!(dir.path().join(LOCK_NAME).exists());
    }

    #[test]
    fn a_running_server_takes_the_message() {
        let f = fixture();

        let launch = instance::forward_or_lock(
            f.dir.path(),
            LOCK_NAME,
            &f.socket,
            &message(),
            timeouts(300, 300),
        );

        assert!(matches!(launch, Ok(Launch::Forwarded)), "{launch:?}");
        wait_until("the handler", || f.handler.seen() == vec![message()]);
    }

    #[test]
    fn a_lock_holder_that_never_listens_ends_in_no_answer_after_the_startup_wait() {
        let dir = tempfile::tempdir().unwrap();
        let _held = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let socket = dir.path().join("app.sock");
        let started = Instant::now();

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(100, 300),
        );

        assert!(matches!(launch, Err(LaunchError::NoAnswer)), "{launch:?}");
        let waited = started.elapsed();
        assert!(waited >= Duration::from_millis(300), "{waited:?}");
        assert!(waited < Duration::from_secs(10), "{waited:?}");
    }

    #[test]
    fn a_server_that_starts_during_the_wait_takes_the_message() {
        let dir = tempfile::tempdir().unwrap();
        let held = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let socket = dir.path().join("app.sock");
        let handler = TestHandler::default();
        let starter = {
            let socket = socket.clone();
            let handler = handler.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_millis(150));
                let server = serve_on(&socket, &held, handler, LONG);
                (server, held)
            })
        };

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(300, 3000),
        );

        assert!(matches!(launch, Ok(Launch::Forwarded)), "{launch:?}");
        wait_until("the handler", || handler.seen() == vec![message()]);
        drop(starter.join().unwrap());
    }

    #[test]
    fn a_lock_released_during_the_wait_makes_the_launch_the_owner() {
        let dir = tempfile::tempdir().unwrap();
        let held = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let socket = dir.path().join("app.sock");
        let releaser = thread::spawn(move || {
            thread::sleep(Duration::from_millis(150));
            drop(held);
        });

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(100, 3000),
        );

        assert!(matches!(launch, Ok(Launch::Owner(_))), "{launch:?}");
        releaser.join().unwrap();
    }

    #[test]
    fn a_lock_that_cannot_be_opened_is_a_lock_error_never_an_owner() {
        let missing_dir = tempfile::tempdir().unwrap();
        let lock_at_directory = tempfile::tempdir().unwrap();
        std::fs::create_dir(lock_at_directory.path().join(LOCK_NAME)).unwrap();
        let cases = [
            ("missing config dir", missing_dir.path().join("missing")),
            (
                "directory at the lock path",
                lock_at_directory.path().to_path_buf(),
            ),
        ];
        for (name, config_dir) in cases {
            let socket = missing_dir.path().join("app.sock");

            let launch = instance::forward_or_lock(
                &config_dir,
                LOCK_NAME,
                &socket,
                &message(),
                timeouts(100, 300),
            );

            assert!(
                matches!(launch, Err(LaunchError::Lock(_))),
                "{name}: {launch:?}"
            );
        }
    }

    #[test]
    fn a_listener_that_does_not_acknowledge_rejects_the_launch() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");
        let fake = fake_listener(&socket, |_| Some("nope".into()));

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(300, 300),
        );

        assert!(matches!(launch, Err(LaunchError::Rejected)), "{launch:?}");
        fake.join().unwrap();
    }

    #[test]
    fn an_instance_that_closes_unanswered_while_quitting_hands_over_the_lock() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");
        let held = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let listener = UnixListener::bind(&socket).unwrap();
        let quitting = thread::spawn(move || {
            let (stream, _) = listener.accept().unwrap();
            let mut line = String::new();
            BufReader::new(&stream).read_line(&mut line).unwrap();
            drop(stream);
            drop(listener);
            thread::sleep(Duration::from_millis(100));
            drop(held);
        });

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(300, 3000),
        );

        assert!(matches!(launch, Ok(Launch::Owner(_))), "{launch:?}");
        quitting.join().unwrap();
    }

    #[test]
    fn an_instance_that_keeps_closing_unanswered_ends_in_no_answer() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");
        let _held = instance::lock(dir.path(), LOCK_NAME).unwrap().unwrap();
        let listener = UnixListener::bind(&socket).unwrap();
        listener.set_nonblocking(true).unwrap();
        let stop = Arc::new(AtomicBool::new(false));
        let closer = {
            let stop = Arc::clone(&stop);
            thread::spawn(move || {
                while !stop.load(Ordering::SeqCst) {
                    match listener.accept() {
                        Ok((stream, _)) => drop(stream),
                        Err(_) => thread::sleep(Duration::from_millis(5)),
                    }
                }
            })
        };

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(300, 500),
        );

        stop.store(true, Ordering::SeqCst);
        closer.join().unwrap();
        assert!(matches!(launch, Err(LaunchError::NoAnswer)), "{launch:?}");
    }

    #[test]
    fn a_listener_that_never_answers_makes_the_instance_unreachable() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");
        let fake = fake_listener(&socket, |_| None);

        let launch = instance::forward_or_lock(
            dir.path(),
            LOCK_NAME,
            &socket,
            &message(),
            timeouts(100, 300),
        );

        assert!(
            matches!(launch, Err(LaunchError::Unreachable(_))),
            "{launch:?}"
        );
        fake.join().unwrap();
    }
}

mod unusable_reply {
    use super::*;

    #[test]
    fn a_reply_to_another_request_is_an_unusable_reply() {
        let dir = tempfile::tempdir().unwrap();
        let socket = dir.path().join("app.sock");
        let fake = fake_listener(&socket, |_| {
            Some(r#"{"id":"other","ok":true,"result":null}"#.into())
        });

        let error = ipc::request::<Msg, Value, String>(&socket, &Msg::Fail, LONG).unwrap_err();

        assert!(ipc::is_unusable_reply(&error), "{error:?}");
        assert_eq!(error.kind(), io::ErrorKind::InvalidData);
        assert_eq!(
            error.to_string(),
            "the running instance did not answer the request; it may be older than this command"
        );
        fake.join().unwrap();
    }

    #[test]
    fn a_plain_io_error_is_not_an_unusable_reply() {
        for error in [
            io::Error::other("x"),
            io::Error::from(io::ErrorKind::TimedOut),
            io::Error::new(io::ErrorKind::InvalidData, "bad"),
        ] {
            assert!(!ipc::is_unusable_reply(&error), "{error:?}");
        }
    }
}

mod keep_open {
    use super::*;

    #[test]
    fn the_hooks_lines_follow_the_reply_and_the_connection_ends_with_the_hook() {
        let f = fixture();

        let (outcome, mut reader) =
            ipc::open_request::<Msg, String, TestError>(&f.socket, &Msg::Stream, LONG)
                .unwrap()
                .unwrap();

        assert_eq!(outcome, Ok("streaming".to_string()));
        let mut lines = Vec::new();
        loop {
            let mut line = String::new();
            if reader.read_line(&mut line).unwrap() == 0 {
                break;
            }
            lines.push(line);
        }
        assert_eq!(lines, vec!["one\n".to_string(), "two\n".to_string()]);
        assert!(f.handler.hook_ran());
    }

    #[test]
    fn a_failed_request_skips_the_hook_and_closes_after_the_reply() {
        let f = fixture();

        let (outcome, mut reader) =
            ipc::open_request::<Msg, String, TestError>(&f.socket, &Msg::StreamFail, LONG)
                .unwrap()
                .unwrap();

        assert_eq!(outcome, Err(failed()));
        let mut rest = String::new();
        assert_eq!(reader.read_line(&mut rest).unwrap(), 0);
        assert!(!f.handler.hook_ran());
    }
}
