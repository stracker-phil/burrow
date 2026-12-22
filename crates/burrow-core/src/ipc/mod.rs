//! One app, one process: a second process of the app's binary sends its request over a Unix socket
//! (mode 0600, same user only) to the running app and exits.
//!
//! One JSON line per connection. A bare message (the one-way form) is acknowledged with the line `ok`
//! before it is handled; `{ "id", "message" }` is answered with one `{ "id", "ok", "result", "error" }`
//! line once it is handled. The message, result and error types are the app's.

mod client;
mod server;

pub(crate) use client::{Attempt, attempt_forward};
pub use client::{Forward, OpenReply, is_unusable_reply, open_request, request, try_forward};
pub use server::{Handler, KeepOpen, MAX_CONNECTIONS, bind, serve};

/// The longest request line the server reads, its line break included; a longer one gets no answer.
pub const MAX_MESSAGE_BYTES: u64 = 64 * 1024;

const ACK: &str = "ok";
