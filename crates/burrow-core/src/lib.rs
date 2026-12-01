//! App-agnostic infrastructure for the family's macOS apps that needs no Tauri: locks, private folders,
//! atomic JSON files, log text (`docs/roadmap.md`). Modules arrive as apps extract them
//! (`docs/extracting.md`).

pub mod fs;
pub mod json_file;
pub mod lock;
pub mod log_text;
#[cfg(any(test, feature = "test-util"))]
pub mod test_util;
