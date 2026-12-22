//! `MenuBar` on native menus. AppKit builds menu items on the main thread only, so this runs without
//! libtest's harness, every check in order on the main thread.

use std::collections::BTreeSet;

use tauri::App;
use tauri::menu::MenuItemKind;
use tauri::test::{MockRuntime, mock_app};

use burrow_core::bus::CommandStatus;
use burrow_tauri::menu::{Entry, Item, MenuBar, MenuSpec, Submenu};

#[derive(Default)]
struct Status {
    known: BTreeSet<&'static str>,
    disabled: BTreeSet<&'static str>,
    checked: BTreeSet<&'static str>,
}

impl Status {
    fn knowing(ids: &[&'static str]) -> Self {
        Self {
            known: ids.iter().copied().collect(),
            ..Self::default()
        }
    }
}

impl CommandStatus for Status {
    fn knows(&self, id: &str) -> bool {
        self.known.contains(id)
    }

    fn is_enabled(&self, id: &str) -> bool {
        self.known.contains(id) && !self.disabled.contains(id)
    }

    fn is_checked(&self, id: &str) -> bool {
        self.checked.contains(id)
    }
}

const COMMANDS: &[&str] = &["garden.water", "garden.prune", "view.sidebar"];

fn menus(recent: &[&str]) -> Vec<MenuSpec> {
    let rows = recent
        .iter()
        .map(|name| Entry::Item(Item::action(*name, format!("recent:{name}"))));
    vec![
        MenuSpec::new(
            "Garden",
            [
                Item::new("Water", "garden.water").key("Mod+Shift+W").into(),
                Item::new("Prune", "garden.prune").into(),
                Submenu::new("garden.recent", "Open Recent", rows)
                    .empty("No Recent Items")
                    .into(),
            ],
        ),
        MenuSpec::new(
            "View",
            [Item::new("Sidebar", "view.sidebar").check().into()],
        ),
    ]
}

/// One native line: id, text, enabled, checked (check items only), accelerator-free.
#[derive(Debug, PartialEq)]
struct Line {
    id: String,
    text: String,
    enabled: bool,
    checked: Option<bool>,
}

fn lines(items: Vec<MenuItemKind<MockRuntime>>, out: &mut Vec<Line>) {
    for item in items {
        match item {
            MenuItemKind::Submenu(submenu) => {
                out.push(Line {
                    id: submenu.id().0.clone(),
                    text: submenu.text().unwrap(),
                    enabled: submenu.is_enabled().unwrap(),
                    checked: None,
                });
                lines(submenu.items().unwrap(), out);
            }
            MenuItemKind::MenuItem(item) => out.push(Line {
                id: item.id().0.clone(),
                text: item.text().unwrap(),
                enabled: item.is_enabled().unwrap(),
                checked: None,
            }),
            MenuItemKind::Check(item) => out.push(Line {
                id: item.id().0.clone(),
                text: item.text().unwrap(),
                enabled: item.is_enabled().unwrap(),
                checked: Some(item.is_checked().unwrap()),
            }),
            _ => {}
        }
    }
}

fn shown(app: &App<MockRuntime>) -> Vec<Line> {
    let mut out = Vec::new();
    lines(app.menu().expect("a bar is set").items().unwrap(), &mut out);
    out
}

fn line(id: &str, text: &str, enabled: bool, checked: Option<bool>) -> Line {
    Line {
        id: id.into(),
        text: text.into(),
        enabled,
        checked,
    }
}

fn show(app: &App<MockRuntime>, bar: &MenuBar, recent: &[&str], status: &Status) {
    let turn = bar.begin();
    bar.show(app.handle(), turn, bar.plan(&menus(recent), status));
}

fn find<'a>(lines: &'a [Line], id: &str) -> &'a Line {
    lines.iter().find(|line| line.id == id).expect(id)
}

fn the_first_show_builds_the_bar_from_the_plan() {
    let app = mock_app();
    let bar = MenuBar::new();

    show(&app, &bar, &["Fern"], &Status::knowing(COMMANDS));

    let lines = shown(&app);
    assert_eq!(
        *find(&lines, "garden.water"),
        line("garden.water", "Water", true, None)
    );
    assert_eq!(
        *find(&lines, "recent:Fern"),
        line("recent:Fern", "Fern", true, None)
    );
    assert_eq!(
        *find(&lines, "view.sidebar"),
        line("view.sidebar", "Sidebar", true, Some(false))
    );
}

fn a_state_change_reaches_the_shown_items() {
    let app = mock_app();
    let bar = MenuBar::new();
    show(&app, &bar, &[], &Status::knowing(COMMANDS));

    let mut status = Status::knowing(COMMANDS);
    status.disabled.insert("garden.prune");
    status.checked.insert("view.sidebar");
    show(&app, &bar, &[], &status);

    let lines = shown(&app);
    assert!(!find(&lines, "garden.prune").enabled);
    assert_eq!(find(&lines, "view.sidebar").checked, Some(true));
    assert!(find(&lines, "garden.water").enabled);
}

fn a_submenu_that_follows_the_data_gets_its_new_rows() {
    let app = mock_app();
    let bar = MenuBar::new();
    show(&app, &bar, &["Fern"], &Status::knowing(COMMANDS));

    show(&app, &bar, &["Moss", "Ivy"], &Status::knowing(COMMANDS));
    let ids: Vec<String> = shown(&app).into_iter().map(|line| line.id).collect();
    assert!(ids.contains(&"recent:Moss".to_string()));
    assert!(ids.contains(&"recent:Ivy".to_string()));
    assert!(!ids.contains(&"recent:Fern".to_string()));

    show(&app, &bar, &[], &Status::knowing(COMMANDS));
    let texts: Vec<String> = shown(&app).into_iter().map(|line| line.text).collect();
    assert!(texts.contains(&"No Recent Items".to_string()));
    assert!(!texts.contains(&"Moss".to_string()));
}

fn a_command_the_bus_no_longer_knows_leaves_the_bar() {
    let app = mock_app();
    let bar = MenuBar::new();
    show(&app, &bar, &[], &Status::knowing(COMMANDS));

    show(
        &app,
        &bar,
        &[],
        &Status::knowing(&["garden.water", "view.sidebar"]),
    );

    let ids: Vec<String> = shown(&app).into_iter().map(|line| line.id).collect();
    assert!(!ids.contains(&"garden.prune".to_string()));
    assert!(ids.contains(&"garden.water".to_string()));
}

fn a_plan_older_than_the_shown_one_is_dropped() {
    let app = mock_app();
    let bar = MenuBar::new();
    let old = bar.begin();
    let new = bar.begin();
    let mut status = Status::knowing(COMMANDS);
    status.disabled.insert("garden.water");

    bar.show(app.handle(), new, bar.plan(&menus(&[]), &status));
    bar.show(
        app.handle(),
        old,
        bar.plan(&menus(&[]), &Status::knowing(COMMANDS)),
    );

    assert!(!find(&shown(&app), "garden.water").enabled);
}

fn a_click_puts_back_the_checkmark_the_plan_says() {
    let app = mock_app();
    let bar = MenuBar::new();
    show(&app, &bar, &[], &Status::knowing(COMMANDS));
    let flipped = |app: &App<MockRuntime>| {
        let menu = app.menu().unwrap();
        let mut found = None;
        for item in menu.items().unwrap() {
            if let MenuItemKind::Submenu(submenu) = item
                && let Some(MenuItemKind::Check(check)) = submenu.get("view.sidebar")
            {
                found = Some(check);
            }
        }
        found.expect("the check item")
    };
    // What macOS does to a check item before the app hears of the click.
    flipped(&app).set_checked(true).unwrap();

    bar.clicked(app.handle(), "view.sidebar");

    assert_eq!(find(&shown(&app), "view.sidebar").checked, Some(false));
}

fn main() {
    let checks: [(&str, fn()); 6] = [
        ("first show", the_first_show_builds_the_bar_from_the_plan),
        ("state change", a_state_change_reaches_the_shown_items),
        (
            "submenu rows",
            a_submenu_that_follows_the_data_gets_its_new_rows,
        ),
        (
            "unknown command",
            a_command_the_bus_no_longer_knows_leaves_the_bar,
        ),
        ("older plan", a_plan_older_than_the_shown_one_is_dropped),
        ("click", a_click_puts_back_the_checkmark_the_plan_says),
    ];
    for (name, check) in checks {
        check();
        println!("menu bar: {name} ... ok");
    }
}
