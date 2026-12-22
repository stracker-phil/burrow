//! App-agnostic infrastructure for the family's macOS apps that needs no Tauri (`docs/crates.md`).

/// With the `ts` feature an app's generated types name a type that crosses IPC by its `@burrow/ui`
/// declaration (`import("@burrow/ui").StatusGroup`), so no file of Burrow's lands in the app's export folder.
#[cfg(feature = "ts")]
macro_rules! ts_from_burrow_ui {
    ($($ty:ty => $name:literal),* $(,)?) => {$(
        impl ts_rs::TS for $ty {
            type WithoutGenerics = Self;
            type OptionInnerType = Self;
            fn name(_: &ts_rs::Config) -> String {
                concat!(r#"import("@burrow/ui")."#, $name).to_string()
            }
            fn inline(cfg: &ts_rs::Config) -> String {
                Self::name(cfg)
            }
        }
    )*};
}

/// Burrow's version, the release tag the app pins without its `v`: shown in the About panel.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

pub mod bus;
pub mod chosen_paths;
pub mod cli;
#[cfg(feature = "dates")]
pub mod dates;
pub mod error;
pub mod error_json;
pub mod fs;
pub mod instance;
pub mod ipc;
pub mod json_file;
pub mod json_store;
pub mod keybindings;
pub mod keys;
pub mod launch;
pub mod lenient;
pub mod links;
pub mod lock;
pub mod log_dir;
pub mod log_file;
pub mod log_text;
pub mod no_network;
pub mod panic_log;
pub mod paths;
pub mod pending;
pub mod process;
pub mod remote;
pub mod secrets;
pub mod sqlite_file;
pub mod status;
pub mod task;
#[cfg(any(test, feature = "test-util"))]
pub mod test_util;
pub mod undo;
pub mod usage;
#[cfg(feature = "watch")]
pub mod watch;
