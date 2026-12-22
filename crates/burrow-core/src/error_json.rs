//! The family's error shape on the wire, `{ kind, message, field? }`, which every app's `AppError` sends to
//! the page and to the CLI and `@burrow/ui`'s `toAppError` reads. The app keeps its error enum and its kinds;
//! its `Serialize` goes through [`ErrorJson`]:
//!
//! ```ignore
//! impl Serialize for AppError {
//!     fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
//!         ErrorJson::new(self.kind(), self.to_string(), self.field()).serialize(serializer)
//!     }
//! }
//! ```

use serde::Serialize;

/// One error as the page and the CLI read it; `K` is the app's kind enum (`#[serde(rename_all =
/// "camelCase")]`). With the `ts` feature it is `import("@burrow/ui").AppError<K>` in the app's types.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct ErrorJson<'a, K> {
    pub kind: K,
    pub message: String,
    /// The form field the error is about; left out of the JSON when there is none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<FieldJson<'a>>,
}

impl<'a, K> ErrorJson<'a, K> {
    pub fn new(kind: K, message: impl Into<String>, field: Option<FieldJson<'a>>) -> Self {
        Self {
            kind,
            message: message.into(),
            field,
        }
    }
}

/// The form field an error is about: its path (`connection.site`) and the message without the path. With
/// the `ts` feature it is `import("@burrow/ui").AppErrorField`.
#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
pub struct FieldJson<'a> {
    pub path: &'a str,
    pub message: &'a str,
}

#[cfg(feature = "ts")]
mod ts {
    use ts_rs::{Config, Dummy, TS, TypeVisitor};

    use super::{ErrorJson, FieldJson};

    impl<K: TS> TS for ErrorJson<'_, K> {
        type WithoutGenerics = ErrorJson<'static, Dummy>;
        type OptionInnerType = Self;

        fn name(cfg: &Config) -> String {
            format!(r#"import("@burrow/ui").AppError<{}>"#, K::name(cfg))
        }

        fn inline(cfg: &Config) -> String {
            Self::name(cfg)
        }

        fn visit_dependencies(v: &mut impl TypeVisitor)
        where
            Self: 'static,
        {
            K::visit_dependencies(v);
        }

        fn visit_generics(v: &mut impl TypeVisitor)
        where
            Self: 'static,
        {
            K::visit_generics(v);
            v.visit::<K>();
        }
    }

    impl TS for FieldJson<'_> {
        type WithoutGenerics = FieldJson<'static>;
        type OptionInnerType = Self;

        fn name(_: &Config) -> String {
            r#"import("@burrow/ui").AppErrorField"#.to_string()
        }

        fn inline(cfg: &Config) -> String {
            Self::name(cfg)
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
    #[serde(rename_all = "camelCase")]
    enum DemoKind {
        InvalidInput,
        NotFound,
    }

    #[test]
    fn an_error_without_a_field_is_its_kind_and_message() {
        let error = ErrorJson::new(DemoKind::NotFound, "No note named Groceries", None);

        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            json!({ "kind": "notFound", "message": "No note named Groceries" })
        );
    }

    #[test]
    fn an_error_about_a_field_names_its_path_and_message() {
        let error = ErrorJson::new(
            DemoKind::InvalidInput,
            "`connection.site`: must start with https://",
            Some(FieldJson {
                path: "connection.site",
                message: "must start with https://",
            }),
        );

        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            json!({
                "kind": "invalidInput",
                "message": "`connection.site`: must start with https://",
                "field": { "path": "connection.site", "message": "must start with https://" },
            })
        );
    }

    #[cfg(feature = "ts")]
    #[test]
    fn the_typescript_names_point_at_burrow_ui() {
        use ts_rs::{Config, TS};

        #[derive(TS)]
        #[allow(dead_code)]
        enum Kind {
            Io,
        }

        let cfg = Config::default();
        assert_eq!(
            ErrorJson::<'static, Kind>::name(&cfg),
            r#"import("@burrow/ui").AppError<Kind>"#
        );
        assert_eq!(
            FieldJson::name(&cfg),
            r#"import("@burrow/ui").AppErrorField"#
        );
    }
}
