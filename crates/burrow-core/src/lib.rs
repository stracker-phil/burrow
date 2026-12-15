//! App-agnostic infrastructure for the family's macOS apps that needs no Tauri (`docs/crates.md`).

pub mod bus;
pub mod error;
pub mod fs;
pub mod instance;
pub mod ipc;
pub mod json_file;
pub mod json_store;
pub mod keybindings;
pub mod keys;
pub mod launch;
pub mod lenient;
pub mod lock;
pub mod log_dir;
pub mod log_file;
pub mod log_text;
pub mod no_network;
pub mod paths;
pub mod pending;
pub mod process;
pub mod secrets;
pub mod status;
pub mod task;
#[cfg(any(test, feature = "test-util"))]
pub mod test_util;
#[cfg(feature = "watch")]
pub mod watch;
