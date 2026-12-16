//! The app's `burrow_core::usage::UsageLog` as Tauri state. Every call is a no-op while none is managed, so
//! an app turns the log off by leaving out `manage`.

use burrow_core::usage::{UsageEvent, UsageLog, UsageSource};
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
