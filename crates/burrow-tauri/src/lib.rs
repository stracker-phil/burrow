//! Tauri 2 infrastructure for the family's macOS apps, generic over what differs per app (`docs/crates.md`).

pub mod autostart;
#[cfg(debug_assertions)]
pub mod dev;
pub mod log;
pub mod menu;
pub mod navigation;
#[cfg(feature = "panel")]
pub mod panel;
pub mod settings_window;
pub mod task;
pub mod usage;
pub mod window;
