//! The running app's side of a CLI request that ends the app (`burrow_core::remote`).

use burrow_core::remote::QUIT_DELAY;
use tauri::{AppHandle, Runtime};

/// Exits the app `QUIT_DELAY` after now, so the reply to `quit` reaches the sender first; the handler
/// answers right after calling it.
pub fn quit_after_reply<R: Runtime>(app: AppHandle<R>) {
    std::thread::spawn(move || {
        std::thread::sleep(QUIT_DELAY);
        app.exit(0);
    });
}
