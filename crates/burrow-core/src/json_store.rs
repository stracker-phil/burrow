//! A JSON file with its value kept in memory, saved before each change takes effect.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, RwLock};

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::json_file::{JsonFile, Loaded, SaveError, file_name};
use crate::lock::{MutexExt, RwLockExt};

/// A [`JsonFile`] with its value in memory. A change is saved before it is committed to memory, so
/// a failed save never leaves a change that vanishes on restart. Clones share the value.
pub struct JsonStore<T> {
    inner: Arc<Inner<T>>,
}

struct Inner<T> {
    /// `None` keeps the value in memory only ([`JsonStore::in_memory`]).
    file: Option<JsonFile>,
    loaded: Loaded,
    value: RwLock<T>,
    /// Serializes writers. Readers only wait for the clone and the swap, never for the disk.
    gate: Mutex<()>,
}

impl<T> Clone for JsonStore<T> {
    fn clone(&self) -> Self {
        Self {
            inner: Arc::clone(&self.inner),
        }
    }
}

impl<T> JsonStore<T>
where
    T: Serialize + DeserializeOwned + Clone + Default + Send + Sync + 'static,
{
    /// Loads the app's own file: a missing one gives `T::default()`, a broken one is moved aside.
    pub fn open(path: impl Into<PathBuf>) -> Self {
        Self::open_with(path, |value| value)
    }

    /// Like [`open`](Self::open), with `repair` applied to the loaded value (kept in memory; the
    /// file gets it with the next change).
    pub fn open_with(path: impl Into<PathBuf>, repair: impl FnOnce(T) -> T) -> Self {
        Self::open_file(JsonFile::new(path), repair)
    }

    #[deprecated(since = "0.13.0", note = "use `open_with` and `loaded()`")]
    pub fn open_reported(path: impl Into<PathBuf>, repair: impl FnOnce(T) -> T) -> (Self, Loaded) {
        let store = Self::open_with(path, repair);
        let loaded = store.loaded().clone();
        (store, loaded)
    }

    /// For a second process (a CLI, an MCP server, a helper) next to the running app: the file is
    /// never moved aside or written, `repair` only shapes the value in memory, and an update that
    /// would save fails with [`SaveError::ReadOnly`].
    pub fn open_read_only(path: impl Into<PathBuf>, repair: impl FnOnce(T) -> T) -> Self {
        Self::open_file(JsonFile::read_only(path), repair)
    }

    /// Like [`open`](Self::open), but `repair` builds the value from the file's raw JSON, so a field
    /// of the wrong shape costs that field and not the file. Only a file that is no JSON at all is
    /// moved aside; that and a missing file give `T::default()` without asking `repair`. The repaired
    /// value is kept in memory; the file gets it with the next change.
    pub fn open_repairing(
        path: impl Into<PathBuf>,
        repair: impl FnOnce(serde_json::Value) -> T,
    ) -> Self {
        let file = JsonFile::new(path);
        let (raw, loaded) = file.load_reported();
        Self::new(Some(file), loaded, raw.map(repair).unwrap_or_default())
    }

    /// [`open_repairing`](Self::open_repairing) for a repair that can lose data: `repair` also says
    /// whether it dropped part of the file. If it did, the original is copied aside as
    /// `<name>.<UTC stamp>.dropped` and the repaired value is saved at once, so later launches find a
    /// clean file and make no further copies. If the copy cannot be made, nothing is saved, now or
    /// later ([`SaveError::Unreadable`]), and the value lives in memory only.
    pub fn open_keeping_dropped(
        path: impl Into<PathBuf>,
        repair: impl FnOnce(serde_json::Value) -> (T, bool),
    ) -> Self {
        let file = JsonFile::new(path);
        let (raw, loaded) = file.load_reported();
        let (value, dropped) = raw.map(repair).unwrap_or_default();
        if dropped
            && file.keep_copy()
            && let Err(e) = file.save(&value)
        {
            log::warn!(
                "Couldn't save the repaired {}: {}",
                file_name(file.path()),
                e.kind()
            );
        }
        Self::new(Some(file), loaded, value)
    }

    /// A store that never touches the disk, starting at `value`: for an app's own tests and for a
    /// value that has no file (yet). Updates behave as on a file store, without the save.
    pub fn in_memory(value: T) -> Self {
        Self::new(None, Loaded::Missing, value)
    }

    fn open_file(file: JsonFile, repair: impl FnOnce(T) -> T) -> Self {
        let (value, loaded) = file.load_reported();
        Self::new(Some(file), loaded, repair(value.unwrap_or_default()))
    }

    fn new(file: Option<JsonFile>, loaded: Loaded, value: T) -> Self {
        Self {
            inner: Arc::new(Inner {
                file,
                loaded,
                value: RwLock::new(value),
                gate: Mutex::new(()),
            }),
        }
    }

    /// How the file loaded when the store opened, so the app can tell the owner a broken file it set up
    /// was moved aside ([`Loaded::MovedAside`] names the copy); `Missing` for an in-memory store.
    pub fn loaded(&self) -> &Loaded {
        &self.inner.loaded
    }

    /// Gives `f` the current value; clone out of it what has to outlive the call.
    pub fn read<R>(&self, f: impl FnOnce(&T) -> R) -> R {
        f(&self.inner.value.read_unpoisoned())
    }

    /// Changes the value with an `f` that cannot refuse: `f` changes a copy, the copy is saved and
    /// then swapped in, so a failed save or a panic leaves the old value. Whatever `f` did to the copy
    /// is kept, also when `f` returns a `Result` that is an error: for a change that may be refused
    /// halfway, use [`try_update`](Self::try_update). Blocks on the disk; for startup code and sync
    /// commands that run off the async workers.
    pub fn update<R>(&self, f: impl FnOnce(&mut T) -> R) -> Result<R, SaveError> {
        self.inner.try_update(|value| Ok(f(value)))
    }

    /// [`update`](Self::update) for a change that may be refused: when `f` returns an error, nothing
    /// is saved and the value in memory stays as it was, whatever `f` did to its copy before failing.
    /// `E` is the caller's error, which also carries a failed save. When `f` only uses `?` on it and the
    /// caller's `?` converts again, name it: `store.try_update::<_, AppError>(|v| …)`.
    pub fn try_update<R, E: From<SaveError>>(
        &self,
        f: impl FnOnce(&mut T) -> Result<R, E>,
    ) -> Result<R, E> {
        self.inner.try_update(f)
    }

    /// Writes the value as it is now, also when an update would see no change: for a file whose stored form
    /// differs from what the value writes (a legacy field that is read once and skipped on save). A
    /// read-only store refuses; an in-memory one has nothing to write.
    pub fn save(&self) -> Result<(), SaveError> {
        let _gate = self.inner.gate.lock_unpoisoned();
        match &self.inner.file {
            Some(file) => file.save(&*self.inner.value.read_unpoisoned()),
            None => Ok(()),
        }
    }

    /// [`update`](Self::update) on tokio's blocking pool, so an async command never waits on the
    /// disk. A panic in `f` comes back as [`SaveError::Io`].
    pub async fn update_async<R: Send + 'static>(
        &self,
        f: impl FnOnce(&mut T) -> R + Send + 'static,
    ) -> Result<R, SaveError> {
        let inner = Arc::clone(&self.inner);
        tokio::task::spawn_blocking(move || inner.try_update(|value| Ok(f(value))))
            .await
            .map_err(|e| {
                SaveError::Io(std::io::Error::other(format!(
                    "saving {} failed: {e}",
                    self.inner.name()
                )))
            })?
    }
}

impl<T: Serialize + Clone> Inner<T> {
    /// A panic inside `f` happens before the swap, so the value behind a poisoned lock is intact.
    /// An unchanged value isn't saved: the save syncs to the disk, and some callers run on the
    /// main thread.
    fn try_update<R, E: From<SaveError>>(
        &self,
        f: impl FnOnce(&mut T) -> Result<R, E>,
    ) -> Result<R, E> {
        let _gate = self.gate.lock_unpoisoned();
        let mut next = self.value.read_unpoisoned().clone();
        let before = serde_json::to_vec(&next).ok();
        let result = f(&mut next)?;
        if let Some(file) = &self.file
            && (before.is_none() || serde_json::to_vec(&next).ok() != before)
        {
            file.save(&next)?;
        }
        *self.value.write_unpoisoned() = next;
        Ok(result)
    }

    fn name(&self) -> String {
        self.file.as_ref().map_or_else(
            || "an in-memory store".into(),
            |file| file_name(file.path()),
        )
    }
}

#[cfg(test)]
mod tests;
