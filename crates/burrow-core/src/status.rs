//! The facts of a Settings → Status page as data, serialized to the shape `DiagnosticsGroups` of
//! `@burrow/ui` draws. The app gathers the facts and writes its own titles and labels; the page maps a
//! row's `command` to a button that runs it.

use std::path::Path;

use serde::Serialize;

use crate::paths::tilde;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum StatusTone {
    Ok,
    Warning,
    Error,
    Info,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StatusRow {
    pub label: String,
    /// Under the label: what the value is for.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub value: String,
    pub tone: StatusTone,
    /// A bus command the page offers as a button beside the value.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command_label: Option<String>,
    /// What a click copies when it differs from `value`: the full path behind a shortened one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub copy_text: Option<String>,
    /// Its id in the Settings page's search index, so the search reveals the row itself.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<String>,
}

impl StatusRow {
    pub fn new(label: impl Into<String>, value: impl Into<String>, tone: StatusTone) -> Self {
        Self {
            label: label.into(),
            description: None,
            value: value.into(),
            tone,
            command: None,
            command_label: None,
            copy_text: None,
            anchor: None,
        }
    }

    /// A folder or file, shown under `~` and copied in full.
    pub fn path(label: impl Into<String>, path: &Path, home: Option<&Path>) -> Self {
        Self::new(label, tilde(path, home), StatusTone::Info).copying(&path.display().to_string())
    }

    /// Shows `text` under the label ("The command line asks the running app through it.").
    pub fn describing(mut self, text: impl Into<String>) -> Self {
        self.description = Some(text.into());
        self
    }

    /// Offers `command` as a button titled `label` ("Show", "Set Up…").
    pub fn offering(mut self, command: impl Into<String>, label: impl Into<String>) -> Self {
        self.command = Some(command.into());
        self.command_label = Some(label.into());
        self
    }

    /// Gives the row its id in the page's search index (`DiagnosticRow.anchor`).
    pub fn anchored(mut self, id: impl Into<String>) -> Self {
        self.anchor = Some(id.into());
        self
    }

    /// Copies `text` on a click instead of the value; nothing changes when they are the same.
    pub fn copying(mut self, text: &str) -> Self {
        self.copy_text = (text != self.value).then(|| text.to_string());
        self
    }
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StatusGroup {
    pub title: String,
    pub rows: Vec<StatusRow>,
}

impl StatusGroup {
    pub fn new(title: impl Into<String>, rows: Vec<StatusRow>) -> Self {
        Self {
            title: title.into(),
            rows,
        }
    }
}

/// With the `ts` feature an app's generated types name these by their `@burrow/ui` declarations
/// (`import("@burrow/ui").StatusGroup`), so no file of Burrow's lands in the app's export folder.
#[cfg(feature = "ts")]
macro_rules! ts_from_burrow_ui {
    ($($ty:ty => $name:literal),* $(,)?) => {$(
        impl ts_rs::TS for $ty {
            type WithoutGenerics = Self;
            type OptionInnerType = Self;
            fn name(_: &ts_rs::Config) -> String {
                concat!(r#"import("@burrow/ui")."#, $name).to_string()
            }
            fn inline(cfg: &ts_rs::Config) -> String {
                Self::name(cfg)
            }
        }
    )*};
}

#[cfg(feature = "ts")]
ts_from_burrow_ui!(StatusTone => "StatusTone", StatusRow => "StatusRow", StatusGroup => "StatusGroup");

/// Where the command-line tool's link stands, for its status row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CliLink {
    /// The link exists and points at this app's binary.
    Installed,
    /// Nothing at the link's place.
    Missing,
    /// The link points elsewhere (an older copy of the app); holds its target.
    Elsewhere(String),
    /// A debug build, which is never linked.
    NotApplicable,
}

impl CliLink {
    /// Looks at `link` (`~/.local/bin/<tool>`) and compares where it leads with `binary`.
    pub fn of(link: &Path, binary: &Path) -> Self {
        // A relative target is relative to the link's folder, not to the current one.
        let target = std::fs::read_link(link).map(|target| match link.parent() {
            Some(folder) => folder.join(target),
            None => target,
        });
        match target {
            Ok(target) if same_file(&target, binary) => Self::Installed,
            Ok(target) => Self::Elsewhere(target.display().to_string()),
            Err(_) if link.exists() => Self::Elsewhere(link.display().to_string()),
            Err(_) => Self::Missing,
        }
    }

    /// What this build's link says; a debug build is never linked, and no link path means no home folder.
    pub fn of_build(link: Option<&Path>, binary: &Path, debug: bool) -> Self {
        if debug {
            return Self::NotApplicable;
        }
        link.map_or(Self::Missing, |link| Self::of(link, binary))
    }

    /// The tone the row takes: installed is ok, missing a warning, elsewhere an error, a debug build info.
    pub fn tone(&self) -> StatusTone {
        match self {
            Self::Installed => StatusTone::Ok,
            Self::Missing => StatusTone::Warning,
            Self::Elsewhere(_) => StatusTone::Error,
            Self::NotApplicable => StatusTone::Info,
        }
    }
}

fn same_file(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

#[cfg(test)]
mod tests {
    use std::os::unix::fs::symlink;
    use std::path::PathBuf;

    use serde_json::json;

    use super::*;

    const HOME: &str = "/home/demo";

    #[test]
    fn a_full_row_serializes_to_the_diagnostics_shape() {
        let row = StatusRow::new("Data", "~/data", StatusTone::Info)
            .offering("show-data", "Show")
            .copying("/home/demo/data");
        assert_eq!(
            serde_json::to_value(&row).unwrap(),
            json!({
                "label": "Data",
                "value": "~/data",
                "tone": "info",
                "command": "show-data",
                "commandLabel": "Show",
                "copyText": "/home/demo/data",
            })
        );
    }

    #[test]
    fn unset_optional_fields_are_omitted_from_the_json() {
        let row = StatusRow::new("Version", "1.2.3", StatusTone::Ok);
        assert_eq!(
            serde_json::to_value(&row).unwrap(),
            json!({"label": "Version", "value": "1.2.3", "tone": "ok"})
        );
    }

    #[test]
    fn a_described_row_serializes_its_description() {
        let row = StatusRow::new("CLI", "Installed", StatusTone::Ok)
            .describing("The command line asks the running app through it.");
        assert_eq!(
            serde_json::to_value(&row).unwrap(),
            json!({
                "label": "CLI",
                "description": "The command line asks the running app through it.",
                "value": "Installed",
                "tone": "ok",
            })
        );
    }

    #[test]
    fn an_anchored_row_serializes_its_anchor() {
        let row = StatusRow::new("CLI", "Installed", StatusTone::Ok).anchored("status-cli");
        assert_eq!(
            serde_json::to_value(&row).unwrap(),
            json!({
                "label": "CLI",
                "value": "Installed",
                "tone": "ok",
                "anchor": "status-cli",
            })
        );
    }

    #[test]
    fn a_row_without_an_anchor_leaves_the_key_out() {
        let row = StatusRow::new("CLI", "Installed", StatusTone::Ok);
        assert!(
            !serde_json::to_value(&row)
                .unwrap()
                .as_object()
                .unwrap()
                .contains_key("anchor")
        );
    }

    #[cfg(feature = "ts")]
    #[test]
    fn the_typescript_types_are_named_by_their_burrow_ui_declarations() {
        use ts_rs::TS;

        let cfg = ts_rs::Config::default();
        assert_eq!(
            StatusGroup::name(&cfg),
            r#"import("@burrow/ui").StatusGroup"#
        );
        assert_eq!(StatusRow::name(&cfg), r#"import("@burrow/ui").StatusRow"#);
        assert_eq!(StatusTone::name(&cfg), r#"import("@burrow/ui").StatusTone"#);
    }

    #[cfg(feature = "ts")]
    #[test]
    fn an_app_type_holding_groups_names_them_and_exports_no_burrow_file() {
        use ts_rs::TS;

        #[derive(TS)]
        #[allow(dead_code)]
        struct Page {
            groups: Vec<StatusGroup>,
        }

        let cfg = ts_rs::Config::default();
        let decl = Page::decl(&cfg);
        assert!(
            decl.contains(r#"import("@burrow/ui").StatusGroup"#),
            "{decl}"
        );
        assert!(Page::dependencies(&cfg).is_empty());
    }

    #[test]
    fn tones_serialize_in_lowercase() {
        for (tone, expected) in [
            (StatusTone::Ok, "ok"),
            (StatusTone::Warning, "warning"),
            (StatusTone::Error, "error"),
            (StatusTone::Info, "info"),
        ] {
            assert_eq!(
                serde_json::to_value(tone).unwrap(),
                json!(expected),
                "{tone:?}"
            );
        }
    }

    #[test]
    fn a_new_row_has_no_command_and_no_copy_text() {
        let row = StatusRow::new("Label", "Value", StatusTone::Warning);
        assert_eq!(row.label, "Label");
        assert_eq!(row.value, "Value");
        assert_eq!(row.tone, StatusTone::Warning);
        assert_eq!(row.command, None);
        assert_eq!(row.command_label, None);
        assert_eq!(row.copy_text, None);
    }

    #[test]
    fn offering_sets_the_command_and_its_button_label() {
        let row = StatusRow::new("CLI", "Missing", StatusTone::Warning)
            .offering("install-cli", "Set Up…");
        assert_eq!(row.command.as_deref(), Some("install-cli"));
        assert_eq!(row.command_label.as_deref(), Some("Set Up…"));
        assert_eq!(row.copy_text, None);
    }

    #[test]
    fn copying_sets_the_copy_text_only_when_it_differs_from_the_value() {
        let row = StatusRow::new("Data", "~/data", StatusTone::Info);
        assert_eq!(
            row.clone().copying("/home/demo/data").copy_text.as_deref(),
            Some("/home/demo/data")
        );
        assert_eq!(row.copying("~/data").copy_text, None);
    }

    #[test]
    fn copying_the_value_clears_an_earlier_copy_text() {
        let row = StatusRow::new("Data", "~/data", StatusTone::Info)
            .copying("/home/demo/data")
            .copying("~/data");
        assert_eq!(row.copy_text, None);
    }

    #[test]
    fn a_path_row_shows_the_path_under_home_and_copies_it_in_full() {
        let row = StatusRow::path(
            "Data folder",
            Path::new("/home/demo/data/app"),
            Some(Path::new(HOME)),
        );
        assert_eq!(
            serde_json::to_value(&row).unwrap(),
            json!({
                "label": "Data folder",
                "value": "~/data/app",
                "tone": "info",
                "copyText": "/home/demo/data/app",
            })
        );
    }

    #[test]
    fn a_path_row_without_a_home_shows_the_full_path_and_no_copy_text() {
        let row = StatusRow::path("Data folder", Path::new("/home/demo/data"), None);
        assert_eq!(row.value, "/home/demo/data");
        assert_eq!(row.copy_text, None);
        assert_eq!(row.tone, StatusTone::Info);
    }

    #[test]
    fn a_path_row_outside_home_shows_the_full_path_and_no_copy_text() {
        let row = StatusRow::path("Logs", Path::new("/var/log/demo"), Some(Path::new(HOME)));
        assert_eq!(row.value, "/var/log/demo");
        assert_eq!(row.copy_text, None);
    }

    #[test]
    fn a_group_serializes_to_title_and_rows() {
        let group = StatusGroup::new(
            "General",
            vec![StatusRow::new("Version", "1.2.3", StatusTone::Ok)],
        );
        assert_eq!(
            serde_json::to_value(&group).unwrap(),
            json!({
                "title": "General",
                "rows": [{"label": "Version", "value": "1.2.3", "tone": "ok"}],
            })
        );
    }

    struct Setup {
        _dir: tempfile::TempDir,
        dir: PathBuf,
        binary: PathBuf,
    }

    fn setup() -> Setup {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path().canonicalize().unwrap();
        let binary = dir.join("demo-app");
        std::fs::write(&binary, "binary").unwrap();
        Setup {
            _dir: temp,
            dir,
            binary,
        }
    }

    #[test]
    fn a_link_to_the_binary_is_installed() {
        let s = setup();
        let link = s.dir.join("demo");
        symlink(&s.binary, &link).unwrap();
        assert_eq!(CliLink::of(&link, &s.binary), CliLink::Installed);
    }

    #[test]
    fn a_link_to_the_binary_is_installed_when_the_binary_path_goes_through_a_symlink() {
        let s = setup();
        let link = s.dir.join("demo");
        symlink(&s.binary, &link).unwrap();
        let alias = s.dir.join("alias");
        symlink(&s.binary, &alias).unwrap();
        assert_eq!(CliLink::of(&link, &alias), CliLink::Installed);
    }

    #[test]
    fn a_relative_link_target_is_read_from_the_links_folder() {
        let s = setup();
        std::fs::create_dir_all(s.dir.join("bin")).unwrap();
        std::fs::create_dir_all(s.dir.join("app")).unwrap();
        let binary = s.dir.join("app/binary");
        std::fs::write(&binary, "binary").unwrap();
        let link = s.dir.join("bin/tool");
        symlink("../app/binary", &link).unwrap();

        assert_eq!(CliLink::of(&link, &binary), CliLink::Installed);
    }

    #[test]
    fn a_relative_link_target_to_another_file_is_elsewhere_under_the_links_folder() {
        let s = setup();
        std::fs::create_dir_all(s.dir.join("bin")).unwrap();
        std::fs::create_dir_all(s.dir.join("app")).unwrap();
        std::fs::write(s.dir.join("app/older"), "old").unwrap();
        let link = s.dir.join("bin/tool");
        symlink("../app/older", &link).unwrap();

        assert_eq!(
            CliLink::of(&link, &s.binary),
            CliLink::Elsewhere(s.dir.join("bin/../app/older").display().to_string())
        );
    }

    #[test]
    fn no_file_at_the_link_is_missing() {
        let s = setup();
        assert_eq!(
            CliLink::of(&s.dir.join("demo"), &s.binary),
            CliLink::Missing
        );
    }

    #[test]
    fn a_link_to_another_file_is_elsewhere_with_its_target() {
        let s = setup();
        let other = s.dir.join("older-app");
        std::fs::write(&other, "old").unwrap();
        let link = s.dir.join("demo");
        symlink(&other, &link).unwrap();
        assert_eq!(
            CliLink::of(&link, &s.binary),
            CliLink::Elsewhere(other.display().to_string())
        );
    }

    #[test]
    fn a_regular_file_at_the_link_is_elsewhere_with_its_own_path() {
        let s = setup();
        let link = s.dir.join("demo");
        std::fs::write(&link, "script").unwrap();
        assert_eq!(
            CliLink::of(&link, &s.binary),
            CliLink::Elsewhere(link.display().to_string())
        );
    }

    #[test]
    fn a_dangling_link_is_elsewhere_with_its_target() {
        let s = setup();
        let gone = s.dir.join("gone");
        let link = s.dir.join("demo");
        symlink(&gone, &link).unwrap();
        assert_eq!(
            CliLink::of(&link, &s.binary),
            CliLink::Elsewhere(gone.display().to_string())
        );
    }

    #[test]
    fn each_link_state_has_its_tone() {
        for (link, expected) in [
            (CliLink::Installed, StatusTone::Ok),
            (CliLink::Missing, StatusTone::Warning),
            (
                CliLink::Elsewhere("/home/demo/old".into()),
                StatusTone::Error,
            ),
            (CliLink::NotApplicable, StatusTone::Info),
        ] {
            assert_eq!(link.tone(), expected, "{link:?}");
        }
    }

    #[test]
    fn a_debug_build_is_not_applicable_even_with_a_valid_link() {
        let s = setup();
        let link = s.dir.join("demo");
        symlink(&s.binary, &link).unwrap();
        assert_eq!(
            CliLink::of_build(Some(&link), &s.binary, true),
            CliLink::NotApplicable
        );
        assert_eq!(
            CliLink::of_build(None, &s.binary, true),
            CliLink::NotApplicable
        );
    }

    #[test]
    fn a_build_without_a_link_path_is_missing() {
        let s = setup();
        assert_eq!(CliLink::of_build(None, &s.binary, false), CliLink::Missing);
    }

    #[test]
    fn a_release_build_reads_the_link_like_of() {
        let s = setup();
        let installed = s.dir.join("demo");
        symlink(&s.binary, &installed).unwrap();
        let other = s.dir.join("older-app");
        std::fs::write(&other, "old").unwrap();
        let stale = s.dir.join("stale");
        symlink(&other, &stale).unwrap();
        let absent = s.dir.join("absent");

        assert_eq!(
            CliLink::of_build(Some(&installed), &s.binary, false),
            CliLink::Installed
        );
        assert_eq!(
            CliLink::of_build(Some(&stale), &s.binary, false),
            CliLink::Elsewhere(other.display().to_string())
        );
        assert_eq!(
            CliLink::of_build(Some(&absent), &s.binary, false),
            CliLink::Missing
        );
    }
}
