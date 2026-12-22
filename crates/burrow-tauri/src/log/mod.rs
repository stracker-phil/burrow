//! The log file in `~/Library/Logs/<identifier>/`, as every app of the family sets it up, in two calls:
//!
//! ```ignore
//! pub fn run() {
//!     burrow_tauri::log::start(level);            // first: keeps what is logged before the builder
//!     tauri::Builder::default()
//!         .plugin(burrow_tauri::log::plugin(level)) // the first plugin
//!         .plugin(burrow_tauri::log::after_logging(|app| {
//!             app.manage(AppState::open()?);
//!             Ok(())
//!         }))
//! ```

mod early;

use std::io::{self, Write};
use std::path::PathBuf;
use std::sync::{Once, OnceLock};
use std::time::{Duration, Instant};

use burrow_core::log_file::RotatingLog;
use log::LevelFilter;
use tauri::plugin::{Builder, TauriPlugin};
use tauri::{Manager, Runtime};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy, fern};

const MAX_LOG_BYTES: u128 = 5 * 1024 * 1024;
const KEPT_LOG_FILES: usize = 3;

/// The log folder and the app's file name `plugin` found; a file target opens its file there on its first
/// record.
static LOG_FILE: OnceLock<(PathBuf, String)> = OnceLock::new();

/// Starts logging at `level` before anything else runs: what is logged until `plugin` sets up is kept and
/// written to the log file then, and every panic is logged (`burrow_core::panic_log::install_hook`). Call it first in the app's `run`;
/// `plugin` calls it too, for an app that logs nothing earlier.
pub fn start(level: LevelFilter) {
    if early::install() {
        log::set_max_level(level);
    } else {
        eprintln!("Another logger was set first; Burrow's log file stays empty");
    }
    static PANICS_LOGGED: Once = Once::new();
    PANICS_LOGGED.call_once(burrow_core::panic_log::install_hook);
}

/// The log plugin with the family's settings (`log_builder`), at `level`: registered first, so every other
/// plugin's setup logs to the file.
pub fn plugin<R: Runtime>(level: LevelFilter) -> TauriPlugin<R> {
    plugin_with(log_builder(), level)
}

/// `plugin` with the app's own settings, built on `log_builder` or `log_builder_routing` (a quieter crate,
/// one more file). Its setup makes the log folder and the app's file private before anything writes to
/// them, starts the file logger, writes the records kept since `start`, and applies `level`.
pub fn plugin_with<R: Runtime>(
    builder: tauri_plugin_log::Builder,
    level: LevelFilter,
) -> TauriPlugin<R> {
    Builder::new("burrow-log")
        .setup(move |app, _| {
            start(level);
            let dir = app.path().app_log_dir()?;
            let file_name = app.package_info().name.clone();
            if let Err(e) = burrow_core::log_dir::prepare(&dir, &[file_name.as_str()]) {
                eprintln!("Cannot make the log folder private: {e}");
            }
            let _ = LOG_FILE.set((dir, file_name));
            let (_, _, logger) = builder.split(app)?;
            if !early::attach(logger) {
                eprintln!("The log file was set up twice; the first stays");
            }
            log::set_max_level(level);
            Ok(())
        })
        .build()
}

/// A log file in the folder `plugin` found, through `RotatingLog`, so a file a rotation starts is 0600 too.
/// A file that does not open is tried again after `RETRY_OPEN`; records until then go nowhere.
#[derive(Default)]
struct LogFile {
    /// The file's name without `.log`; `None` for the app's own, `<app name>.log`.
    name: Option<String>,
    log: Option<RotatingLog>,
    failed_at: Option<Instant>,
}

const RETRY_OPEN: Duration = Duration::from_secs(5);

impl LogFile {
    fn log(&mut self) -> Option<&mut RotatingLog> {
        let waiting = self
            .failed_at
            .is_some_and(|failed| failed.elapsed() < RETRY_OPEN);
        if self.log.is_none() && !waiting {
            let (dir, app_name) = LOG_FILE.get()?;
            let name = self.name.as_deref().unwrap_or(app_name);
            match RotatingLog::open(dir, name, MAX_LOG_BYTES as u64, KEPT_LOG_FILES) {
                Ok(log) => {
                    self.log = Some(log);
                    self.failed_at = None;
                }
                Err(e) => {
                    if self.failed_at.is_none() {
                        eprintln!("Cannot open the log file {name}.log: {e}");
                    }
                    self.failed_at = Some(Instant::now());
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

/// The family's log settings, for an app that adds its own before passing them to `plugin_with` (a quieter
/// crate): stdout and `<app name>.log`, 5 MB per file, three older files kept, local time. The rotation
/// settings also apply to a file target the app adds.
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
        // The dispatch lets everything through; `plugin`'s level is the one that filters.
        .level(LevelFilter::Trace)
        .level_for("tao", LevelFilter::Warn)
        .level_for("wry", LevelFilter::Warn)
        .level_for("tauri_runtime_wry", LevelFilter::Info)
}

/// Runs `open` with the app handle once logging is up, for what can log while it opens (a store that moves a
/// broken file aside): registered after `plugin`, its warnings reach the log file, which they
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

/// Logs an error the page reports, under the target `frontend` and made safe for one log line: the body of
/// the app's `log_frontend_error` command.
pub fn page_error(message: &str) {
    log::error!(target: "frontend", "{}", burrow_core::log_text::sanitize_log_text(message));
}
