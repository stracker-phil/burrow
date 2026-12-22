//! The ids every app's bus gives its standard commands, so links, the CLI and the usage log read alike
//! across the family. The app registers them with its own titles and handlers; a family id ends in `:`.

/// Shows the main window.
pub const SHOW: &str = "app:show";
/// Opens Settings.
pub const SETTINGS: &str = "app:settings";
/// Family: opens Settings at the page named by the argument (`app:settings:about`).
pub const SETTINGS_PAGE: &str = "app:settings:";
/// Family: runs one of the page's own commands (`page:view.toggleSidebar`).
pub const PAGE: &str = "page:";
/// Closes or hides the window in front.
pub const WINDOW_CLOSE: &str = "window:close";
/// Shows the log folder in Finder.
pub const LOGS: &str = "app:logs";
/// Shows the usage log's folder in Finder.
pub const USAGE_LOG: &str = "app:usageLog";
/// Shows the data folder in Finder.
pub const DATA: &str = "app:data";
/// Quits the app.
pub const QUIT: &str = "app:quit";
/// Debug builds: reloads the focused window's page.
pub const RELOAD: &str = "app:reload";

/// Every standard id, families with their trailing `:`.
pub const ALL: [&str; 10] = [
    SHOW,
    SETTINGS,
    SETTINGS_PAGE,
    PAGE,
    WINDOW_CLOSE,
    LOGS,
    USAGE_LOG,
    DATA,
    QUIT,
    RELOAD,
];

/// Spellings apps used before the standard set, with the id that replaces each.
const RENAMED: [(&str, &str); 5] = [
    ("app:dataFolder", DATA),
    ("app:usage-log", USAGE_LOG),
    ("app:showWindow", SHOW),
    ("settings:open", SETTINGS),
    ("settings:", SETTINGS_PAGE),
];

/// The standard id an older spelling stands for, so a link or a script written against it still runs;
/// a family member keeps its argument (`settings:about` is `app:settings:about`). `None` for any other id.
pub fn renamed(id: &str) -> Option<String> {
    if let Some((_, new)) = RENAMED.iter().find(|(old, _)| *old == id) {
        return Some((*new).to_string());
    }
    let argument = id
        .strip_prefix("settings:open:")
        .or_else(|| id.strip_prefix("settings:"))?;
    (!argument.is_empty()).then(|| format!("{SETTINGS_PAGE}{argument}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn older_spellings_map_to_the_standard_ids() {
        for (old, new) in [
            ("app:dataFolder", "app:data"),
            ("app:usage-log", "app:usageLog"),
            ("app:showWindow", "app:show"),
            ("settings:open", "app:settings"),
        ] {
            assert_eq!(renamed(old).as_deref(), Some(new), "{old}");
        }
    }

    #[test]
    fn an_older_settings_page_keeps_its_page() {
        for (old, new) in [
            ("settings:about", "app:settings:about"),
            ("settings:open:shortcuts", "app:settings:shortcuts"),
        ] {
            assert_eq!(renamed(old).as_deref(), Some(new), "{old}");
        }
    }

    #[test]
    fn standard_and_unrelated_ids_are_not_renamed() {
        for id in ALL
            .iter()
            .copied()
            .chain(["page:view.next", "notes:new", "app:settings:about"])
        {
            assert_eq!(renamed(id), None, "{id}");
        }
    }

    #[test]
    fn every_standard_id_is_distinct() {
        let mut ids = ALL.to_vec();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), ALL.len());
    }
}
