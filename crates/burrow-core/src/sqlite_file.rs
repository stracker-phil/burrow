//! A SQLite database file readable by the owner only, whatever driver opens it. SQLite gives the `-wal` and
//! `-shm` files the database file's mode, so a file that is 0600 before the first open keeps all three
//! private from the start.

use std::fs::{self, OpenOptions, Permissions};
use std::io;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

const PRIVATE: u32 = 0o600;

/// The database file and its `-wal` and `-shm` companions, whether they exist or not.
pub fn files(path: &Path) -> [PathBuf; 3] {
    ["", "-wal", "-shm"].map(|suffix| {
        let mut name = path.as_os_str().to_owned();
        name.push(suffix);
        PathBuf::from(name)
    })
}

/// Call before the driver opens `path`: creates a missing database file empty with mode 0600 and narrows
/// it and an existing `-wal` or `-shm` file (from an older version) to 0600. The folder must exist.
pub fn make_private(path: &Path) -> io::Result<()> {
    OpenOptions::new()
        .create(true)
        .truncate(false)
        .write(true)
        .mode(PRIVATE)
        .open(path)?;
    for file in files(path) {
        match fs::set_permissions(&file, Permissions::from_mode(PRIVATE)) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            other => other?,
        }
    }
    Ok(())
}

/// Removes the database file and its companions; files that are already gone are fine.
pub fn remove(path: &Path) -> io::Result<()> {
    for file in files(path) {
        match fs::remove_file(&file) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            other => other?,
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mode_of(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    #[test]
    fn the_companions_sit_beside_the_database_file() {
        let [db, wal, shm] = files(Path::new("/data/notes.sqlite"));

        assert_eq!(db, Path::new("/data/notes.sqlite"));
        assert_eq!(wal, Path::new("/data/notes.sqlite-wal"));
        assert_eq!(shm, Path::new("/data/notes.sqlite-shm"));
    }

    #[test]
    fn a_missing_database_file_is_created_empty_and_private() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.sqlite");

        make_private(&path).unwrap();

        assert_eq!(mode_of(&path), 0o600);
        assert_eq!(fs::read(&path).unwrap(), b"");
    }

    #[test]
    fn an_existing_database_and_its_companions_are_narrowed_and_keep_their_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.sqlite");
        for file in files(&path) {
            fs::write(&file, b"demo").unwrap();
            fs::set_permissions(&file, Permissions::from_mode(0o644)).unwrap();
        }

        make_private(&path).unwrap();

        for file in files(&path) {
            assert_eq!(mode_of(&file), 0o600, "{}", file.display());
            assert_eq!(fs::read(&file).unwrap(), b"demo", "{}", file.display());
        }
    }

    #[test]
    fn missing_companions_are_not_created() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.sqlite");

        make_private(&path).unwrap();

        let [_, wal, shm] = files(&path);
        assert!(!wal.exists());
        assert!(!shm.exists());
    }

    #[test]
    fn a_missing_folder_is_an_error() {
        let dir = tempfile::tempdir().unwrap();

        let made = make_private(&dir.path().join("gone/notes.sqlite"));

        assert_eq!(made.unwrap_err().kind(), io::ErrorKind::NotFound);
    }

    #[test]
    fn removing_takes_every_file_that_exists() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("cache.sqlite");
        let [db, wal, _] = files(&path);
        fs::write(&db, b"demo").unwrap();
        fs::write(&wal, b"demo").unwrap();

        remove(&path).unwrap();
        remove(&path).unwrap();

        assert!(files(&path).iter().all(|file| !file.exists()));
    }
}
