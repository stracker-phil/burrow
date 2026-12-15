//! Watches folders for changed files and reports them in batches, once the files have been quiet for a moment.
//! An editor or a sync tool writes a file in several steps; one report covers them all.

use std::collections::BTreeSet;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::{Duration, Instant};

use notify::{RecommendedWatcher, RecursiveMode, Watcher};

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

/// Stops watching when dropped; the batching thread ends with it.
pub struct FolderWatch {
    _watcher: RecommendedWatcher,
}

impl FolderWatch {
    /// Calls `on_change` on a thread of its own with the paths `accept`s that changed under `roots`, sorted
    /// and each once, after [`QUIET`] without a change or [`MAX_WAIT`] after the first. A failed event is
    /// logged and skipped.
    pub fn start(
        roots: &[WatchRoot],
        accept: impl Fn(&Path) -> bool + Send + 'static,
        on_change: impl FnMut(Vec<PathBuf>) + Send + 'static,
    ) -> io::Result<Self> {
        let (tx, rx) = mpsc::channel::<PathBuf>();
        let mut watcher =
            notify::recommended_watcher(move |event: notify::Result<notify::Event>| match event {
                Ok(event) => {
                    for path in event.paths.into_iter().filter(|path| accept(path)) {
                        let _ = tx.send(path);
                    }
                }
                Err(e) => log::warn!("The file watcher failed: {e}"),
            })
            .map_err(io::Error::other)?;
        for root in roots {
            let mode = if root.recursive {
                RecursiveMode::Recursive
            } else {
                RecursiveMode::NonRecursive
            };
            watcher
                .watch(&root.folder, mode)
                .map_err(io::Error::other)?;
        }
        thread::spawn(move || batches(&rx, QUIET, MAX_WAIT, on_change));
        Ok(Self { _watcher: watcher })
    }
}

/// Calls `on_batch` once per burst of items on `rx`, sorted and each once: when none came for `quiet` after
/// the last, or `max_wait` after the first. Returns when every sender is gone.
pub fn batches<T: Ord>(
    rx: &Receiver<T>,
    quiet: Duration,
    max_wait: Duration,
    mut on_batch: impl FnMut(Vec<T>),
) {
    while let Ok(first) = rx.recv() {
        let mut batch = BTreeSet::from([first]);
        let started = Instant::now();
        while let Some(left) = max_wait.checked_sub(started.elapsed())
            && let Ok(item) = rx.recv_timeout(quiet.min(left))
        {
            batch.insert(item);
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
        let (tx, rx) = mpsc::channel();
        let watch = FolderWatch::start(roots, is_txt, move |paths| {
            let _ = tx.send(paths);
        })
        .unwrap();
        (watch, rx)
    }

    fn canonical(path: &Path) -> PathBuf {
        path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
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
    fn starting_on_a_missing_folder_fails() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("missing");
        let result = FolderWatch::start(&[WatchRoot::tree(missing)], is_txt, |_| {});
        assert!(result.is_err());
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
