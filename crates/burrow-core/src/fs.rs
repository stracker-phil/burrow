//! Private folders and atomic file writes for an app's own data.

use std::fs;
use std::io::Write;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::path::Path;

/// Creates `dir` (and its parents) readable only by the user, and tightens an existing one.
pub fn create_private_dir(dir: &Path) -> std::io::Result<()> {
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(dir)?;
    if fs::metadata(dir)?.permissions().mode() & 0o077 != 0 {
        fs::set_permissions(dir, fs::Permissions::from_mode(0o700))?;
    }
    Ok(())
}

/// Writes a temp file beside `path` and renames it over `path`, so readers never see half a file. The
/// temp file has a random name and must be new, so a link planted under a guessable name is never
/// written through.
pub fn write_atomic(path: &Path, bytes: &[u8], mode: u32) -> std::io::Result<()> {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".{}.tmp", uuid::Uuid::new_v4().simple()));
    let tmp = path.with_file_name(name);
    let written = write_synced(&tmp, bytes, mode).and_then(|()| fs::rename(&tmp, path));
    if written.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    written
}

fn write_synced(path: &Path, bytes: &[u8], mode: u32) -> std::io::Result<()> {
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(mode)
        .open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_config_dir;

    fn chmod(path: &Path, mode: u32) {
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
    }

    fn mode_of(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    fn names_in(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn create_private_dir_makes_nested_dirs_private() {
        let dir = temp_config_dir();
        let nested = dir.path().join("a/b");

        create_private_dir(&nested).unwrap();

        assert_eq!(mode_of(&nested), 0o700);
        assert_eq!(mode_of(&dir.path().join("a")), 0o700);
    }

    #[test]
    fn create_private_dir_tightens_an_existing_open_dir() {
        let dir = temp_config_dir();
        let open = dir.path().join("open");
        fs::create_dir(&open).unwrap();
        chmod(&open, 0o755);

        create_private_dir(&open).unwrap();

        assert_eq!(mode_of(&open), 0o700);
    }

    #[test]
    fn write_atomic_applies_the_mode_and_replaces_the_content() {
        let dir = temp_config_dir();
        let path = dir.path().join("icon.png");

        write_atomic(&path, b"one", 0o640).unwrap();
        write_atomic(&path, b"two", 0o640).unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "two");
        assert_eq!(mode_of(&path), 0o640);
        assert_eq!(names_in(dir.path()), ["icon.png"]);
    }

    #[test]
    fn write_atomic_replaces_a_longer_file_entirely() {
        let dir = temp_config_dir();
        let path = dir.path().join("note.bin");
        fs::write(&path, b"a much longer first version").unwrap();

        write_atomic(&path, b"short", 0o600).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"short");
    }

    #[test]
    fn a_failed_atomic_write_leaves_no_temp_file() {
        let dir = temp_config_dir();
        let target = dir.path().join("taken");
        fs::create_dir(&target).unwrap();

        assert!(write_atomic(&target, b"x", 0o600).is_err());

        assert_eq!(names_in(dir.path()), ["taken"]);
    }

    #[test]
    fn write_atomic_leaves_the_folder_permissions_alone() {
        let dir = temp_config_dir();
        let open = dir.path().join("export");
        fs::create_dir(&open).unwrap();
        chmod(&open, 0o755);

        write_atomic(&open.join("report.pdf"), b"%PDF demo", 0o600).unwrap();

        assert_eq!(mode_of(&open), 0o755);
    }

    #[test]
    fn write_atomic_never_writes_through_a_link_at_the_old_temp_name() {
        let dir = temp_config_dir();
        let path = dir.path().join("report.pdf");
        let victim = dir.path().join("victim.txt");
        fs::write(&victim, "keep me").unwrap();
        let planted = dir.path().join("report.pdf.tmp");
        std::os::unix::fs::symlink(&victim, &planted).unwrap();

        write_atomic(&path, b"new", 0o600).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(fs::read_to_string(&victim).unwrap(), "keep me");
        assert!(planted.is_symlink());
    }

    #[test]
    fn write_atomic_never_touches_a_neighbour_named_like_the_old_temp_name() {
        let dir = temp_config_dir();
        let path = dir.path().join("report.pdf");
        let neighbour = dir.path().join("report.pdf.tmp");
        fs::write(&neighbour, b"someone else's file").unwrap();

        write_atomic(&path, b"new", 0o600).unwrap();

        assert_eq!(fs::read(&neighbour).unwrap(), b"someone else's file");
    }
}
