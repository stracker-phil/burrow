//! [`KeyEdit`]: one change to the owner's bindings, for the store or for a map the app keeps itself.

use serde::Deserialize;

use super::{KeyDefaults, KeyError, repaired};
use crate::keys::{KeyOverrides, normalize};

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

/// One change to the owner's bindings, applied and saved as a whole: one save, one undo step. It reads from
/// the JSON a Shortcuts page sends (`@burrow/ui`'s `ShortcutEdit`), so an app's command takes it as is:
/// `{"action":"set","command":"…","binding":"Mod+K","takenFrom":[…]}`, `{"action":"clear","command":"…"}`,
/// `{"action":"reset","command":"…","takenFrom":[…]}` or `{"action":"resetAll"}`.
#[derive(Debug, Clone, Deserialize)]
#[serde(from = "PageEdit")]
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
    /// kept: pass the set through [`retain_known`](super::retain_known) first to drop them.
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

    /// Whether the edit sets, clears or resets `command` itself or takes its key; every command for
    /// [`reset_all`](Self::reset_all).
    pub(super) fn names(&self, command: &str) -> bool {
        let own = match &self.action {
            Action::Set { command: id, .. } | Action::Reset { command: id } => id.trim() == command,
            Action::ResetAll => true,
            Action::Replace(_) => false,
        };
        own || self.from.iter().any(|holder| holder.trim() == command)
    }

    pub(super) fn applied(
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

pub(super) fn stored(binding: &str) -> Result<String, KeyError> {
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

/// The page's notation of a [`KeyEdit`].
#[derive(Deserialize)]
#[serde(
    tag = "action",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum PageEdit {
    Set {
        command: String,
        binding: String,
        #[serde(default)]
        taken_from: Vec<String>,
    },
    Clear {
        command: String,
    },
    Reset {
        command: String,
        #[serde(default)]
        taken_from: Vec<String>,
    },
    ResetAll,
}

impl From<PageEdit> for KeyEdit {
    fn from(edit: PageEdit) -> Self {
        match edit {
            PageEdit::Set {
                command,
                binding,
                taken_from,
            } => Self::set(command, binding).taking_from(taken_from),
            PageEdit::Clear { command } => Self::clear(command),
            PageEdit::Reset {
                command,
                taken_from,
            } => Self::reset(command).taking_from(taken_from),
            PageEdit::ResetAll => Self::reset_all(),
        }
    }
}
