//! Panics in the log: a Finder-launched app has no terminal, so a panic's stderr line is seen by no one.

use std::panic::{self, PanicHookInfo};
use std::sync::Once;

static INSTALLED: Once = Once::new();

/// Logs every panic as an error with its message, place and thread, then runs the hook that was there before
/// (the default one prints to stderr). Installed once, however often it is called.
pub fn log_panics() {
    INSTALLED.call_once(|| {
        let previous = panic::take_hook();
        panic::set_hook(Box::new(move |info| {
            log::error!(target: "panic", "{}", describe(info));
            previous(info);
        }));
    });
}

fn describe(info: &PanicHookInfo) -> String {
    let thread = std::thread::current();
    let thread = thread.name().unwrap_or("an unnamed thread");
    let message = info
        .payload()
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| info.payload().downcast_ref::<String>().map(String::as_str))
        .unwrap_or("no message");
    match info.location() {
        Some(at) => format!(
            "Panic in {thread} at {}:{}: {message}",
            at.file(),
            at.line()
        ),
        None => format!("Panic in {thread}: {message}"),
    }
}
