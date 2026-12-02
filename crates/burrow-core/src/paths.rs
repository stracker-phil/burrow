//! Paths as a status page shows them.

use std::path::Path;

/// `path` with a leading `home` shown as `~` (`~/Library/Logs`), for status pages and messages. Only
/// whole folder names match: a sibling whose name merely starts like the home folder stays as it is, and
/// so does every path when `home` is `None`. The caller passes the home folder it already resolved.
pub fn tilde(path: &Path, home: Option<&Path>) -> String {
    match home.and_then(|home| path.strip_prefix(home).ok()) {
        Some(rest) if rest.as_os_str().is_empty() => "~".into(),
        Some(rest) => format!("~/{}", rest.display()),
        None => path.display().to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOME: &str = "/Users/demo";

    fn shown(path: &str) -> String {
        tilde(Path::new(path), Some(Path::new(HOME)))
    }

    #[test]
    fn the_home_folder_itself_is_a_tilde() {
        assert_eq!(shown("/Users/demo"), "~");
        assert_eq!(shown("/Users/demo/"), "~");
    }

    #[test]
    fn a_path_inside_home_starts_with_a_tilde() {
        for (path, expected) in [
            ("/Users/demo/Library/Logs", "~/Library/Logs"),
            ("/Users/demo/notes.txt", "~/notes.txt"),
        ] {
            assert_eq!(shown(path), expected, "{path}");
        }
    }

    #[test]
    fn a_path_outside_home_is_unchanged() {
        for path in [
            "/Users/demo-two/Library",
            "/Users/demonstration",
            "/Users",
            "/opt/demo",
            "relative/dir",
        ] {
            assert_eq!(shown(path), path, "{path}");
        }
    }

    #[test]
    fn without_a_home_every_path_is_unchanged() {
        for path in ["/Users/demo", "/Users/demo/Library", "/tmp"] {
            assert_eq!(tilde(Path::new(path), None), path, "{path}");
        }
    }
}
