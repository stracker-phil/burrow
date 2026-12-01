//! The log file in `~/Library/Logs/<identifier>/`, as every app of the family sets it up. Three plugins,
//! registered first and in this order, because each one's setup builds on the one before:
//!
//! ```ignore
//! tauri::Builder::default()
//!     .plugin(burrow_tauri::log::private_log_dir())
//!     .plugin(burrow_tauri::log::log_plugin())
//!     .plugin(burrow_tauri::log::init_logging(level))
//! ```

use log::LevelFilter;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};

const MAX_LOG_BYTES: u128 = 5 * 1024 * 1024;
const KEPT_LOG_FILES: usize = 3;

/// Makes the log folder and the app's log file private before `log_plugin`'s setup, which would create
/// them with default modes.
pub fn private_log_dir<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("private-log-dir")
        .setup(|app, _| {
            let dir = app.path().app_log_dir()?;
            let file_name = app.package_info().name.as_str();
            if let Err(e) = burrow_core::log_dir::prepare(&dir, &[file_name]) {
                eprintln!("Cannot make the log folder private: {e}");
            }
            Ok(())
        })
        .build()
}

/// The family's log settings, for an app that adds its own before `build()` (a quieter crate, a second
/// file): stdout and `<app name>.log`, 5 MB per file, three files kept, local time.
pub fn log_builder() -> tauri_plugin_log::Builder {
    tauri_plugin_log::Builder::new()
        .targets([
            Target::new(TargetKind::Stdout),
            Target::new(TargetKind::LogDir { file_name: None }),
        ])
        .rotation_strategy(RotationStrategy::KeepSome(KEPT_LOG_FILES))
        .max_file_size(MAX_LOG_BYTES)
        .timezone_strategy(TimezoneStrategy::UseLocal)
        // The dispatch caps every later `log::set_max_level`, so it lets everything through;
        // `init_logging` sets the effective level.
        .level(LevelFilter::Trace)
        .level_for("tao", LevelFilter::Warn)
        .level_for("wry", LevelFilter::Warn)
        .level_for("tauri_runtime_wry", LevelFilter::Info)
}

/// The log plugin with the family's settings.
pub fn log_plugin<R: Runtime>() -> TauriPlugin<R> {
    log_builder().build()
}

/// Applies the level the app logs at, after `log_plugin`'s setup has raised the max level to `Trace`.
pub fn init_logging<R: Runtime>(level: LevelFilter) -> TauriPlugin<R> {
    Builder::new("log-level")
        .setup(move |_, _| {
            log::set_max_level(level);
            Ok(())
        })
        .build()
}
