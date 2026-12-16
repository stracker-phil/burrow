//! What kind of failure each of Burrow's errors is, so an app maps them to its own error in one function:
//!
//! ```ignore
//! fn from_burrow(class: ErrorClass, message: String) -> AppError {
//!     match class {
//!         ErrorClass::Io => AppError::Io(message),
//!         ErrorClass::InvalidInput => AppError::InvalidInput(message),
//!         ErrorClass::NotFound => AppError::NotFound(message),
//!         ErrorClass::Unavailable | ErrorClass::Internal => AppError::Internal(message),
//!     }
//! }
//! burrow_core::from_burrow_errors!(AppError, from_burrow; SaveError, BusError, KeyError);
//! ```
//!
//! A blanket `impl<E: Classified> From<E> for AppError` would collide with the app's other `From` impls
//! under Rust's coherence rules, so the macro writes one impl per listed type.

use std::fmt::Display;

use crate::bus::BusError;
use crate::instance::LaunchError;
use crate::json_file::SaveError;
use crate::keybindings::KeyError;
use crate::process::RunError;
use crate::secrets::SecretError;

/// The kinds of failure Burrow's errors fall into; the app's own kinds and words come from its mapping.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorClass {
    /// A file or the system failed: reading, writing, the lock, a LaunchAgent.
    Io,
    /// What was asked for is malformed: an empty command id, a binding that names no key.
    InvalidInput,
    /// Nothing has this id.
    NotFound,
    /// It exists but can't be done now: a disabled command, a read-only store, a debug build.
    Unavailable,
    /// A broken invariant.
    Internal,
}

/// An error of Burrow's that says its class; its `Display` text is the message.
pub trait Classified: Display {
    fn class(&self) -> ErrorClass;
}

impl Classified for SaveError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::Unreadable(_) | Self::Io(_) => ErrorClass::Io,
            Self::ReadOnly(_) => ErrorClass::Unavailable,
        }
    }
}

impl Classified for BusError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::Unknown(_) => ErrorClass::NotFound,
            Self::Disabled(_) => ErrorClass::Unavailable,
        }
    }
}

impl Classified for KeyError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::NoCommand | Self::InvalidBinding(_) => ErrorClass::InvalidInput,
            Self::Save(e) => e.class(),
        }
    }
}

impl Classified for LaunchError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::Unreachable(_) | Self::Lock(_) => ErrorClass::Io,
            Self::Rejected | Self::NoAnswer => ErrorClass::Unavailable,
        }
    }
}

impl Classified for SecretError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::NotText => ErrorClass::InvalidInput,
            Self::Keychain(_) => ErrorClass::Unavailable,
        }
    }
}

impl Classified for RunError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::Spawn { .. } | Self::Wait { .. } => ErrorClass::Io,
            Self::TimedOut { .. } => ErrorClass::Unavailable,
        }
    }
}

/// Writes `impl From<E> for App` for each listed Burrow error through the app's mapping function
/// `fn(ErrorClass, String) -> App`; see the module docs.
#[macro_export]
macro_rules! from_burrow_errors {
    ($app:ty, $map:path; $($error:ty),+ $(,)?) => {
        $(
            impl ::core::convert::From<$error> for $app {
                fn from(e: $error) -> Self {
                    $map($crate::error::Classified::class(&e), e.to_string())
                }
            }
        )+
    };
}

#[cfg(test)]
mod tests {
    use std::io;
    use std::path::PathBuf;

    use super::*;

    #[derive(Debug, PartialEq, Eq)]
    enum AppError {
        Io(String),
        Invalid(String),
        Missing(String),
        Other(String),
    }

    fn map(class: ErrorClass, message: String) -> AppError {
        match class {
            ErrorClass::Io => AppError::Io(message),
            ErrorClass::InvalidInput => AppError::Invalid(message),
            ErrorClass::NotFound => AppError::Missing(message),
            ErrorClass::Unavailable | ErrorClass::Internal => AppError::Other(message),
        }
    }

    crate::from_burrow_errors!(AppError, map; SaveError, BusError, KeyError);

    fn io_error() -> io::Error {
        io::Error::other("disk full")
    }

    fn fails_with_key_error() -> Result<(), AppError> {
        Err(KeyError::NoCommand)?;
        Ok(())
    }

    #[test]
    fn save_errors_are_io_unless_the_store_is_read_only() {
        let cases = [
            (
                SaveError::Unreadable(PathBuf::from("notes.json")),
                ErrorClass::Io,
            ),
            (SaveError::Io(io_error()), ErrorClass::Io),
            (
                SaveError::ReadOnly(PathBuf::from("notes.json")),
                ErrorClass::Unavailable,
            ),
        ];
        for (error, expected) in cases {
            assert_eq!(error.class(), expected, "{error}");
        }
    }

    #[test]
    fn bus_errors_are_not_found_or_unavailable() {
        assert_eq!(BusError::Unknown("a".into()).class(), ErrorClass::NotFound);
        assert_eq!(
            BusError::Disabled("a".into()).class(),
            ErrorClass::Unavailable
        );
    }

    #[test]
    fn key_errors_are_invalid_input_and_a_save_failure_keeps_its_class() {
        let cases = [
            (KeyError::NoCommand, ErrorClass::InvalidInput),
            (
                KeyError::InvalidBinding("x".into()),
                ErrorClass::InvalidInput,
            ),
            (KeyError::Save(SaveError::Io(io_error())), ErrorClass::Io),
            (
                KeyError::Save(SaveError::ReadOnly(PathBuf::from("keys.json"))),
                ErrorClass::Unavailable,
            ),
        ];
        for (error, expected) in cases {
            assert_eq!(error.class(), expected, "{error}");
        }
    }

    #[test]
    fn io_failures_expose_the_underlying_error_as_their_source() {
        use std::error::Error;

        let save = SaveError::Io(io_error());
        let key = KeyError::Save(SaveError::Io(io_error()));
        let spawn = RunError::Spawn {
            program: "demo-tool".into(),
            source: io_error(),
        };

        assert_eq!(save.source().unwrap().to_string(), "disk full");
        assert_eq!(key.source().unwrap().to_string(), "disk full");
        assert_eq!(spawn.source().unwrap().to_string(), "disk full");
    }

    #[test]
    fn launch_errors_are_io_or_unavailable() {
        let cases = [
            (LaunchError::Unreachable(io_error()), ErrorClass::Io),
            (LaunchError::Lock(io_error()), ErrorClass::Io),
            (LaunchError::Rejected, ErrorClass::Unavailable),
            (LaunchError::NoAnswer, ErrorClass::Unavailable),
        ];
        for (error, expected) in cases {
            assert_eq!(error.class(), expected, "{error}");
        }
    }

    #[test]
    fn secret_errors_are_invalid_input_or_unavailable() {
        let cases = [
            (SecretError::NotText, ErrorClass::InvalidInput),
            (
                SecretError::Keychain("The Keychain is locked".into()),
                ErrorClass::Unavailable,
            ),
        ];
        for (error, expected) in cases {
            assert_eq!(error.class(), expected, "{error}");
        }
    }

    #[test]
    fn run_errors_are_io_unless_the_program_timed_out() {
        let cases = [
            (
                RunError::Spawn {
                    program: "demo-tool".into(),
                    source: io_error(),
                },
                ErrorClass::Io,
            ),
            (
                RunError::Wait {
                    program: "demo-tool".into(),
                    source: io_error(),
                },
                ErrorClass::Io,
            ),
            (
                RunError::TimedOut {
                    program: "demo-tool".into(),
                    timeout: std::time::Duration::from_secs(1),
                    output: Box::new(crate::process::Output {
                        success: false,
                        code: None,
                        stdout: String::new(),
                        stderr: String::new(),
                        combined: String::new(),
                    }),
                },
                ErrorClass::Unavailable,
            ),
        ];
        for (error, expected) in cases {
            assert_eq!(error.class(), expected, "{error}");
        }
    }

    #[test]
    fn the_macro_maps_an_error_by_its_class_with_its_display_text_as_message() {
        let error = BusError::Unknown("x".into());
        let text = error.to_string();

        assert_eq!(AppError::from(error), AppError::Missing(text));
    }

    #[test]
    fn the_macro_covers_every_listed_type() {
        assert!(matches!(
            AppError::from(SaveError::Io(io_error())),
            AppError::Io(_)
        ));
        assert!(matches!(
            AppError::from(BusError::Disabled("x".into())),
            AppError::Other(_)
        ));
        assert!(matches!(
            AppError::from(KeyError::InvalidBinding("x".into())),
            AppError::Invalid(_)
        ));
    }

    #[test]
    fn the_question_mark_converts_a_burrow_error_into_the_app_error() {
        assert_eq!(
            fails_with_key_error(),
            Err(AppError::Invalid(KeyError::NoCommand.to_string()))
        );
    }
}
