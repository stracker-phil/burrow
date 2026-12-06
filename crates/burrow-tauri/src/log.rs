//! The log file in `~/Library/Logs/<identifier>/`, as every app of the family sets it up. Three plugins,
//! registered first and in this order, because each one's setup builds on the one before:
//!
//! ```ignore
//! tauri::Builder::default()
//!     .plugin(burrow_tauri::log::private_log_dir())
//!     .plugin(burrow_tauri::log::log_plugin())
//!     .plugin(burrow_tauri::log::init_logging(level))
//!     .plugin(burrow_tauri::log::after_logging(|app| {
//!         app.manage(AppState::open()?);
//!         Ok(())
//!     }))
//! ```

use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::OnceLock;

use burrow_core::log_file::RotatingLog;
use log::LevelFilter;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy, fern};

const MAX_LOG_BYTES: u128 = 5 * 1024 * 1024;
const KEPT_LOG_FILES: usize = 3;

/// The log folder and the app's file name `private_log_dir` found; a file target opens its file there on
/// its first record, which comes after every plugin's setup.
static LOG_FILE: OnceLock<(PathBuf, String)> = OnceLock::new();

/// Makes the log folder and the app's log file private before `log_plugin`'s setup, which would create
/// them with default modes, and tells the file target where they are.
pub fn private_log_dir<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("private-log-dir")
        .setup(|app, _| {
            let dir = app.path().app_log_dir()?;
            let file_name = app.package_info().name.clone();
            if let Err(e) = burrow_core::log_dir::prepare(&dir, &[file_name.as_str()]) {
                eprintln!("Cannot make the log folder private: {e}");
            }
            let _ = LOG_FILE.set((dir, file_name));
            Ok(())
        })
        .build()
}

/// A log file in the folder `private_log_dir` found, through `RotatingLog`, so a file a rotation starts is
/// 0600 too; records before `private_log_dir` ran, or after the file failed to open, go nowhere.
#[derive(Default)]
struct LogFile {
    /// The file's name without `.log`; `None` for the app's own, `<app name>.log`.
    name: Option<String>,
    log: Option<RotatingLog>,
    failed: bool,
}

impl LogFile {
    fn log(&mut self) -> Option<&mut RotatingLog> {
        if self.log.is_none() && !self.failed {
            let (dir, app_name) = LOG_FILE.get()?;
            let name = self.name.as_deref().unwrap_or(app_name);
            match RotatingLog::open(dir, name, MAX_LOG_BYTES as u64, KEPT_LOG_FILES) {
                Ok(log) => self.log = Some(log),
                Err(e) => {
                    self.failed = true;
                    eprintln!("Cannot open the log file {name}.log: {e}");
                }
            }
        }
        self.log.as_mut()
    }
}

impl Write for LogFile {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        match self.log() {
            Some(log) => log.write(buf),
            None => Ok(buf.len()),
        }
    }

    fn flush(&mut self) -> io::Result<()> {
        self.log().map_or(Ok(()), Write::flush)
    }
}

fn file_target(name: Option<String>) -> Target {
    let file = LogFile {
        name,
        ..LogFile::default()
    };
    let output = fern::Output::writer(Box::new(file), "\n");
    Target::new(TargetKind::Dispatch(fern::Dispatch::new().chain(output)))
}

/// The family's log settings, for an app that adds its own before `build()` (a quieter crate): stdout and
/// `<app name>.log` (needs `private_log_dir`), 5 MB per file, three older files kept, local time. The
/// rotation settings also apply to a file target the app adds.
pub fn log_builder() -> tauri_plugin_log::Builder {
    with_family_settings(
        tauri_plugin_log::Builder::new()
            .targets([Target::new(TargetKind::Stdout), file_target(None)]),
    )
}

/// `log_builder` with one log target's records in a file of their own: what is logged with
/// `target: log_target` goes to `<file_name>.log` beside the app's file, private and rotated like it, and
/// neither to stdout nor to `<app name>.log` (an app's record of what it sent elsewhere).
pub fn log_builder_routing(log_target: &'static str, file_name: &str) -> tauri_plugin_log::Builder {
    let routed = move |meta: &log::Metadata| meta.target() == log_target;
    let not_routed = move |meta: &log::Metadata| !routed(meta);
    with_family_settings(tauri_plugin_log::Builder::new().targets([
        Target::new(TargetKind::Stdout).filter(not_routed),
        file_target(None).filter(not_routed),
        file_target(Some(file_name.to_string())).filter(routed),
    ]))
}

fn with_family_settings(builder: tauri_plugin_log::Builder) -> tauri_plugin_log::Builder {
    builder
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

/// Runs `open` with the app handle once logging is up, for what can log while it opens (a store that moves a
/// broken file aside): registered after the three log plugins, its warnings reach the log file, which they
/// would not before `tauri::Builder` runs. An error stops the launch like a failed setup.
pub fn after_logging<R, F>(open: F) -> TauriPlugin<R>
where
    R: Runtime,
    F: FnOnce(&tauri::AppHandle<R>) -> Result<(), Box<dyn std::error::Error>> + Send + 'static,
{
    Builder::new("after-logging")
        .setup(move |app, _| open(app))
        .build()
}
