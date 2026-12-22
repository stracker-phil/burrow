//! Panics on their way into the log: without a hook a panic only reaches stderr, which a bundled app has
//! nowhere to keep.

use std::any::Any;

use crate::log_text::sanitize_log_text;

/// Logs every panic as an error with its message, place and thread, then runs the hook that was there
/// before (Rust's own prints to stderr). Called once, as soon as the app's logger is set up.
pub fn install_hook() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let thread = std::thread::current();
        let place = info
            .location()
            .map(|at| format!("{}:{}:{}", at.file(), at.line(), at.column()))
            .unwrap_or_else(|| "an unknown place".into());
        log::error!(
            "Panic in thread {} at {place}: {}",
            thread.name().unwrap_or("unnamed"),
            sanitize_log_text(panic_message(info.payload()))
        );
        previous(info);
    }));
}

/// The text a panic was raised with (`panic!("…")`), or a fixed text for a payload of another type.
pub fn panic_message(payload: &(dyn Any + Send)) -> &str {
    payload
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
        .unwrap_or("a panic without a message")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payload_of(f: impl FnOnce() + std::panic::UnwindSafe) -> Box<dyn Any + Send> {
        std::panic::catch_unwind(f).unwrap_err()
    }

    #[test]
    fn the_message_of_a_literal_and_of_a_formatted_panic_is_read() {
        let literal = payload_of(|| panic!("demo failure"));
        let formatted = payload_of(|| panic!("demo failure {}", 7));

        assert_eq!(panic_message(&*literal), "demo failure");
        assert_eq!(panic_message(&*formatted), "demo failure 7");
    }

    #[test]
    fn a_payload_of_another_type_gets_a_fixed_text() {
        let payload = payload_of(|| std::panic::panic_any(42_u8));

        assert_eq!(panic_message(&*payload), "a panic without a message");
    }

    #[test]
    fn a_panic_after_installing_the_hook_still_unwinds_to_its_catcher() {
        install_hook();

        let payload = payload_of(|| panic!("caught after the hook"));

        assert_eq!(panic_message(&*payload), "caught after the hook");
    }
}
