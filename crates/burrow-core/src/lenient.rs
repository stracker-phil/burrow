//! Serde helpers for a settings struct whose file must survive one bad field: a value of the wrong shape
//! falls back to a default instead of failing the whole file, which would move it aside and lose every
//! other field. They read JSON values (`serde_json`).

use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer};

/// `#[serde(deserialize_with = "lenient")]`: the type's default when the field's value doesn't parse (a
/// typo, a retired variant, the wrong type). A missing field still needs `#[serde(default)]`.
pub fn lenient<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned + Default,
{
    lenient_or(deserializer, T::default())
}

/// Like [`lenient`], with `fallback` instead of the type's default, for a field whose default is its
/// own. Serde passes only the deserializer, so the field names a small function of the app that calls
/// this with its fallback.
pub fn lenient_or<'de, D, T>(deserializer: D, fallback: T) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned,
{
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(T::deserialize(value).unwrap_or_else(|e| {
        warn_ignored::<T>("a value", &e);
        fallback
    }))
}

/// `#[serde(deserialize_with = "lenient_list")]`: the entries that parse, in order; a value that is no
/// list gives an empty one.
pub fn lenient_list<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned,
{
    let value = serde_json::Value::deserialize(deserializer)?;
    let serde_json::Value::Array(entries) = value else {
        log::warn!("Ignoring a value that should be a list; using an empty one");
        return Ok(Vec::new());
    };
    Ok(entries
        .into_iter()
        .filter_map(|entry| {
            T::deserialize(entry)
                .inspect_err(|e| warn_ignored::<T>("a list entry", e))
                .ok()
        })
        .collect())
}

/// Names the field's type and the error's category, never serde's text: it quotes the value, which may be
/// anything the owner typed into the file (a token pasted into the wrong field).
fn warn_ignored<T>(what: &str, error: &serde_json::Error) {
    log::warn!(
        "Ignoring {what} that doesn't fit {} ({:?})",
        std::any::type_name::<T>(),
        error.classify()
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize, Default, Debug, PartialEq)]
    #[serde(rename_all = "lowercase")]
    enum Theme {
        #[default]
        Light,
        Dark,
    }

    fn size_or_twelve<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
        lenient_or(deserializer, 12)
    }

    #[derive(Deserialize, Debug, PartialEq)]
    struct Settings {
        #[serde(default, deserialize_with = "lenient")]
        theme: Theme,
        #[serde(default, deserialize_with = "size_or_twelve")]
        size: u32,
        #[serde(default, deserialize_with = "lenient_list")]
        tags: Vec<String>,
        #[serde(default, deserialize_with = "lenient_list")]
        levels: Vec<u32>,
        #[serde(default)]
        name: String,
    }

    fn read(json: &str) -> Settings {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn good_values_pass_through() {
        let settings =
            read(r#"{"theme":"dark","size":14,"tags":["a","b"],"levels":[1,2],"name":"Demo"}"#);

        assert_eq!(
            settings,
            Settings {
                theme: Theme::Dark,
                size: 14,
                tags: vec!["a".into(), "b".into()],
                levels: vec![1, 2],
                name: "Demo".into(),
            }
        );
    }

    #[test]
    fn a_bad_value_gives_the_default_or_the_fallback() {
        for (json, theme, size) in [
            (r#"{"theme":"neon","size":"big"}"#, Theme::Light, 12),
            (r#"{"theme":5,"size":-3}"#, Theme::Light, 12),
            (r#"{"theme":null,"size":null}"#, Theme::Light, 12),
            (r#"{"theme":["dark"],"size":{"a":1}}"#, Theme::Light, 12),
        ] {
            let settings = read(json);

            assert_eq!(settings.theme, theme, "{json}");
            assert_eq!(settings.size, size, "{json}");
        }
    }

    #[test]
    fn lenient_keeps_a_good_value_next_to_a_bad_one() {
        let settings = read(r#"{"theme":"dark","size":"big"}"#);

        assert_eq!(settings.theme, Theme::Dark);
        assert_eq!(settings.size, 12);
    }

    #[test]
    fn lenient_list_keeps_the_good_entries_in_order() {
        let settings = read(r#"{"tags":["a",1,"b",null,"c"],"levels":[3,"x",1,-2,2]}"#);

        assert_eq!(settings.tags, ["a", "b", "c"]);
        assert_eq!(settings.levels, [3, 1, 2]);
    }

    #[test]
    fn lenient_list_gives_an_empty_list_for_a_value_that_is_no_list() {
        for json in [
            r#"{"tags":"a","levels":5}"#,
            r#"{"tags":{"a":1},"levels":null}"#,
            r#"{"tags":true}"#,
        ] {
            let settings = read(json);

            assert_eq!(settings.tags, Vec::<String>::new(), "{json}");
            assert_eq!(settings.levels, Vec::<u32>::new(), "{json}");
        }
    }

    #[test]
    fn sibling_fields_still_load_when_several_fields_are_bad() {
        let settings =
            read(r#"{"theme":"neon","size":"big","tags":7,"levels":[1,"x"],"name":"Demo"}"#);

        assert_eq!(
            settings,
            Settings {
                theme: Theme::Light,
                size: 12,
                tags: Vec::new(),
                levels: vec![1],
                name: "Demo".into(),
            }
        );
    }

    #[test]
    fn a_missing_field_takes_the_serde_default() {
        let settings = read(r#"{"name":"Demo"}"#);

        assert_eq!(
            settings,
            Settings {
                theme: Theme::Light,
                size: 0,
                tags: Vec::new(),
                levels: Vec::new(),
                name: "Demo".into(),
            }
        );
    }
}
