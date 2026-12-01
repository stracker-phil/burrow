use std::collections::BTreeSet;

use super::*;

#[derive(Default)]
struct Fake {
    known: BTreeSet<&'static str>,
    disabled: BTreeSet<&'static str>,
    checked: BTreeSet<&'static str>,
}

impl Fake {
    fn knowing(ids: &[&'static str]) -> Self {
        Self {
            known: ids.iter().copied().collect(),
            ..Self::default()
        }
    }

    fn disabling(mut self, id: &'static str) -> Self {
        self.disabled.insert(id);
        self
    }

    fn checking(mut self, id: &'static str) -> Self {
        self.checked.insert(id);
        self
    }
}

impl CommandStatus for Fake {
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

fn item(label: &str, command: &str) -> Entry {
    Entry::Item(Item::new(label, command))
}

fn planned(label: &str, command: &str) -> PlannedEntry {
    PlannedEntry::Item(planned_item_of(label, command))
}

fn planned_item_of(label: &str, command: &str) -> PlannedItem {
    PlannedItem {
        command: command.into(),
        label: label.into(),
        accelerator: None,
        check: false,
        enabled: true,
        checked: false,
    }
}

fn plan_of(menus: &[MenuSpec], status: &Fake) -> Plan {
    plan(menus, status, &KeyOverrides::new())
}

fn one_menu(entries: Vec<Entry>, status: &Fake) -> Vec<PlannedEntry> {
    let planned = plan_of(&[MenuSpec::new("Menu", entries)], status);
    planned
        .menus
        .into_iter()
        .next()
        .map(|menu| menu.entries)
        .unwrap_or_default()
}

fn plan_with(items: Vec<PlannedItem>) -> Plan {
    Plan {
        menus: vec![PlannedMenu {
            title: "Menu".into(),
            entries: items.into_iter().map(PlannedEntry::Item).collect(),
        }],
    }
}

#[test]
fn an_item_of_an_unknown_command_is_left_out() {
    let status = Fake::knowing(&["app:a"]);

    let entries = one_menu(vec![item("A", "app:a"), item("X", "app:x")], &status);

    assert_eq!(entries, vec![planned("A", "app:a")]);
}

#[test]
fn separators_never_stand_first_last_or_doubled() {
    let status = Fake::knowing(&["app:a", "app:b"]);

    let entries = one_menu(
        vec![
            Entry::Separator,
            item("A", "app:a"),
            Entry::Separator,
            item("X", "app:x"),
            Entry::Separator,
            item("B", "app:b"),
            Entry::Separator,
        ],
        &status,
    );

    assert_eq!(
        entries,
        vec![
            planned("A", "app:a"),
            PlannedEntry::Separator,
            planned("B", "app:b")
        ]
    );
}

#[test]
fn a_group_of_only_unknown_commands_leaves_no_doubled_separator() {
    let status = Fake::knowing(&["app:a", "app:b"]);
    let menu = MenuSpec::grouped(
        "Menu",
        [
            vec![item("A", "app:a")],
            vec![item("X", "app:x"), item("Y", "app:y")],
            vec![item("B", "app:b")],
        ],
    );

    let planned_menu = plan_of(&[menu], &status);

    assert_eq!(
        planned_menu.menus[0].entries,
        vec![
            planned("A", "app:a"),
            PlannedEntry::Separator,
            planned("B", "app:b")
        ]
    );
}

#[test]
fn a_menu_with_nothing_left_is_gone() {
    let status = Fake::knowing(&["app:a"]);
    let menus = [
        MenuSpec::new("Empty", [item("X", "app:x"), Entry::Separator]),
        MenuSpec::new("Kept", [item("A", "app:a")]),
    ];

    let result = plan_of(&menus, &status);

    assert_eq!(
        result
            .menus
            .iter()
            .map(|m| m.title.as_str())
            .collect::<Vec<_>>(),
        vec!["Kept"]
    );
}

#[test]
fn native_entries_and_their_texts_stay_in_place() {
    let status = Fake::knowing(&["app:a"]);

    let entries = one_menu(
        vec![
            Native::About.into(),
            Entry::Separator,
            item("A", "app:a"),
            Native::Quit.with_text("Beenden"),
        ],
        &status,
    );

    assert_eq!(
        entries,
        vec![
            PlannedEntry::Native(Native::About, None),
            PlannedEntry::Separator,
            planned("A", "app:a"),
            PlannedEntry::Native(Native::Quit, Some("Beenden".into())),
        ]
    );
}

#[test]
fn an_item_takes_enabled_from_the_status_and_checked_only_when_it_is_a_check_item() {
    let status = Fake::knowing(&["app:plain", "app:check", "app:off"])
        .checking("app:plain")
        .checking("app:check")
        .disabling("app:off");
    let menu = MenuSpec::new(
        "Menu",
        [
            item("Plain", "app:plain"),
            Entry::Item(Item::new("Check", "app:check").check()),
            item("Off", "app:off"),
        ],
    );

    let result = plan_of(&[menu], &status);

    let states: Vec<_> = result
        .items()
        .map(|(_, i)| (i.command.as_str(), i.check, i.enabled, i.checked))
        .collect();
    assert_eq!(
        states,
        vec![
            ("app:plain", false, true, false),
            ("app:check", true, true, true),
            ("app:off", false, false, false),
        ]
    );
}

#[test]
fn the_accelerator_comes_from_the_default_key_unless_the_owner_chose_another() {
    let status = Fake::knowing(&["app:a"]);
    let menu = MenuSpec::new(
        "Menu",
        [Entry::Item(Item::new("A", "app:a").key("Mod+Shift+K"))],
    );
    let cases: [(Option<Option<&str>>, Option<&str>); 5] = [
        (None, Some("CmdOrCtrl+Shift+K")),
        (Some(Some("Mod+J")), Some("CmdOrCtrl+J")),
        (Some(None), None),
        (Some(Some("not a chord")), None),
        (Some(Some("J")), None),
    ];

    for (chosen, expected) in cases {
        let mut overrides = KeyOverrides::new();
        if let Some(binding) = chosen {
            overrides.insert("app:a".into(), binding.map(String::from));
        }

        let result = plan(std::slice::from_ref(&menu), &status, &overrides);

        assert_eq!(
            result.item("app:a").unwrap().accelerator.as_deref(),
            expected,
            "{chosen:?}"
        );
    }
}

#[test]
fn items_lists_command_items_in_menu_order_with_menu_titles() {
    let status = Fake::knowing(&["app:a", "app:b", "app:c"]);
    let menus = [
        MenuSpec::new(
            "File",
            [item("A", "app:a"), Entry::Separator, Native::Quit.into()],
        ),
        MenuSpec::new("View", [item("B", "app:b"), item("C", "app:c")]),
    ];

    let result = plan_of(&menus, &status);

    let listed: Vec<_> = result
        .items()
        .map(|(title, i)| (title, i.command.as_str()))
        .collect();
    assert_eq!(
        listed,
        vec![("File", "app:a"), ("View", "app:b"), ("View", "app:c")]
    );
}

#[test]
fn item_finds_the_first_item_of_a_command() {
    let status = Fake::knowing(&["app:a"]);
    let menus = [
        MenuSpec::new("File", [item("First", "app:a")]),
        MenuSpec::new("View", [item("Second", "app:a")]),
    ];

    let result = plan_of(&menus, &status);

    assert_eq!(result.item("app:a").unwrap().label, "First");
    assert_eq!(result.item("app:none"), None);
}

#[test]
fn an_equal_plan_updates_in_place_without_changes() {
    let shown = plan_with(vec![planned_item_of("A", "app:a")]);

    assert_eq!(shown.update_from(&shown.clone()), Update::InPlace(vec![]));
}

#[test]
fn state_differences_become_changes_of_only_the_items_that_differ() {
    let shown = plan_with(vec![
        planned_item_of("A", "app:a"),
        planned_item_of("B", "app:b"),
        planned_item_of("C", "app:c"),
        planned_item_of("D", "app:d"),
    ]);
    let next = plan_with(vec![
        PlannedItem {
            enabled: false,
            ..planned_item_of("A", "app:a")
        },
        PlannedItem {
            checked: true,
            ..planned_item_of("B", "app:b")
        },
        PlannedItem {
            enabled: false,
            checked: true,
            ..planned_item_of("C", "app:c")
        },
        planned_item_of("D", "app:d"),
    ]);

    assert_eq!(
        next.update_from(&shown),
        Update::InPlace(vec![
            ItemChange {
                command: "app:a".into(),
                enabled: Some(false),
                checked: None
            },
            ItemChange {
                command: "app:b".into(),
                enabled: None,
                checked: Some(true)
            },
            ItemChange {
                command: "app:c".into(),
                enabled: Some(false),
                checked: Some(true)
            },
        ])
    );
}

#[test]
fn a_difference_beyond_state_asks_for_a_rebuild() {
    let base = || planned_item_of("A", "app:a");
    let shown = plan_with(vec![base(), planned_item_of("B", "app:b")]);
    let native_menu = |text: Option<&str>| Plan {
        menus: vec![PlannedMenu {
            title: "Menu".into(),
            entries: vec![PlannedEntry::Native(Native::Quit, text.map(String::from))],
        }],
    };
    let cases: Vec<(&str, Plan)> = vec![
        (
            "label",
            plan_with(vec![
                PlannedItem {
                    label: "Other".into(),
                    ..base()
                },
                planned_item_of("B", "app:b"),
            ]),
        ),
        (
            "accelerator",
            plan_with(vec![
                PlannedItem {
                    accelerator: Some("CmdOrCtrl+K".into()),
                    ..base()
                },
                planned_item_of("B", "app:b"),
            ]),
        ),
        (
            "order",
            plan_with(vec![planned_item_of("B", "app:b"), base()]),
        ),
        ("removed item", plan_with(vec![base()])),
        (
            "added item",
            plan_with(vec![
                base(),
                planned_item_of("B", "app:b"),
                planned_item_of("C", "app:c"),
            ]),
        ),
        (
            "check kind",
            plan_with(vec![
                PlannedItem {
                    check: true,
                    ..base()
                },
                planned_item_of("B", "app:b"),
            ]),
        ),
        (
            "menu title",
            Plan {
                menus: vec![PlannedMenu {
                    title: "Other".into(),
                    ..shown.menus[0].clone()
                }],
            },
        ),
        (
            "menu count",
            Plan {
                menus: vec![shown.menus[0].clone(), shown.menus[0].clone()],
            },
        ),
        ("no menus", Plan::default()),
    ];

    for (what, next) in cases {
        assert_eq!(next.update_from(&shown), Update::Rebuild, "{what}");
    }
    assert_eq!(
        native_menu(None).update_from(&shown),
        Update::Rebuild,
        "native replaces item"
    );
    assert_eq!(
        native_menu(Some("Beenden")).update_from(&native_menu(None)),
        Update::Rebuild,
        "native text"
    );
    assert_eq!(
        native_menu(None).update_from(&native_menu(None)),
        Update::InPlace(vec![]),
        "same native"
    );
}

#[test]
fn a_command_becoming_unknown_asks_for_a_rebuild() {
    let menu = MenuSpec::new("Menu", [item("A", "app:a"), item("B", "app:b")]);
    let shown = plan_of(
        std::slice::from_ref(&menu),
        &Fake::knowing(&["app:a", "app:b"]),
    );

    let next = plan_of(std::slice::from_ref(&menu), &Fake::knowing(&["app:a"]));

    assert_eq!(next.update_from(&shown), Update::Rebuild);
}
