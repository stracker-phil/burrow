//! A file's JSON turned into the store's value without losing what this build cannot read.

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use crate::json_file::{JsonFile, Loaded};

pub(super) struct Decoded<T> {
    pub value: T,
    /// Top-level keys `T` does not know, written back with every save.
    pub unknown: Map<String, Value>,
    /// Fields that did not fit `T` were left out.
    pub dropped: bool,
    /// The file's `version` is above the one `T::default()` writes.
    pub newer: bool,
}

/// `T` from `raw`; a top-level field that does not fit is left out rather than failing the file. `None`
/// when nothing fits: `raw` is no object, and not a `T` either.
pub(super) fn decode<T>(raw: Value) -> Option<Decoded<T>>
where
    T: Serialize + DeserializeOwned + Default,
{
    let newer = is_newer::<T>(&raw);
    if let Some((value, unknown)) = strict(&raw) {
        return Some(Decoded {
            value,
            unknown,
            dropped: false,
            newer,
        });
    }
    let Value::Object(fields) = raw else {
        return None;
    };
    let Ok(Value::Object(mut fitted)) = serde_json::to_value(T::default()) else {
        return None;
    };
    let mut dropped = false;
    for (key, field) in fields {
        let previous = fitted.insert(key.clone(), field);
        if T::deserialize(&Value::Object(fitted.clone())).is_err() {
            dropped = true;
            match previous {
                Some(previous) => fitted.insert(key, previous),
                None => fitted.remove(&key),
            };
        }
    }
    let (value, unknown) = strict(&Value::Object(fitted))?;
    Some(Decoded {
        value,
        unknown,
        dropped,
        newer,
    })
}

fn strict<T: DeserializeOwned>(raw: &Value) -> Option<(T, Map<String, Value>)> {
    let mut ignored = Vec::new();
    let value = serde_ignored::deserialize(raw, |path| {
        if let serde_ignored::Path::Map {
            parent: serde_ignored::Path::Root,
            key,
        } = path
        {
            ignored.push(key);
        }
    })
    .ok()?;
    let unknown = ignored
        .into_iter()
        .filter_map(|key| raw.get(&key).cloned().map(|field| (key, field)))
        .collect();
    Some((value, unknown))
}

/// The bytes a save writes: `value` pretty-printed, with the `unknown` keys it does not write itself.
pub(super) fn encode<T: Serialize>(
    value: &T,
    unknown: &Map<String, Value>,
) -> serde_json::Result<Vec<u8>> {
    if unknown.is_empty() {
        return serde_json::to_vec_pretty(value);
    }
    let mut written = serde_json::to_value(value)?;
    if let Value::Object(fields) = &mut written {
        for (key, field) in unknown {
            fields.entry(key.clone()).or_insert_with(|| field.clone());
        }
    }
    serde_json::to_vec_pretty(&written)
}

pub(super) fn is_newer<T: Serialize + Default>(raw: &Value) -> bool {
    let own = serde_json::to_value(T::default())
        .ok()
        .and_then(|value| version(&value));
    matches!((version(raw), own), (Some(file), Some(own)) if file > own)
}

fn version(value: &Value) -> Option<u64> {
    value.get("version")?.as_u64()
}

pub(super) fn newer_or(loaded: Loaded, newer: bool) -> Loaded {
    if newer { Loaded::Newer } else { loaded }
}

/// The file's value as far as it fits `T`, or `None` for a missing file and one that holds nothing of `T`
/// (moved aside like a broken one).
pub(super) fn load<T>(file: &JsonFile) -> (Option<Decoded<T>>, Loaded)
where
    T: Serialize + DeserializeOwned + Default,
{
    let (raw, loaded) = file.load_reported::<Value>();
    let Some(raw) = raw else {
        return (None, loaded);
    };
    match decode::<T>(raw) {
        Some(decoded) => {
            if decoded.dropped && !decoded.newer {
                file.keep_copy();
            }
            let loaded = newer_or(loaded, decoded.newer);
            (Some(decoded), loaded)
        }
        None => (None, file.move_aside("holds no value this app reads")),
    }
}
