//! Watches folders for changed files and reports them in batches, once the files have been quiet for a moment.
//! An editor or a sync tool writes a file in several steps; one report covers them all.

use std::collections::BTreeSet;
use std::io;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::thread;
use std::time::{Duration, Instant};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};

use crate::fs::is_temp_file;

/// How long the files stay quiet before a batch is reported.
pub const QUIET: Duration = Duration::from_millis(300);
/// The longest a batch waits for its files to settle: a file that keeps changing never holds it back.
pub const MAX_WAIT: Duration = Duration::from_secs(2);

/// A folder to watch, and whether the folders below it count too.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatchRoot {
    pub folder: PathBuf,
    pub recursive: bool,
}

impl WatchRoot {
    /// The folder and every folder below it.
    pub fn tree(folder: impl Into<PathBuf>) -> Self {
        Self {
            folder: folder.into(),
            recursive: true,
        }
    }

    /// The folder's own files only.
    pub fn folder(folder: impl Into<PathBuf>) -> Self {
        Self {
            folder: folder.into(),
            recursive: false,
        }
    }
}

/// What a [`FolderWatch`] reports.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Changes {
    /// These files changed: sorted, each once, in the form of the root they lie under.
    Paths(Vec<PathBuf>),
    /// FSEvents dropped events (a burst too large, a full queue): anything under the roots may have changed,
    /// so the app reads them again in full.
    Rescan,
}

/// Stops watching when dropped: no batch starts after that, also one that was collecting; the batching
/// thread ends with it.
pub struct FolderWatch {
    stopped: Arc<AtomicBool>,
    _watcher: RecommendedWatcher,
}

impl Drop for FolderWatch {
    fn drop(&mut self) {
        self.stopped.store(true, Ordering::Release);
    }
}

#[derive(Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Seen {
    Path(PathBuf),
    Rescan,
}

impl FolderWatch {
    /// Calls `on_change` on a thread of its own with the files `accept`s that changed under `roots`, after
    /// [`QUIET`] without a change or [`MAX_WAIT`] after the first. A path comes in the form of the root it
    /// lies under (FSEvents reports the folder's real path: `/private/var/…`, a link's target), and the temp
    /// files of [`write_atomic`](crate::fs::write_atomic) never show up. A failed event is logged and
    /// skipped; a panic in `on_change` is logged and the next batch still comes.
    ///
    /// A folder that does not exist fails with `NotFound`, an io failure keeps its kind.
    pub fn start(
        roots: &[WatchRoot],
        accept: impl Fn(&Path) -> bool + Send + 'static,
        mut on_change: impl FnMut(Changes) + Send + 'static,
    ) -> io::Result<Self> {
        let (tx, rx) = mpsc::channel::<Seen>();
        let forms: Vec<(PathBuf, PathBuf)> = roots
            .iter()
            .map(|root| {
                let real = root
                    .folder
                    .canonicalize()
                    .unwrap_or_else(|_| root.folder.clone());
                (real, root.folder.clone())
            })
            .collect();
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| match event {
                Ok(event) if event.need_rescan() => {
                    let _ = tx.send(Seen::Rescan);
                }
                Ok(event) => {
                    for path in event.paths {
                        let path = in_root_form(path, &forms);
                        if !is_temp_file(&path) && accept(&path) {
                            let _ = tx.send(Seen::Path(path));
                        }
                    }
                }
                Err(e) => log::warn!("The file watcher failed: {:?}", e.kind),
            })
            .map_err(io_error)?;
        for root in roots {
            let mode = if root.recursive {
                RecursiveMode::Recursive
            } else {
                RecursiveMode::NonRecursive
            };
            watcher.watch(&root.folder, mode).map_err(io_error)?;
        }
        let stopped = Arc::new(AtomicBool::new(false));
        let watch_stopped = Arc::clone(&stopped);
        thread::Builder::new()
            .name("folder-watch".into())
            .spawn(move || {
                collect(&rx, QUIET, MAX_WAIT, false, |batch| {
                    if watch_stopped.load(Ordering::Acquire) {
                        return;
                    }
                    let changes = if batch.contains(&Seen::Rescan) {
                        Changes::Rescan
                    } else {
                        Changes::Paths(
                            batch
                                .into_iter()
                                .filter_map(|seen| match seen {
                                    Seen::Path(path) => Some(path),
                                    Seen::Rescan => None,
                                })
                                .collect(),
                        )
                    };
                    if catch_unwind(AssertUnwindSafe(|| on_change(changes))).is_err() {
                        log::error!("A folder watch's handler panicked; the watch goes on");
                    }
                });
            })?;
        Ok(Self {
            stopped,
            _watcher: watcher,
        })
    }
}

/// `path` under the root folder as the app gave it, where FSEvents named the folder's real path.
fn in_root_form(path: PathBuf, forms: &[(PathBuf, PathBuf)]) -> PathBuf {
    forms
        .iter()
        .find_map(|(real, given)| {
            path.strip_prefix(real)
                .ok()
                .map(|relative| given.join(relative))
        })
        .unwrap_or(path)
}

fn io_error(e: notify::Error) -> io::Error {
    match e.kind {
        notify::ErrorKind::Io(e) => e,
        notify::ErrorKind::PathNotFound | notify::ErrorKind::WatchNotFound => io::Error::new(
            io::ErrorKind::NotFound,
            "the folder to watch does not exist",
        ),
        kind => io::Error::other(format!("{kind:?}")),
    }
}

/// Calls `on_batch` once per burst of items on `rx`, sorted and each once: when none came for `quiet` after
/// the last, or `max_wait` after the first. Returns when every sender is gone, after reporting what it had
/// collected.
pub fn batches<T: Ord>(
    rx: &Receiver<T>,
    quiet: Duration,
    max_wait: Duration,
    on_batch: impl FnMut(Vec<T>),
) {
    collect(rx, quiet, max_wait, true, on_batch);
}

fn collect<T: Ord>(
    rx: &Receiver<T>,
    quiet: Duration,
    max_wait: Duration,
    report_last: bool,
    mut on_batch: impl FnMut(Vec<T>),
) {
    while let Ok(first) = rx.recv() {
        let mut batch = BTreeSet::from([first]);
        let started = Instant::now();
        while let Some(left) = max_wait.checked_sub(started.elapsed()) {
            match rx.recv_timeout(quiet.min(left)) {
                Ok(item) => {
                    batch.insert(item);
                }
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) if report_last => break,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
        on_batch(batch.into_iter().collect());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::mpsc::Sender;

    const QUIET_TEST: Duration = Duration::from_millis(50);
    const MAX_WAIT_TEST: Duration = Duration::from_millis(200);

    fn collect_batches<T: Ord + Send + 'static>(
        quiet: Duration,
        max_wait: Duration,
        send: impl FnOnce(Sender<T>) + Send + 'static,
    ) -> Vec<Vec<T>> {
        let (tx, rx) = mpsc::channel();
        let sender = thread::spawn(move || send(tx));
        let mut seen = Vec::new();
        batches(&rx, quiet, max_wait, |batch| seen.push(batch));
        sender.join().unwrap();
        seen
    }

    #[test]
    fn items_sent_close_together_come_as_one_sorted_batch_without_duplicates() {
        let seen = collect_batches(QUIET_TEST, MAX_WAIT_TEST, |tx| {
            for item in [3, 1, 2, 1, 3] {
                tx.send(item).unwrap();
            }
            thread::sleep(Duration::from_millis(300));
        });
        assert_eq!(seen, vec![vec![1, 2, 3]]);
    }

    #[test]
    fn items_after_a_quiet_gap_come_as_a_second_batch() {
        let seen = collect_batches(QUIET_TEST, Duration::from_secs(5), |tx| {
            tx.send(2).unwrap();
            tx.send(1).unwrap();
            thread::sleep(Duration::from_millis(400));
            tx.send(3).unwrap();
        });
        assert_eq!(seen, vec![vec![1, 2], vec![3]]);
    }

    #[test]
    fn a_stream_that_never_goes_quiet_is_cut_at_max_wait() {
        let seen = collect_batches(
            Duration::from_millis(150),
            Duration::from_millis(300),
            |tx| {
                for item in 0..30 {
                    tx.send(item).unwrap();
                    thread::sleep(Duration::from_millis(20));
                }
            },
        );
        assert!(seen.len() >= 2, "{seen:?}");
        assert!(seen[0].len() < 30, "{seen:?}");
        let all: Vec<i32> = seen.into_iter().flatten().collect();
        assert_eq!(all, (0..30).collect::<Vec<_>>());
    }

    #[test]
    fn what_was_collected_is_reported_when_every_sender_is_dropped() {
        let seen = collect_batches(Duration::from_secs(30), Duration::from_secs(30), |tx| {
            tx.send("b").unwrap();
            tx.send("a").unwrap();
        });
        assert_eq!(seen, vec![vec!["a", "b"]]);
    }

    #[test]
    fn no_batch_is_reported_when_nothing_was_sent() {
        let seen = collect_batches::<i32>(QUIET_TEST, MAX_WAIT_TEST, |_tx| {});
        assert!(seen.is_empty());
    }

    #[test]
    fn a_tree_root_is_recursive() {
        assert_eq!(
            WatchRoot::tree("notes"),
            WatchRoot {
                folder: PathBuf::from("notes"),
                recursive: true
            }
        );
    }

    #[test]
    fn a_folder_root_is_not_recursive() {
        assert_eq!(
            WatchRoot::folder("notes"),
            WatchRoot {
                folder: PathBuf::from("notes"),
                recursive: false
            }
        );
    }

    fn is_txt(path: &Path) -> bool {
        path.extension().is_some_and(|ext| ext == "txt")
    }

    fn start_watch(roots: &[WatchRoot]) -> (FolderWatch, Receiver<Vec<PathBuf>>) {
        start_watch_accepting(roots, is_txt)
    }

    fn start_watch_accepting(
        roots: &[WatchRoot],
        accept: impl Fn(&Path) -> bool + Send + 'static,
    ) -> (FolderWatch, Receiver<Vec<PathBuf>>) {
        let (tx, rx) = mpsc::channel();
        let watch = FolderWatch::start(roots, accept, move |changes| {
            if let Changes::Paths(paths) = changes {
                let _ = tx.send(paths);
            }
        })
        .unwrap();
        (watch, rx)
    }

    fn canonical(path: &Path) -> PathBuf {
        path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
    }

    fn reported_within_raw(rx: &Receiver<Vec<PathBuf>>, wait: Duration) -> Vec<PathBuf> {
        let deadline = Instant::now() + wait;
        let mut paths = Vec::new();
        while let Some(left) = deadline.checked_duration_since(Instant::now())
            && let Ok(batch) = rx.recv_timeout(left)
        {
            paths.extend(batch);
        }
        paths
    }

    fn reported_within(rx: &Receiver<Vec<PathBuf>>, wait: Duration) -> Vec<PathBuf> {
        let deadline = Instant::now() + wait;
        let mut paths = Vec::new();
        while let Some(left) = deadline.checked_duration_since(Instant::now())
            && let Ok(batch) = rx.recv_timeout(left)
        {
            paths.extend(batch.iter().map(|path| canonical(path)));
        }
        paths
    }

    fn wait_until_reported(rx: &Receiver<Vec<PathBuf>>, target: &Path) -> bool {
        let target = canonical(target);
        let deadline = Instant::now() + Duration::from_secs(10);
        while let Some(left) = deadline.checked_duration_since(Instant::now())
            && let Ok(batch) = rx.recv_timeout(left)
        {
            if batch.iter().any(|path| canonical(path) == target) {
                return true;
            }
        }
        false
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn starting_on_a_missing_folder_fails_as_not_found() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("missing");
        let result = FolderWatch::start(&[WatchRoot::tree(missing)], is_txt, |_| {});
        assert_eq!(
            result.err().map(|e| e.kind()),
            Some(io::ErrorKind::NotFound)
        );
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn a_panic_in_on_change_does_not_end_the_watch() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let (tx, rx) = mpsc::channel();
        let mut calls = 0;
        let _watch = FolderWatch::start(&[WatchRoot::tree(&root)], is_txt, move |changes| {
            calls += 1;
            assert!(calls > 1, "the first batch panics");
            if let Changes::Paths(paths) = changes {
                let _ = tx.send(paths);
            }
        })
        .unwrap();
        fs::write(root.join("first.txt"), "x").unwrap();
        thread::sleep(Duration::from_secs(1));
        let second = root.join("second.txt");
        fs::write(&second, "x").unwrap();
        assert!(wait_until_reported(&rx, &second));
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn paths_come_in_the_form_of_the_root_given_through_a_link() {
        let dir = tempfile::tempdir().unwrap();
        let real = dir.path().join("real");
        fs::create_dir(&real).unwrap();
        let linked = dir.path().join("linked");
        std::os::unix::fs::symlink(&real, &linked).unwrap();
        let (_watch, rx) = start_watch(&[WatchRoot::tree(&linked)]);
        fs::write(real.join("note.txt"), "x").unwrap();
        let reported = reported_within_raw(&rx, Duration::from_secs(3));
        assert_eq!(reported, [linked.join("note.txt")]);
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn the_temp_files_of_an_atomic_write_are_not_reported() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let (_watch, rx) = start_watch_accepting(&[WatchRoot::tree(&root)], |_| true);
        let file = root.join("doc.json");
        crate::fs::write_atomic(&file, b"{}", 0o600).unwrap();
        let reported = reported_within_raw(&rx, Duration::from_secs(3));
        assert!(reported.contains(&file), "{reported:?}");
        assert!(
            reported.iter().all(|path| !crate::fs::is_temp_file(path)),
            "{reported:?}"
        );
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn a_batch_still_collecting_is_not_reported_after_the_drop() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let (watch, rx) = start_watch(&[WatchRoot::tree(&root)]);
        let (first, second) = (root.join("first.txt"), root.join("second.txt"));
        fs::write(&first, "x").unwrap();
        assert!(wait_until_reported(&rx, &first));
        fs::write(&second, "x").unwrap();
        thread::sleep(QUIET / 3);
        drop(watch);
        let later = reported_within(&rx, Duration::from_millis(1500));
        assert!(later.is_empty(), "{later:?}");
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn writing_an_accepted_file_reports_its_path() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let (_watch, rx) = start_watch(&[WatchRoot::tree(&root)]);
        let file = root.join("note.txt");
        fs::write(&file, "hello").unwrap();
        assert!(wait_until_reported(&rx, &file));
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn a_file_the_filter_refuses_is_not_reported() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let (_watch, rx) = start_watch(&[WatchRoot::tree(&root)]);
        let refused = root.join("image.png");
        let accepted = root.join("note.txt");
        fs::write(&refused, "x").unwrap();
        fs::write(&accepted, "x").unwrap();
        assert!(wait_until_reported(&rx, &accepted));
        let later = reported_within(&rx, Duration::from_secs(1));
        assert!(!later.contains(&canonical(&refused)), "{later:?}");
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn a_tree_root_reports_files_in_subfolders() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let sub = root.join("sub");
        fs::create_dir(&sub).unwrap();
        let (_watch, rx) = start_watch(&[WatchRoot::tree(&root)]);
        let file = sub.join("deep.txt");
        fs::write(&file, "x").unwrap();
        assert!(wait_until_reported(&rx, &file));
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn a_folder_root_does_not_report_files_in_subfolders() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let sub = root.join("sub");
        fs::create_dir(&sub).unwrap();
        let (_watch, rx) = start_watch(&[WatchRoot::folder(&root)]);
        let deep = sub.join("deep.txt");
        let top = root.join("top.txt");
        fs::write(&deep, "x").unwrap();
        fs::write(&top, "x").unwrap();
        assert!(wait_until_reported(&rx, &top));
        let later = reported_within(&rx, Duration::from_secs(1));
        assert!(!later.contains(&canonical(&deep)), "{later:?}");
    }

    #[test]
    #[ignore = "slow: uses the real file system events"]
    fn dropping_the_watch_stops_the_reports() {
        let dir = tempfile::tempdir().unwrap();
        let root = canonical(dir.path());
        let (watch, rx) = start_watch(&[WatchRoot::tree(&root)]);
        let first = root.join("first.txt");
        fs::write(&first, "x").unwrap();
        assert!(wait_until_reported(&rx, &first));
        reported_within(&rx, Duration::from_secs(1));
        drop(watch);
        let second = root.join("second.txt");
        fs::write(&second, "x").unwrap();
        let later = reported_within(&rx, Duration::from_millis(1500));
        assert!(later.is_empty(), "{later:?}");
    }
}
