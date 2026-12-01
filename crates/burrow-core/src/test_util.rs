//! Helpers for tests: in an app behind the `test-util` feature, so they never reach a release build.

use crate::fs::create_private_dir;

/// A fresh private folder standing in for an app's config dir; removed when the value drops.
pub fn temp_config_dir() -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("create temp dir");
    create_private_dir(dir.path()).expect("make temp dir private");
    dir
}
