//! A long-running background loop that starts again after a panic, so one bug costs a moment of that loop, not
//! the feature until the next launch.

use std::future::Future;
use std::time::Duration;

/// Runs `task` and starts it again `delay` after each panic; a run that returns ends it. Each run is a task of
/// its own on the current Tokio runtime, so a panic stays inside it. Await it inside the app's spawned task,
/// after any one-time setup the loop needs first.
pub async fn restart_on_panic<F, Fut>(name: &'static str, delay: Duration, mut task: F)
where
    F: FnMut() -> Fut,
    Fut: Future<Output = ()> + Send + 'static,
{
    loop {
        match tokio::spawn(task()).await {
            Err(e) if e.is_panic() => {
                log::error!("The {name} task panicked; restarting it");
                tokio::time::sleep(delay).await;
            }
            _ => return,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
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
