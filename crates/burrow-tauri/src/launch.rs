//! What a launch, a link or the command line asks of the page, held in `burrow_core::launch::LaunchQueue`
//! until the page listens and then emitted to its window. The app keeps its own event type and decides
//! which messages make one and whether the window shows.

use burrow_core::launch::LaunchQueue;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};

/// The app's launch events for one window, as Tauri state: `app.manage(PageLaunches::<LaunchEvent>::new(
/// "main", "launch"))`. The page calls the app's `launch_listen` command once it listens for `event`, and
/// the app's page-load handler calls `hold` when the page loads again.
pub struct PageLaunches<T> {
    queue: LaunchQueue<T>,
    window: String,
    event: String,
}

impl<T: Serialize + Clone> PageLaunches<T> {
    /// Events go to the window labelled `window` under the name `event`.
    pub fn new(window: impl Into<String>, event: impl Into<String>) -> Self {
        Self {
            queue: LaunchQueue::new(),
            window: window.into(),
            event: event.into(),
        }
    }

    /// Hands the page `event` now when it listens, else once it does; the window is left as it is.
    pub fn send<R: Runtime>(&self, app: &AppHandle<R>, event: T) {
        self.queue.send(event, |event| self.deliver(app, event));
    }

    /// The page listens: what was held reaches it in the order sent. The body of the app's `launch_listen`.
    pub fn listen<R: Runtime>(&self, app: &AppHandle<R>) {
        self.queue.listen(|event| self.deliver(app, event));
    }

    /// The page loads again: events wait for its next `listen`.
    pub fn hold(&self) {
        self.queue.hold();
    }

    fn deliver<R: Runtime>(&self, app: &AppHandle<R>, event: T) {
        if let Err(e) = app.emit_to(self.window.as_str(), &self.event, event) {
            log::warn!("Couldn't hand the page a launch event: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use serde::Deserialize;
    use tauri::Listener;
    use tauri::test::{MockRuntime, mock_app};

    use super::*;

    #[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
    #[serde(tag = "type", rename_all = "camelCase")]
    enum Event {
        Activate,
        Open { id: String },
    }

    fn received(app: &tauri::App<MockRuntime>) -> Arc<Mutex<Vec<Event>>> {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let into = Arc::clone(&seen);
        app.listen_any("launch", move |event| {
            into.lock()
                .unwrap()
                .push(serde_json::from_str(event.payload()).unwrap());
        });
        seen
    }

    fn open(id: &str) -> Event {
        Event::Open { id: id.into() }
    }

    #[test]
    fn events_wait_for_the_page_and_then_arrive_in_order() {
        let app = mock_app();
        let seen = received(&app);
        let launches = PageLaunches::new("main", "launch");

        launches.send(app.handle(), open("NW-1"));
        launches.send(app.handle(), Event::Activate);
        assert_eq!(*seen.lock().unwrap(), vec![]);

        launches.listen(app.handle());
        assert_eq!(*seen.lock().unwrap(), vec![open("NW-1"), Event::Activate]);

        launches.send(app.handle(), open("NW-2"));
        assert_eq!(seen.lock().unwrap().last(), Some(&open("NW-2")));
    }

    #[test]
    fn a_page_that_loads_again_gets_what_was_sent_meanwhile_once_it_listens() {
        let app = mock_app();
        let seen = received(&app);
        let launches = PageLaunches::new("main", "launch");
        launches.listen(app.handle());

        launches.hold();
        launches.send(app.handle(), open("NW-3"));
        assert_eq!(*seen.lock().unwrap(), vec![]);

        launches.listen(app.handle());
        launches.listen(app.handle());
        assert_eq!(*seen.lock().unwrap(), vec![open("NW-3")]);
    }
}
