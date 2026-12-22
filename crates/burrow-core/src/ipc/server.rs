//! The listening side: the running app binds the socket and answers every connection.

use std::fmt::Display;
use std::io;
use std::os::unix::fs::{FileTypeExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::Path;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Take};
use tokio::net::unix::{OwnedReadHalf, OwnedWriteHalf};
use tokio::sync::Semaphore;

use super::{ACK, MAX_MESSAGE_BYTES};
use crate::fs::create_private_dir;
use crate::instance::InstanceLock;
use crate::log_text::sanitize_log_text;

const ACCEPT_BACKOFF: Duration = Duration::from_millis(100);

/// Connections served at once, kept-open ones included; more are closed unanswered, so idle clients
/// can't use up the app's file descriptors.
pub const MAX_CONNECTIONS: usize = 32;

/// Takes over a connection after its reply was written; the connection closes when the future ends.
pub type KeepOpen =
    Box<dyn FnOnce(tokio::net::UnixStream) -> Pin<Box<dyn Future<Output = ()> + Send>> + Send>;

/// The app's side of the socket: its message, result and error types and what it does with a message.
pub trait Handler: Send + Sync + 'static {
    /// Every request another process can make. A line that is an object with a string `id` and a
    /// `message` key is read as a request, so a one-way message must not have that shape (a struct or
    /// internally tagged enum with its own `id` and `message` fields); send such a message as a request.
    type Message: DeserializeOwned + Send;
    /// What a handled request sends back as `result`.
    type Result: Serialize + Send;
    /// What a failed request sends back as `error`, in the family's `{ kind, message }` shape; its
    /// `Display` text is logged for a failed one-way message.
    type Error: Serialize + Display + Send;

    /// The message's variant name for the log; never its contents.
    fn kind(message: &Self::Message) -> &'static str;

    /// Handles one message; a request's client gets the outcome as its reply.
    fn handle(
        &self,
        message: Self::Message,
    ) -> impl Future<Output = Result<Self::Result, Self::Error>> + Send;

    /// The error a client gets when its line is not a message this build knows.
    fn malformed(&self) -> Self::Error;

    /// Called before a request is handled; `Some` gets the connection once an `ok` reply is written
    /// (a stream of changes). Bytes the client sent after its request line are dropped.
    fn keep_open(&self, _message: &Self::Message) -> Option<KeepOpen> {
        None
    }
}

/// Binds the socket with mode 0600 in a folder made 0700, replacing a stale file but never a live
/// listener; only the holder of the instance lock may do that. The listener is a blocking std one, so
/// it can be made outside the async runtime. The socket file stays after the app quits; the next owner
/// replaces it.
pub fn bind(socket: &Path, _lock: &InstanceLock) -> io::Result<UnixListener> {
    if let Some(dir) = socket.parent().filter(|dir| !dir.as_os_str().is_empty()) {
        create_private_dir(dir)?;
    }
    match UnixStream::connect(socket) {
        Ok(_) => {
            return Err(io::Error::new(
                io::ErrorKind::AddrInUse,
                "another instance is listening on the socket",
            ));
        }
        Err(e) if e.kind() == io::ErrorKind::ConnectionRefused => {
            if !std::fs::symlink_metadata(socket)?.file_type().is_socket() {
                return Err(e);
            }
            std::fs::remove_file(socket)?;
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e),
    }
    let listener = UnixListener::bind(socket)?;
    listener.set_nonblocking(true)?;
    std::fs::set_permissions(socket, std::fs::Permissions::from_mode(0o600))?;
    Ok(listener)
}

/// Answers every connection on the listener through `handler` until the task is dropped; a client gets
/// `read_timeout` to send its line and to take the answer (a `keep_open` stream has no limit).
pub async fn serve<H: Handler>(listener: UnixListener, handler: H, read_timeout: Duration) {
    let listener = match tokio::net::UnixListener::from_std(listener) {
        Ok(listener) => listener,
        Err(e) => {
            log::error!("Cannot serve IPC socket: {e}");
            return;
        }
    };
    let handler = Arc::new(handler);
    let free = Arc::new(Semaphore::new(MAX_CONNECTIONS));
    // One log line per run of failures or refusals, not one per connection.
    let mut accept_failing = false;
    let mut refusing = false;
    loop {
        let (stream, _) = match listener.accept().await {
            Ok(connection) => connection,
            Err(e) => {
                if !accept_failing {
                    log::warn!("IPC accept failed: {e}");
                }
                accept_failing = true;
                tokio::time::sleep(ACCEPT_BACKOFF).await;
                continue;
            }
        };
        accept_failing = false;
        let Ok(permit) = Arc::clone(&free).try_acquire_owned() else {
            if !refusing {
                log::warn!("IPC connections refused: {MAX_CONNECTIONS} are open");
            }
            refusing = true;
            continue;
        };
        refusing = false;
        let handler = Arc::clone(&handler);
        tokio::spawn(async move {
            handle_connection(stream, handler, read_timeout).await;
            drop(permit);
        });
    }
}

type Reader = BufReader<Take<OwnedReadHalf>>;

enum Incoming<M> {
    OneWay(M),
    Request { id: String, message: M },
    Malformed { id: String },
}

#[derive(Serialize)]
struct Reply<'a, R, E> {
    id: &'a str,
    ok: bool,
    result: Option<R>,
    error: Option<E>,
}

impl<'a, R, E> Reply<'a, R, E> {
    fn new(id: &'a str, outcome: Result<R, E>) -> Self {
        let (result, error) = match outcome {
            Ok(result) => (Some(result), None),
            Err(error) => (None, Some(error)),
        };
        Self {
            id,
            ok: error.is_none(),
            result,
            error,
        }
    }
}

async fn handle_connection<H: Handler>(
    stream: tokio::net::UnixStream,
    handler: Arc<H>,
    read_timeout: Duration,
) {
    let (line, reader, mut write) = match tokio::time::timeout(read_timeout, receive(stream)).await
    {
        Ok(Some(received)) => received,
        Ok(None) => return,
        Err(_) => {
            log::warn!("IPC client timed out");
            return;
        }
    };
    match parse::<H::Message>(&line) {
        Incoming::OneWay(message) => {
            write_line(&mut write, ACK, read_timeout).await;
            let kind = H::kind(&message);
            if let Err(e) = handler.handle(message).await {
                log::warn!(
                    "Handling {kind} from another process failed: {}",
                    sanitize_log_text(&e.to_string())
                );
            }
        }
        Incoming::Request { id, message } => {
            // Asked before the reply is built, so a stream misses no change between the two.
            let keep_open = handler.keep_open(&message);
            let outcome = handler.handle(message).await;
            let ok = outcome.is_ok();
            let written = write_reply(&mut write, &id, outcome, read_timeout).await;
            if ok
                && written
                && let Some(keep_open) = keep_open
                && let Ok(stream) = reader.into_inner().into_inner().reunite(write)
            {
                keep_open(stream).await;
            }
        }
        Incoming::Malformed { id } => {
            let outcome = Err::<H::Result, _>(handler.malformed());
            write_reply(&mut write, &id, outcome, read_timeout).await;
        }
    }
}

async fn write_reply<R: Serialize, E: Serialize>(
    write: &mut OwnedWriteHalf,
    id: &str,
    outcome: Result<R, E>,
    timeout: Duration,
) -> bool {
    let line = serde_json::to_string(&Reply::new(id, outcome));
    match line {
        Ok(line) => write_line(write, &line, timeout).await,
        Err(e) => {
            log::warn!("IPC reply not serializable: {:?}", e.classify());
            false
        }
    }
}

/// A client that does not read a reply larger than the socket buffer is dropped after `timeout`, so it
/// cannot hold a connection slot.
async fn write_line(write: &mut OwnedWriteHalf, line: &str, timeout: Duration) -> bool {
    let written =
        tokio::time::timeout(timeout, write.write_all(format!("{line}\n").as_bytes())).await;
    match written {
        Ok(Ok(())) => return true,
        Ok(Err(e)) => log::debug!("IPC reply failed: {e}"),
        Err(_) => log::debug!("IPC reply timed out"),
    }
    false
}

/// Reads the client's line; `None` when the client is refused.
async fn receive(stream: tokio::net::UnixStream) -> Option<(String, Reader, OwnedWriteHalf)> {
    if !same_user(&stream) {
        log::warn!("Refusing IPC connection from another user");
        return None;
    }
    let (read, write) = stream.into_split();
    let mut line = String::new();
    let mut reader = BufReader::new(read.take(MAX_MESSAGE_BYTES));
    if let Err(e) = reader.read_line(&mut line).await {
        log::warn!("IPC read failed: {e}");
        return None;
    }
    if !line.ends_with('\n') {
        log::warn!(
            "Ignoring incomplete or oversized IPC message ({} bytes)",
            line.len()
        );
        return None;
    }
    Some((line, reader, write))
}

/// A line with an `id` and a `message` is a request; anything else is tried as a one-way message.
fn parse<M: DeserializeOwned>(line: &str) -> Incoming<M> {
    let (id, message) = match serde_json::from_str::<Value>(line) {
        Ok(Value::Object(mut fields))
            if fields.get("id").is_some_and(Value::is_string) && fields.contains_key("message") =>
        {
            let id = match fields.remove("id") {
                Some(Value::String(id)) => id,
                _ => String::new(),
            };
            (Some(id), fields.remove("message").unwrap_or_default())
        }
        Ok(message) => (None, message),
        Err(e) => return malformed(line, &e, None),
    };
    match (serde_json::from_value::<M>(message), id) {
        (Ok(message), Some(id)) => Incoming::Request { id, message },
        (Ok(message), None) => Incoming::OneWay(message),
        (Err(e), id) => malformed(line, &e, id),
    }
}

fn malformed<M>(line: &str, error: &serde_json::Error, id: Option<String>) -> Incoming<M> {
    // Not serde's own message: it quotes the line it stumbled over.
    log::warn!(
        "Malformed IPC message: {:?}, {} bytes",
        error.classify(),
        line.len()
    );
    Incoming::Malformed {
        id: id.unwrap_or_default(),
    }
}

fn same_user(stream: &tokio::net::UnixStream) -> bool {
    // SAFETY: getuid has no preconditions and cannot fail.
    let uid = unsafe { libc::getuid() };
    stream.peer_cred().is_ok_and(|peer| peer.uid() == uid)
}
