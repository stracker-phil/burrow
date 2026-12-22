//! A private JSON document on disk that repairs on load and saves atomically.

use std::fs;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::fs::{create_private_dir, write_atomic, write_atomic_relaxed};

mod backups;

/// Why a [`JsonFile`] was not saved. An app turns it into its own error (and its own words). Its text names
/// the file by its name, never by the folder, which lies under the owner's home.
#[derive(Debug)]
pub enum SaveError {
    /// The file on disk could not be read or moved aside on load, or a repair's copy could not be kept,
    /// so it is not overwritten.
    Unreadable(PathBuf),
    /// The file was opened with [`JsonFile::read_only`]: it belongs to another process.
    ReadOnly(PathBuf),
    /// From a save: the io error's text starts with the file's name.
    Io(std::io::Error),
}

impl std::fmt::Display for SaveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unreadable(path) => write!(
                f,
                "{} could not be read or moved aside, so it is not overwritten",
                file_name(path)
            ),
            Self::ReadOnly(path) => write!(f, "{} is open read-only", file_name(path)),
            Self::Io(e) => e.fmt(f),
        }
    }
}

impl SaveError {
    /// The variant's name, with the io error's kind: the form a log line takes.
    pub fn kind(&self) -> String {
        match self {
            Self::Unreadable(_) => "unreadable".into(),
            Self::ReadOnly(_) => "read-only".into(),
            Self::Io(e) => format!("{:?}", e.kind()),
        }
    }
}

impl std::error::Error for SaveError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}

impl From<std::io::Error> for SaveError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}

/// What [`JsonFile::load_reported`] found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Loaded {
    /// The file was read.
    Read,
    /// There is no file yet.
    Missing,
    /// The file was broken and is now at `to`; the app starts from a default.
    MovedAside { to: PathBuf },
    /// The file is broken and stays where it is (read-only, or it could not be moved); it is never saved
    /// over.
    Broken,
    /// The file's top-level `"version"` is above the one this build writes (a newer build wrote it): it is
    /// read as far as it fits and never saved over.
    Newer,
}

/// A private JSON document on disk. Missing files load as `T::default()`; a file that cannot
/// be read or parsed is moved aside to `<name>.<timestamp>.corrupt` so user data is never
/// silently lost.
pub struct JsonFile {
    path: PathBuf,
    /// Set when a broken file could not be moved aside; saving would overwrite it.
    poisoned: AtomicBool,
    /// The file belongs to another process (the running app): never moved aside, never saved.
    read_only: bool,
}

impl JsonFile {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self {
            path: path.into(),
            poisoned: AtomicBool::new(false),
            read_only: false,
        }
    }

    /// A file a second process (a CLI, an MCP server, a helper) only reads next to the running app:
    /// a file it cannot parse (written by a newer version, or half-read) stays where it is, and
    /// [`save`](Self::save) is refused.
    pub fn read_only(path: impl Into<PathBuf>) -> Self {
        Self {
            read_only: true,
            ..Self::new(path)
        }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// The file's value; `T::default()` for a missing file or a broken one, which is moved aside.
    pub fn load<T: DeserializeOwned + Default>(&self) -> T {
        self.load_existing().unwrap_or_default()
    }

    /// The file's value, or `None` when there is none to build on: the file is missing, or it is broken
    /// and was moved aside as [`load`](Self::load) does. For a caller that tells "no file" from a
    /// default value, or reads the raw `serde_json::Value` to repair it field by field.
    pub fn load_existing<T: DeserializeOwned>(&self) -> Option<T> {
        self.load_reported().0
    }

    /// [`load_existing`](Self::load_existing) and what happened to the file, so an app can tell the owner
    /// that a broken file was moved aside (settings that held a folder, say).
    pub fn load_reported<T: DeserializeOwned>(&self) -> (Option<T>, Loaded) {
        let reason = match fs::read(&self.path) {
            // A byte order mark some editors put in front is no reason to move the owner's file aside.
            Ok(raw) => {
                match serde_json::from_slice(raw.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&raw)) {
                    Ok(value) => {
                        if !self.read_only {
                            self.sweep();
                        }
                        return (Some(value), Loaded::Read);
                    }
                    Err(e) => format!(
                        "invalid JSON ({:?} at line {}, column {})",
                        e.classify(),
                        e.line(),
                        e.column()
                    ),
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                if !self.read_only {
                    self.sweep();
                }
                return (None, Loaded::Missing);
            }
            Err(e) => format!("unreadable ({:?})", e.kind()),
        };
        if self.read_only {
            log::warn!("{} is {reason}; left as it is", self.name());
            return (None, Loaded::Broken);
        }
        let outcome = match self.quarantine(&reason) {
            Some(to) => Loaded::MovedAside { to },
            None => Loaded::Broken,
        };
        self.sweep();
        (None, outcome)
    }

    /// Copies the file aside as `<name>.<UTC stamp>.dropped` (0600, never over an existing file or
    /// through a link) before a repair that dropped part of it is saved over it. `false` when no copy
    /// was made; the file is then never saved over, so what the repair dropped is not lost unseen. A
    /// read-only file is not copied. When the newest copy already holds the same bytes, no second one is
    /// made.
    pub fn keep_copy(&self) -> bool {
        if self.read_only {
            return false;
        }
        if let Some(newest) = self.backups("dropped").pop()
            && fs::read(&newest).ok() == fs::read(&self.path).ok()
        {
            return true;
        }
        match self.copy_aside("dropped") {
            Ok(backup) => {
                self.sweep();
                log::warn!(
                    "{} lost entries to its repair; the original is kept as {}",
                    self.name(),
                    file_name(&backup)
                );
                true
            }
            Err(e) => {
                log::error!(
                    "{} lost entries to its repair and cannot be copied aside ({:?}); it will not be saved over",
                    self.name(),
                    e.kind()
                );
                self.poisoned.store(true, Ordering::Relaxed);
                false
            }
        }
    }

    fn copy_aside(&self, label: &str) -> std::io::Result<PathBuf> {
        let content = fs::read(&self.path)?;
        let (mut file, backup) = self.claim_backup(label)?;
        let written = file.write_all(&content).and_then(|()| file.sync_all());
        if let Err(e) = written {
            let _ = fs::remove_file(&backup);
            return Err(e);
        }
        Ok(backup)
    }

    /// Moves a broken file aside; the backup's path, or `None` when it stays (and is never saved over).
    fn quarantine(&self, reason: &str) -> Option<PathBuf> {
        // The claimed name is an empty placeholder the rename replaces.
        let moved = self.claim_backup("corrupt").and_then(|(_, backup)| {
            match fs::rename(&self.path, &backup) {
                Ok(()) => Ok(backup),
                Err(e) => {
                    let _ = fs::remove_file(&backup);
                    Err(e)
                }
            }
        });
        match moved {
            Ok(backup) => {
                log::warn!(
                    "{} is {reason}; moved to {}",
                    self.name(),
                    file_name(&backup)
                );
                Some(backup)
            }
            Err(e) => {
                log::error!(
                    "{} is {reason} and cannot be moved aside ({:?}); it will not be saved over",
                    self.name(),
                    e.kind()
                );
                self.poisoned.store(true, Ordering::Relaxed);
                None
            }
        }
    }

    /// Creates `<name>.<UTC yyyymmddTHHMMSS>.<label>` empty and private, with a counter if that name is
    /// taken, so a later backup never replaces an earlier one. `create_new` refuses a taken name, a
    /// planted link included, so nothing is written through.
    fn claim_backup(&self, label: &str) -> std::io::Result<(fs::File, PathBuf)> {
        let stamp = chrono::Utc::now().format("%Y%m%dT%H%M%S");
        let mut backup = self.sibling(&format!("{stamp}.{label}"));
        let mut n = 1;
        loop {
            let created = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .mode(0o600)
                .open(&backup);
            match created {
                Ok(file) => return Ok((file, backup)),
                Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                    backup = self.sibling(&format!("{stamp}-{n}.{label}"));
                    n += 1;
                }
                Err(e) => return Err(e),
            }
        }
    }

    /// The file's name for a log line, which never carries the folder.
    fn name(&self) -> String {
        file_name(&self.path)
    }

    fn sibling(&self, suffix: &str) -> PathBuf {
        let mut name = self.path.file_name().unwrap_or_default().to_os_string();
        name.push(".");
        name.push(suffix);
        self.path.with_file_name(name)
    }

    /// Makes the folder private and writes the file 0600 through [`write_atomic`], so a crash leaves
    /// either the old or the new file, never half of one. A file that is a link (an owner's dotfiles) is
    /// written at the link's target, which is replaced atomically; the link stays.
    pub fn save<T: Serialize>(&self, value: &T) -> Result<(), SaveError> {
        let json = serde_json::to_vec_pretty(value)
            .map_err(|e| SaveError::Io(named(&self.path, std::io::Error::other(e))))?;
        self.save_bytes(&json, true)
    }

    /// [`save`](Self::save) of bytes already serialized; `durable: false` skips the drive's cache flush,
    /// for state that may lose its last change in a power cut.
    pub(crate) fn save_bytes(&self, json: &[u8], durable: bool) -> Result<(), SaveError> {
        if self.read_only {
            return Err(SaveError::ReadOnly(self.path.clone()));
        }
        if self.poisoned.load(Ordering::Relaxed) {
            return Err(SaveError::Unreadable(self.path.clone()));
        }
        if let Some(dir) = self.path.parent() {
            create_private_dir(dir).map_err(|e| SaveError::Io(named(&self.path, e)))?;
        }
        let written = link_target(&self.path).and_then(|target| {
            if durable {
                write_atomic(&target, json, 0o600)
            } else {
                write_atomic_relaxed(&target, json, 0o600)
            }
        });
        written.map_err(|e| SaveError::Io(named(&self.path, e)))
    }

    /// Moves aside a file that is JSON but holds nothing the caller can use, as a broken file is.
    pub(crate) fn move_aside(&self, why: &str) -> Loaded {
        if self.read_only {
            log::warn!("{} {why}; left as it is", self.name());
            return Loaded::Broken;
        }
        let outcome = match self.quarantine(why) {
            Some(to) => Loaded::MovedAside { to },
            None => Loaded::Broken,
        };
        self.sweep();
        outcome
    }

    /// An io error of this file's, named as a save names it.
    pub(crate) fn io_error(&self, e: std::io::Error) -> SaveError {
        SaveError::Io(named(&self.path, e))
    }

    pub(crate) fn is_read_only(&self) -> bool {
        self.read_only
    }
}

/// `e` with the file's name in front of its text; the kind and the source stay.
fn named(path: &Path, e: std::io::Error) -> std::io::Error {
    std::io::Error::new(
        e.kind(),
        NamedIoError {
            name: file_name(path),
            source: e,
        },
    )
}

#[derive(Debug)]
struct NamedIoError {
    name: String,
    source: std::io::Error,
}

impl std::fmt::Display for NamedIoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.name, self.source)
    }
}

impl std::error::Error for NamedIoError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        Some(&self.source)
    }
}

pub(crate) fn file_name(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

/// Where a save of `path` lands: the end of its chain of links, or `path` itself when it is no link.
fn link_target(path: &Path) -> std::io::Result<PathBuf> {
    const MAX_LINKS: usize = 32;
    let mut current = path.to_path_buf();
    for _ in 0..MAX_LINKS {
        match fs::symlink_metadata(&current) {
            Ok(meta) if meta.file_type().is_symlink() => {
                let next = fs::read_link(&current)?;
                current = match current.parent() {
                    Some(folder) => folder.join(next),
                    None => next,
                };
            }
            _ => return Ok(current),
        }
    }
    Err(std::io::Error::from_raw_os_error(libc::ELOOP))
}

#[cfg(test)]
mod tests;
