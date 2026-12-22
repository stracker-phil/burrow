//! A JSON file with its value kept in memory, saved before each change takes effect.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};

use crate::json_file::{JsonFile, Loaded, SaveError, file_name};
use crate::lock::{MutexExt, RwLockExt};

mod decode;
mod disk;
mod reentry;

use decode::{load, newer_or};
use disk::{Disk, stamp};
use reentry::Inside;

/// A [`JsonFile`] with its value in memory. A change is saved before it is committed to memory, so
/// a failed save never leaves a change that vanishes on restart. Clones share the value.
///
/// One process owns the file for writing; a second process opens it with
/// [`open_read_only`](Self::open_read_only). A change made outside the store's memory (the owner edits the
/// file, a backup is restored) is not written over: every update, [`save`](Self::save) and, on a read-only
/// store, every [`read`](Self::read) first checks whether the file changed since the store last read or
/// wrote it, and reads it again if so ([`reload`](Self::reload)), then applies the change to what it found.
///
/// Calling the store from inside its own `read` or `update` closure on the same thread deadlocks (an
/// `update` inside `read`, an `update` or `save` inside `update`); a debug build panics there instead.
pub struct JsonStore<T> {
    inner: Arc<Inner<T>>,
}

struct Inner<T> {
    /// `None` keeps the value in memory only ([`JsonStore::in_memory`]).
    file: Option<JsonFile>,
    loaded: Loaded,
    value: RwLock<T>,
    /// Serializes writers. Readers only wait for the clone and the swap, never for the disk.
    disk: Mutex<Disk>,
    coalesce: OnceLock<Duration>,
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
    /// Loads the app's own file: a missing one gives `T::default()`, one that is no JSON is moved aside.
    /// A field that does not fit `T` (a value of the wrong type, an enum variant a newer build added) costs
    /// that field, not the file: the original is copied aside as `.dropped` first. Top-level keys `T` does
    /// not know are kept and written back with every save. A file whose top-level `"version"` number is
    /// above the one `T::default()` writes comes from a newer build: it loads as far as it fits, reports
    /// [`Loaded::Newer`] and is never saved over.
    pub fn open(path: impl Into<PathBuf>) -> Self {
        Self::open_with(path, |value| value)
    }

    /// Like [`open`](Self::open), with `repair` applied to the loaded value (kept in memory; the
    /// file gets it with the next change). `repair` runs once, at open: a file read again later
    /// ([`reload`](Self::reload)) is in the form this build writes.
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
    /// would save fails with [`SaveError::ReadOnly`]. Every `read` first takes in a change the app saved.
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
        let (raw, loaded) = file.load_reported::<Value>();
        let newer = raw.as_ref().is_some_and(decode::is_newer::<T>);
        let value = raw.map(repair).unwrap_or_default();
        Self::new(Some(file), newer_or(loaded, newer), value, Map::new())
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
        let (raw, loaded) = file.load_reported::<Value>();
        let newer = raw.as_ref().is_some_and(decode::is_newer::<T>);
        let (value, dropped) = raw.map(repair).unwrap_or_default();
        let keep = dropped && !newer && file.keep_copy();
        let store = Self::new(Some(file), newer_or(loaded, newer), value, Map::new());
        if keep && let Err(e) = store.save() {
            log::warn!(
                "Couldn't save the repaired {}: {}",
                store.inner.name(),
                e.kind()
            );
        }
        store
    }

    /// A store that never touches the disk, starting at `value`: for an app's own tests and for a
    /// value that has no file (yet). Updates behave as on a file store, without the save.
    pub fn in_memory(value: T) -> Self {
        Self::new(None, Loaded::Missing, value, Map::new())
    }

    /// For state that may lose its last moments in a power cut (window frames, recent searches): an update
    /// changes the value at once and the file at most once per `delay`, without the full flush of the
    /// drive's cache a durable save waits for. A failed write is logged and tried again with the next
    /// change; [`flush`](Self::flush) writes what is waiting, for the app's quit. Set it right after open.
    pub fn coalescing(self, delay: Duration) -> Self {
        let _ = self.inner.coalesce.set(delay);
        self
    }

    fn open_file(file: JsonFile, repair: impl FnOnce(T) -> T) -> Self {
        let (decoded, loaded) = load(&file);
        let (value, unknown) = decoded.map_or_else(Default::default, |d| (d.value, d.unknown));
        Self::new(Some(file), loaded, repair(value), unknown)
    }

    fn new(file: Option<JsonFile>, loaded: Loaded, value: T, unknown: Map<String, Value>) -> Self {
        let disk = Disk {
            written: decode::encode(&value, &unknown).ok(),
            seen: file.as_ref().and_then(|file| stamp(file.path())),
            unknown,
            newer: loaded == Loaded::Newer,
            ..Disk::default()
        };
        Self {
            inner: Arc::new(Inner {
                file,
                loaded,
                value: RwLock::new(value),
                disk: Mutex::new(disk),
                coalesce: OnceLock::new(),
            }),
        }
    }

    /// How the file loaded when the store opened, so the app can tell the owner a broken file it set up
    /// was moved aside ([`Loaded::MovedAside`] names the copy); `Missing` for an in-memory store.
    pub fn loaded(&self) -> &Loaded {
        &self.inner.loaded
    }

    /// Gives `f` the current value; clone out of it what has to outlive the call. Never call the store's
    /// `update` or `save` inside `f`.
    pub fn read<R>(&self, f: impl FnOnce(&T) -> R) -> R {
        let id = self.inner.id();
        if self.inner.file.as_ref().is_some_and(JsonFile::is_read_only) && !Inside::active(id) {
            let mut disk = self.inner.disk.lock_unpoisoned();
            self.inner.refresh(&mut disk);
        }
        let _inside = Inside::enter(id);
        f(&self.inner.value.read_unpoisoned())
    }

    /// Reads the file again, as [`open`](Self::open) does but without its repair, and returns whether the
    /// value changed: for an app that watches the file ([`FolderWatch`](crate::watch::FolderWatch)). A
    /// deleted file leaves the value as it is (the next change writes it again); a broken one is moved
    /// aside (on a read-only store, left) and the value stays as it was.
    pub fn reload(&self) -> bool {
        let _inside = Inside::enter_writer(self.inner.id());
        let mut disk = self.inner.disk.lock_unpoisoned();
        self.inner.reload(&mut disk)
    }

    /// Changes the value with an `f` that cannot refuse: `f` changes a copy, the copy is saved and
    /// then swapped in, so a failed save or a panic leaves the old value. Whatever `f` did to the copy
    /// is kept, also when `f` returns a `Result` that is an error: for a change that may be refused
    /// halfway, use [`try_update`](Self::try_update). Blocks on the disk; for startup code and sync
    /// commands that run off the async workers. Never call the store inside `f`.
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
        self.inner.save()
    }

    /// Writes the change a [`coalescing`](Self::coalescing) store still holds; nothing to do for any other.
    pub fn flush(&self) -> Result<(), SaveError> {
        self.inner.write_pending()
    }

    /// [`update`](Self::update) on tokio's blocking pool, so an async command never waits on the
    /// disk. A panic in `f` comes back as [`SaveError::Io`]. Dropping the future does not stop the change.
    pub async fn update_async<R: Send + 'static>(
        &self,
        f: impl FnOnce(&mut T) -> R + Send + 'static,
    ) -> Result<R, SaveError> {
        self.try_update_async(move |value| Ok(f(value))).await
    }

    /// [`try_update`](Self::try_update) on tokio's blocking pool; a panic in `f` comes back as a
    /// [`SaveError::Io`] in `E`.
    pub async fn try_update_async<R, E>(
        &self,
        f: impl FnOnce(&mut T) -> Result<R, E> + Send + 'static,
    ) -> Result<R, E>
    where
        R: Send + 'static,
        E: From<SaveError> + Send + 'static,
    {
        let inner = Arc::clone(&self.inner);
        match tokio::task::spawn_blocking(move || inner.try_update(f)).await {
            Ok(result) => result,
            Err(e) => Err(self.inner.failed(&e).into()),
        }
    }

    /// [`save`](Self::save) on tokio's blocking pool.
    pub async fn save_async(&self) -> Result<(), SaveError> {
        let inner = Arc::clone(&self.inner);
        tokio::task::spawn_blocking(move || inner.save())
            .await
            .unwrap_or_else(|e| Err(self.inner.failed(&e)))
    }
}

impl<T> Inner<T>
where
    T: Serialize + DeserializeOwned + Clone + Default + Send + Sync + 'static,
{
    fn id(&self) -> usize {
        std::ptr::from_ref(self) as usize
    }

    /// Reads the file again when someone else changed it since the store last read or wrote it. A file
    /// that is gone leaves the value as it is.
    fn refresh(&self, disk: &mut Disk) {
        let Some(file) = &self.file else {
            return;
        };
        let now = stamp(file.path());
        if now != disk.seen {
            if now.is_some() {
                self.reload(disk);
            } else {
                disk.seen = None;
            }
        }
    }

    fn reload(&self, disk: &mut Disk) -> bool {
        let Some(file) = &self.file else {
            return false;
        };
        let (decoded, loaded) = load::<T>(file);
        let newer = loaded == Loaded::Newer;
        let Some(decoded) = decoded else {
            disk.seen = stamp(file.path());
            return false;
        };
        let (value, unknown) = (decoded.value, decoded.unknown);
        let written = decode::encode(&value, &unknown).ok();
        let changed = written != disk.written;
        *self.value.write_unpoisoned() = value;
        *disk = Disk {
            written,
            seen: stamp(file.path()),
            unknown,
            newer,
            ..Disk::default()
        };
        changed
    }

    /// A panic inside `f` happens before the swap, so the value behind a poisoned lock is intact.
    /// An unchanged value isn't saved: the save syncs to the disk, and some callers run on the
    /// main thread.
    fn try_update<R, E: From<SaveError>>(
        self: &Arc<Self>,
        f: impl FnOnce(&mut T) -> Result<R, E>,
    ) -> Result<R, E> {
        let _inside = Inside::enter_writer(self.id());
        let mut disk = self.disk.lock_unpoisoned();
        self.refresh(&mut disk);
        let mut next = self.value.read_unpoisoned().clone();
        let result = f(&mut next)?;
        if let Some(file) = &self.file {
            let bytes = decode::encode(&next, &disk.unknown)
                .map_err(|e| file.io_error(std::io::Error::other(e)))?;
            if disk.written.as_deref() != Some(&bytes) {
                if disk.newer || file.is_read_only() {
                    return Err(SaveError::ReadOnly(file.path().to_path_buf()).into());
                }
                match self.coalesce.get() {
                    Some(delay) => {
                        disk.pending = true;
                        if !disk.scheduled {
                            disk.scheduled = true;
                            self.schedule(*delay);
                        }
                    }
                    None => {
                        file.save_bytes(&bytes, true)?;
                        disk.written = Some(bytes);
                        disk.seen = stamp(file.path());
                    }
                }
            }
        }
        *self.value.write_unpoisoned() = next;
        Ok(result)
    }

    fn schedule(self: &Arc<Self>, delay: Duration) {
        let inner = Arc::clone(self);
        let spawned = std::thread::Builder::new()
            .name("json-store-write".into())
            .spawn(move || {
                std::thread::sleep(delay);
                if let Err(e) = inner.write_pending() {
                    log::warn!("Couldn't save {}: {}", inner.name(), e.kind());
                }
            });
        if let Err(e) = spawned {
            log::warn!("Couldn't schedule saving {}: {:?}", self.name(), e.kind());
        }
    }

    fn write_pending(&self) -> Result<(), SaveError> {
        let mut disk = self.disk.lock_unpoisoned();
        disk.scheduled = false;
        if !disk.pending {
            return Ok(());
        }
        self.write(&mut disk, false)
    }

    fn save(&self) -> Result<(), SaveError> {
        let _inside = Inside::enter_writer(self.id());
        let mut disk = self.disk.lock_unpoisoned();
        self.refresh(&mut disk);
        if disk.newer
            && let Some(file) = &self.file
        {
            return Err(SaveError::ReadOnly(file.path().to_path_buf()));
        }
        self.write(&mut disk, self.coalesce.get().is_none())
    }

    fn write(&self, disk: &mut Disk, durable: bool) -> Result<(), SaveError> {
        let Some(file) = &self.file else {
            return Ok(());
        };
        let bytes = decode::encode(&*self.value.read_unpoisoned(), &disk.unknown)
            .map_err(|e| file.io_error(std::io::Error::other(e)))?;
        file.save_bytes(&bytes, durable)?;
        disk.written = Some(bytes);
        disk.seen = stamp(file.path());
        disk.pending = false;
        Ok(())
    }

    fn failed(&self, e: &tokio::task::JoinError) -> SaveError {
        SaveError::Io(std::io::Error::other(format!(
            "saving {} failed: {e}",
            self.name()
        )))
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
