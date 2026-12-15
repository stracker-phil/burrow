//! Paths as a status page shows them, alone or inside a text (a command).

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

fn is_name_char(c: char) -> bool {
    c.is_alphanumeric() || matches!(c, '-' | '_' | '.')
}

/// Home found between `prev` and `next` starts a path, rather than being part of a longer name.
fn starts_home_path(prev: Option<char>, next: Option<char>) -> bool {
    prev.is_none_or(|c| !is_name_char(c) && c != '/') && next.is_none_or(|c| !is_name_char(c))
}

/// `text` (a command, a message) with every path that starts in `home` shown from `~`, by the rule of
/// [`tilde`]. Without a home folder, or with an empty one, the text stays as it is.
pub fn tilde_in(text: &str, home: Option<&Path>) -> String {
    let Some(home) = home.and_then(Path::to_str).filter(|home| !home.is_empty()) else {
        return text.to_string();
    };
    let mut shown = String::with_capacity(text.len());
    let mut scanned = 0;
    while let Some(found) = text[scanned..].find(home) {
        let (at, end) = (scanned + found, scanned + found + home.len());
        shown.push_str(&text[scanned..at]);
        let starts = starts_home_path(text[..at].chars().next_back(), text[end..].chars().next());
        shown.push_str(if starts { "~" } else { home });
        scanned = end;
    }
    shown.push_str(&text[scanned..]);
    shown
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOME: &str = "/home/demo";

    fn shown(path: &str) -> String {
        tilde(Path::new(path), Some(Path::new(HOME)))
    }

    #[test]
    fn the_home_folder_itself_is_a_tilde() {
        assert_eq!(shown("/home/demo"), "~");
        assert_eq!(shown("/home/demo/"), "~");
    }

    #[test]
    fn a_path_inside_home_starts_with_a_tilde() {
        for (path, expected) in [
            ("/home/demo/Library/Logs", "~/Library/Logs"),
            ("/home/demo/notes.txt", "~/notes.txt"),
        ] {
            assert_eq!(shown(path), expected, "{path}");
        }
    }

    #[test]
    fn a_path_outside_home_is_unchanged() {
        for path in [
            "/home/demo-two/Library",
            "/home/demonstration",
            "/home",
            "/opt/demo",
            "relative/dir",
        ] {
            assert_eq!(shown(path), path, "{path}");
        }
    }

    #[test]
    fn without_a_home_every_path_is_unchanged() {
        for path in ["/home/demo", "/home/demo/Library", "/tmp"] {
            assert_eq!(tilde(Path::new(path), None), path, "{path}");
        }
    }

    #[test]
    fn tilde_in_shows_every_path_inside_home_from_the_tilde() {
        let home = Path::new(HOME);
        for (text, expected) in [
            (
                "ddev export-db --file=/home/demo/x/b.sql",
                "ddev export-db --file=~/x/b.sql",
            ),
            ("/home/demo", "~"),
            ("cd /home/demo && ls", "cd ~ && ls"),
            ("cp /home/demo/a /home/demo/b", "cp ~/a ~/b"),
            ("ls /home/demoX/a", "ls /home/demoX/a"),
            ("cp /home/demoX/a /home/demo/b", "cp /home/demoX/a ~/b"),
            ("ls /opt/tools", "ls /opt/tools"),
            ("ls foo/home/demo/x", "ls foo/home/demo/x"),
            ("/home/demo/home/demo", "~/home/demo"),
            ("", ""),
        ] {
            assert_eq!(tilde_in(text, Some(home)), expected, "{text}");
        }
    }

    #[test]
    fn tilde_in_leaves_text_unchanged_without_a_usable_home() {
        let text = "ls /home/demo/notes";
        assert_eq!(tilde_in(text, None), text);
        assert_eq!(tilde_in(text, Some(Path::new(""))), text);
    }
}
