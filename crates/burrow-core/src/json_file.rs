//! A private JSON document on disk that repairs on load and saves atomically.

use std::fs;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::fs::{create_private_dir, write_atomic};

/// Why a [`JsonFile`] was not saved. An app turns it into its own error (and its own words).
#[derive(Debug)]
pub enum SaveError {
    /// The file on disk could not be read or moved aside on load, or a repair's copy could not be kept,
    /// so it is not overwritten.
    Unreadable(PathBuf),
    /// The file was opened with [`JsonFile::read_only`]: it belongs to another process.
    ReadOnly(PathBuf),
    Io(std::io::Error),
}

impl std::fmt::Display for SaveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unreadable(path) => write!(
                f,
                "{} could not be read or moved aside, so it is not overwritten",
                path.display()
            ),
            Self::ReadOnly(path) => write!(f, "{} is open read-only", path.display()),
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
            Ok(raw) => match serde_json::from_slice(&raw) {
                Ok(value) => return (Some(value), Loaded::Read),
                Err(e) => format!(
                    "invalid JSON ({:?} at line {}, column {})",
                    e.classify(),
                    e.line(),
                    e.column()
                ),
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (None, Loaded::Missing),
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
        (None, outcome)
    }

    /// Copies the file aside as `<name>.<UTC stamp>.dropped` (0600, never over an existing file or
    /// through a link) before a repair that dropped part of it is saved over it. `false` when no copy
    /// was made; the file is then never saved over, so what the repair dropped is not lost unseen. A
    /// read-only file is not copied.
    pub fn keep_copy(&self) -> bool {
        if self.read_only {
            return false;
        }
        match self.copy_aside("dropped") {
            Ok(backup) => {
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
    /// either the old or the new file, never half of one.
    pub fn save<T: Serialize>(&self, value: &T) -> Result<(), SaveError> {
        if self.read_only {
            return Err(SaveError::ReadOnly(self.path.clone()));
        }
        if self.poisoned.load(Ordering::Relaxed) {
            return Err(SaveError::Unreadable(self.path.clone()));
        }
        if let Some(dir) = self.path.parent() {
            create_private_dir(dir)?;
        }
        let json = serde_json::to_vec_pretty(value).map_err(std::io::Error::other)?;
        write_atomic(&self.path, &json, 0o600)?;
        Ok(())
    }
}

pub(crate) fn file_name(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_config_dir;
    use serde::Deserialize;
    use std::os::unix::fs::PermissionsExt;

    #[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
    struct Doc {
        items: Vec<String>,
    }

    fn doc(item: &str) -> Doc {
        Doc {
            items: vec![item.into()],
        }
    }

    fn backups(dir: &Path) -> Vec<PathBuf> {
        let mut found: Vec<PathBuf> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| {
                let name = p.file_name().unwrap().to_string_lossy();
                name.starts_with("doc.json.") && name.ends_with(".corrupt")
            })
            .collect();
        found.sort();
        found
    }

    fn folder_listing(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    fn chmod(path: &Path, mode: u32) {
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
    }

    fn mode_of(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    #[test]
    fn path_is_the_one_given_to_new() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        assert_eq!(JsonFile::new(&path).path(), path);
    }

    #[test]
    fn missing_file_loads_default() {
        let dir = temp_config_dir();
        let file = JsonFile::new(dir.path().join("doc.json"));
        assert_eq!(file.load::<Doc>(), Doc::default());
        assert!(backups(dir.path()).is_empty());
    }

    #[test]
    fn saved_value_loads_back_and_creates_parent_dirs() {
        let dir = temp_config_dir();
        let file = JsonFile::new(dir.path().join("nested/doc.json"));
        file.save(&doc("a")).unwrap();
        assert_eq!(file.load::<Doc>(), doc("a"));
    }

    #[test]
    fn corrupt_file_loads_default_and_is_kept_as_backup() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        assert_eq!(JsonFile::new(&path).load::<Doc>(), Doc::default());

        let found = backups(dir.path());
        assert_eq!(found.len(), 1);
        assert_eq!(fs::read_to_string(&found[0]).unwrap(), "{ not json");
        assert!(!path.exists());
    }

    #[test]
    fn backup_name_carries_a_utc_timestamp() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();
        JsonFile::new(&path).load::<Doc>();

        let name = backups(dir.path())[0]
            .file_name()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        let stamp = name
            .strip_prefix("doc.json.")
            .and_then(|s| s.strip_suffix(".corrupt"))
            .unwrap();
        assert!(
            chrono::NaiveDateTime::parse_from_str(stamp, "%Y%m%dT%H%M%S").is_ok(),
            "{name}"
        );
    }

    #[test]
    fn non_utf8_file_loads_default_and_keeps_the_original_bytes() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, [0xff, 0xfe]).unwrap();

        assert_eq!(JsonFile::new(&path).load::<Doc>(), Doc::default());

        assert!(!path.exists());
        let found = backups(dir.path());
        assert_eq!(found.len(), 1);
        assert_eq!(fs::read(&found[0]).unwrap(), vec![0xff, 0xfe]);
    }

    #[test]
    fn unreadable_file_is_moved_aside_and_the_next_save_writes_fresh() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":["old"]}"#).unwrap();
        chmod(&path, 0o000);
        let file = JsonFile::new(&path);

        assert_eq!(file.load::<Doc>(), Doc::default());
        file.save(&doc("new")).unwrap();

        assert_eq!(file.load::<Doc>(), doc("new"));
        let found = backups(dir.path());
        assert_eq!(found.len(), 1);
        chmod(&found[0], 0o600);
        assert_eq!(
            fs::read_to_string(&found[0]).unwrap(),
            r#"{"items":["old"]}"#
        );
    }

    #[test]
    fn file_that_cannot_be_moved_aside_is_never_overwritten() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":["old"]}"#).unwrap();
        chmod(&path, 0o000);
        chmod(dir.path(), 0o500);
        let file = JsonFile::new(&path);

        let loaded = file.load::<Doc>();
        let saved = file.save(&doc("new"));

        chmod(dir.path(), 0o700);
        chmod(&path, 0o600);
        assert_eq!(loaded, Doc::default());
        assert!(matches!(saved, Err(SaveError::Unreadable(ref p)) if *p == path));
        assert_eq!(fs::read_to_string(&path).unwrap(), r#"{"items":["old"]}"#);
    }

    #[test]
    fn second_corruption_keeps_the_first_backup() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let file = JsonFile::new(&path);

        fs::write(&path, "first").unwrap();
        file.load::<Doc>();
        fs::write(&path, "second").unwrap();
        file.load::<Doc>();

        let mut contents: Vec<String> = backups(dir.path())
            .iter()
            .map(|p| fs::read_to_string(p).unwrap())
            .collect();
        contents.sort();
        assert_eq!(contents, vec!["first", "second"]);
    }

    #[test]
    fn quick_successive_quarantines_get_distinct_backups_each_with_its_own_content() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let file = JsonFile::new(&path);
        let mut moved = Vec::new();

        for content in ["first", "second", "third"] {
            fs::write(&path, content).unwrap();
            let (value, loaded) = file.load_reported::<Doc>();
            assert_eq!(value, None, "{content}");
            let Loaded::MovedAside { to } = loaded else {
                panic!("expected MovedAside for {content}, got {loaded:?}");
            };
            moved.push((content, to));
        }

        let mut names: Vec<&PathBuf> = moved.iter().map(|(_, to)| to).collect();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), 3);
        for (content, to) in &moved {
            assert_eq!(fs::read_to_string(to).unwrap(), *content);
        }
        assert_eq!(backups(dir.path()).len(), 3);
        assert!(!path.exists());
    }

    #[test]
    fn save_leaves_no_temp_file_behind() {
        let dir = temp_config_dir();
        let file = JsonFile::new(dir.path().join("doc.json"));
        file.save(&Doc::default()).unwrap();
        file.save(&doc("a")).unwrap();

        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn a_link_planted_at_the_old_predictable_temp_name_is_not_written_through() {
        let dir = temp_config_dir();
        let victim = dir.path().join("victim.txt");
        fs::write(&victim, "keep me").unwrap();
        std::os::unix::fs::symlink(&victim, dir.path().join("doc.json.tmp")).unwrap();
        let file = JsonFile::new(dir.path().join("doc.json"));

        file.save(&doc("a")).unwrap();

        assert_eq!(fs::read_to_string(&victim).unwrap(), "keep me");
        assert!(!dir.path().join("doc.json").is_symlink());
        assert_eq!(file.load::<Doc>(), doc("a"));
    }

    #[test]
    fn a_failed_save_leaves_no_temp_file_behind_and_reports_an_io_error() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::create_dir(&path).unwrap();
        fs::write(path.join("inside"), "x").unwrap();

        let saved = JsonFile::new(&path).save(&doc("a"));

        assert!(matches!(saved, Err(SaveError::Io(_))));
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn saved_file_is_private_and_so_is_the_directory_it_creates() {
        let dir = temp_config_dir();
        let path = dir.path().join("nested/doc.json");
        JsonFile::new(&path).save(&Doc::default()).unwrap();

        assert_eq!(mode_of(&path), 0o600);
        assert_eq!(mode_of(path.parent().unwrap()), 0o700);
    }

    #[test]
    fn saving_tightens_an_existing_open_folder() {
        let dir = temp_config_dir();
        let open = dir.path().join("open");
        fs::create_dir(&open).unwrap();
        chmod(&open, 0o755);

        JsonFile::new(open.join("doc.json"))
            .save(&Doc::default())
            .unwrap();

        assert_eq!(mode_of(&open), 0o700);
    }

    #[test]
    fn save_error_messages_name_the_cause() {
        let unreadable = SaveError::Unreadable(PathBuf::from("data/doc.json"));
        assert_eq!(
            unreadable.to_string(),
            "data/doc.json could not be read or moved aside, so it is not overwritten"
        );
        let io = SaveError::from(std::io::Error::other("disk full"));
        assert_eq!(io.to_string(), "disk full");
    }

    #[test]
    fn save_error_kinds_name_the_variant_or_the_io_kind() {
        let permission_denied =
            SaveError::Io(std::io::Error::from(std::io::ErrorKind::PermissionDenied));
        for (error, expected) in [
            (
                SaveError::Unreadable(PathBuf::from("doc.json")),
                "unreadable",
            ),
            (SaveError::ReadOnly(PathBuf::from("doc.json")), "read-only"),
            (permission_denied, "PermissionDenied"),
        ] {
            assert_eq!(error.kind(), expected, "{error}");
        }
    }

    #[test]
    fn saving_a_read_only_file_fails_with_the_read_only_kind() {
        let dir = temp_config_dir();

        let saved = JsonFile::read_only(dir.path().join("doc.json")).save(&doc("a"));

        assert_eq!(saved.unwrap_err().kind(), "read-only");
    }

    #[test]
    fn read_only_error_message_names_the_path() {
        let read_only = SaveError::ReadOnly(PathBuf::from("data/doc.json"));
        assert_eq!(read_only.to_string(), "data/doc.json is open read-only");
    }

    #[test]
    fn a_read_only_file_refuses_to_save_and_creates_nothing() {
        let dir = temp_config_dir();
        let path = dir.path().join("nested/doc.json");

        let saved = JsonFile::read_only(&path).save(&doc("a"));

        assert!(matches!(saved, Err(SaveError::ReadOnly(ref p)) if *p == path));
        assert!(!path.exists());
        assert!(!dir.path().join("nested").exists());
    }

    #[test]
    fn a_read_only_file_that_cannot_be_parsed_stays_where_it_is() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        assert_eq!(JsonFile::read_only(&path).load::<Doc>(), Doc::default());

        assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
        assert!(backups(dir.path()).is_empty());
    }

    #[test]
    fn a_read_only_file_loads_a_valid_document() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":["a"]}"#).unwrap();

        assert_eq!(JsonFile::read_only(&path).load::<Doc>(), doc("a"));
    }

    fn dropped_copies(dir: &Path) -> Vec<PathBuf> {
        let mut found: Vec<PathBuf> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| {
                let name = p.file_name().unwrap().to_string_lossy();
                name.starts_with("doc.json.") && name.ends_with(".dropped")
            })
            .collect();
        found.sort();
        found
    }

    #[test]
    fn load_existing_tells_a_missing_file_from_a_valid_one() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let file = JsonFile::new(&path);

        assert_eq!(file.load_existing::<Doc>(), None);
        assert!(folder_listing(dir.path()).is_empty());

        fs::write(&path, r#"{"items":["a"]}"#).unwrap();

        assert_eq!(file.load_existing::<Doc>(), Some(doc("a")));
    }

    #[test]
    fn load_existing_on_a_broken_file_gives_none_and_moves_it_aside() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        assert_eq!(JsonFile::new(&path).load_existing::<Doc>(), None);

        let found = backups(dir.path());
        assert_eq!(found.len(), 1);
        assert_eq!(fs::read_to_string(&found[0]).unwrap(), "{ not json");
        assert!(!path.exists());
    }

    #[test]
    fn load_existing_on_a_broken_read_only_file_gives_none_and_leaves_it() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        assert_eq!(JsonFile::read_only(&path).load_existing::<Doc>(), None);

        assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn load_reported_says_read_for_a_good_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":["a"]}"#).unwrap();

        assert_eq!(
            JsonFile::new(&path).load_reported::<Doc>(),
            (Some(doc("a")), Loaded::Read)
        );
    }

    #[test]
    fn load_reported_says_missing_when_there_is_no_file() {
        let dir = temp_config_dir();

        assert_eq!(
            JsonFile::new(dir.path().join("doc.json")).load_reported::<Doc>(),
            (None, Loaded::Missing)
        );
        assert!(folder_listing(dir.path()).is_empty());
    }

    #[test]
    fn load_reported_names_where_a_broken_file_was_moved() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        let (value, loaded) = JsonFile::new(&path).load_reported::<Doc>();

        assert_eq!(value, None);
        let Loaded::MovedAside { to } = loaded else {
            panic!("expected MovedAside, got {loaded:?}");
        };
        assert_eq!(backups(dir.path()), std::slice::from_ref(&to));
        assert_eq!(fs::read_to_string(&to).unwrap(), "{ not json");
        assert!(!path.exists());
    }

    #[test]
    fn load_reported_says_broken_for_a_read_only_file_and_leaves_it() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{ not json").unwrap();

        assert_eq!(
            JsonFile::read_only(&path).load_reported::<Doc>(),
            (None, Loaded::Broken)
        );

        assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn load_reported_says_broken_for_a_file_that_cannot_be_moved_aside() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":["old"]}"#).unwrap();
        chmod(&path, 0o000);
        chmod(dir.path(), 0o500);

        let reported = JsonFile::new(&path).load_reported::<Doc>();

        chmod(dir.path(), 0o700);
        chmod(&path, 0o600);
        assert_eq!(reported, (None, Loaded::Broken));
        assert_eq!(fs::read_to_string(&path).unwrap(), r#"{"items":["old"]}"#);
    }

    #[test]
    fn keep_copy_makes_a_private_dropped_copy_with_the_same_bytes() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, r#"{"items":["a"],"extra":1}"#).unwrap();
        chmod(&path, 0o644);

        assert!(JsonFile::new(&path).keep_copy());

        let copies = dropped_copies(dir.path());
        assert_eq!(copies.len(), 1);
        assert_eq!(
            fs::read(&copies[0]).unwrap(),
            br#"{"items":["a"],"extra":1}"#
        );
        assert_eq!(mode_of(&copies[0]), 0o600);
        assert_eq!(fs::read(&path).unwrap(), br#"{"items":["a"],"extra":1}"#);
    }

    #[test]
    fn keep_copy_name_carries_a_utc_timestamp() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{}").unwrap();
        JsonFile::new(&path).keep_copy();

        let name = dropped_copies(dir.path())[0]
            .file_name()
            .unwrap()
            .to_string_lossy()
            .into_owned();
        let stamp = name
            .strip_prefix("doc.json.")
            .and_then(|s| s.strip_suffix(".dropped"))
            .unwrap();
        assert!(
            chrono::NaiveDateTime::parse_from_str(stamp, "%Y%m%dT%H%M%S").is_ok(),
            "{name}"
        );
    }

    #[test]
    fn a_second_keep_copy_makes_a_second_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "first").unwrap();
        let file = JsonFile::new(&path);

        assert!(file.keep_copy());
        fs::write(&path, "second").unwrap();
        assert!(file.keep_copy());

        let mut contents: Vec<String> = dropped_copies(dir.path())
            .iter()
            .map(|p| fs::read_to_string(p).unwrap())
            .collect();
        contents.sort();
        assert_eq!(contents, vec!["first", "second"]);
    }

    #[test]
    fn keep_copy_on_a_read_only_file_makes_nothing() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        fs::write(&path, "{}").unwrap();

        assert!(!JsonFile::read_only(&path).keep_copy());

        assert_eq!(folder_listing(dir.path()), ["doc.json"]);
    }

    #[test]
    fn a_failed_keep_copy_returns_false_and_the_file_is_never_saved_over() {
        let dir = temp_config_dir();
        let path = dir.path().join("doc.json");
        let file = JsonFile::new(&path);

        assert!(!file.keep_copy());
        let saved = file.save(&doc("a"));

        assert!(matches!(saved, Err(SaveError::Unreadable(ref p)) if *p == path));
        assert!(folder_listing(dir.path()).is_empty());
    }
}
