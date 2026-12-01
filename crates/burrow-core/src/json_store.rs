//! A JSON file with its value kept in memory, saved before each change takes effect.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, RwLock};

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::json_file::{JsonFile, SaveError};
use crate::lock::{MutexExt, RwLockExt};

/// A [`JsonFile`] with its value in memory. A change is saved before it is committed to memory, so
/// a failed save never leaves a change that vanishes on restart. Clones share the value.
pub struct JsonStore<T> {
    inner: Arc<Inner<T>>,
}

struct Inner<T> {
    file: JsonFile,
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
        Self::load(JsonFile::new(path), repair)
    }

    /// For a second process (a CLI, an MCP server, a helper) next to the running app: the file is
    /// never moved aside or written, `repair` only shapes the value in memory, and an update that
    /// would save fails with [`SaveError::ReadOnly`].
    pub fn open_read_only(path: impl Into<PathBuf>, repair: impl FnOnce(T) -> T) -> Self {
        Self::load(JsonFile::read_only(path), repair)
    }

    fn load(file: JsonFile, repair: impl FnOnce(T) -> T) -> Self {
        let value = repair(file.load());
        Self {
            inner: Arc::new(Inner {
                file,
                value: RwLock::new(value),
                gate: Mutex::new(()),
            }),
        }
    }

    /// Gives `f` the current value; clone out of it what has to outlive the call.
    pub fn read<R>(&self, f: impl FnOnce(&T) -> R) -> R {
        f(&self.inner.value.read_unpoisoned())
    }

    /// The one way to change the value: `f` changes a copy, the copy is saved and then swapped in,
    /// so an error or a panic leaves the old value. Blocks on the disk; for startup code and sync
    /// commands that run off the async workers.
    pub fn update<R>(&self, f: impl FnOnce(&mut T) -> R) -> Result<R, SaveError> {
        self.inner.update(f)
    }

    /// [`update`](Self::update) on tokio's blocking pool, so an async command never waits on the
    /// disk. A panic in `f` comes back as [`SaveError::Io`].
    pub async fn update_async<R: Send + 'static>(
        &self,
        f: impl FnOnce(&mut T) -> R + Send + 'static,
    ) -> Result<R, SaveError> {
        let inner = Arc::clone(&self.inner);
        tokio::task::spawn_blocking(move || inner.update(f))
            .await
            .map_err(|e| {
                SaveError::Io(std::io::Error::other(format!(
                    "saving {} failed: {e}",
                    self.inner.file.path().display()
                )))
            })?
    }
}

impl<T: Serialize + Clone> Inner<T> {
    /// A panic inside `f` happens before the swap, so the value behind a poisoned lock is intact.
    /// An unchanged value isn't saved: the save syncs to the disk, and some callers run on the
    /// main thread.
    fn update<R>(&self, f: impl FnOnce(&mut T) -> R) -> Result<R, SaveError> {
        let _gate = self.gate.lock_unpoisoned();
        let mut next = self.value.read_unpoisoned().clone();
        let before = serde_json::to_vec(&next).ok();
        let result = f(&mut next);
        if before.is_none() || serde_json::to_vec(&next).ok() != before {
            self.file.save(&next)?;
        }
        *self.value.write_unpoisoned() = next;
        Ok(result)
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
}
