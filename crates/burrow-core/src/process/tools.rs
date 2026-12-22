//! Where the family's command line tools are found, and the `PATH` a run gets.

use std::path::{Path, PathBuf};

/// Apple Silicon's Homebrew ahead of the Intel one's, so both lookups pick the same copy of a tool.
const HOMEBREW_PATH: [&str; 2] = ["/opt/homebrew/bin", "/usr/local/bin"];

/// An app started from Finder has a bare `PATH`; Homebrew's and the system's folders go ahead of it.
const EXTRA_PATH: &[&str] = &[
    HOMEBREW_PATH[0],
    HOMEBREW_PATH[1],
    "/usr/bin",
    "/bin",
    "/usr/sbin",
    "/sbin",
];

/// Homebrew's and the system's folders ahead of the inherited `PATH`.
pub fn path_with_tools() -> String {
    let inherited = std::env::var("PATH").unwrap_or_default();
    EXTRA_PATH
        .iter()
        .copied()
        .chain(Some(inherited.as_str()).filter(|p| !p.is_empty()))
        .collect::<Vec<_>>()
        .join(":")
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
