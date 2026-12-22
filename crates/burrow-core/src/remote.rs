//! What the running app's socket handler (`ipc::Handler`) sends back when a request fails, in the family's
//! `{ kind, message }` shape that `cli::print_error` prints.

use std::fmt;
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// How long the app waits after answering `quit`, so the reply reaches the sender before the app exits.
pub const QUIT_DELAY: Duration = Duration::from_millis(200);

/// A failed request's reply; `K` is the app's error kind. The app converts its `AppError` with one
/// `impl From<AppError> for IpcError<ErrorKind>`; `Display` is the message alone.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct IpcError<K> {
    pub kind: K,
    pub message: String,
}

impl<K> IpcError<K> {
    pub fn new(kind: K, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    /// The reply to a line that is no message this build knows (`Handler::malformed`), naming the app;
    /// `kind` is the app's invalid-input kind.
    pub fn unknown_request(kind: K, app_name: &str) -> Self {
        Self::new(
            kind,
            format!(
                "The running {app_name} does not know this request; it may be older than this command"
            ),
        )
    }
}

impl<K> fmt::Display for IpcError<K> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl<K: fmt::Debug> std::error::Error for IpcError<K> {}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
    #[serde(rename_all = "camelCase")]
    enum DemoKind {
        InvalidInput,
        NotFound,
    }

    #[test]
    fn an_error_reply_travels_as_kind_and_message() {
        let error = IpcError::new(DemoKind::NotFound, "No note named Groceries");

        let sent = serde_json::to_value(&error).unwrap();
        assert_eq!(
            sent,
            json!({ "kind": "notFound", "message": "No note named Groceries" })
        );
        assert_eq!(
            serde_json::from_value::<IpcError<DemoKind>>(sent).unwrap(),
            error
        );
    }

    #[test]
    fn its_text_is_the_message_alone() {
        assert_eq!(
            IpcError::new(DemoKind::NotFound, "No note named Groceries").to_string(),
            "No note named Groceries"
        );
    }

    #[test]
    fn an_unknown_request_is_invalid_input_naming_the_app() {
        let error = IpcError::unknown_request(DemoKind::InvalidInput, "Demo");

        assert_eq!(error.kind, DemoKind::InvalidInput);
        assert_eq!(
            error.message,
            "The running Demo does not know this request; it may be older than this command"
        );
    }
}
