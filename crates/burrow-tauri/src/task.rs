//! Background loops on Tauri's runtime that restart after a panic (`burrow_core::task`).

use std::future::Future;
use std::time::Duration;

const RESTART_DELAY: Duration = Duration::from_secs(1);

/// Spawns `task` on Tauri's async runtime and starts it again `RESTART_DELAY` after each panic; a run that returns
/// is done.
pub fn supervise<F, Fut>(name: &'static str, task: F)
where
    F: FnMut() -> Fut + Send + 'static,
    Fut: Future<Output = ()> + Send + 'static,
{
    tauri::async_runtime::spawn(burrow_core::task::restart_on_panic(
        name,
        RESTART_DELAY,
        task,
    ));
}
