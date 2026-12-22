//! The app's `burrow_core::usage::UsageLog` as Tauri state. Every call is a no-op while none is managed, so
//! an app turns the log off by leaving out `manage`.

use std::io;
use std::path::PathBuf;

use burrow_core::usage::{LaunchHow, UsageEvent, UsageLog, UsageSource, Via};
use tauri::{AppHandle, Manager, Runtime};

/// Starts the log in `<app log dir>/usage` and manages it; without a log folder nothing is recorded.
pub fn manage<R: Runtime>(app: &AppHandle<R>, source: UsageSource, enabled: bool) {
    match app.path().app_log_dir() {
        Ok(logs) => {
            app.manage(UsageLog::start(logs.join("usage"), source, enabled));
        }
        Err(e) => log::warn!("The usage log doesn't record: no log folder ({e})"),
    }
}

/// Names every recorded command through `name` (`UsageLog::name_commands_by`), e.g.
/// `|id| bus.registered_id(id).map(Into::into)`.
pub fn name_commands_by<R: Runtime>(
    app: &AppHandle<R>,
    name: impl Fn(&str) -> Option<String> + Send + Sync + 'static,
) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.name_commands_by(name);
    }
}

/// Records `event` when the log is on.
pub fn record<R: Runtime>(app: &AppHandle<R>, event: UsageEvent) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.record(event);
    }
}

/// Records a command the owner ran from outside the page (menu bar, tray, link, CLI).
pub fn record_command<R: Runtime>(app: &AppHandle<R>, id: &str, via: Via) {
    record(
        app,
        UsageEvent::Command {
            id: id.to_string(),
            via,
        },
    );
}

/// Records what the page saw, through the cleaning a page event gets (`UsageLog::record_from_page`); the
/// body of the app's `usage_record` command.
pub fn record_from_page<R: Runtime>(app: &AppHandle<R>, event: UsageEvent) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.record_from_page(event);
    }
}

/// Starts or stops recording at once (Settings → Privacy).
pub fn set_enabled<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.set_enabled(on);
    }
}

/// The usage log's folder, created 0700 if missing, for the app to show in Finder; `NotFound` while no
/// log is managed.
pub fn folder<R: Runtime>(app: &AppHandle<R>) -> io::Result<PathBuf> {
    let log = app
        .try_state::<UsageLog>()
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "no usage log"))?;
    burrow_core::fs::create_private_dir(log.dir())?;
    Ok(log.dir().to_path_buf())
}

/// How a plain start came about: typed in a terminal, `--hidden` from the login item, else Finder, the
/// Dock or Spotlight. A CLI request that starts the app is `LaunchHow::Cli` at its call site.
pub fn launch_how(asked_hidden: bool, typed_in_a_terminal: bool) -> LaunchHow {
    if typed_in_a_terminal {
        LaunchHow::Cli
    } else if asked_hidden {
        LaunchHow::Login
    } else {
        LaunchHow::Dock
    }
}

/// Writes the queued events; called at quit.
pub fn close<R: Runtime>(app: &AppHandle<R>) {
    if let Some(log) = app.try_state::<UsageLog>() {
        log.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use burrow_core::usage::Via;

    const SOURCE: UsageSource = UsageSource {
        app: "demo",
        build: "1.0.0",
    };

    fn lines_in(dir: &std::path::Path) -> Vec<serde_json::Value> {
        let file = std::fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .find(|path| path.extension().is_some_and(|ext| ext == "jsonl"))
            .expect("the month file");
        std::fs::read_to_string(file)
            .unwrap()
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    #[test]
    fn a_launch_is_classified_by_who_started_it() {
        for (asked_hidden, in_terminal, expected) in [
            (false, false, LaunchHow::Dock),
            (true, false, LaunchHow::Login),
            (false, true, LaunchHow::Cli),
            (true, true, LaunchHow::Cli),
        ] {
            assert_eq!(
                launch_how(asked_hidden, in_terminal),
                expected,
                "hidden {asked_hidden}, terminal {in_terminal}"
            );
        }
    }

    #[test]
    fn the_wrappers_do_nothing_without_a_managed_log_and_there_is_no_folder() {
        let app = tauri::test::mock_app();

        record_command(app.handle(), "demo:open", Via::Menu);
        record_from_page(app.handle(), UsageEvent::Quit);
        set_enabled(app.handle(), false);

        assert_eq!(
            folder(app.handle()).unwrap_err().kind(),
            io::ErrorKind::NotFound
        );
    }

    #[test]
    fn a_command_from_outside_the_page_is_recorded_with_its_way_in() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        app.manage(UsageLog::start(dir.path().to_path_buf(), SOURCE, true));

        record_command(app.handle(), "demo:open", Via::Tray);
        close(app.handle());

        let lines = lines_in(dir.path());
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0]["event"], "command");
        assert_eq!(lines[0]["id"], "demo:open");
        assert_eq!(lines[0]["via"], "tray");
    }

    #[test]
    fn nothing_is_recorded_while_turned_off() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        app.manage(UsageLog::start(dir.path().to_path_buf(), SOURCE, true));

        set_enabled(app.handle(), false);
        record_command(app.handle(), "demo:open", Via::Menu);
        set_enabled(app.handle(), true);
        record_command(app.handle(), "demo:close", Via::Menu);
        close(app.handle());

        let lines = lines_in(dir.path());
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0]["id"], "demo:close");
    }

    #[test]
    fn the_folder_is_created_private() {
        use std::os::unix::fs::PermissionsExt;

        let dir = tempfile::tempdir().unwrap();
        let logs = dir.path().join("usage");
        let app = tauri::test::mock_app();
        app.manage(UsageLog::start(logs.clone(), SOURCE, true));

        let shown = folder(app.handle()).unwrap();

        assert_eq!(shown, logs);
        let mode = std::fs::metadata(&logs).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o700);
    }

    #[test]
    fn naming_recording_and_closing_complete_without_a_managed_log() {
        let app = tauri::test::mock_app();

        name_commands_by(app.handle(), |_| None);
        record(app.handle(), UsageEvent::Quit);
        close(app.handle());
    }

    #[test]
    fn a_managed_log_records_through_the_helpers_and_a_refused_command_leaves_no_line() {
        let dir = tempfile::tempdir().unwrap();
        let app = tauri::test::mock_app();
        app.manage(UsageLog::start(dir.path().to_path_buf(), SOURCE, true));

        name_commands_by(app.handle(), |_| None);
        record(
            app.handle(),
            UsageEvent::Command {
                id: "demo:open".into(),
                via: Via::Palette,
            },
        );
        record(app.handle(), UsageEvent::Quit);
        close(app.handle());

        let file = std::fs::read_dir(dir.path())
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .find(|path| path.extension().is_some_and(|ext| ext == "jsonl"))
            .expect("the month file");
        let lines: Vec<serde_json::Value> = std::fs::read_to_string(file)
            .unwrap()
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0]["event"], "quit");
    }
}
