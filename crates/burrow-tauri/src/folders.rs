//! The app's own folders shown in Finder (Help → Show Log Folder, Settings → About's folder rows).

use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::{AppHandle, Manager, Runtime};

/// Opens `dir` in Finder. `NotFound` for a folder that does not exist, so nothing is opened in its place.
pub fn reveal(dir: &Path) -> io::Result<()> {
    if !dir.is_dir() {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            format!("{} is no folder", dir.display()),
        ));
    }
    let status = Command::new("/usr/bin/open").arg(dir).status()?;
    if status.success() {
        Ok(())
    } else {
        Err(io::Error::other(format!(
            "Finder didn't open {}",
            dir.display()
        )))
    }
}

/// The app's log folder, made (0700) when it is missing, and shown in Finder.
pub fn reveal_log_folder<R: Runtime>(app: &AppHandle<R>) -> io::Result<PathBuf> {
    let dir = app.path().app_log_dir().map_err(io::Error::other)?;
    burrow_core::fs::create_private_dir(&dir)?;
    reveal(&dir)?;
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_folder_is_not_found_and_nothing_opens() {
        let temp = tempfile::tempdir().unwrap();
        let missing = temp.path().join("logs");

        let err = reveal(&missing).unwrap_err();

        assert_eq!(err.kind(), io::ErrorKind::NotFound);
    }

    #[test]
    fn a_file_is_no_folder_to_reveal() {
        let temp = tempfile::tempdir().unwrap();
        let file = temp.path().join("notes.txt");
        std::fs::write(&file, "demo").unwrap();

        assert_eq!(reveal(&file).unwrap_err().kind(), io::ErrorKind::NotFound);
    }
}
