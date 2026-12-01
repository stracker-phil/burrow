//! The log folder, made private before anything writes a log file into it.

use std::fs;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::Path;

use crate::fs::create_private_dir;

/// Makes `dir` a private log folder: the folder 0700, every `.log` file in it 0600, and
/// `<name>.log` for each of `file_names` created 0600 where it is missing, so a logger that opens the
/// file later never creates it readable by others.
pub fn prepare(dir: &Path, file_names: &[&str]) -> std::io::Result<()> {
    create_private_dir(dir)?;
    for name in file_names {
        // `O_NOFOLLOW`: a link planted under the log's name is refused, never written through.
        fs::OpenOptions::new()
            .append(true)
            .create(true)
            .mode(0o600)
            .custom_flags(libc::O_NOFOLLOW)
            .open(dir.join(format!("{name}.log")))?;
    }
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        let metadata = fs::symlink_metadata(&path)?;
        let is_log = metadata.is_file() && path.extension().is_some_and(|ext| ext == "log");
        if is_log && metadata.permissions().mode() & 0o077 != 0 {
            fs::set_permissions(&path, fs::Permissions::from_mode(0o600))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_config_dir;

    fn mode_of(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    fn chmod(path: &Path, mode: u32) {
        fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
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
    fn a_missing_nested_folder_is_created_private_with_an_empty_private_log() {
        let root = temp_config_dir();
        let dir = root.path().join("logs/demo");

        prepare(&dir, &["App"]).unwrap();

        assert_eq!(mode_of(&dir), 0o700);
        let log = dir.join("App.log");
        assert_eq!(fs::read(&log).unwrap(), b"");
        assert_eq!(mode_of(&log), 0o600);
    }

    #[test]
    fn an_existing_open_folder_becomes_private() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");
        fs::create_dir(&dir).unwrap();
        chmod(&dir, 0o755);

        prepare(&dir, &[]).unwrap();

        assert_eq!(mode_of(&dir), 0o700);
    }

    #[test]
    fn an_existing_log_becomes_private_and_keeps_its_content() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");
        fs::create_dir(&dir).unwrap();
        let log = dir.join("App.log");
        fs::write(&log, "line one\n").unwrap();
        chmod(&log, 0o644);

        prepare(&dir, &["App"]).unwrap();

        assert_eq!(mode_of(&log), 0o600);
        assert_eq!(fs::read_to_string(&log).unwrap(), "line one\n");
    }

    #[test]
    fn a_rotated_log_outside_the_names_becomes_private_and_other_files_keep_their_mode() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");
        fs::create_dir(&dir).unwrap();
        let rotated = dir.join("App_2026-01-01.log");
        let notes = dir.join("notes.txt");
        for path in [&rotated, &notes] {
            fs::write(path, "x").unwrap();
            chmod(path, 0o644);
        }

        prepare(&dir, &["App"]).unwrap();

        assert_eq!(mode_of(&rotated), 0o600);
        assert_eq!(mode_of(&notes), 0o644);
    }

    #[test]
    fn without_file_names_the_folder_is_private_and_no_file_is_created() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");

        prepare(&dir, &[]).unwrap();

        assert_eq!(mode_of(&dir), 0o700);
        assert!(names_in(&dir).is_empty());
    }

    #[test]
    fn every_name_gets_its_own_private_log() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");

        prepare(&dir, &["App", "Helper"]).unwrap();

        assert_eq!(names_in(&dir), ["App.log", "Helper.log"]);
        for name in ["App.log", "Helper.log"] {
            assert_eq!(mode_of(&dir.join(name)), 0o600, "{name}");
        }
    }

    #[test]
    fn a_link_under_the_log_name_is_refused_and_its_target_left_alone() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");
        fs::create_dir(&dir).unwrap();
        let victim = root.path().join("victim.txt");
        fs::write(&victim, "keep me").unwrap();
        chmod(&victim, 0o644);
        std::os::unix::fs::symlink(&victim, dir.join("App.log")).unwrap();

        let result = prepare(&dir, &["App"]);

        assert!(result.is_err());
        assert_eq!(fs::read_to_string(&victim).unwrap(), "keep me");
        assert_eq!(mode_of(&victim), 0o644);
    }

    #[test]
    fn a_regular_file_in_place_of_the_folder_is_an_error() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");
        fs::write(&dir, "not a folder").unwrap();

        assert!(prepare(&dir, &["App"]).is_err());
    }

    #[test]
    fn preparing_twice_gives_the_same_result() {
        let root = temp_config_dir();
        let dir = root.path().join("logs");

        prepare(&dir, &["App"]).unwrap();
        let log = dir.join("App.log");
        fs::write(&log, "kept").unwrap();
        prepare(&dir, &["App"]).unwrap();

        assert_eq!(names_in(&dir), ["App.log"]);
        assert_eq!(mode_of(&dir), 0o700);
        assert_eq!(mode_of(&log), 0o600);
        assert_eq!(fs::read_to_string(&log).unwrap(), "kept");
    }
}
