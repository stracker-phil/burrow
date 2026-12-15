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

    #[test]
    fn record_and_close_do_nothing_without_a_managed_log() {
        let app = tauri::test::mock_app();
        record(app.handle(), UsageEvent::Quit);
        close(app.handle());
        assert!(app.handle().try_state::<UsageLog>().is_none());
    }
}
