//! The owner's key bindings (`keybindings.json`): `{ "commandId": "Mod+Shift+K" | null }`, `null` for a
//! command left without a key. A command not listed keeps its default, which the app passes in
//! (`KeyDefaults`): the store knows no command. Bindings are kept in the stored form of `keys`; a file
//! written with Tauri accelerators (`CmdOrCtrl+Shift+K`) is read as it is and rewritten with the next change.

use std::collections::BTreeMap;
use std::fmt;
use std::path::PathBuf;

use serde::{Deserialize, Deserializer, Serialize};

use crate::json_file::{Loaded, SaveError};
use crate::json_store::JsonStore;
use crate::keys::KeyOverrides;
use crate::keys::{effective_binding, normalize};

/// The app's default binding per command id, in any spelling `keys` reads; the table the store's
/// answers are measured against.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct KeyDefaults {
    bindings: BTreeMap<String, Option<String>>,
}

impl KeyDefaults {
    /// Builds the table from `(command id, default binding)` pairs; a binding that names no key counts as
    /// none.
    pub fn new<I, C, B>(table: I) -> Self
    where
        I: IntoIterator<Item = (C, Option<B>)>,
        C: Into<String>,
        B: AsRef<str>,
    {
        let bindings = table
            .into_iter()
            .map(|(command, binding)| {
                let binding = binding.and_then(|binding| normalize(binding.as_ref()));
                (command.into(), binding)
            })
            .collect();
        Self { bindings }
    }

    /// Adds more `(command id, default binding)` pairs, such as the defaults of page commands the UI
    /// defines; a command listed again takes the new default.
    pub fn with<I, C, B>(mut self, table: I) -> Self
    where
        I: IntoIterator<Item = (C, Option<B>)>,
        C: Into<String>,
        B: AsRef<str>,
    {
        self.bindings.extend(Self::new(table).bindings);
        self
    }

    /// Whether the table lists `command`, with or without a default binding.
    pub fn knows(&self, command: &str) -> bool {
        self.bindings.contains_key(command)
    }

    /// The default binding of a command in stored form; `None` for no default or an unknown command.
    pub fn of(&self, command: &str) -> Option<&str> {
        self.bindings.get(command)?.as_deref()
    }
}

/// Why a change to the bindings was refused or not saved; the app turns it into its own error.
#[derive(Debug)]
pub enum KeyError {
    /// The command id is empty.
    NoCommand,
    /// The text names no single key; it holds the text as given.
    InvalidBinding(String),
    /// The file could not be written, so the bindings are as before.
    Save(SaveError),
}

impl fmt::Display for KeyError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoCommand => f.write_str("a key binding needs a command"),
            Self::InvalidBinding(_) => f.write_str("the key binding names no single key"),
            Self::Save(e) => e.fmt(f),
        }
    }
}

impl std::error::Error for KeyError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Save(e) => Some(e),
            _ => None,
        }
    }
}

impl From<SaveError> for KeyError {
    fn from(e: SaveError) -> Self {
        Self::Save(e)
    }
}

#[derive(Debug, Clone)]
enum Action {
    Set {
        command: String,
        binding: Option<String>,
    },
    Reset {
        command: String,
    },
    ResetAll,
    Replace(KeyOverrides),
}

/// One change to the owner's bindings, applied and saved as a whole: one save, one undo step.
#[derive(Debug, Clone)]
pub struct KeyEdit {
    action: Action,
    from: Vec<String>,
}

impl KeyEdit {
    fn new(action: Action) -> Self {
        Self {
            action,
            from: Vec::new(),
        }
    }

    /// Gives `command` this binding; one equal to its default (for a command the table knows) removes the
    /// override instead.
    pub fn set(command: impl Into<String>, binding: impl Into<String>) -> Self {
        Self::new(Action::Set {
            command: command.into(),
            binding: Some(binding.into()),
        })
    }

    /// Leaves `command` without a key.
    pub fn clear(command: impl Into<String>) -> Self {
        Self::new(Action::Set {
            command: command.into(),
            binding: None,
        })
    }

    /// Puts `command` back on its default by removing its override.
    pub fn reset(command: impl Into<String>) -> Self {
        Self::new(Action::Reset {
            command: command.into(),
        })
    }

    /// Removes every override.
    pub fn reset_all() -> Self {
        Self::new(Action::ResetAll)
    }

    /// Replaces all overrides with a set the page computed; unreadable entries and ones equal to the
    /// default of a command the table knows are left out. Entries of commands the table doesn't know are
    /// kept: pass the set through [`retain_known`] first to drop them.
    pub fn replace(overrides: KeyOverrides) -> Self {
        Self::new(Action::Replace(overrides))
    }

    /// Reassign: these commands, which hold the key now, are left without one in the same step.
    pub fn taking_from<I, S>(mut self, holders: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: Into<String>,
    {
        self.from = holders.into_iter().map(Into::into).collect();
        self
    }

    /// Applies the change to a map the app keeps elsewhere (inside its settings, its undo history); on an
    /// error the map is untouched.
    pub fn apply_to(
        &self,
        overrides: &mut KeyOverrides,
        defaults: &KeyDefaults,
    ) -> Result<(), KeyError> {
        *overrides = self.applied(overrides, defaults)?;
        Ok(())
    }

    fn applied(
        &self,
        current: &KeyOverrides,
        defaults: &KeyDefaults,
    ) -> Result<KeyOverrides, KeyError> {
        let mut next = current.clone();
        match &self.action {
            Action::Set { command, binding } => {
                let command = command_id(command)?;
                let binding = binding.as_deref().map(stored).transpose()?;
                self.take_from_holders(&mut next, defaults, command)?;
                assign(&mut next, defaults, command, binding);
            }
            Action::Reset { command } => {
                let command = command_id(command)?;
                self.take_from_holders(&mut next, defaults, command)?;
                next.remove(command);
            }
            Action::ResetAll => next.clear(),
            Action::Replace(overrides) => {
                next = repaired(overrides.clone(), &[]);
                next.retain(|command, binding| !is_default(defaults, command, binding.as_deref()));
            }
        }
        Ok(next)
    }

    fn take_from_holders(
        &self,
        overrides: &mut KeyOverrides,
        defaults: &KeyDefaults,
        command: &str,
    ) -> Result<(), KeyError> {
        for holder in &self.from {
            let holder = command_id(holder)?;
            if holder != command {
                assign(overrides, defaults, holder, None);
            }
        }
        Ok(())
    }
}

fn command_id(raw: &str) -> Result<&str, KeyError> {
    let id = raw.trim();
    if id.is_empty() {
        return Err(KeyError::NoCommand);
    }
    Ok(id)
}

fn stored(binding: &str) -> Result<String, KeyError> {
    normalize(binding).ok_or_else(|| KeyError::InvalidBinding(binding.to_string()))
}

/// Only a command the table knows has a default to compare with: an override of any other command is
/// kept as it is, `null` included, so an app that keeps its defaults elsewhere loses no cleared key.
fn is_default(defaults: &KeyDefaults, command: &str, binding: Option<&str>) -> bool {
    defaults.knows(command) && binding == defaults.of(command)
}

/// An override is kept only while it differs from the default.
fn assign(
    overrides: &mut KeyOverrides,
    defaults: &KeyDefaults,
    command: &str,
    binding: Option<String>,
) {
    if is_default(defaults, command, binding.as_deref()) {
        overrides.remove(command);
    } else {
        overrides.insert(command.to_string(), binding);
    }
}

/// The other commands whose binding is `binding` now, by id, for "already used by" before a key is taken.
/// Which of them clash is the page's call: it knows where each key works.
pub fn holders(
    overrides: &KeyOverrides,
    defaults: &KeyDefaults,
    command: &str,
    binding: &str,
) -> Vec<String> {
    let Some(wanted) = normalize(binding) else {
        return Vec::new();
    };
    let command = command.trim();
    let mut ids: Vec<&String> = defaults
        .bindings
        .keys()
        .chain(overrides.keys())
        .filter(|id| id.as_str() != command)
        .filter(|id| effective_binding(id, defaults.of(id), overrides) == Some(wanted.as_str()))
        .collect();
    ids.sort();
    ids.dedup();
    ids.into_iter().cloned().collect()
}

/// Overrides as the store keeps them: ids trimmed and moved to their new names (`renamed` is
/// `(old id, new id)`; an entry already under the new id wins), bindings in stored form, entries without a
/// command or a readable binding dropped.
pub fn repaired(overrides: KeyOverrides, renamed: &[(&str, &str)]) -> KeyOverrides {
    let mut kept = KeyOverrides::new();
    let mut moved = Vec::new();
    let mut dropped = 0;
    for (id, binding) in overrides {
        let id = id.trim();
        let binding = match binding.as_deref().map(stored).transpose() {
            Ok(binding) if !id.is_empty() => binding,
            _ => {
                dropped += 1;
                continue;
            }
        };
        match renamed.iter().find(|(old, _)| *old == id) {
            Some((_, new)) => moved.push((new.to_string(), binding)),
            None => {
                kept.insert(id.to_string(), binding);
            }
        }
    }
    for (id, binding) in moved {
        kept.entry(id).or_insert(binding);
    }
    if dropped > 0 {
        log::warn!("Ignoring {dropped} unreadable key bindings");
    }
    kept
}

/// `overrides` without the entries whose command `knows` refuses: bindings left behind by a command the
/// app no longer has, which would otherwise hold their key forever. `knows` is the app's call, such as
/// `|id| defaults.knows(id)` for a table that lists every command, or `|id| bus.knows(id)`.
pub fn retain_known(mut overrides: KeyOverrides, knows: impl Fn(&str) -> bool) -> KeyOverrides {
    let before = overrides.len();
    overrides.retain(|command, _| knows(command));
    let dropped = before - overrides.len();
    if dropped > 0 {
        log::warn!("Ignoring {dropped} key bindings of unknown commands");
    }
    overrides
}

/// The file's content. Every entry is read on its own, so one of the wrong type never costs the others.
#[derive(Serialize, Debug, Clone, Default)]
#[serde(transparent)]
struct Stored(KeyOverrides);

impl<'de> Deserialize<'de> for Stored {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let entries = BTreeMap::<String, serde_json::Value>::deserialize(deserializer)?;
        let overrides = entries
            .into_iter()
            .filter_map(|(command, binding)| match binding {
                serde_json::Value::Null => Some((command, None)),
                serde_json::Value::String(binding) => Some((command, Some(binding))),
                _ => None,
            })
            .collect();
        Ok(Self(overrides))
    }
}

/// The owner's bindings in a private JSON file, with the value in memory. Clones share it.
#[derive(Clone)]
pub struct KeybindingsStore {
    store: JsonStore<Stored>,
}

impl KeybindingsStore {
    /// Loads the file at `path` through [`repaired`]; a missing file is no overrides, a file that is not
    /// a JSON object is moved aside.
    pub fn open(path: impl Into<PathBuf>, renamed: &[(&str, &str)]) -> Self {
        let store =
            JsonStore::open_with(path, |stored: Stored| Stored(repaired(stored.0, renamed)));
        Self { store }
    }

    /// [`open`](Self::open), then [`retain_known`]: after the renames, overrides of commands `knows`
    /// refuses are dropped. Like every repair on load, the file gets it with the next change.
    pub fn open_known(
        path: impl Into<PathBuf>,
        renamed: &[(&str, &str)],
        knows: impl Fn(&str) -> bool,
    ) -> Self {
        let store = JsonStore::open_with(path, |stored: Stored| {
            Stored(retain_known(repaired(stored.0, renamed), knows))
        });
        Self { store }
    }

    #[deprecated(since = "0.13.0", note = "use `open_known` and `loaded()`")]
    pub fn open_reported(
        path: impl Into<PathBuf>,
        renamed: &[(&str, &str)],
        knows: impl Fn(&str) -> bool,
    ) -> (Self, Loaded) {
        let store = Self::open_known(path, renamed, knows);
        let loaded = store.loaded().clone();
        (store, loaded)
    }

    /// How the file loaded, so the app can tell the owner a broken file was moved aside and their keys start
    /// over (`Loaded::MovedAside` names the copy).
    pub fn loaded(&self) -> &Loaded {
        self.store.loaded()
    }

    /// A store that never touches the disk, starting at `overrides`: for an app's own tests.
    pub fn in_memory(overrides: KeyOverrides) -> Self {
        Self {
            store: JsonStore::in_memory(Stored(overrides)),
        }
    }

    /// The overrides as they are now, the map `burrow_tauri::menu::plan` takes.
    pub fn overrides(&self) -> KeyOverrides {
        self.store.read(|stored| stored.0.clone())
    }

    /// The binding a command has now, in stored form: the owner's (which may be none), else its default.
    pub fn effective(&self, command: &str, defaults: &KeyDefaults) -> Option<String> {
        self.store.read(|stored| {
            effective_binding(command, defaults.of(command), &stored.0).map(str::to_string)
        })
    }

    /// [`holders`] on the stored overrides.
    pub fn holders(&self, command: &str, binding: &str, defaults: &KeyDefaults) -> Vec<String> {
        self.store
            .read(|stored| holders(&stored.0, defaults, command, binding))
    }

    /// Applies and saves one edit; `true` when the bindings changed. A refused edit or a failed save
    /// leaves them as they were. Blocks on the disk.
    pub fn apply(&self, edit: &KeyEdit, defaults: &KeyDefaults) -> Result<bool, KeyError> {
        self.store.update(|stored| change(stored, edit, defaults))?
    }

    /// [`apply`](Self::apply) on tokio's blocking pool, for async commands.
    pub async fn apply_async(
        &self,
        edit: KeyEdit,
        defaults: KeyDefaults,
    ) -> Result<bool, KeyError> {
        self.store
            .update_async(move |stored| change(stored, &edit, &defaults))
            .await?
    }
}

fn change(stored: &mut Stored, edit: &KeyEdit, defaults: &KeyDefaults) -> Result<bool, KeyError> {
    let next = edit.applied(&stored.0, defaults)?;
    let changed = next != stored.0;
    stored.0 = next;
    Ok(changed)
}

#[cfg(test)]
mod tests;
