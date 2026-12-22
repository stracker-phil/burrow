//! A log file that stays private through its rotations: `<name>.log` is created 0600, and when it grows
//! past its cap it moves to `<name>.1.log` (the older ones one number up, the oldest dropped) and a new
//! 0600 file takes its place. A writer that creates the new file with the process umask would leave it
//! readable until the next launch.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::path::{Path, PathBuf};

/// The log file a logger writes whole records to; it rotates on `flush`, between records.
#[derive(Debug)]
pub struct RotatingLog {
    dir: PathBuf,
    name: String,
    max_bytes: u64,
    keep: usize,
    file: File,
    size: u64,
}

impl RotatingLog {
    /// Opens `<dir>/<name>.log` for appending, made 0600; it rotates once it reaches `max_bytes`, keeping
    /// `keep` older files. The folder must exist (`log_dir::prepare` makes it private).
    pub fn open(dir: &Path, name: &str, max_bytes: u64, keep: usize) -> io::Result<Self> {
        let path = dir.join(format!("{name}.log"));
        let file = open_private(&path)?;
        let size = file.metadata()?.len();
        Ok(Self {
            dir: dir.to_path_buf(),
            name: name.to_string(),
            max_bytes,
            keep,
            file,
            size,
        })
    }

    fn numbered(&self, n: usize) -> PathBuf {
        if n == 0 {
            self.dir.join(format!("{}.log", self.name))
        } else {
            self.dir.join(format!("{}.{n}.log", self.name))
        }
    }

    /// A log the owner deleted counts as rotated away. Once the files are shifted the count starts over even
    /// when the new file cannot be opened, so a retry on the next flush does not shift them again.
    fn rotate(&mut self) -> io::Result<()> {
        if self.keep == 0 {
            match fs::remove_file(self.numbered(0)) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        } else {
            for n in (0..self.keep).rev() {
                let from = self.numbered(n);
                if from.exists() {
                    fs::rename(&from, self.numbered(n + 1))?;
                }
            }
        }
        self.size = 0;
        self.file = open_private(&self.numbered(0))?;
        Ok(())
    }
}

/// `O_NOFOLLOW`: a link planted under the log's name is refused, never written through.
fn open_private(path: &Path) -> io::Result<File> {
    let file = OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .custom_flags(libc::O_NOFOLLOW)
        .open(path)?;
    // `mode` applies only to a file this call creates.
    file.set_permissions(fs::Permissions::from_mode(0o600))?;
    Ok(file)
}

impl Write for RotatingLog {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let written = self.file.write(buf)?;
        self.size += written as u64;
        Ok(written)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.file.flush()?;
        if self.size >= self.max_bytes {
            self.rotate()?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_config_dir;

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

    fn text(dir: &Path, file: &str) -> String {
        fs::read_to_string(dir.join(file)).unwrap()
    }

    fn write_and_flush(log: &mut RotatingLog, content: &str) {
        log.write_all(content.as_bytes()).unwrap();
        log.flush().unwrap();
    }

    #[test]
    fn opening_creates_an_empty_private_log() {
        let dir = temp_config_dir();

        RotatingLog::open(dir.path(), "app", 100, 2).unwrap();

        assert_eq!(names_in(dir.path()), ["app.log"]);
        assert_eq!(text(dir.path(), "app.log"), "");
        assert_eq!(mode_of(&dir.path().join("app.log")), 0o600);
    }

    #[test]
    fn opening_an_existing_world_readable_log_makes_it_private_and_appends() {
        let dir = temp_config_dir();
        let path = dir.path().join("app.log");
        fs::write(&path, "before\n").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();

        let mut log = RotatingLog::open(dir.path(), "app", 1000, 2).unwrap();
        write_and_flush(&mut log, "after\n");

        assert_eq!(mode_of(&path), 0o600);
        assert_eq!(text(dir.path(), "app.log"), "before\nafter\n");
    }

    #[test]
    fn a_link_planted_at_the_log_name_is_refused_and_its_target_stays_untouched() {
        let dir = temp_config_dir();
        let target = dir.path().join("elsewhere.txt");
        fs::write(&target, "keep me").unwrap();
        fs::set_permissions(&target, fs::Permissions::from_mode(0o644)).unwrap();
        std::os::unix::fs::symlink(&target, dir.path().join("app.log")).unwrap();

        let result = RotatingLog::open(dir.path(), "app", 100, 2);

        assert!(result.is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "keep me");
        assert_eq!(mode_of(&target), 0o644);
    }

    #[test]
    fn nothing_rotates_while_the_log_is_under_its_cap() {
        let dir = temp_config_dir();
        let mut log = RotatingLog::open(dir.path(), "app", 10, 2).unwrap();

        write_and_flush(&mut log, "123456789");

        assert_eq!(names_in(dir.path()), ["app.log"]);
        assert_eq!(text(dir.path(), "app.log"), "123456789");
    }

    #[test]
    fn a_log_that_reaches_its_cap_moves_to_the_first_numbered_file_on_flush() {
        let dir = temp_config_dir();
        let mut log = RotatingLog::open(dir.path(), "app", 10, 2).unwrap();

        log.write_all(b"0123456789").unwrap();
        assert_eq!(names_in(dir.path()), ["app.log"]);
        log.flush().unwrap();

        assert_eq!(names_in(dir.path()), ["app.1.log", "app.log"]);
        assert_eq!(text(dir.path(), "app.1.log"), "0123456789");
        assert_eq!(text(dir.path(), "app.log"), "");
        assert_eq!(mode_of(&dir.path().join("app.log")), 0o600);
        assert_eq!(mode_of(&dir.path().join("app.1.log")), 0o600);
    }

    #[test]
    fn writing_after_a_rotation_goes_to_the_new_file() {
        let dir = temp_config_dir();
        let mut log = RotatingLog::open(dir.path(), "app", 4, 1).unwrap();
        write_and_flush(&mut log, "aaaa");

        write_and_flush(&mut log, "b");

        assert_eq!(text(dir.path(), "app.1.log"), "aaaa");
        assert_eq!(text(dir.path(), "app.log"), "b");
    }

    #[test]
    fn repeated_rotations_shift_the_numbers_and_drop_the_oldest() {
        let dir = temp_config_dir();
        let mut log = RotatingLog::open(dir.path(), "app", 4, 2).unwrap();

        write_and_flush(&mut log, "aaaa");
        write_and_flush(&mut log, "bbbb");
        write_and_flush(&mut log, "cccc");

        assert_eq!(names_in(dir.path()), ["app.1.log", "app.2.log", "app.log"]);
        assert_eq!(text(dir.path(), "app.1.log"), "cccc");
        assert_eq!(text(dir.path(), "app.2.log"), "bbbb");
        assert_eq!(text(dir.path(), "app.log"), "");
        assert_eq!(mode_of(&dir.path().join("app.2.log")), 0o600);
    }

    #[test]
    fn keeping_none_drops_the_full_log() {
        let dir = temp_config_dir();
        let mut log = RotatingLog::open(dir.path(), "app", 4, 0).unwrap();

        write_and_flush(&mut log, "aaaa");

        assert_eq!(names_in(dir.path()), ["app.log"]);
        assert_eq!(text(dir.path(), "app.log"), "");
        assert_eq!(mode_of(&dir.path().join("app.log")), 0o600);
    }

    #[test]
    fn the_size_of_an_existing_file_counts_toward_the_cap() {
        let dir = temp_config_dir();
        fs::write(dir.path().join("app.log"), "123456").unwrap();
        let mut log = RotatingLog::open(dir.path(), "app", 10, 1).unwrap();

        write_and_flush(&mut log, "123");
        assert_eq!(names_in(dir.path()), ["app.log"]);

        write_and_flush(&mut log, "4");

        assert_eq!(text(dir.path(), "app.1.log"), "1234561234");
        assert_eq!(text(dir.path(), "app.log"), "");
    }

    #[test]
    fn an_existing_file_already_past_the_cap_rotates_on_the_first_flush() {
        let dir = temp_config_dir();
        fs::write(dir.path().join("app.log"), "0123456789ab").unwrap();
        let mut log = RotatingLog::open(dir.path(), "app", 10, 1).unwrap();

        log.flush().unwrap();

        assert_eq!(text(dir.path(), "app.1.log"), "0123456789ab");
        assert_eq!(text(dir.path(), "app.log"), "");
    }

    #[test]
    fn keeping_none_starts_a_new_log_after_the_file_was_deleted() {
        let dir = temp_config_dir();
        let mut log = RotatingLog::open(dir.path(), "app", 10, 0).unwrap();
        fs::remove_file(dir.path().join("app.log")).unwrap();

        write_and_flush(&mut log, "into the deleted file\n");
        write_and_flush(&mut log, "after\n");

        assert_eq!(names_in(dir.path()), ["app.log"]);
        assert_eq!(text(dir.path(), "app.log"), "after\n");
    }
}
