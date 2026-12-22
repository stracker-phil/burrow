//! Where the family's command line tools are found, and the `PATH` a run gets.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// Apple Silicon's Homebrew ahead of the Intel one's, so both lookups pick the same copy of a tool.
const HOMEBREW_PATH: [&str; 2] = ["/opt/homebrew/bin", "/usr/local/bin"];

/// An app started from Finder has a bare `PATH`; Homebrew's, the family's (`~/.local/bin`, when there is a
/// home folder) and the system's folders go ahead of it. Homebrew's copy of a tool wins over one in
/// `~/.local/bin` here; `find_tool` on `user_tool_folders` prefers the family's.
fn extra_path() -> Vec<PathBuf> {
    let homebrew = HOMEBREW_PATH.map(PathBuf::from);
    let family = std::env::home_dir().map(|home| home.join(".local/bin"));
    let system = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"].map(PathBuf::from);
    homebrew.into_iter().chain(family).chain(system).collect()
}

/// Homebrew's, the family's and the system's folders ahead of the inherited `PATH`, which is kept as it is,
/// also when it is no UTF-8.
pub fn path_with_tools() -> OsString {
    let inherited = std::env::var_os("PATH").filter(|path| !path.is_empty());
    let folders = extra_path().into_iter().map(PathBuf::into_os_string);
    let mut path = OsString::new();
    for (n, part) in folders.chain(inherited).enumerate() {
        if n > 0 {
            path.push(":");
        }
        path.push(part);
    }
    path
}

/// Where command line tools of the user's own apps live: `~/.local/bin`, then Homebrew's folders.
pub fn user_tool_folders() -> Vec<PathBuf> {
    std::env::home_dir()
        .map(|home| home.join(".local/bin"))
        .into_iter()
        .chain(HOMEBREW_PATH.map(PathBuf::from))
        .collect()
}

/// The first executable `name` in `folders`.
pub fn find_tool(folders: &[PathBuf], name: &str) -> Option<PathBuf> {
    folders
        .iter()
        .map(|folder| folder.join(name))
        .find(|tool| is_executable(tool))
}

/// A regular file with an execute bit.
pub fn is_executable(file: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(file)
        .is_ok_and(|meta| meta.is_file() && meta.permissions().mode() & 0o111 != 0)
}
