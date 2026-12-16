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
mod tests {
    use super::*;
    use crate::test_util::temp_config_dir;
    use serde::Deserialize;
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::panic::{AssertUnwindSafe, catch_unwind};
    use std::path::Path;

    #[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
    struct Doc {
        items: Vec<String>,
    }

    #[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
    struct Counter {
        count: u32,
    }

    fn doc(items: &[&str]) -> Doc {
        Doc {
            items: items.iter().map(|s| s.to_string()).collect(),
        }
    }

    fn current(store: &JsonStore<Doc>) -> Doc {
        store.read(|d| d.clone())
    }

    fn folder_listing(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    fn corrupt_siblings(dir: &Path) -> Vec<String> {
        folder_listing(dir)
            .into_iter()
            .filter(|n| n.starts_with("doc.json.") && n.ends_with(".corrupt"))
            .collect()
    }

    fn push(item: &'static str) -> impl FnOnce(&mut Doc) + Send + 'static {
        move |d| d.items.push(item.into())
    }

    fn write_doc(path: &Path, items: &[&str]) -> String {
        let raw = serde_json::to_string(&doc(items)).unwrap();
        fs::write(path, &raw).unwrap();
        raw
    }

    fn add_fixed(mut d: Doc) -> Doc {
        d.items.push("fixed".into());
        d
    }

    #[test]
    fn opening_a_missing_file_gives_the_default_and_creates_nothing() {
        let dir = temp_config_dir();
        let store = JsonStore::<Doc>::open(dir.path().join("doc.json"));

        assert_eq!(current(&store), Doc::default());
        assert!(folder_listing(dir.path()).is_empty());
    }

    #[test]
    fn opening_a_valid_file_gives_its_content() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["tea", "milk"]);

        let store = JsonStore::<Doc>::open(&path);

        assert_eq!(current(&store), doc(&["tea", "milk"]));
    }

    #[test]
    fn opening_an_unparsable_file_moves_it_aside_and_the_next_change_writes_fresh() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        let store = JsonStore::<Doc>::open(&path);

        assert_eq!(current(&store), Doc::default());
        let siblings = corrupt_siblings(dir.path());
        assert_eq!(siblings.len(), 1);
        assert_eq!(
            fs::read_to_string(dir.path().join(&siblings[0])).unwrap(),
            "{ not json"
        );
        assert!(!path.exists());

        store.update(push("tea")).unwrap();

        assert_eq!(
            JsonStore::<Doc>::open(&path).read(|d| d.clone()),
            doc(&["tea"])
        );
        assert_eq!(corrupt_siblings(dir.path()), siblings);
    }

    #[test]
    fn loaded_tells_how_each_way_of_opening_found_the_file() {
        fn opened(how: &str, path: &Path) -> Loaded {
            match how {
                "open" => JsonStore::<Doc>::open(path).loaded().clone(),
                "open_read_only" => JsonStore::<Doc>::open_read_only(path, |d| d)
                    .loaded()
                    .clone(),
                "open_repairing" => JsonStore::<Doc>::open_repairing(path, |_| Doc::default())
                    .loaded()
                    .clone(),
                other => panic!("unknown way {other}"),
            }
        }

        for how in ["open", "open_read_only", "open_repairing"] {
            let dir = temp_config_dir();
            let path = dir.path().join("doc.json");
            assert_eq!(opened(how, &path), Loaded::Missing, "{how} missing");

            fs::write(&path, r#"{"items":["a"]}"#).unwrap();
            assert_eq!(opened(how, &path), Loaded::Read, "{how} good");

            fs::write(&path, "{ not json").unwrap();
            let broken = opened(how, &path);
            if how == "open_read_only" {
                assert_eq!(broken, Loaded::Broken, "{how} broken");
            } else {
                assert!(
                    matches!(broken, Loaded::MovedAside { .. }),
                    "{how} broken: {broken:?}"
                );
            }
        }
    }

    #[test]
    fn an_in_memory_store_says_missing() {
        assert_eq!(
            JsonStore::in_memory(Doc::default()).loaded(),
            &Loaded::Missing
        );
    }

    #[test]
    fn open_with_repairs_in_memory_and_the_file_changes_only_with_the_next_update() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["a"]);

        let store = JsonStore::<Doc>::open_with(&path, add_fixed);

        assert_eq!(current(&store), doc(&["a", "fixed"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);

        store.update(|_| {}).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);

        store.update(push("b")).unwrap();
        assert_eq!(
            serde_json::from_slice::<Doc>(&fs::read(&path).unwrap()).unwrap(),
            doc(&["a", "fixed", "b"])
        );
    }

    #[test]
    fn open_reported_reads_a_good_file_applies_the_repair_and_says_read() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["a"]);

        let store = JsonStore::<Doc>::open_with(&path, add_fixed);

        assert_eq!(store.loaded(), &Loaded::Read);
        assert_eq!(current(&store), doc(&["a", "fixed"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }

    #[test]
    fn open_with_on_a_missing_file_gives_the_repaired_default_and_says_missing() {
        let dir = temp_config_dir();

        let store = JsonStore::<Doc>::open_with(dir.path().join("doc.json"), add_fixed);

        assert_eq!(store.loaded(), &Loaded::Missing);
        assert_eq!(current(&store), doc(&["fixed"]));
        assert!(folder_listing(dir.path()).is_empty());
    }

    #[test]
    fn open_with_on_a_broken_file_names_the_moved_copy_and_the_store_saves_normally() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        let store = JsonStore::<Doc>::open_with(&path, |d| d);

        let Loaded::MovedAside { to } = store.loaded().clone() else {
            panic!("expected MovedAside, got {:?}", store.loaded());
        };
        assert_eq!(fs::read_to_string(&to).unwrap(), "{ not json");
        assert_eq!(current(&store), Doc::default());
        assert!(!path.exists());

        store.update(push("tea")).unwrap();

        assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["tea"]));
        assert_eq!(corrupt_siblings(dir.path()).len(), 1);
    }

    #[test]
    fn update_returns_the_closure_result_and_the_change_is_seen_everywhere() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let store = JsonStore::<Doc>::open(&path);

        let len = store
            .update(|d| {
                d.items.push("tea".into());
                d.items.len()
            })
            .unwrap();

        assert_eq!(len, 1);
        assert_eq!(current(&store), doc(&["tea"]));
        assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["tea"]));
    }

    #[test]
    fn a_saved_file_is_private_and_leaves_no_temp_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let store = JsonStore::<Doc>::open(&path);

        store.update(push("a")).unwrap();
        store.update(push("b")).unwrap();

        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn an_unchanged_update_on_a_missing_file_creates_none() {
        let dir = temp_config_dir();
        let store = JsonStore::<Doc>::open(dir.path().join("doc.json"));

        assert_eq!(store.update(|_| 7).unwrap(), 7);
        store.update(|d| d.items = Vec::new()).unwrap();

        assert!(folder_listing(dir.path()).is_empty());
    }

    #[test]
    fn an_unchanged_update_on_an_existing_file_writes_nothing() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["a"]);
        let store = JsonStore::<Doc>::open(&path);
        fs::remove_file(&path).unwrap();

        store.update(|_| {}).unwrap();
        store.update(|d| d.items = vec!["a".into()]).unwrap();

        assert!(!path.exists());
        assert_eq!(current(&store), doc(&["a"]));
    }

    #[test]
    fn a_failed_save_keeps_the_old_value_and_a_later_update_succeeds() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["old"]);
        let store = JsonStore::<Doc>::open(&path);
        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();
        fs::write(path.join("inside"), "x").unwrap();

        let failed = store.update(push("new"));

        assert!(matches!(failed, Err(SaveError::Io(_))));
        assert_eq!(current(&store), doc(&["old"]));

        fs::remove_dir_all(&path).unwrap();
        store.update(push("new")).unwrap();

        assert_eq!(current(&store), doc(&["old", "new"]));
        assert_eq!(
            current(&JsonStore::<Doc>::open(&path)),
            doc(&["old", "new"])
        );
    }

    #[test]
    fn a_panic_in_the_closure_keeps_the_old_value_and_the_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["old"]);
        let store = JsonStore::<Doc>::open(&path);

        let outcome = catch_unwind(AssertUnwindSafe(|| {
            store
                .update(|d| {
                    d.items.push("lost".into());
                    panic!("boom");
                })
                .unwrap();
        }));

        assert!(outcome.is_err());
        assert_eq!(current(&store), doc(&["old"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);

        store.update(push("new")).unwrap();
        assert_eq!(current(&store), doc(&["old", "new"]));
        assert_eq!(
            current(&JsonStore::<Doc>::open(&path)),
            doc(&["old", "new"])
        );
    }

    #[test]
    fn clones_share_the_value() {
        let dir = temp_config_dir();
        let store = JsonStore::<Doc>::open(dir.path().join("doc.json"));
        let other = store.clone();

        other.update(push("tea")).unwrap();

        assert_eq!(current(&store), doc(&["tea"]));
        store.update(push("milk")).unwrap();
        assert_eq!(current(&other), doc(&["tea", "milk"]));
    }

    #[test]
    fn concurrent_updates_lose_none() {
        let dir = temp_config_dir();
        let path = dir.path().join("counter.json");
        let store = JsonStore::<Counter>::open(&path);

        std::thread::scope(|scope| {
            for _ in 0..8 {
                let store = store.clone();
                scope.spawn(move || {
                    for _ in 0..50 {
                        store.update(|c| c.count += 1).unwrap();
                    }
                });
            }
        });

        assert_eq!(store.read(|c| c.count), 400);
        assert_eq!(JsonStore::<Counter>::open(&path).read(|c| c.count), 400);
    }

    #[tokio::test]
    async fn update_async_returns_the_result_and_changes_memory_and_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let store = JsonStore::<Doc>::open(&path);

        let len = store
            .update_async(|d| {
                d.items.push("tea".into());
                d.items.len()
            })
            .await
            .unwrap();

        assert_eq!(len, 1);
        assert_eq!(current(&store), doc(&["tea"]));
        assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["tea"]));
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[tokio::test]
    async fn update_async_with_a_failing_save_keeps_the_old_value() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["old"]);
        let store = JsonStore::<Doc>::open(&path);
        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();
        fs::write(path.join("inside"), "x").unwrap();

        let failed = store.update_async(push("new")).await;

        assert!(matches!(failed, Err(SaveError::Io(_))));
        assert_eq!(current(&store), doc(&["old"]));
    }

    #[tokio::test]
    async fn update_async_with_a_panicking_closure_reports_an_io_error_and_the_store_still_works() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["old"]);
        let store = JsonStore::<Doc>::open(&path);

        let failed = store
            .update_async(|d| {
                d.items.push("lost".into());
                panic!("boom");
            })
            .await;

        assert!(matches!(failed, Err(SaveError::Io(_))));
        assert_eq!(current(&store), doc(&["old"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);

        store.update_async(push("new")).await.unwrap();
        assert_eq!(current(&store), doc(&["old", "new"]));
    }

    #[test]
    fn a_read_only_store_repairs_in_memory_and_leaves_the_file_bytes() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["a"]);

        let store = JsonStore::<Doc>::open_read_only(&path, add_fixed);

        assert_eq!(current(&store), doc(&["a", "fixed"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }

    #[test]
    fn a_read_only_store_leaves_an_unparsable_file_in_place() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        let store = JsonStore::<Doc>::open_read_only(&path, |d| d);

        assert_eq!(current(&store), Doc::default());
        assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
        assert!(corrupt_siblings(dir.path()).is_empty());
    }

    #[test]
    fn a_read_only_store_on_a_missing_file_gives_the_default_and_creates_nothing() {
        let dir = temp_config_dir();
        let store = JsonStore::<Doc>::open_read_only(dir.path().join("doc.json"), |d| d);

        assert_eq!(current(&store), Doc::default());
        assert!(folder_listing(dir.path()).is_empty());
    }

    #[tokio::test]
    async fn a_changing_update_on_a_read_only_store_is_refused() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["a"]);
        let store = JsonStore::<Doc>::open_read_only(&path, |d| d);

        let sync = store.update(push("b"));
        let asynchronous = store.update_async(push("c")).await;

        assert!(matches!(sync, Err(SaveError::ReadOnly(ref p)) if *p == path));
        assert!(matches!(asynchronous, Err(SaveError::ReadOnly(ref p)) if *p == path));
        assert_eq!(current(&store), doc(&["a"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }

    #[test]
    fn an_unchanged_update_on_a_read_only_store_succeeds_and_writes_nothing() {
        let dir = temp_config_dir();
        let store = JsonStore::<Doc>::open_read_only(dir.path().join("doc.json"), |d| d);

        assert_eq!(store.update(|_| 3).unwrap(), 3);

        assert!(folder_listing(dir.path()).is_empty());
    }

    #[derive(Debug, PartialEq)]
    enum Refused {
        Nope,
        Save(&'static str),
    }

    impl From<SaveError> for Refused {
        fn from(e: SaveError) -> Self {
            Self::Save(match e {
                SaveError::Unreadable(_) => "unreadable",
                SaveError::ReadOnly(_) => "read_only",
                SaveError::Io(_) => "io",
            })
        }
    }

    fn block_saving(path: &Path) {
        fs::remove_file(path).unwrap();
        fs::create_dir(path).unwrap();
        fs::write(path.join("inside"), "x").unwrap();
    }

    fn dropped_copies(dir: &Path) -> Vec<String> {
        folder_listing(dir)
            .into_iter()
            .filter(|n| n.starts_with("doc.json.") && n.ends_with(".dropped"))
            .collect()
    }

    #[test]
    fn try_update_with_an_error_returns_it_and_keeps_value_and_file_even_after_mutating() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["old"]);
        let store = JsonStore::<Doc>::open(&path);

        let result: Result<(), Refused> = store.try_update(|d| {
            d.items.push("lost".into());
            Err(Refused::Nope)
        });

        assert_eq!(result, Err(Refused::Nope));
        assert_eq!(current(&store), doc(&["old"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }

    #[test]
    fn try_update_with_ok_saves_and_shows_the_change() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let store = JsonStore::<Doc>::open(&path);

        let result: Result<usize, Refused> = store.try_update(|d| {
            d.items.push("tea".into());
            Ok(d.items.len())
        });

        assert_eq!(result, Ok(1));
        assert_eq!(current(&store), doc(&["tea"]));
        assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["tea"]));
    }

    #[test]
    fn try_update_converts_a_failed_save_into_the_callers_error_and_keeps_the_value() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["old"]);
        let store = JsonStore::<Doc>::open(&path);
        block_saving(&path);

        let result: Result<(), Refused> = store.try_update(|d| {
            d.items.push("new".into());
            Ok(())
        });

        assert_eq!(result, Err(Refused::Save("io")));
        assert_eq!(current(&store), doc(&["old"]));
    }

    #[test]
    fn update_keeps_the_mutation_when_its_own_result_is_an_error() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let store = JsonStore::<Doc>::open(&path);

        let result = store
            .update(|d| {
                d.items.push("kept".into());
                Err::<(), &str>("refused")
            })
            .unwrap();

        assert_eq!(result, Err("refused"));
        assert_eq!(current(&store), doc(&["kept"]));
        assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["kept"]));
    }

    #[tokio::test]
    async fn an_in_memory_store_updates_and_clones_share_its_value() {
        let store = JsonStore::in_memory(doc(&["a"]));
        let other = store.clone();

        let len = store
            .update(|d| {
                d.items.push("b".into());
                d.items.len()
            })
            .unwrap();
        let tried: Result<(), Refused> = other.try_update(|d| {
            d.items.push("c".into());
            Ok(())
        });
        let refused: Result<(), Refused> = other.try_update(|d| {
            d.items.push("lost".into());
            Err(Refused::Nope)
        });
        let awaited = store.update_async(push("d")).await;

        assert_eq!(len, 2);
        assert_eq!(tried, Ok(()));
        assert_eq!(refused, Err(Refused::Nope));
        assert!(awaited.is_ok());
        assert_eq!(current(&store), doc(&["a", "b", "c", "d"]));
        assert_eq!(current(&other), doc(&["a", "b", "c", "d"]));
    }

    #[test]
    fn open_repairing_hands_the_raw_json_to_the_repair() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":"not a list","other":1}"#).unwrap();

        let store = JsonStore::<Doc>::open_repairing(&path, |raw| {
            let text = raw.to_string();
            doc(&[text.as_str()])
        });

        assert_eq!(
            current(&store),
            doc(&[r#"{"items":"not a list","other":1}"#])
        );
    }

    #[test]
    fn open_repairing_a_wrongly_typed_field_keeps_the_file_in_place_and_unchanged() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = r#"{"items":"not a list"}"#;
        fs::write(&path, raw).unwrap();

        let store = JsonStore::<Doc>::open_repairing(&path, |_| doc(&["repaired"]));

        assert_eq!(current(&store), doc(&["repaired"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn open_repairing_a_missing_file_gives_the_default_without_asking_the_repair() {
        let dir = temp_config_dir();

        let store = JsonStore::<Doc>::open_repairing(dir.path().join("doc.json"), |_| {
            unreachable!("there is nothing to repair")
        });

        assert_eq!(current(&store), Doc::default());
        assert!(folder_listing(dir.path()).is_empty());
    }

    #[test]
    fn open_repairing_a_file_that_is_no_json_moves_it_aside_without_asking_the_repair() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        let store =
            JsonStore::<Doc>::open_repairing(&path, |_| unreachable!("there is no JSON to repair"));

        assert_eq!(current(&store), Doc::default());
        assert!(!path.exists());
        let siblings = corrupt_siblings(dir.path());
        assert_eq!(siblings.len(), 1);
        assert_eq!(
            fs::read_to_string(dir.path().join(&siblings[0])).unwrap(),
            "{ not json"
        );
        assert_eq!(folder_listing(dir.path()), siblings);
    }

    #[test]
    fn open_keeping_dropped_with_a_loss_keeps_the_original_and_saves_the_repair_at_once() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let original = r#"{"items":["a"],"bogus":1}"#;
        fs::write(&path, original).unwrap();

        let store = JsonStore::<Doc>::open_keeping_dropped(&path, |_| (doc(&["a", "fixed"]), true));

        assert_eq!(current(&store), doc(&["a", "fixed"]));
        let copies = dropped_copies(dir.path());
        assert_eq!(copies.len(), 1);
        assert_eq!(
            fs::read_to_string(dir.path().join(&copies[0])).unwrap(),
            original
        );
        assert_eq!(
            serde_json::from_slice::<Doc>(&fs::read(&path).unwrap()).unwrap(),
            doc(&["a", "fixed"])
        );
        assert!(corrupt_siblings(dir.path()).is_empty());
    }

    #[test]
    fn open_keeping_dropped_without_a_loss_makes_no_copy_and_leaves_the_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = r#"{"items":["a"],"extra":1}"#;
        fs::write(&path, raw).unwrap();

        let store = JsonStore::<Doc>::open_keeping_dropped(&path, |_| (doc(&["a"]), false));

        assert_eq!(store.loaded(), &Loaded::Read);
        assert_eq!(current(&store), doc(&["a"]));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn open_keeping_dropped_on_a_missing_file_gives_the_default_and_creates_nothing() {
        let dir = temp_config_dir();

        let store = JsonStore::<Doc>::open_keeping_dropped(dir.path().join("doc.json"), |_| {
            unreachable!("there is nothing to repair")
        });

        assert_eq!(store.loaded(), &Loaded::Missing);
        assert_eq!(current(&store), Doc::default());
        assert!(folder_listing(dir.path()).is_empty());
    }

    #[test]
    fn open_keeping_dropped_with_a_loss_says_read_keeps_the_original_and_saves_the_repair() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let original = r#"{"items":["a"],"bogus":1}"#;
        fs::write(&path, original).unwrap();

        let store = JsonStore::<Doc>::open_keeping_dropped(&path, |_| (doc(&["a", "fixed"]), true));

        assert_eq!(store.loaded(), &Loaded::Read);
        assert_eq!(current(&store), doc(&["a", "fixed"]));
        let copies = dropped_copies(dir.path());
        assert_eq!(copies.len(), 1);
        assert_eq!(
            fs::read_to_string(dir.path().join(&copies[0])).unwrap(),
            original
        );
        assert_eq!(
            serde_json::from_slice::<Doc>(&fs::read(&path).unwrap()).unwrap(),
            doc(&["a", "fixed"])
        );
    }

    #[test]
    fn open_keeping_dropped_on_a_file_that_is_no_json_names_the_moved_copy() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        let store = JsonStore::<Doc>::open_keeping_dropped(&path, |_| {
            unreachable!("there is no JSON to repair")
        });

        let Loaded::MovedAside { to } = store.loaded().clone() else {
            let loaded = store.loaded();
            panic!("expected MovedAside, got {loaded:?}");
        };
        assert_eq!(fs::read_to_string(&to).unwrap(), "{ not json");
        assert_eq!(current(&store), Doc::default());
        assert!(!path.exists());
        assert!(dropped_copies(dir.path()).is_empty());
    }

    #[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
    struct Migrated {
        count: u32,
        #[serde(default, skip_serializing)]
        legacy: Option<String>,
    }

    fn file_json(path: &Path) -> serde_json::Value {
        serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn save_drops_a_legacy_field_that_an_unchanged_update_leaves_in_the_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("migrated.json");
        fs::write(&path, r#"{"count":2,"legacy":"old"}"#).unwrap();
        let store = JsonStore::<Migrated>::open(&path);

        store.update(|_| ()).unwrap();

        assert_eq!(
            file_json(&path),
            serde_json::json!({"count": 2, "legacy": "old"})
        );

        store.save().unwrap();

        assert_eq!(file_json(&path), serde_json::json!({"count": 2}));
        assert_eq!(
            store.read(|m| m.clone()),
            Migrated {
                count: 2,
                legacy: Some("old".into())
            }
        );
    }

    #[test]
    fn save_writes_the_current_value_privately_and_leaves_no_temp_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["a"]);
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        let store = JsonStore::<Doc>::open(&path);
        store.update(push("b")).unwrap();
        fs::remove_file(&path).unwrap();

        store.save().unwrap();

        assert_eq!(
            serde_json::from_slice::<Doc>(&fs::read(&path).unwrap()).unwrap(),
            doc(&["a", "b"])
        );
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn save_on_a_read_only_store_is_refused_and_leaves_the_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let raw = write_doc(&path, &["a"]);
        let store = JsonStore::<Doc>::open_read_only(&path, |d| d);

        let result = store.save();

        assert!(matches!(result, Err(SaveError::ReadOnly(ref p)) if *p == path));
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }

    #[test]
    fn save_on_an_in_memory_store_succeeds() {
        let store = JsonStore::in_memory(doc(&["a"]));

        assert!(store.save().is_ok());
        assert_eq!(current(&store), doc(&["a"]));
    }

    #[test]
    fn save_with_a_blocked_file_is_an_io_error() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        write_doc(&path, &["a"]);
        let store = JsonStore::<Doc>::open(&path);
        block_saving(&path);

        assert!(matches!(store.save(), Err(SaveError::Io(_))));
    }
}
