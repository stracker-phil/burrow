use std::os::unix::fs::{PermissionsExt, symlink};

use chrono::{DateTime, Datelike};
use serde_json::{Value, json};

use super::files::file_name;
use super::*;

const SOURCE: UsageSource = UsageSource {
    app: "demo",
    build: "1.2.3",
};

fn month_file(dir: &Path) -> PathBuf {
    dir.join(file_name(chrono::Local::now().date_naive()))
}

fn started(dir: &Path, enabled: bool) -> UsageLog {
    UsageLog::start(dir.to_path_buf(), SOURCE, enabled)
}

/// The lines of this month's file, `at` removed after checking it is an RFC 3339 time.
fn lines(dir: &Path) -> Vec<Value> {
    std::fs::read_to_string(month_file(dir))
        .unwrap_or_default()
        .lines()
        .map(|line| {
            let mut value: Value = serde_json::from_str(line).expect(line);
            let at = value.as_object_mut().unwrap().remove("at").expect(line);
            DateTime::parse_from_rfc3339(at.as_str().unwrap()).expect(line);
            value
        })
        .collect()
}

/// The `id` of every line of this month's file.
fn ids(dir: &Path) -> Vec<Value> {
    lines(dir).iter().map(|line| line["id"].clone()).collect()
}

fn record_and_close(dir: &Path, events: Vec<UsageEvent>) -> Vec<Value> {
    let log = started(dir, true);
    for event in events {
        log.record(event);
    }
    log.close();
    lines(dir)
}

fn command(id: &str) -> UsageEvent {
    UsageEvent::Command {
        id: id.into(),
        via: Via::Palette,
    }
}

fn months_ago(months: i32) -> String {
    let today = chrono::Local::now().date_naive();
    let total = today.year() * 12 + today.month0() as i32 - months;
    format!("usage-{:04}-{:02}.jsonl", total / 12, total % 12 + 1)
}

#[test]
fn a_line_carries_the_envelope_and_the_flattened_event() {
    let dir = tempfile::tempdir().unwrap();
    let written = record_and_close(dir.path(), vec![command("issue:open:NW-1")]);
    assert_eq!(
        written,
        vec![json!({
            "v": 1,
            "app": "demo",
            "build": "1.2.3",
            "event": "command",
            "id": "issue:open",
            "via": "palette",
        })]
    );
}

#[test]
fn the_time_of_a_line_is_rfc3339_with_an_offset() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.record(UsageEvent::Quit);
    log.close();
    let text = std::fs::read_to_string(month_file(dir.path())).unwrap();
    let value: Value = serde_json::from_str(text.trim()).unwrap();
    let at = DateTime::parse_from_rfc3339(value["at"].as_str().unwrap()).unwrap();
    let now = chrono::Local::now();
    assert!((now.timestamp() - at.timestamp()).abs() < 60);
}

#[test]
fn a_quit_line_has_no_fields_beyond_the_envelope() {
    let dir = tempfile::tempdir().unwrap();
    let written = record_and_close(dir.path(), vec![UsageEvent::Quit]);
    assert_eq!(
        written,
        vec![json!({"v": 1, "app": "demo", "build": "1.2.3", "event": "quit"})]
    );
}

#[test]
fn every_event_becomes_one_line() {
    let dir = tempfile::tempdir().unwrap();
    record_and_close(
        dir.path(),
        vec![
            UsageEvent::Launch {
                how: LaunchHow::Cli,
            },
            command("issue:open:NW-1"),
            UsageEvent::Quit,
        ],
    );
    let text = std::fs::read_to_string(month_file(dir.path())).unwrap();
    assert!(text.ends_with('\n'));
    assert_eq!(text.lines().count(), 3);
    let events: Vec<_> = lines(dir.path())
        .iter()
        .map(|line| line["event"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(events, ["launch", "command", "quit"]);
}

#[test]
fn every_event_kind_flattens_its_fields_beside_the_envelope() {
    let dir = tempfile::tempdir().unwrap();
    let written = record_and_close(
        dir.path(),
        vec![
            UsageEvent::Launch {
                how: LaunchHow::Login,
            },
            UsageEvent::Window {
                name: "main".into(),
                action: WindowAction::Focus,
            },
            UsageEvent::View {
                route: "list/board".into(),
            },
            UsageEvent::Overlay {
                kind: "sheet".into(),
                action: OverlayAction::Close,
            },
            UsageEvent::Error {
                kind: "not_found".into(),
            },
        ],
    );
    let fields: Vec<Value> = written
        .into_iter()
        .map(|mut line| {
            let object = line.as_object_mut().unwrap();
            for key in ["v", "app", "build"] {
                object.remove(key);
            }
            line
        })
        .collect();
    assert_eq!(
        fields,
        vec![
            json!({"event": "launch", "how": "login"}),
            json!({"event": "window", "name": "main", "action": "focus"}),
            json!({"event": "view", "route": "list/board"}),
            json!({"event": "overlay", "kind": "sheet", "action": "close"}),
            json!({"event": "error", "kind": "not_found"}),
        ]
    );
}

#[test]
fn a_command_loses_the_argument_of_its_family() {
    let dir = tempfile::tempdir().unwrap();
    record_and_close(
        dir.path(),
        vec![
            command("issue:open:NW-1"),
            command("app:quit"),
            command("undo"),
        ],
    );
    assert_eq!(
        ids(dir.path()),
        [json!("issue:open"), json!("app:quit"), json!("undo")]
    );
}

#[test]
fn usage_id_keeps_id_characters_and_drops_the_family_argument() {
    for (input, expected) in [
        ("issue:open:NW-1", "issue:open"),
        ("issue:open", "issue:open"),
        ("issue", "issue"),
        ("switch:/demo/site", "switch"),
        ("a:b/c:d", "a"),
        ("a.b_c-d/e:f", "a.b_c-d/e:f"),
        ("issue:open NW 1:x", "issue:openNW1"),
        ("<b>hi</b>", "bhi/b"),
        ("", ""),
    ] {
        assert_eq!(usage_id(input), expected, "{input}");
    }
}

#[test]
fn usage_id_is_cut_to_80_characters() {
    assert_eq!(usage_id(&"a".repeat(200)), "a".repeat(80));
    assert_eq!(usage_id(&format!("{}:b", "a".repeat(100))), "a".repeat(80));
}

#[test]
fn a_recorded_command_id_is_cut_to_80_characters() {
    let dir = tempfile::tempdir().unwrap();
    record_and_close(dir.path(), vec![command(&"a".repeat(200))]);
    assert_eq!(ids(dir.path()), [json!("a".repeat(80))]);
}

#[test]
fn text_of_views_overlays_errors_and_windows_is_cleaned() {
    let dir = tempfile::tempdir().unwrap();
    let written = record_and_close(
        dir.path(),
        vec![
            UsageEvent::View {
                route: "list/board with spaces & <tags>".into(),
            },
            UsageEvent::Overlay {
                kind: "sheet!".into(),
                action: OverlayAction::Open,
            },
            UsageEvent::Error {
                kind: "not_found: /x y".into(),
            },
            UsageEvent::Window {
                name: "main window".into(),
                action: WindowAction::Open,
            },
            UsageEvent::View {
                route: "r".repeat(200),
            },
        ],
    );
    assert_eq!(written[0]["route"], json!("list/boardwithspacestags"));
    assert_eq!(written[1]["kind"], json!("sheet"));
    assert_eq!(written[2]["kind"], json!("not_found:/xy"));
    assert_eq!(written[3]["name"], json!("mainwindow"));
    assert_eq!(written[4]["route"], json!("r".repeat(80)));
}

#[test]
fn events_from_the_page_drop_launch_quit_and_window() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.record_from_page(UsageEvent::Launch {
        how: LaunchHow::Dock,
    });
    log.record_from_page(UsageEvent::Quit);
    log.record_from_page(UsageEvent::Window {
        name: "main".into(),
        action: WindowAction::Close,
    });
    log.close();
    assert_eq!(lines(dir.path()), Vec::<Value>::new());
}

#[test]
fn events_from_the_page_record_the_rest_cleaned() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.record_from_page(command("issue:open:NW-1"));
    log.record_from_page(UsageEvent::View {
        route: "settings/shortcuts?x=1".into(),
    });
    log.record_from_page(UsageEvent::Overlay {
        kind: "popover".into(),
        action: OverlayAction::Open,
    });
    log.record_from_page(UsageEvent::Error {
        kind: "invalid input".into(),
    });
    log.close();
    let written = lines(dir.path());
    let events: Vec<_> = written.iter().map(|line| line["event"].clone()).collect();
    assert_eq!(
        events,
        [
            json!("command"),
            json!("view"),
            json!("overlay"),
            json!("error")
        ]
    );
    assert_eq!(written[0]["id"], json!("issue:open"));
    assert_eq!(written[1]["route"], json!("settings/shortcutsx1"));
    assert_eq!(written[2]["kind"], json!("popover"));
    assert_eq!(written[3]["kind"], json!("invalidinput"));
}

fn naming_modes_as_a_family() -> impl Fn(&str) -> Option<String> + Send + Sync + 'static {
    |id| match id {
        "mode:Research" => Some("mode".to_string()),
        "mode:b@d id" => Some("mode:b@d id".to_string()),
        "ping" => Some("ping".to_string()),
        _ => None,
    }
}

#[test]
fn a_command_is_recorded_under_the_id_its_namer_returns() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.name_commands_by(naming_modes_as_a_family());
    log.record(command("mode:Research"));
    log.record(command("mode:b@d id"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("mode"), json!("mode:bdid")]);
}

#[test]
fn a_command_its_namer_refuses_writes_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.name_commands_by(naming_modes_as_a_family());
    log.record(command("unregistered:thing"));
    log.record(command("ping"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("ping")]);
}

#[test]
fn naming_commands_leaves_other_events_alone() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.name_commands_by(|_| None);
    log.record(UsageEvent::Quit);
    log.record(UsageEvent::View {
        route: "list/board".into(),
    });
    log.close();
    let events: Vec<_> = lines(dir.path())
        .iter()
        .map(|line| line["event"].clone())
        .collect();
    assert_eq!(events, [json!("quit"), json!("view")]);
}

#[test]
fn a_second_namer_is_ignored() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.name_commands_by(|_| Some("first".to_string()));
    log.name_commands_by(|_| Some("second".to_string()));
    log.record(command("any"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("first")]);
}

#[test]
fn events_from_the_page_go_through_the_namer_too() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.name_commands_by(naming_modes_as_a_family());
    log.record_from_page(command("mode:Research"));
    log.record_from_page(command("unregistered:thing"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("mode")]);
}

#[test]
fn nothing_is_written_while_disabled() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), false);
    log.record(command("issue:open:NW-1"));
    log.close();
    assert!(!month_file(dir.path()).exists());
}

#[test]
fn set_enabled_switches_recording_while_running() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), false);
    log.record(command("one"));
    log.set_enabled(true);
    log.record(command("two"));
    log.set_enabled(false);
    log.record(command("three"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("two")]);
}

#[test]
fn the_file_is_private_to_the_owner() {
    let dir = tempfile::tempdir().unwrap();
    let usage = dir.path().join("usage");
    record_and_close(&usage, vec![UsageEvent::Quit]);
    let mode = |path: &Path| std::fs::metadata(path).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&month_file(&usage)), 0o600);
    assert_eq!(mode(&usage), 0o700);
}

#[test]
fn a_second_log_appends_to_the_same_file() {
    let dir = tempfile::tempdir().unwrap();
    record_and_close(dir.path(), vec![command("first")]);
    record_and_close(dir.path(), vec![command("second")]);
    assert_eq!(ids(dir.path()), [json!("first"), json!("second")]);
}

#[test]
fn start_deletes_month_files_older_than_12_months_and_keeps_the_rest() {
    let dir = tempfile::tempdir().unwrap();
    let deleted = [months_ago(13), months_ago(40)];
    let kept = [
        months_ago(12),
        months_ago(1),
        months_ago(0),
        "usage-notes.jsonl".to_string(),
        "usage-2001-xx.jsonl".to_string(),
        "usage-2001-01.txt".to_string(),
        "usage-2001.jsonl".to_string(),
        "other.txt".to_string(),
    ];
    for name in deleted.iter().chain(&kept) {
        std::fs::write(dir.path().join(name), "{}\n").unwrap();
    }
    started(dir.path(), false).close();
    for name in &deleted {
        assert!(!dir.path().join(name).exists(), "{name}");
    }
    for name in &kept {
        assert!(dir.path().join(name).exists(), "{name}");
    }
}

#[test]
fn starting_on_a_missing_folder_is_fine_and_the_first_line_creates_it() {
    let dir = tempfile::tempdir().unwrap();
    let usage = dir.path().join("missing").join("usage");
    let log = started(&usage, true);
    assert_eq!(log.dir(), usage);
    assert!(!usage.exists());
    log.record(UsageEvent::Quit);
    log.close();
    assert_eq!(lines(&usage).len(), 1);
}

#[test]
fn events_after_close_are_dropped() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.record(command("before"));
    log.close();
    log.record(command("after"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("before")]);
}

#[test]
fn a_symlink_under_the_month_file_name_is_not_written_through() {
    let dir = tempfile::tempdir().unwrap();
    let target = dir.path().join("target.txt");
    std::fs::write(&target, "untouched").unwrap();
    let usage = dir.path().join("usage");
    std::fs::create_dir(&usage).unwrap();
    symlink(&target, month_file(&usage)).unwrap();
    let log = started(&usage, true);
    log.record(command("issue:open:NW-1"));
    log.close();
    assert_eq!(std::fs::read_to_string(&target).unwrap(), "untouched");
}

#[cfg(feature = "ts")]
#[test]
fn the_typescript_types_are_named_by_their_burrow_ui_declarations() {
    use ts_rs::TS;

    let cfg = ts_rs::Config::default();
    assert_eq!(UsageEvent::name(&cfg), r#"import("@burrow/ui").UsageEvent"#);
    assert_eq!(Via::name(&cfg), r#"import("@burrow/ui").UsageVia"#);
    assert_eq!(
        LaunchHow::name(&cfg),
        r#"import("@burrow/ui").UsageLaunchHow"#
    );
    assert_eq!(
        WindowAction::name(&cfg),
        r#"import("@burrow/ui").UsageWindowAction"#
    );
    assert_eq!(
        OverlayAction::name(&cfg),
        r#"import("@burrow/ui").UsageOverlayAction"#
    );
}

#[test]
fn a_named_command_keeps_every_segment_its_namer_returns() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.name_commands_by(|id| Some(id.to_string()));
    log.record(command("view:zoom:in"));
    log.close();
    assert_eq!(ids(dir.path()), [json!("view:zoom:in")]);
}

#[test]
fn events_past_the_budget_of_a_minute_are_dropped() {
    let dir = tempfile::tempdir().unwrap();
    let events = (0..MAX_EVENTS_PER_MINUTE + 50)
        .map(|_| UsageEvent::View {
            route: "list/board".into(),
        })
        .collect();
    let written = record_and_close(dir.path(), events);
    // A minute may turn during the loop and open a fresh budget.
    assert!(written.len() >= MAX_EVENTS_PER_MINUTE, "{}", written.len());
    assert!(
        written.len() < MAX_EVENTS_PER_MINUTE + 50,
        "{}",
        written.len()
    );
}

#[test]
fn dropping_the_log_writes_what_is_queued() {
    let dir = tempfile::tempdir().unwrap();
    let log = started(dir.path(), true);
    log.record(UsageEvent::Quit);
    drop(log);
    assert_eq!(lines(dir.path()).len(), 1);
}

#[test]
fn a_line_torn_by_a_crash_does_not_swallow_the_next_one() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(month_file(dir.path()), "{\"v\":1,\"at\":\"2026-").unwrap();
    let log = started(dir.path(), true);
    log.record(UsageEvent::Quit);
    log.close();
    let text = std::fs::read_to_string(month_file(dir.path())).unwrap();
    let last: Value = serde_json::from_str(text.lines().last().unwrap()).unwrap();
    assert_eq!(last["event"], json!("quit"));
}
