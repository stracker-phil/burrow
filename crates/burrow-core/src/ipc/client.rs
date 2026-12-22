//! The sending side: a second process forwards a message or asks a request.

use std::io::{self, BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::time::Duration;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use super::{ACK, MAX_MESSAGE_BYTES};

/// `Forward` with `Closed` told apart, for a launch that waits for a quitting instance.
pub(crate) enum Attempt {
    Delivered,
    NoInstance,
    /// The instance closed the connection without an answer: it is quitting or at its connection cap.
    Closed,
    Rejected,
}

/// What became of a one-way message.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Forward {
    /// A running instance acknowledged the message.
    Delivered,
    /// Nothing listens on the socket; this process may become the app.
    NoInstance,
    /// An instance listens but did not acknowledge the message.
    Rejected,
}

#[derive(Serialize)]
struct Request<'a, M> {
    id: &'a str,
    message: &'a M,
}

#[derive(Deserialize)]
struct Reply<E> {
    id: String,
    ok: bool,
    #[serde(default)]
    result: serde_json::Value,
    error: Option<E>,
}

fn no_listener(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
    )
}

/// The answer was no reply to the request, likely from an older instance; told apart by
/// [`is_unusable_reply`] so the app can say it in its own words.
#[derive(Debug)]
struct UnusableReply;

impl std::fmt::Display for UnusableReply {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "the running instance did not answer the request; it may be older than this command"
        )
    }
}

impl std::error::Error for UnusableReply {}

fn unusable_reply() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, UnusableReply)
}

/// Whether a `request` error means the instance answered with something that is no reply to it
/// (an older version), as opposed to a socket error.
pub fn is_unusable_reply(e: &io::Error) -> bool {
    e.get_ref().is_some_and(|inner| inner.is::<UnusableReply>())
}

/// Sends `value` as one line and reads the answer line, keeping the connection for any lines after it;
/// `None` when nothing listens. A line the server would not read is `InvalidInput`.
fn exchange(
    socket: &Path,
    value: &impl Serialize,
    timeout: Duration,
) -> io::Result<Option<(String, BufReader<UnixStream>)>> {
    let mut stream = match UnixStream::connect(socket) {
        Ok(stream) => stream,
        Err(e) if no_listener(&e) => return Ok(None),
        Err(e) => return Err(e),
    };
    stream.set_read_timeout(Some(timeout))?;
    stream.set_write_timeout(Some(timeout))?;
    let mut line = serde_json::to_string(value).map_err(io::Error::other)?;
    line.push('\n');
    if line.len() as u64 > MAX_MESSAGE_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("the message is longer than {MAX_MESSAGE_BYTES} bytes"),
        ));
    }
    stream.write_all(line.as_bytes())?;
    let mut answer = String::new();
    let mut reader = BufReader::new(stream);
    reader.read_line(&mut answer)?;
    Ok(Some((answer, reader)))
}

/// Hands a one-way message to the running instance, waiting up to `timeout` for its acknowledgement; a
/// timeout or other socket error is an `Err`, because an instance may be alive but hung.
pub fn try_forward<M: Serialize>(
    socket: &Path,
    message: &M,
    timeout: Duration,
) -> io::Result<Forward> {
    Ok(match attempt_forward(socket, message, timeout)? {
        Attempt::Delivered => Forward::Delivered,
        Attempt::NoInstance => Forward::NoInstance,
        Attempt::Closed | Attempt::Rejected => Forward::Rejected,
    })
}

/// `try_forward` with an unanswered connection, or one reset or broken while writing or reading, as
/// `Closed`.
pub(crate) fn attempt_forward<M: Serialize>(
    socket: &Path,
    message: &M,
    timeout: Duration,
) -> io::Result<Attempt> {
    match exchange(socket, message, timeout) {
        Ok(None) => Ok(Attempt::NoInstance),
        Ok(Some((answer, _))) if answer.trim() == ACK => Ok(Attempt::Delivered),
        Ok(Some((answer, _))) if answer.is_empty() => Ok(Attempt::Closed),
        Ok(Some(_)) => Ok(Attempt::Rejected),
        Err(e) if closed(&e) => Ok(Attempt::Closed),
        Err(e) => Err(e),
    }
}

fn closed(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::ConnectionReset
            | io::ErrorKind::BrokenPipe
            | io::ErrorKind::ConnectionAborted
    )
}

/// Asks the running instance and waits up to `timeout` for the handler's outcome; `None` when nothing
/// listens, `InvalidData` when the answer is not a reply to this request.
pub fn request<M, R, E>(
    socket: &Path,
    message: &M,
    timeout: Duration,
) -> io::Result<Option<Result<R, E>>>
where
    M: Serialize,
    R: DeserializeOwned,
    E: DeserializeOwned,
{
    Ok(send_request(socket, message, timeout)?.map(|(outcome, _)| outcome))
}

/// A reply together with its connection, which goes on to carry a stream's lines.
pub type OpenReply<R, E> = (Result<R, E>, BufReader<UnixStream>);

/// Like `request`, and also returns the connection, without a read timeout, for the lines a server's
/// `Handler::keep_open` writes after the reply.
pub fn open_request<M, R, E>(
    socket: &Path,
    message: &M,
    timeout: Duration,
) -> io::Result<Option<OpenReply<R, E>>>
where
    M: Serialize,
    R: DeserializeOwned,
    E: DeserializeOwned,
{
    let Some((outcome, reader)) = send_request(socket, message, timeout)? else {
        return Ok(None);
    };
    // macOS refuses this once the server closed the connection; the reader then just ends.
    let _ = reader.get_ref().set_read_timeout(None);
    Ok(Some((outcome, reader)))
}

fn send_request<M, R, E>(
    socket: &Path,
    message: &M,
    timeout: Duration,
) -> io::Result<Option<OpenReply<R, E>>>
where
    M: Serialize,
    R: DeserializeOwned,
    E: DeserializeOwned,
{
    let id = uuid::Uuid::new_v4().to_string();
    let request = Request { id: &id, message };
    let Some((answer, reader)) = exchange(socket, &request, timeout)? else {
        return Ok(None);
    };
    let reply = serde_json::from_str::<Reply<E>>(&answer)
        .ok()
        .filter(|reply| reply.id == id)
        .ok_or_else(unusable_reply)?;
    let outcome = match (reply.ok, reply.error) {
        (true, _) => Ok(serde_json::from_value(reply.result).map_err(|_| unusable_reply())?),
        (false, Some(error)) => Err(error),
        (false, None) => return Err(unusable_reply()),
    };
    Ok(Some((outcome, reader)))
}
