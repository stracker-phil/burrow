//! Keeping a file's temp files and backups in bounds.

use std::fs;
use std::path::{Path, PathBuf};

use super::{JsonFile, file_name};
use crate::fs::is_temp_file;

/// How many `.corrupt` and how many `.dropped` copies of a file are kept; older ones are removed.
const KEPT_BACKUPS: usize = 3;
/// A temp file of a save this old was left by a crash: no save takes that long.
const STALE_TEMP: std::time::Duration = std::time::Duration::from_secs(60);

impl JsonFile {
    /// Removes temp files a crashed save left, empty backups (a crash between claiming a name and moving
    /// the file there) and all but the newest [`KEPT_BACKUPS`] backups per label.
    pub(super) fn sweep(&self) {
        let prefix = format!("{}.", self.name());
        for temp in self.siblings().filter(|path| {
            is_temp_file(path)
                && file_name(path).starts_with(&prefix)
                && fs::metadata(path)
                    .and_then(|meta| meta.modified())
                    .is_ok_and(|at| at.elapsed().is_ok_and(|age| age > STALE_TEMP))
        }) {
            let _ = fs::remove_file(temp);
        }
        for label in ["corrupt", "dropped"] {
            let (empty, mut kept): (Vec<_>, Vec<_>) = self
                .backups(label)
                .into_iter()
                .partition(|path| fs::metadata(path).is_ok_and(|meta| meta.len() == 0));
            let old = kept.len().saturating_sub(KEPT_BACKUPS);
            for path in empty.into_iter().chain(kept.drain(..old)) {
                let _ = fs::remove_file(path);
            }
        }
    }

    /// The file's `<name>.<stamp>[-n].<label>` backups, oldest first.
    pub(super) fn backups(&self, label: &str) -> Vec<PathBuf> {
        let prefix = format!("{}.", self.name());
        let suffix = format!(".{label}");
        let mut found: Vec<((String, u32), PathBuf)> = self
            .siblings()
            .filter_map(|path| {
                let name = file_name(&path);
                let middle = name.strip_prefix(&prefix)?.strip_suffix(&suffix)?;
                let (stamp, n) = match middle.split_once('-') {
                    Some((stamp, n)) => (stamp, n.parse().ok()?),
                    None => (middle, 0),
                };
                Some(((stamp.to_string(), n), path))
            })
            .collect();
        found.sort();
        found.into_iter().map(|(_, path)| path).collect()
    }

    fn siblings(&self) -> impl Iterator<Item = PathBuf> {
        let folder = self
            .path
            .parent()
            .filter(|folder| !folder.as_os_str().is_empty())
            .unwrap_or(Path::new("."));
        fs::read_dir(folder)
            .into_iter()
            .flatten()
            .filter_map(|entry| entry.ok().map(|entry| entry.path()))
    }
}
