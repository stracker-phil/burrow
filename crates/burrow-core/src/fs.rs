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
/// written through. The folder is synced after the rename, so the new name survives a power cut; a
/// folder that cannot be synced is logged, since the file is in place by then. A link at `path` is
/// replaced by the file, never followed.
pub fn write_atomic(path: &Path, bytes: &[u8], mode: u32) -> std::io::Result<()> {
    replace(path, bytes, mode, None, true)
}

/// [`write_atomic`] with a plain `fsync` in place of macOS's full flush of the drive's cache, and no folder
/// sync: for state that may lose its last change in a power cut, never half a file.
pub(crate) fn write_atomic_relaxed(path: &Path, bytes: &[u8], mode: u32) -> std::io::Result<()> {
    replace(path, bytes, mode, None, false)
}

/// [`write_atomic`] for a file in a folder the user picked: the new file gets the permission bits of the
/// file it replaces, so one the user shared stays shared. A file that is new (or a link, which is
/// replaced, never followed) gets `new_file_mode`, narrowed by the process's umask.
pub fn write_atomic_keeping_mode(
    path: &Path,
    bytes: &[u8],
    new_file_mode: u32,
) -> std::io::Result<()> {
    let replaced = fs::symlink_metadata(path)
        .ok()
        .filter(fs::Metadata::is_file)
        .map(|meta| meta.permissions().mode() & 0o777);
    // The temp file stays private until it has its content and gets the replaced file's mode.
    let mode = replaced.map_or(new_file_mode, |_| 0o600);
    replace(path, bytes, mode, replaced, true)
}

/// Creates `path`, which must not exist yet (a link there is refused, never followed), with `bytes` and
/// exactly `mode` whatever the umask says, synced: a file that must not replace another.
pub fn write_new(path: &Path, bytes: &[u8], mode: u32) -> std::io::Result<()> {
    write_synced(path, bytes, mode, Some(mode), true)
}

/// Whether `path` names a temp file of [`write_atomic`] (`<name>.<32 hex digits>.tmp`): a watcher skips it,
/// and one left by a crash can go.
pub fn is_temp_file(path: &Path) -> bool {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let Some(stem) = name.strip_suffix(".tmp") else {
        return false;
    };
    stem.rsplit_once('.').is_some_and(|(target, id)| {
        !target.is_empty() && id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit())
    })
}

/// `exact_mode` is set on the written file whatever the umask says.
fn replace(
    path: &Path,
    bytes: &[u8],
    mode: u32,
    exact_mode: Option<u32>,
    durable: bool,
) -> std::io::Result<()> {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".{}.tmp", uuid::Uuid::new_v4().simple()));
    let tmp = path.with_file_name(name);
    let written =
        write_synced(&tmp, bytes, mode, exact_mode, durable).and_then(|()| fs::rename(&tmp, path));
    match &written {
        Ok(()) if durable => sync_folder(path),
        Ok(()) => {}
        Err(_) => {
            let _ = fs::remove_file(&tmp);
        }
    }
    written
}

fn write_synced(
    path: &Path,
    bytes: &[u8],
    mode: u32,
    exact_mode: Option<u32>,
    durable: bool,
) -> std::io::Result<()> {
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(mode)
        .open(path)?;
    let written = file.write_all(bytes).and_then(|()| {
        if let Some(mode) = exact_mode {
            file.set_permissions(fs::Permissions::from_mode(mode))?;
        }
        if durable {
            file.sync_all()
        } else {
            plain_fsync(&file)
        }
    });
    // A half-written file would refuse every retry, since the path must not exist.
    if written.is_err() {
        let _ = fs::remove_file(path);
    }
    written
}

/// `File::sync_all` is `F_FULLFSYNC` on macOS, which also flushes the drive's cache (tens of ms); this
/// only hands the data to the drive.
fn plain_fsync(file: &fs::File) -> std::io::Result<()> {
    use std::os::fd::AsRawFd;
    // SAFETY: the descriptor belongs to `file`, which outlives the call.
    if unsafe { libc::fsync(file.as_raw_fd()) } == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

/// Without this a power cut after the rename can bring the old file back.
fn sync_folder(path: &Path) {
    let folder = path
        .parent()
        .filter(|folder| !folder.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    if let Err(e) = fs::File::open(folder).and_then(|folder| folder.sync_all()) {
        log::warn!("Couldn't sync a folder after a write: {:?}", e.kind());
    }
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
    fn keeping_mode_gives_the_new_content_the_replaced_files_mode() {
        for mode in [0o644, 0o640, 0o600] {
            let dir = temp_config_dir();
            let path = dir.path().join("notes.md");
            fs::write(&path, b"old").unwrap();
            chmod(&path, mode);

            write_atomic_keeping_mode(&path, b"new", 0o600).unwrap();

            assert_eq!(fs::read(&path).unwrap(), b"new", "{mode:o}");
            assert_eq!(mode_of(&path), mode, "{mode:o}");
            assert_eq!(names_in(dir.path()), ["notes.md"], "{mode:o}");
        }
    }

    #[test]
    fn keeping_mode_gives_a_new_file_the_new_file_mode() {
        let dir = temp_config_dir();
        let path = dir.path().join("notes.md");

        write_atomic_keeping_mode(&path, b"fresh", 0o600).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"fresh");
        assert_eq!(mode_of(&path), 0o600);
        assert_eq!(names_in(dir.path()), ["notes.md"]);
    }

    #[test]
    fn keeping_mode_replaces_a_link_with_a_regular_file_and_leaves_its_target() {
        let dir = temp_config_dir();
        let target = dir.path().join("target.md");
        let link = dir.path().join("link.md");
        fs::write(&target, b"target").unwrap();
        chmod(&target, 0o644);
        std::os::unix::fs::symlink(&target, &link).unwrap();

        write_atomic_keeping_mode(&link, b"new", 0o600).unwrap();

        assert!(!link.is_symlink());
        assert_eq!(fs::read(&link).unwrap(), b"new");
        assert_eq!(mode_of(&link), 0o600);
        assert_eq!(fs::read(&target).unwrap(), b"target");
        assert_eq!(mode_of(&target), 0o644);
        assert_eq!(names_in(dir.path()), ["link.md", "target.md"]);
    }

    #[test]
    fn a_failed_write_keeping_mode_leaves_no_temp_file() {
        let dir = temp_config_dir();
        let target = dir.path().join("taken");
        fs::create_dir(&target).unwrap();

        assert!(write_atomic_keeping_mode(&target, b"x", 0o600).is_err());

        assert_eq!(names_in(dir.path()), ["taken"]);
    }

    #[test]
    fn write_atomic_succeeds_when_the_folder_cannot_be_opened_for_reading() {
        let dir = temp_config_dir();
        let folder = dir.path().join("drop-box");
        fs::create_dir(&folder).unwrap();
        let path = folder.join("report.pdf");
        chmod(&folder, 0o300);

        let written = write_atomic(&path, b"%PDF demo", 0o600);

        chmod(&folder, 0o700);
        assert!(written.is_ok());
        assert_eq!(fs::read(&path).unwrap(), b"%PDF demo");
        assert_eq!(names_in(&folder), ["report.pdf"]);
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

    #[test]
    fn write_new_creates_a_file_with_the_bytes() {
        let dir = temp_config_dir();
        let path = dir.path().join("entry.md");

        write_new(&path, b"first entry", 0o600).unwrap();

        assert_eq!(fs::read(&path).unwrap(), b"first entry");
        assert_eq!(names_in(dir.path()), ["entry.md"]);
    }

    #[test]
    fn write_new_gives_the_file_exactly_the_mode_whatever_the_umask() {
        for mode in [0o600, 0o640, 0o664] {
            let dir = temp_config_dir();
            let path = dir.path().join("entry.md");

            write_new(&path, b"x", mode).unwrap();

            assert_eq!(mode_of(&path), mode, "{mode:o}");
        }
    }

    #[test]
    fn write_new_refuses_an_existing_file_and_keeps_its_content() {
        let dir = temp_config_dir();
        let path = dir.path().join("entry.md");
        fs::write(&path, b"original").unwrap();

        let err = write_new(&path, b"replacement", 0o600).unwrap_err();

        assert_eq!(err.kind(), std::io::ErrorKind::AlreadyExists);
        assert_eq!(fs::read(&path).unwrap(), b"original");
        assert_eq!(names_in(dir.path()), ["entry.md"]);
    }

    #[test]
    fn write_new_refuses_a_link_and_leaves_its_target_untouched() {
        let dir = temp_config_dir();
        let target = dir.path().join("target.md");
        let link = dir.path().join("link.md");
        fs::write(&target, b"target").unwrap();
        chmod(&target, 0o644);
        std::os::unix::fs::symlink(&target, &link).unwrap();

        let err = write_new(&link, b"new", 0o600).unwrap_err();

        assert_eq!(err.kind(), std::io::ErrorKind::AlreadyExists);
        assert!(link.is_symlink());
        assert_eq!(fs::read(&target).unwrap(), b"target");
        assert_eq!(mode_of(&target), 0o644);
    }

    #[test]
    fn write_new_refuses_a_link_to_a_missing_target_without_creating_it() {
        let dir = temp_config_dir();
        let target = dir.path().join("missing.md");
        let link = dir.path().join("link.md");
        std::os::unix::fs::symlink(&target, &link).unwrap();

        assert!(write_new(&link, b"new", 0o600).is_err());

        assert!(!target.exists());
    }

    #[test]
    fn is_temp_file_knows_the_temp_names_of_an_atomic_write() {
        assert!(is_temp_file(Path::new(
            "/data/notes.json.0123456789abcdef0123456789abcdef.tmp"
        )));
        for other in [
            "/data/notes.json",
            "/data/notes.tmp",
            "/data/notes.json.1234.tmp",
            "/data/.0123456789abcdef0123456789abcdef.tmp",
            "/data/notes.json.0123456789abcdef0123456789abcdeg.tmp",
        ] {
            assert!(!is_temp_file(Path::new(other)), "{other}");
        }
    }
}
