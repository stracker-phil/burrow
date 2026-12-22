use std::collections::BTreeSet;
use std::sync::Mutex;

use super::*;
use crate::menu::{Item, MenuSpec};

#[derive(Default)]
struct Status(BTreeSet<&'static str>);

impl CommandStatus for Status {
    fn knows(&self, id: &str) -> bool {
        self.0.contains(id)
    }

    fn is_enabled(&self, id: &str) -> bool {
        self.knows(id)
    }

    fn is_checked(&self, _: &str) -> bool {
        false
    }
}

fn menus() -> Vec<MenuSpec> {
    vec![MenuSpec::new(
        "Garden",
        [Item::new("Water", "garden.water").key("Mod+Shift+W").into()],
    )]
}

fn status() -> Status {
    Status(["garden.water"].into())
}

#[test]
fn the_owners_binding_and_the_paused_keys_reach_the_plan() {
    let bindings = Arc::new(Mutex::new(KeyOverrides::new()));
    let source = Arc::clone(&bindings);
    let bar = MenuBar::new().with_keys(move || source.lock().unwrap().clone());
    let status = status();
    let accelerator = |plan: &Plan| plan.item("garden.water").unwrap().accelerator.clone();

    assert_eq!(
        accelerator(&bar.plan(&menus(), &status)).as_deref(),
        Some("CmdOrCtrl+Shift+W")
    );

    bindings
        .lock()
        .unwrap()
        .insert("garden.water".into(), Some("Mod+Alt+W".into()));
    assert_eq!(
        accelerator(&bar.plan(&menus(), &status)).as_deref(),
        Some("CmdOrCtrl+Alt+W")
    );

    bar.pause_keys(true);
    assert_eq!(accelerator(&bar.plan(&menus(), &status)), None);
}

#[test]
fn a_bar_without_a_key_source_keeps_the_tables_keys() {
    let bar = MenuBar::new();

    let plan = bar.plan(&menus(), &status());

    assert_eq!(
        plan.item("garden.water").unwrap().key.as_deref(),
        Some("Mod+Shift+W")
    );
}

#[test]
fn pausing_the_keys_says_whether_it_changed_anything() {
    let bar = MenuBar::new();
    assert!(!bar.keys_paused());

    assert!(bar.pause_keys(true));
    assert!(bar.keys_paused());
    assert!(!bar.pause_keys(true));

    assert!(bar.pause_keys(false));
    assert!(!bar.keys_paused());
    assert!(!bar.pause_keys(false));
}

#[test]
fn a_window_that_loses_the_focus_or_goes_away_wakes_resting_keys() {
    for event in [WindowEvent::Focused(false), WindowEvent::Destroyed] {
        let bar = MenuBar::new();
        bar.pause_keys(true);

        assert!(bar.wake_keys_on(&event), "{event:?}");
        assert!(!bar.keys_paused(), "{event:?}");
        assert!(!bar.wake_keys_on(&event), "{event:?}");
    }
}

#[test]
fn a_window_that_gains_the_focus_leaves_resting_keys_resting() {
    let bar = MenuBar::new();
    bar.pause_keys(true);

    assert!(!bar.wake_keys_on(&WindowEvent::Focused(true)));
    assert!(bar.keys_paused());
}
