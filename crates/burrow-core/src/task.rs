//! A long-running background loop that starts again after a panic, so one bug costs a moment of that loop, not
//! the feature until the next launch.

use std::future::Future;
use std::time::Duration;

use crate::log_text::sanitize_log_text;
use crate::panic_log::panic_message;

/// Runs `task` and starts it again `delay` after each panic; a run that returns ends it. Each run is a task of
/// its own on the current Tokio runtime, so a panic stays inside it. Await it inside the app's spawned task,
/// after any one-time setup the loop needs first; dropping or aborting it stops the current run too.
pub async fn restart_on_panic<F, Fut>(name: &'static str, delay: Duration, mut task: F)
where
    F: FnMut() -> Fut,
    Fut: Future<Output = ()> + Send + 'static,
{
    loop {
        let mut run = AbortOnDrop {
            handle: tokio::spawn(task()),
        };
        match (&mut run.handle).await {
            Err(e) if e.is_panic() => {
                let payload = e.into_panic();
                log::error!(
                    "The {name} task panicked ({}); restarting it",
                    sanitize_log_text(panic_message(&*payload))
                );
                tokio::time::sleep(delay).await;
            }
            _ => return,
        }
    }
}

/// Tokio's handle lets the task run on when dropped; the loop's run must end with the loop.
struct AbortOnDrop {
    handle: tokio::task::JoinHandle<()>,
}

impl Drop for AbortOnDrop {
    fn drop(&mut self) {
        self.handle.abort();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};

    #[tokio::test]
    async fn a_task_that_panics_is_started_again() {
        let runs = Arc::new(Mutex::new(Vec::new()));
        let record = runs.clone();

        restart_on_panic("test", Duration::ZERO, move || {
            let record = record.clone();
            async move {
                let first = {
                    let mut runs = record.lock().unwrap();
                    runs.push("started");
                    runs.len() == 1
                };
                if first {
                    panic!("first run fails");
                }
                record.lock().unwrap().push("finished");
            }
        })
        .await;

        assert_eq!(
            *runs.lock().unwrap(),
            vec!["started", "started", "finished"]
        );
    }

    struct SetOnDrop(Arc<AtomicBool>);

    impl Drop for SetOnDrop {
        fn drop(&mut self) {
            self.0.store(true, Ordering::SeqCst);
        }
    }

    #[tokio::test]
    async fn aborting_the_loop_stops_the_run_in_progress() {
        let stopped = Arc::new(AtomicBool::new(false));
        let (started_tx, started_rx) = tokio::sync::oneshot::channel();
        let started_tx = Arc::new(Mutex::new(Some(started_tx)));
        let flag = stopped.clone();

        let outer = tokio::spawn(restart_on_panic("test", Duration::ZERO, move || {
            let guard = SetOnDrop(flag.clone());
            let started = started_tx.lock().unwrap().take();
            async move {
                let _guard = guard;
                if let Some(started) = started {
                    let _ = started.send(());
                }
                std::future::pending::<()>().await;
            }
        }));
        started_rx.await.unwrap();
        assert!(!stopped.load(Ordering::SeqCst));

        outer.abort();
        let _ = outer.await;
        for _ in 0..100 {
            if stopped.load(Ordering::SeqCst) {
                break;
            }
            tokio::task::yield_now().await;
        }

        assert!(stopped.load(Ordering::SeqCst));
    }

    #[tokio::test]
    async fn a_task_that_returns_is_not_started_again() {
        let runs = Arc::new(Mutex::new(Vec::new()));
        let record = runs.clone();

        restart_on_panic("test", Duration::ZERO, move || {
            let record = record.clone();
            async move {
                record.lock().unwrap().push("ran");
            }
        })
        .await;

        assert_eq!(*runs.lock().unwrap(), vec!["ran"]);
    }
}
