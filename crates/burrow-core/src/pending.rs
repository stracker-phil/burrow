//! Requests sent elsewhere (to the page, to a helper) under a fresh id, each waiting for the reply that
//! carries that id.

use std::collections::HashMap;
use std::fmt;
use std::sync::Mutex;
use std::time::Duration;

use tokio::sync::oneshot;

use crate::lock::MutexExt;

/// Why [`PendingReplies::ask`] has no reply; `E` is the error of the caller's `send`.
#[derive(Debug, PartialEq)]
pub enum NoReply<E> {
    /// `send` failed, so nobody was asked.
    NotSent(E),
    /// No reply came within the timeout; one that comes later finds no one waiting.
    TimedOut,
}

impl<E: fmt::Display> fmt::Display for NoReply<E> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotSent(e) => write!(f, "the request could not be sent: {e}"),
            Self::TimedOut => f.write_str("no reply came in time"),
        }
    }
}

impl<E: fmt::Debug + fmt::Display> std::error::Error for NoReply<E> {}

impl<E: fmt::Display> crate::error::Classified for NoReply<E> {
    fn class(&self) -> crate::error::ErrorClass {
        crate::error::ErrorClass::Unavailable
    }
}

/// The requests that wait for a reply, by id; `T` is the reply. One per kind of request, shared between
/// the code that asks and the command that takes the answers.
pub struct PendingReplies<T> {
    waiting: Mutex<HashMap<String, oneshot::Sender<T>>>,
}

impl<T> Default for PendingReplies<T> {
    fn default() -> Self {
        Self {
            waiting: Mutex::default(),
        }
    }
}

/// Takes the request off the list however `ask` ends, also when its future is dropped mid-wait.
struct Waiting<'a, T> {
    replies: &'a PendingReplies<T>,
    id: String,
}

impl<T> Drop for Waiting<'_, T> {
    fn drop(&mut self) {
        self.replies.waiting.lock_unpoisoned().remove(&self.id);
    }
}

impl<T> PendingReplies<T> {
    /// An empty list.
    pub fn new() -> Self {
        Self::default()
    }

    /// Sends the request with `send`, which gets its fresh, unguessable id, and waits at most `timeout`
    /// for the reply. The request is registered before `send` runs, so a reply that comes at once is not
    /// missed; a reply that comes after the timeout finds no one waiting.
    pub async fn ask<E>(
        &self,
        timeout: Duration,
        send: impl FnOnce(&str) -> Result<(), E>,
    ) -> Result<T, NoReply<E>> {
        let id = uuid::Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();
        self.waiting.lock_unpoisoned().insert(id.clone(), tx);
        let waiting = Waiting { replies: self, id };
        send(&waiting.id).map_err(NoReply::NotSent)?;
        // The sender leaves the list only through `answer`, which sends, or once `ask` ended: a closed
        // channel can only be the timeout.
        match tokio::time::timeout(timeout, rx).await {
            Ok(Ok(reply)) => Ok(reply),
            Ok(Err(_)) | Err(_) => Err(NoReply::TimedOut),
        }
    }

    /// Hands `reply` to the request waiting under `id`; `false` when none waits (answered, timed out,
    /// given up or unknown).
    pub fn answer(&self, id: &str, reply: T) -> bool {
        let Some(tx) = self.waiting.lock_unpoisoned().remove(id) else {
            return false;
        };
        tx.send(reply).is_ok()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    const LONG: Duration = Duration::from_secs(30);
    const SHORT: Duration = Duration::from_millis(20);

    #[tokio::test]
    async fn an_answer_under_the_handed_out_id_resolves_the_ask_and_a_second_one_finds_no_one() {
        let replies = PendingReplies::<u32>::new();
        let (id_tx, id_rx) = oneshot::channel::<String>();

        let asking = replies.ask(LONG, |id| {
            id_tx.send(id.to_string()).unwrap();
            Ok::<(), ()>(())
        });
        let answering = async {
            let id = id_rx.await.unwrap();
            let first = replies.answer(&id, 7);
            let second = replies.answer(&id, 8);
            (first, second)
        };
        let (reply, (first, second)) = tokio::join!(asking, answering);

        assert_eq!(reply, Ok(7));
        assert!(first);
        assert!(!second);
    }

    #[tokio::test]
    async fn a_reply_given_inside_send_is_received() {
        let replies = PendingReplies::<&str>::new();

        let reply = replies
            .ask(LONG, |id| {
                assert!(replies.answer(id, "at once"));
                Ok::<(), ()>(())
            })
            .await;

        assert_eq!(reply, Ok("at once"));
    }

    #[tokio::test]
    async fn a_failing_send_is_not_sent_and_leaves_nothing_waiting() {
        let replies = PendingReplies::<u32>::new();
        let handed_out = RefCell::new(String::new());

        let reply = replies
            .ask(LONG, |id| {
                *handed_out.borrow_mut() = id.to_string();
                Err("window closed")
            })
            .await;

        assert_eq!(reply, Err(NoReply::NotSent("window closed")));
        assert!(!replies.answer(&handed_out.borrow(), 1));
    }

    #[tokio::test]
    async fn a_timeout_gives_timed_out_and_a_later_answer_finds_no_one() {
        let replies = PendingReplies::<u32>::new();
        let handed_out = RefCell::new(String::new());

        let reply = replies
            .ask(SHORT, |id| {
                *handed_out.borrow_mut() = id.to_string();
                Ok::<(), ()>(())
            })
            .await;

        assert_eq!(reply, Err(NoReply::TimedOut));
        assert!(!replies.answer(&handed_out.borrow(), 1));
    }

    #[test]
    fn no_reply_texts_are_given_and_the_error_is_unavailable() {
        use crate::error::{Classified, ErrorClass};

        let timed_out = NoReply::<&str>::TimedOut;
        let not_sent = NoReply::NotSent("closed");

        assert!(!timed_out.to_string().is_empty());
        assert!(not_sent.to_string().contains("closed"));
        assert_eq!(timed_out.class(), ErrorClass::Unavailable);
        assert_eq!(not_sent.class(), ErrorClass::Unavailable);
    }

    #[test]
    fn an_unknown_id_is_not_answered() {
        let replies = PendingReplies::<u32>::new();

        assert!(!replies.answer("no-such-id", 1));
        assert!(!replies.answer("", 1));
    }

    #[tokio::test]
    async fn a_dropped_ask_future_leaves_nothing_waiting() {
        let replies = PendingReplies::<u32>::new();
        let handed_out = RefCell::new(String::new());

        let given_up = tokio::time::timeout(
            SHORT,
            replies.ask(LONG, |id| {
                *handed_out.borrow_mut() = id.to_string();
                Ok::<(), ()>(())
            }),
        )
        .await;

        assert!(given_up.is_err());
        assert!(!handed_out.borrow().is_empty());
        assert!(!replies.answer(&handed_out.borrow(), 1));
    }

    #[tokio::test]
    async fn every_ask_gets_its_own_id_and_its_own_reply() {
        let replies = PendingReplies::<&str>::new();
        let ids = RefCell::new(Vec::<String>::new());

        let first = replies.ask(LONG, |id| {
            ids.borrow_mut().push(id.to_string());
            Ok::<(), ()>(())
        });
        let second = replies.ask(LONG, |id| {
            ids.borrow_mut().push(id.to_string());
            Ok::<(), ()>(())
        });
        let answering = async {
            while ids.borrow().len() < 2 {
                tokio::task::yield_now().await;
            }
            let ids = ids.borrow().clone();
            assert_ne!(ids[0], ids[1]);
            assert!(replies.answer(&ids[1], "for the second"));
            assert!(replies.answer(&ids[0], "for the first"));
        };
        let (first, second, ()) = tokio::join!(first, second, answering);

        assert_eq!(first, Ok("for the first"));
        assert_eq!(second, Ok("for the second"));
    }
}
