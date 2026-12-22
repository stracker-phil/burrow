//! Tauri 2 infrastructure for the family's macOS apps, generic over what differs per app (`docs/crates.md`).

pub mod autostart;
#[cfg(debug_assertions)]
pub mod dev;
#[cfg(feature = "dialog")]
pub mod file_panel;
pub mod folders;
#[cfg(feature = "global-shortcut")]
pub mod hotkeys;
pub mod launch;
pub mod log;
pub mod menu;
pub mod navigation;
#[cfg(feature = "notifications")]
pub mod notifications;
#[cfg(feature = "panel")]
pub mod panel;
pub mod remote;
#[cfg(feature = "screens")]
pub mod screens;
pub mod settings_window;
pub mod task;
pub mod usage;
pub mod window;
pub mod window_frame;
