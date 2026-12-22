//! Launch at login: a LaunchAgent written by `tauri-plugin-autostart` that starts the app with the
//! arguments the app names (`--hidden`). The LaunchAgent is the truth: the app's setting mirrors `is_on`
//! and is never trusted over it. A debug build installs none and reports off, unless the app registers
//! `plugin_with_debug_agent`, which gives the debug build a LaunchAgent of its own.

use std::fmt;

use burrow_core::error::{Classified, ErrorClass};

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_autostart::{AutoLaunchManager, MacosLauncher};

/// Why launch at login could not be switched.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AutostartError {
    /// A debug build without a LaunchAgent of its own: only the installed app opens at login.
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
    if cfg!(debug_assertions) {
        tauri::plugin::Builder::new("autostart-off").build()
    } else {
        agent(args, None)
    }
}

/// Like [`plugin`], but a debug build gets a LaunchAgent of its own, named `debug_name`, so launch at
/// login can be tried in the debug app without touching the installed app's.
pub fn plugin_with_debug_agent<R: Runtime>(
    args: &[&'static str],
    debug_name: &str,
) -> TauriPlugin<R> {
    agent(args, cfg!(debug_assertions).then_some(debug_name))
}

fn agent<R: Runtime>(args: &[&'static str], name: Option<&str>) -> TauriPlugin<R> {
    let mut builder = tauri_plugin_autostart::Builder::new()
        .macos_launcher(MacosLauncher::LaunchAgent)
        .args(args.iter().copied());
    if let Some(name) = name {
        builder = builder.app_name(name);
    }
    builder.build()
}

/// Whether the LaunchAgent is installed; false when that cannot be read or the build has none.
pub fn is_on<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.try_state::<AutoLaunchManager>().is_some_and(|agent| {
        agent
            .is_enabled()
            .inspect_err(|e| log::warn!("Couldn't read the launch-at-login agent: {e}"))
            .unwrap_or(false)
    })
}

/// Installs or removes the LaunchAgent and returns whether it is installed now: the value the app stores as
/// its setting. Switching on always writes the agent, so one with an old path or old arguments (the app
/// was moved) is repaired.
pub fn set<R: Runtime>(app: &AppHandle<R>, on: bool) -> Result<bool, AutostartError> {
    let agent = app
        .try_state::<AutoLaunchManager>()
        .ok_or(AutostartError::DebugBuild)?;
    if on || is_on(app) {
        let result = if on { agent.enable() } else { agent.disable() };
        result.map_err(|e| AutostartError::Failed(e.to_string()))?;
    }
    Ok(is_on(app))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_build_without_the_agent_reports_off_and_refuses_to_switch() {
        let app = tauri::test::mock_app();

        assert!(!is_on(app.handle()));
        assert_eq!(set(app.handle(), true), Err(AutostartError::DebugBuild));
        assert_eq!(set(app.handle(), false), Err(AutostartError::DebugBuild));
    }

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
