//! What a launch asks of the page (opened files, links, command line messages), held until the page says
//! it listens: the first launch arrives before the page has loaded, and an event emitted then is lost.

use std::collections::VecDeque;
use std::sync::Mutex;

use crate::lock::MutexExt;

/// Messages for the page in the order they were sent; `T` is the app's own launch message. While the page
/// does not listen they are held; once it does they are delivered in order, and later ones go straight
/// through. Delivery is the caller's closure (an event emitted to the window), so the queue knows no
/// window.
pub struct LaunchQueue<T> {
    state: Mutex<State<T>>,
}

struct State<T> {
    held: VecDeque<T>,
    listening: bool,
    /// One caller delivers at a time, so messages arrive in order without a lock held across `deliver`.
    delivering: bool,
}

impl<T> Default for LaunchQueue<T> {
    fn default() -> Self {
        Self {
            state: Mutex::new(State {
                held: VecDeque::new(),
                listening: false,
                delivering: false,
            }),
        }
    }
}

/// Ends a delivery turn also when `deliver` panics, so the queue is not stuck.
struct Turn<'a, T>(&'a LaunchQueue<T>);

impl<T> Drop for Turn<'_, T> {
    fn drop(&mut self) {
        self.0.state.lock_unpoisoned().delivering = false;
    }
}

impl<T> LaunchQueue<T> {
    /// An empty queue whose page does not listen yet.
    pub fn new() -> Self {
        Self::default()
    }

    /// Sends `message` to the page: delivered now when the page listens, held otherwise. `deliver` may
    /// also get messages other callers sent just before, or none when another caller is delivering and
    /// takes this one along; either way every message is delivered once, in the order sent. `deliver`
    /// runs without the queue's lock.
    pub fn send(&self, message: T, deliver: impl FnMut(T)) {
        self.state.lock_unpoisoned().held.push_back(message);
        self.deliver_held(deliver);
    }

    /// The page says it listens: what was held is delivered in the order sent, and from now on
    /// [`send`](Self::send) delivers at once. Safe to call again (a reloaded page).
    pub fn listen(&self, deliver: impl FnMut(T)) {
        self.state.lock_unpoisoned().listening = true;
        self.deliver_held(deliver);
    }

    /// The page stopped listening (it reloads, its window closed): messages are held again until the
    /// next [`listen`](Self::listen).
    pub fn hold(&self) {
        self.state.lock_unpoisoned().listening = false;
    }

    /// Takes the held messages in the order sent, for a page that asks for them (a command it calls once it
    /// loaded) instead of listening for events; whether the queue listens stays as it is.
    pub fn take_held(&self) -> Vec<T> {
        self.state.lock_unpoisoned().held.drain(..).collect()
    }

    /// Whether messages go straight through right now.
    pub fn is_listening(&self) -> bool {
        self.state.lock_unpoisoned().listening
    }

    fn deliver_held(&self, mut deliver: impl FnMut(T)) {
        loop {
            let next = {
                let mut state = self.state.lock_unpoisoned();
                if !state.listening || state.delivering {
                    return;
                }
                let Some(next) = state.held.pop_front() else {
                    return;
                };
                state.delivering = true;
                next
            };
            let _turn = Turn(self);
            deliver(next);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    type Log = RefCell<Vec<&'static str>>;

    fn record(log: &Log) -> impl FnMut(&'static str) + '_ {
        |message| log.borrow_mut().push(message)
    }

    fn seen(log: &Log) -> Vec<&'static str> {
        log.borrow().clone()
    }

    #[test]
    fn nothing_is_delivered_before_the_page_listens() {
        let queue = LaunchQueue::new();
        let log = Log::default();

        queue.send("open a.txt", record(&log));
        queue.send("open b.txt", record(&log));

        assert_eq!(seen(&log), Vec::<&str>::new());
        assert!(!queue.is_listening());
    }

    #[test]
    fn listen_delivers_everything_held_in_the_order_sent_once() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.send("first", record(&log));
        queue.send("second", record(&log));
        queue.send("third", record(&log));

        queue.listen(record(&log));
        queue.listen(record(&log));

        assert_eq!(seen(&log), ["first", "second", "third"]);
    }

    #[test]
    fn listen_without_anything_held_delivers_nothing() {
        let queue = LaunchQueue::<&str>::new();
        let log = Log::default();

        queue.listen(record(&log));

        assert_eq!(seen(&log), Vec::<&str>::new());
        assert!(queue.is_listening());
    }

    #[test]
    fn once_listening_send_delivers_at_once() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.listen(record(&log));

        queue.send("one", record(&log));
        assert_eq!(seen(&log), ["one"]);

        queue.send("two", record(&log));
        assert_eq!(seen(&log), ["one", "two"]);
    }

    #[test]
    fn after_hold_messages_are_held_until_the_next_listen() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.listen(record(&log));
        queue.send("before", record(&log));

        queue.hold();
        queue.send("while away", record(&log));
        queue.send("still away", record(&log));

        assert_eq!(seen(&log), ["before"]);
        assert!(!queue.is_listening());

        queue.listen(record(&log));

        assert_eq!(seen(&log), ["before", "while away", "still away"]);
        assert!(queue.is_listening());
    }

    #[test]
    fn is_listening_follows_listen_and_hold() {
        let queue = LaunchQueue::<&str>::new();
        let mut states = vec![queue.is_listening()];

        queue.listen(|_| {});
        states.push(queue.is_listening());
        queue.hold();
        states.push(queue.is_listening());
        queue.listen(|_| {});
        states.push(queue.is_listening());

        assert_eq!(states, [false, true, false, true]);
    }

    #[test]
    fn take_held_returns_the_held_messages_in_order_and_empties_the_queue() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.send("first", record(&log));
        queue.send("second", record(&log));

        assert_eq!(queue.take_held(), ["first", "second"]);
        assert_eq!(queue.take_held(), Vec::<&str>::new());

        queue.listen(record(&log));
        assert_eq!(seen(&log), Vec::<&str>::new());
    }

    #[test]
    fn take_held_leaves_is_listening_as_it_was() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.send("first", record(&log));

        queue.take_held();
        assert!(!queue.is_listening());

        queue.listen(record(&log));
        queue.take_held();
        assert!(queue.is_listening());
    }

    #[test]
    fn while_listening_take_held_has_nothing_because_messages_go_straight_through() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.listen(record(&log));

        queue.send("one", record(&log));

        assert_eq!(queue.take_held(), Vec::<&str>::new());
        assert_eq!(seen(&log), ["one"]);
    }

    #[test]
    fn a_send_made_inside_deliver_arrives_after_the_current_message() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.listen(record(&log));

        queue.send("outer", |message| {
            log.borrow_mut().push(message);
            if message == "outer" {
                queue.send("nested", |message| log.borrow_mut().push(message));
                log.borrow_mut().push("outer done");
            }
        });

        assert_eq!(seen(&log), ["outer", "outer done", "nested"]);
    }

    #[test]
    fn the_queue_still_delivers_after_a_deliver_panicked() {
        let queue = LaunchQueue::new();
        let log = Log::default();
        queue.listen(record(&log));

        let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            queue.send("boom", |_| panic!("window gone"));
        }));
        queue.send("after", record(&log));

        assert!(outcome.is_err());
        assert_eq!(seen(&log), ["after"]);
    }
}
