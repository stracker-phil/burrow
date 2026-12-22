//! System-wide keys (global hotkeys) through `tauri-plugin-global-shortcut`: the app hands over every key
//! it wants with what each runs, and gets back the ones that could not be registered, in words it can show.
//!
//! A debug build registers none, so the installed app keeps its keys while the debug app runs beside it; it
//! still checks every key, so a bad one is refused in both builds. A key needs ⌘ or ⌃, so it never takes a
//! typed character from another app.

use std::collections::BTreeMap;
use std::fmt;
use std::sync::Arc;
use std::sync::mpsc;

use burrow_core::error::{Classified, ErrorClass};
use burrow_core::keys::Chord;
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Runtime};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

/// Whether this build registers hotkeys at all: release builds only.
pub const REGISTERED: bool = !cfg!(debug_assertions);

/// The plugin behind the hotkeys, registered once in every build: `.plugin(burrow_tauri::hotkeys::plugin())`.
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri_plugin_global_shortcut::Builder::new().build()
}

type Run<R> = Arc<dyn Fn(&AppHandle<R>) + Send + Sync>;

/// A key in the stored notation (`Mod+Ctrl+L`) and what it runs when pressed, on the main thread.
pub struct Hotkey<R: Runtime> {
    binding: String,
    run: Run<R>,
}

impl<R: Runtime> Hotkey<R> {
    pub fn new(
        binding: impl Into<String>,
        run: impl Fn(&AppHandle<R>) + Send + Sync + 'static,
    ) -> Self {
        Self {
            binding: binding.into(),
            run: Arc::new(run),
        }
    }
}

/// Why a hotkey was not registered; each names the key as the app gave it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HotkeyError {
    /// The text names no single key, or one the system has no name for.
    Unreadable(String),
    /// Neither ⌘ nor ⌃ is held: the key would take a typed character from every other app.
    NeedsCommandOrControl(String),
    /// Two of the app's hotkeys share the key.
    Duplicate(String),
    /// Another app holds the key, or macOS refused it; the reason is the system's.
    Taken { binding: String, reason: String },
}

impl HotkeyError {
    /// The key as the app gave it.
    pub fn binding(&self) -> &str {
        match self {
            Self::Unreadable(binding)
            | Self::NeedsCommandOrControl(binding)
            | Self::Duplicate(binding)
            | Self::Taken { binding, .. } => binding,
        }
    }
}

impl fmt::Display for HotkeyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreadable(binding) => write!(f, "“{binding}” is not a key."),
            Self::NeedsCommandOrControl(_) => {
                write!(f, "A system-wide shortcut needs ⌘ or ⌃ and a key.")
            }
            Self::Duplicate(_) => write!(f, "Two shortcuts use the same key."),
            Self::Taken { .. } => write!(f, "Another app uses this shortcut."),
        }
    }
}

impl std::error::Error for HotkeyError {}

impl Classified for HotkeyError {
    fn class(&self) -> ErrorClass {
        match self {
            Self::Taken { .. } => ErrorClass::Unavailable,
            _ => ErrorClass::InvalidInput,
        }
    }
}

/// The accelerator a hotkey registers for `binding` (`Mod+Shift+K` is `CmdOrCtrl+Shift+K`), or why it
/// can't be one.
pub fn hotkey_accelerator(binding: &str) -> Result<String, HotkeyError> {
    let chord = Chord::parse(binding).ok_or_else(|| HotkeyError::Unreadable(binding.into()))?;
    if !(chord.command || chord.control) {
        return Err(HotkeyError::NeedsCommandOrControl(binding.into()));
    }
    chord
        .accelerator()
        .ok_or_else(|| HotkeyError::Unreadable(binding.into()))
}

/// Replaces the app's hotkeys with `hotkeys`; an empty list only removes them (while Settings records a key,
/// say). A key that is no hotkey (unreadable, without ⌘ or ⌃, given twice) refuses the whole call before
/// anything changes, so the keys before keep working. Otherwise every key is registered that can be, and the
/// ones another app holds come back as `Taken`.
///
/// Runs on the main thread and waits for it, so two calls never interleave; called from the main thread it
/// runs in place. A debug build checks the keys and registers nothing.
pub fn replace<R: Runtime>(
    app: &AppHandle<R>,
    hotkeys: Vec<Hotkey<R>>,
) -> Result<(), Vec<HotkeyError>> {
    let checked = check(hotkeys)?;
    if !REGISTERED {
        return Ok(());
    }
    let bindings: Vec<String> = checked.iter().map(|key| key.binding.clone()).collect();
    let (tx, rx) = mpsc::channel();
    let handle = app.clone();
    let answer = app
        .run_on_main_thread(move || {
            let _ = tx.send(register(&handle, checked));
        })
        .map_err(|e| e.to_string())
        .and_then(|()| rx.recv().map_err(|e| e.to_string()));
    match answer {
        Ok(taken) if taken.is_empty() => Ok(()),
        Ok(taken) => Err(taken),
        Err(reason) => Err(bindings
            .into_iter()
            .map(|binding| HotkeyError::Taken {
                binding,
                reason: reason.clone(),
            })
            .collect()),
    }
}

struct Checked<R: Runtime> {
    binding: String,
    accelerator: String,
    run: Run<R>,
}

fn check<R: Runtime>(hotkeys: Vec<Hotkey<R>>) -> Result<Vec<Checked<R>>, Vec<HotkeyError>> {
    let mut errors = Vec::new();
    let mut seen = BTreeMap::new();
    let mut checked = Vec::new();
    for hotkey in hotkeys {
        match hotkey_accelerator(&hotkey.binding) {
            Err(e) => errors.push(e),
            Ok(accelerator) if seen.insert(accelerator.clone(), ()).is_some() => {
                errors.push(HotkeyError::Duplicate(hotkey.binding));
            }
            Ok(accelerator) => checked.push(Checked {
                binding: hotkey.binding,
                accelerator,
                run: hotkey.run,
            }),
        }
    }
    if errors.is_empty() {
        Ok(checked)
    } else {
        Err(errors)
    }
}

fn register<R: Runtime>(app: &AppHandle<R>, hotkeys: Vec<Checked<R>>) -> Vec<HotkeyError> {
    let shortcuts = app.global_shortcut();
    if let Err(e) = shortcuts.unregister_all() {
        log::warn!("Couldn't release the hotkeys: {e}");
    }
    hotkeys
        .into_iter()
        .filter_map(|hotkey| {
            let run = hotkey.run;
            shortcuts
                .on_shortcut(hotkey.accelerator.as_str(), move |app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        run(app);
                    }
                })
                .err()
                .map(|e| HotkeyError::Taken {
                    binding: hotkey.binding,
                    reason: e.to_string(),
                })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use tauri::test::{MockRuntime, mock_app};

    use super::*;

    fn hotkey(binding: &str) -> Hotkey<MockRuntime> {
        Hotkey::new(binding, |_| {})
    }

    #[test]
    fn a_chord_with_command_or_control_gives_an_accelerator() {
        for (binding, expected) in [
            ("Mod+Ctrl+L", "CmdOrCtrl+Ctrl+L"),
            ("Mod+Shift+T", "CmdOrCtrl+Shift+T"),
            ("Ctrl+Alt+Space", "Ctrl+Alt+Space"),
            ("Mod+,", "CmdOrCtrl+Comma"),
            ("shift+cmd+k", "CmdOrCtrl+Shift+K"),
            ("Mod+F5", "CmdOrCtrl+F5"),
        ] {
            assert_eq!(
                hotkey_accelerator(binding).as_deref(),
                Ok(expected),
                "{binding}"
            );
        }
    }

    #[test]
    fn a_key_without_command_or_control_is_refused_as_such() {
        for binding in ["T", "Shift+T", "Alt+K", "F5", "Alt+Shift+K"] {
            assert_eq!(
                hotkey_accelerator(binding),
                Err(HotkeyError::NeedsCommandOrControl(binding.into())),
                "{binding}"
            );
        }
    }

    #[test]
    fn text_that_names_no_key_is_unreadable() {
        for binding in ["", "Mod+", "Mod+Shift", "Mod+K+J", "Hyper+K", "Mod+Ä"] {
            assert_eq!(
                hotkey_accelerator(binding),
                Err(HotkeyError::Unreadable(binding.into())),
                "{binding:?}"
            );
        }
    }

    #[test]
    fn every_refusal_names_its_key_and_reads_as_a_sentence() {
        let errors = [
            HotkeyError::Unreadable("Mod+".into()),
            HotkeyError::NeedsCommandOrControl("Alt+K".into()),
            HotkeyError::Duplicate("Mod+K".into()),
            HotkeyError::Taken {
                binding: "Mod+Ctrl+L".into(),
                reason: "registered by another app".into(),
            },
        ];
        let bindings: Vec<&str> = errors.iter().map(HotkeyError::binding).collect();
        assert_eq!(bindings, ["Mod+", "Alt+K", "Mod+K", "Mod+Ctrl+L"]);
        for error in &errors {
            assert!(error.to_string().ends_with('.'), "{error}");
        }
    }

    #[test]
    fn a_taken_key_is_unavailable_and_a_bad_one_invalid_input() {
        assert_eq!(
            HotkeyError::Taken {
                binding: "Mod+K".into(),
                reason: String::new()
            }
            .class(),
            ErrorClass::Unavailable
        );
        for error in [
            HotkeyError::Unreadable("Mod+".into()),
            HotkeyError::NeedsCommandOrControl("K".into()),
            HotkeyError::Duplicate("Mod+K".into()),
        ] {
            assert_eq!(error.class(), ErrorClass::InvalidInput, "{error:?}");
        }
    }

    #[test]
    fn replace_refuses_every_bad_key_at_once() {
        let app = mock_app();
        let refused = replace(
            app.handle(),
            vec![
                hotkey("Mod+K"),
                hotkey("K"),
                hotkey("Mod+"),
                hotkey("Ctrl+J"),
            ],
        );
        assert_eq!(
            refused,
            Err(vec![
                HotkeyError::NeedsCommandOrControl("K".into()),
                HotkeyError::Unreadable("Mod+".into()),
            ])
        );
    }

    #[test]
    fn replace_refuses_a_key_given_twice_in_any_spelling() {
        let app = mock_app();
        let refused = replace(
            app.handle(),
            vec![hotkey("Mod+Shift+K"), hotkey("shift+cmd+k")],
        );
        assert_eq!(
            refused,
            Err(vec![HotkeyError::Duplicate("shift+cmd+k".into())])
        );
    }

    #[test]
    fn a_debug_build_accepts_good_keys_and_runs_none_of_them() {
        let app = mock_app();
        let runs = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&runs);
        let keys = vec![
            Hotkey::new("Mod+Ctrl+L", move |_| {
                counted.fetch_add(1, Ordering::SeqCst);
            }),
            hotkey("Ctrl+Alt+Space"),
        ];
        assert_eq!(replace(app.handle(), keys), Ok(()));
        assert_eq!(replace(app.handle(), Vec::new()), Ok(()));
        assert_eq!(runs.load(Ordering::SeqCst), 0);
        assert!(!REGISTERED);
    }
}
