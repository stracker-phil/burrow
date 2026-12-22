//! Paths the owner chose in a native save or folder panel. A command that writes there takes its path from
//! here, so the page can only write where the owner just said, never to a path of its own.

use std::fmt;
use std::sync::Mutex;

use crate::error::{Classified, ErrorClass};
use crate::lock::MutexExt;

/// More answered panels than this never wait for their write at once; the oldest is forgotten.
const KEPT: usize = 8;

/// Each chosen path allows one write. Kept as the app's state, filled by its panel command.
#[derive(Default)]
pub struct ChosenPaths {
    paths: Mutex<Vec<String>>,
}

/// The page asked to write a path no panel answered (or one already written).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NotChosen(pub String);

impl fmt::Display for NotChosen {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} was not chosen in a panel", self.0)
    }
}

impl std::error::Error for NotChosen {}

impl Classified for NotChosen {
    fn class(&self) -> ErrorClass {
        ErrorClass::InvalidInput
    }
}

impl ChosenPaths {
    /// A panel answered `path`: one write there is allowed.
    pub fn allow(&self, path: &str) {
        let mut paths = self.paths.lock_unpoisoned();
        paths.retain(|kept| kept != path);
        paths.push(path.to_string());
        let excess = paths.len().saturating_sub(KEPT);
        paths.drain(..excess);
    }

    /// Spends the permission to write `path`.
    pub fn take(&self, path: &str) -> Result<(), NotChosen> {
        let mut paths = self.paths.lock_unpoisoned();
        let at = paths
            .iter()
            .position(|kept| kept == path)
            .ok_or_else(|| NotChosen(path.to_string()))?;
        paths.remove(at);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXPORT: &str = "/tmp/demo/export.csv";

    #[test]
    fn a_path_never_allowed_is_refused_as_invalid_input() {
        let chosen = ChosenPaths::default();

        let err = chosen.take(EXPORT).unwrap_err();

        assert_eq!(err, NotChosen(EXPORT.into()));
        assert_eq!(err.class(), ErrorClass::InvalidInput);
        assert_eq!(
            err.to_string(),
            "/tmp/demo/export.csv was not chosen in a panel"
        );
    }

    #[test]
    fn an_allowed_path_can_be_taken_once() {
        let chosen = ChosenPaths::default();
        chosen.allow(EXPORT);

        assert_eq!(chosen.take(EXPORT), Ok(()));
        assert!(chosen.take(EXPORT).is_err());
    }

    #[test]
    fn allowing_the_same_path_twice_still_permits_one_write() {
        let chosen = ChosenPaths::default();
        chosen.allow(EXPORT);
        chosen.allow(EXPORT);

        assert_eq!(chosen.take(EXPORT), Ok(()));
        assert!(chosen.take(EXPORT).is_err());
    }

    #[test]
    fn allowing_more_than_eight_paths_forgets_the_oldest() {
        let chosen = ChosenPaths::default();
        let paths: Vec<String> = (0..9)
            .map(|n| format!("/tmp/demo/export-{n}.csv"))
            .collect();
        for path in &paths {
            chosen.allow(path);
        }

        assert!(chosen.take(&paths[0]).is_err());
        for path in &paths[1..] {
            assert_eq!(chosen.take(path), Ok(()), "{path}");
        }
    }
}
