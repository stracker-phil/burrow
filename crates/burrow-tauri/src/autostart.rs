//! Launch at login: a LaunchAgent written by `tauri-plugin-autostart` that starts the app with the
//! arguments the app names (`--hidden`). The LaunchAgent is the truth: the app's setting mirrors `is_on`
//! and is never trusted over it. Release builds only; a debug build never installs one and reports off.

use std::fmt;

use burrow_core::error::{Classified, ErrorClass};

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Runtime};

/// Why launch at login could not be switched.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AutostartError {
    /// A debug build has no LaunchAgent: only the installed app opens at login.
    DebugBuild,
    /// The LaunchAgent could not be written or removed; the text is the system's.
    Failed(String),
}

impl fmt::Display for AutostartError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::DebugBuild => write!(f, "Only the installed app opens at login."),
            Self::Failed(reason) => write!(f, "Couldn't change launch at login: {reason}"),
        }
    }
}

impl std::error::Error for AutostartError {}

impl Classified for AutostartError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::DebugBuild => ErrorClass::Unavailable,
            Self::Failed(_) => ErrorClass::Io,
        }
    }
}

/// The plugin, registered in every build: `args` are what a login launch starts the app with, so it can
/// tell that launch apart and stay hidden. In a debug build it does nothing.
pub fn plugin<R: Runtime>(args: &[&'static str]) -> TauriPlugin<R> {
    #[cfg(not(debug_assertions))]
    {
        tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(args.to_vec()),
        )
    }
    #[cfg(debug_assertions)]
    {
        let _ = args;
        tauri::plugin::Builder::new("autostart-off").build()
    }
}

/// Whether the LaunchAgent is installed; false when that cannot be read.
pub fn is_on<R: Runtime>(app: &AppHandle<R>) -> bool {
    #[cfg(not(debug_assertions))]
    {
        use tauri_plugin_autostart::ManagerExt;
        app.autolaunch().is_enabled().unwrap_or(false)
    }
    #[cfg(debug_assertions)]
    {
        let _ = app;
        false
    }
}

/// Installs or removes the LaunchAgent unless it already matches, and returns whether it is installed
/// now: the value the app stores as its setting.
pub fn set<R: Runtime>(app: &AppHandle<R>, on: bool) -> Result<bool, AutostartError> {
    if is_on(app) != on {
        switch(app, on)?;
    }
    Ok(is_on(app))
}

#[cfg(not(debug_assertions))]
fn switch<R: Runtime>(app: &AppHandle<R>, on: bool) -> Result<(), AutostartError> {
    use tauri_plugin_autostart::ManagerExt;
    let autolaunch = app.autolaunch();
    let result = if on {
        autolaunch.enable()
    } else {
        autolaunch.disable()
    };
    result.map_err(|e| AutostartError::Failed(e.to_string()))
}

#[cfg(debug_assertions)]
fn switch<R: Runtime>(_: &AppHandle<R>, _: bool) -> Result<(), AutostartError> {
    Err(AutostartError::DebugBuild)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_error_has_its_own_text() {
        let texts = [
            AutostartError::DebugBuild.to_string(),
            AutostartError::Failed("disk full".into()).to_string(),
        ];

        assert!(texts.iter().all(|text| !text.is_empty()));
        assert_ne!(texts[0], texts[1]);
    }

    #[test]
    fn a_debug_build_is_unavailable_and_a_failed_switch_is_io() {
        assert_eq!(AutostartError::DebugBuild.class(), ErrorClass::Unavailable);
        assert_eq!(
            AutostartError::Failed("disk full".into()).class(),
            ErrorClass::Io
        );
    }
}
