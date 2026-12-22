//! The log in one call: one test, since the logger and the panic hook are global to the process. The log
//! folder is a temporary home's, never the owner's.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use log::LevelFilter;
use tauri::test::{mock_builder, mock_context, noop_assets};

fn read(path: &Path) -> String {
    log::logger().flush();
    fs::read_to_string(path).unwrap_or_default()
}

#[test]
fn records_from_before_the_builder_panics_and_one_routed_target_reach_their_private_files() {
    let home = tempfile::tempdir().unwrap();
    // SAFETY: the only test of this binary, before any other thread runs.
    unsafe { std::env::set_var("HOME", home.path()) };

    burrow_tauri::log::start(LevelFilter::Info);
    log::warn!("Cannot listen on the demo socket");
    log::debug!("A detail below the level");

    let mut context = mock_context(noop_assets());
    context.config_mut().identifier = "com.example.demo".into();
    let builder = burrow_tauri::log::log_builder_routing("demo-sent", "sent");
    let _app = mock_builder()
        .plugin(burrow_tauri::log::plugin_with(builder, LevelFilter::Info))
        .build(context)
        .expect("the mock app builds");

    log::info!("Opened the demo garden");
    log::info!(target: "demo-sent", "Sent a note to example.com");
    std::thread::Builder::new()
        .name("demo-worker".into())
        .spawn(|| panic!("the demo pump failed"))
        .unwrap()
        .join()
        .expect_err("the thread panicked");

    let dir = home.path().join("Library/Logs/com.example.demo");
    let app_log = read(&dir.join("test.log"));
    let sent_log = read(&dir.join("sent.log"));

    assert!(
        app_log.contains("Cannot listen on the demo socket"),
        "{app_log}"
    );
    assert!(!app_log.contains("A detail below the level"), "{app_log}");
    assert!(app_log.contains("Opened the demo garden"), "{app_log}");
    let panic_line = app_log
        .lines()
        .find(|line| line.contains("the demo pump failed"))
        .expect("the panic is logged");
    assert!(panic_line.contains("demo-worker"), "{panic_line}");
    assert!(panic_line.contains("tests/log.rs:"), "{panic_line}");

    assert!(
        sent_log.contains("Sent a note to example.com"),
        "{sent_log}"
    );
    assert!(!app_log.contains("Sent a note"), "{app_log}");

    let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&dir), 0o700);
    assert_eq!(mode(&dir.join("test.log")), 0o600);
    assert_eq!(mode(&dir.join("sent.log")), 0o600);
}
