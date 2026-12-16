use std::collections::BTreeSet;

use super::super::shortcuts::{KeyRefusal, MenuShortcut};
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
        key_hint: None,
        takes_key: true,
        default_key: None,
        key: None,
        action: false,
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
        reserved: Vec::new(),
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
fn a_flat_menu_plans_with_an_empty_title_and_its_items() {
    let status = Fake::knowing(&["app:a", "app:b"]);
    let menu = MenuSpec::flat([item("A", "app:a"), Entry::Separator, item("B", "app:b")]);

    let result = plan_of(&[menu], &status);

    assert_eq!(result.menus.len(), 1);
    assert_eq!(result.menus[0].title, "");
    assert_eq!(
        result.menus[0].entries,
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
                ..ItemChange::default()
            },
            ItemChange {
                command: "app:b".into(),
                checked: Some(true),
                ..ItemChange::default()
            },
            ItemChange {
                command: "app:c".into(),
                enabled: Some(false),
                checked: Some(true),
                ..ItemChange::default()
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
        reserved: Vec::new(),
    };
    let cases: Vec<(&str, Plan)> = vec![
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
                reserved: Vec::new(),
            },
        ),
        (
            "menu count",
            Plan {
                menus: vec![shown.menus[0].clone(), shown.menus[0].clone()],
                reserved: Vec::new(),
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

fn submenu_entry(id: &str, title: &str, entries: Vec<Entry>) -> Entry {
    Entry::Submenu(Submenu::new(id, title, entries))
}

fn planned_submenu(id: &str, title: &str, entries: Vec<PlannedEntry>) -> PlannedEntry {
    PlannedEntry::Submenu(PlannedSubmenu {
        id: id.into(),
        title: title.into(),
        entries,
    })
}

fn bar(entries: Vec<PlannedEntry>) -> Plan {
    Plan {
        menus: vec![PlannedMenu {
            title: "Menu".into(),
            entries,
        }],
        reserved: Vec::new(),
    }
}

fn with_override(command: &str, binding: Option<&str>) -> KeyOverrides {
    let mut overrides = KeyOverrides::new();
    overrides.insert(command.into(), binding.map(String::from));
    overrides
}

fn paused(menus: &[MenuSpec], status: &Fake, overrides: &KeyOverrides) -> Plan {
    super::plan_with(menus, status, overrides, PlanOptions { keys_paused: true })
}

fn single_item(item: Item, overrides: &KeyOverrides) -> PlannedItem {
    let status = Fake::knowing(&["app:a"]);
    let menu = MenuSpec::new("Menu", [Entry::Item(item)]);
    plan(&[menu], &status, overrides)
        .item("app:a")
        .unwrap()
        .clone()
}

#[test]
fn a_submenu_plans_its_entries_by_the_rules_of_a_menu() {
    let status = Fake::knowing(&["app:a", "app:b"]);

    let entries = one_menu(
        vec![submenu_entry(
            "recent",
            "Recent",
            vec![
                Entry::Separator,
                item("A", "app:a"),
                Entry::Separator,
                item("X", "app:x"),
                Entry::Separator,
                item("B", "app:b"),
                Entry::Separator,
            ],
        )],
        &status,
    );

    assert_eq!(
        entries,
        vec![planned_submenu(
            "recent",
            "Recent",
            vec![
                planned("A", "app:a"),
                PlannedEntry::Separator,
                planned("B", "app:b")
            ]
        )]
    );
}

#[test]
fn an_empty_submenu_is_left_out_unless_it_has_an_empty_text() {
    let status = Fake::knowing(&["app:a"]);
    let entries =
        |submenu: Submenu| one_menu(vec![item("A", "app:a"), Entry::Submenu(submenu)], &status);

    assert_eq!(
        entries(Submenu::new("recent", "Recent", [item("X", "app:x")])),
        vec![planned("A", "app:a")]
    );
    assert_eq!(
        entries(Submenu::new("recent", "Recent", []).empty("No Recent Items")),
        vec![
            planned("A", "app:a"),
            planned_submenu(
                "recent",
                "Recent",
                vec![PlannedEntry::Placeholder("No Recent Items".into())]
            )
        ]
    );
}

#[test]
fn checked_decides_the_checkmark_whatever_the_bus_says() {
    let status = Fake::knowing(&["app:a", "app:b"]).checking("app:a");
    let menu = MenuSpec::new(
        "Menu",
        [
            Entry::Item(Item::new("A", "app:a").checked(false)),
            Entry::Item(Item::new("B", "app:b").checked(true)),
        ],
    );

    let result = plan_of(&[menu], &status);

    let marks: Vec<_> = result.items().map(|(_, i)| (i.check, i.checked)).collect();
    assert_eq!(marks, vec![(true, false), (true, true)]);
}

#[test]
fn a_plain_check_item_asks_the_bus_for_its_checkmark() {
    let status = Fake::knowing(&["app:a", "app:b"]).checking("app:a");
    let menu = MenuSpec::new(
        "Menu",
        [
            Entry::Item(Item::new("A", "app:a").check()),
            Entry::Item(Item::new("B", "app:b").check()),
        ],
    );

    let result = plan_of(&[menu], &status);

    let marks: Vec<_> = result.items().map(|(_, i)| i.checked).collect();
    assert_eq!(marks, vec![true, false]);
}

#[test]
fn an_item_without_a_key_has_none_even_when_the_owner_bound_one() {
    let item = Item::new("Quit", "app:a").key("Mod+Q").no_key();

    let planned = single_item(item, &with_override("app:a", Some("Mod+J")));

    assert_eq!(
        planned,
        PlannedItem {
            takes_key: false,
            ..planned_item_of("Quit", "app:a")
        }
    );
}

#[test]
fn a_key_the_menu_cannot_carry_gives_no_accelerator_and_not_the_default() {
    let item = Item::new("Copy Value", "app:a").key("Mod+K");

    let planned = single_item(item, &with_override("app:a", Some("Y")));

    assert_eq!(planned.accelerator, None);
    assert_eq!(planned.key.as_deref(), Some("Y"));
    assert_eq!(planned.default_key.as_deref(), Some("Mod+K"));
}

#[test]
fn a_key_the_menu_cannot_carry_is_shown_after_the_label() {
    for (binding, hint) in [("Y", "Y"), ("Shift+Y", "⇧Y")] {
        let item = Item::new("Copy Value", "app:a");

        let planned = single_item(item, &with_override("app:a", Some(binding)));

        assert_eq!(planned.key_hint.as_deref(), Some(hint), "{binding}");
        assert_eq!(planned.text(), format!("Copy Value ({hint})"), "{binding}");
    }
}

#[test]
fn an_item_with_a_menu_key_or_none_shows_only_its_label() {
    for key in [Some("Mod+K"), None] {
        let mut item = Item::new("Copy Value", "app:a");
        item.key = key.map(String::from);

        let planned = single_item(item, &KeyOverrides::new());

        assert_eq!(planned.key_hint, None, "{key:?}");
        assert_eq!(planned.text(), "Copy Value", "{key:?}");
    }
}

#[test]
fn a_bare_function_key_is_an_accelerator() {
    let planned = single_item(Item::new("Reload", "app:a").key("F5"), &KeyOverrides::new());

    assert_eq!(planned.accelerator.as_deref(), Some("F5"));
    assert_eq!(planned.key_hint, None);
}

#[test]
fn resting_keys_leave_no_accelerator_and_no_native_entries() {
    let status = Fake::knowing(&["app:a", "app:b"]);
    let menus = [
        MenuSpec::new(
            "File",
            [
                item("X", "app:x"),
                Entry::Item(Item::new("A", "app:a").key("Mod+K")),
                Entry::Item(Item::new("B", "app:b").key("Mod+J")),
                Entry::Separator,
                Native::Quit.into(),
            ],
        ),
        MenuSpec::new("Edit", [Native::Copy.into()]),
        MenuSpec::new("Gone", [item("X", "app:x")]),
    ];
    let overrides = with_override("app:b", Some("Y"));

    let resting = paused(&menus, &status, &overrides);
    let active = plan(&menus, &status, &overrides);

    let titles: Vec<_> = resting.menus.iter().map(|m| m.title.as_str()).collect();
    assert_eq!(titles, vec!["File", "Edit"]);
    assert_eq!(resting.menus[1].entries, Vec::<PlannedEntry>::new());
    assert_eq!(resting.menus[0].entries.len(), 2);
    for command in ["app:a", "app:b"] {
        let (resting, active) = (
            resting.item(command).unwrap(),
            active.item(command).unwrap(),
        );
        assert_eq!(resting.accelerator, None, "{command}");
        assert_eq!(resting.key, active.key, "{command}");
        assert_eq!(resting.default_key, active.default_key, "{command}");
        assert_eq!(resting.key_hint, active.key_hint, "{command}");
    }
    assert_eq!(
        active.item("app:a").unwrap().accelerator.as_deref(),
        Some("CmdOrCtrl+K")
    );
    assert_eq!(
        resting.item("app:b").unwrap().key_hint.as_deref(),
        Some("Y")
    );
}

#[test]
fn a_refilled_submenu_carries_only_its_new_entries() {
    let a = || planned("A", "app:a");
    let shown = bar(vec![
        a(),
        planned_submenu("recent", "Recent", vec![planned("B", "app:b")]),
    ]);
    let next = bar(vec![
        a(),
        planned_submenu(
            "recent",
            "Recent",
            vec![planned("B", "app:b"), planned("C", "app:c")],
        ),
    ]);

    assert_eq!(
        next.update_from(&shown),
        Update::Refill {
            states: vec![],
            submenus: vec![SubmenuChange {
                id: "recent".into(),
                entries: vec![planned("B", "app:b"), planned("C", "app:c")],
            }],
        }
    );
}

#[test]
fn states_outside_a_refilled_submenu_are_set_and_those_inside_are_not() {
    let disabled = |label, command| PlannedItem {
        enabled: false,
        ..planned_item_of(label, command)
    };
    let shown = bar(vec![
        planned("A", "app:a"),
        planned_submenu(
            "recent",
            "Recent",
            vec![planned("B", "app:b"), planned("X", "app:x")],
        ),
    ]);
    let next = bar(vec![
        PlannedEntry::Item(disabled("A", "app:a")),
        planned_submenu(
            "recent",
            "Recent",
            vec![
                PlannedEntry::Item(disabled("B", "app:b")),
                planned("Y", "app:y"),
            ],
        ),
    ]);

    let Update::Refill { states, submenus } = next.update_from(&shown) else {
        panic!("expected a refill");
    };

    assert_eq!(
        states,
        vec![ItemChange {
            command: "app:a".into(),
            enabled: Some(false),
            ..ItemChange::default()
        }]
    );
    assert_eq!(submenus.len(), 1);
}

#[test]
fn a_nested_submenu_that_differs_is_refilled_alone() {
    let outer = |inner: Vec<PlannedEntry>| {
        bar(vec![planned_submenu(
            "outer",
            "Outer",
            vec![
                planned("B", "app:b"),
                planned_submenu("inner", "Inner", inner),
            ],
        )])
    };
    let shown = outer(vec![planned("C", "app:c")]);
    let next = outer(vec![planned("C", "app:c"), planned("D", "app:d")]);

    assert_eq!(
        next.update_from(&shown),
        Update::Refill {
            states: vec![],
            submenus: vec![SubmenuChange {
                id: "inner".into(),
                entries: vec![planned("C", "app:c"), planned("D", "app:d")],
            }],
        }
    );
}

#[test]
fn a_nested_submenu_with_another_title_or_id_refills_its_parent() {
    let outer = |id: &str, title: &str| {
        bar(vec![planned_submenu(
            "outer",
            "Outer",
            vec![planned_submenu(id, title, vec![planned("C", "app:c")])],
        )])
    };
    let shown = outer("inner", "Inner");

    for (id, title) in [("inner", "Other"), ("other", "Inner")] {
        let next = outer(id, title);

        assert_eq!(
            next.update_from(&shown),
            Update::Refill {
                states: vec![],
                submenus: vec![SubmenuChange {
                    id: "outer".into(),
                    entries: vec![planned_submenu(id, title, vec![planned("C", "app:c")])],
                }],
            },
            "{id} {title}"
        );
    }
}

#[test]
fn a_submenu_title_changing_in_a_bar_menu_asks_for_a_rebuild() {
    let with_title = |title: &str| {
        bar(vec![planned_submenu(
            "recent",
            title,
            vec![planned("A", "app:a")],
        )])
    };

    assert_eq!(
        with_title("Other").update_from(&with_title("Recent")),
        Update::Rebuild
    );
}

#[test]
fn a_key_hint_difference_changes_the_text_in_place() {
    let shown = bar(vec![planned("A", "app:a")]);
    let next = bar(vec![PlannedEntry::Item(PlannedItem {
        key_hint: Some("Y".into()),
        ..planned_item_of("A", "app:a")
    })]);

    assert_eq!(
        next.update_from(&shown),
        Update::InPlace(vec![ItemChange {
            command: "app:a".into(),
            text: Some("A (Y)".into()),
            ..ItemChange::default()
        }])
    );
    assert_eq!(
        shown.update_from(&next),
        Update::InPlace(vec![ItemChange {
            command: "app:a".into(),
            text: Some("A".into()),
            ..ItemChange::default()
        }])
    );
}

#[test]
fn a_changed_label_changes_the_text_in_place() {
    let shown = plan_with(vec![
        planned_item_of("A", "app:a"),
        planned_item_of("B", "app:b"),
    ]);
    let next = plan_with(vec![
        PlannedItem {
            label: "Other".into(),
            ..planned_item_of("A", "app:a")
        },
        planned_item_of("B", "app:b"),
    ]);

    assert_eq!(
        next.update_from(&shown),
        Update::InPlace(vec![ItemChange {
            command: "app:a".into(),
            text: Some("Other".into()),
            ..ItemChange::default()
        }])
    );
}

#[test]
fn a_changed_label_and_state_make_one_change() {
    let shown = plan_with(vec![PlannedItem {
        check: true,
        ..planned_item_of("Timer", "app:timer")
    }]);
    let next = plan_with(vec![PlannedItem {
        check: true,
        enabled: false,
        checked: true,
        ..planned_item_of("Timer 0:05", "app:timer")
    }]);

    assert_eq!(
        next.update_from(&shown),
        Update::InPlace(vec![ItemChange {
            command: "app:timer".into(),
            enabled: Some(false),
            checked: Some(true),
            text: Some("Timer 0:05".into()),
        }])
    );
}

#[test]
fn a_changed_label_inside_a_submenu_stays_in_place() {
    let submenu = |label: &str| {
        bar(vec![planned_submenu(
            "recent",
            "Recent",
            vec![planned(label, "app:b")],
        )])
    };

    assert_eq!(
        submenu("Renamed").update_from(&submenu("B")),
        Update::InPlace(vec![ItemChange {
            command: "app:b".into(),
            text: Some("Renamed".into()),
            ..ItemChange::default()
        }])
    );
}

#[test]
fn states_changing_inside_an_unchanged_submenu_stay_in_place() {
    let submenu = |enabled: bool, checked: bool| {
        bar(vec![planned_submenu(
            "recent",
            "Recent",
            vec![PlannedEntry::Item(PlannedItem {
                enabled,
                checked,
                ..planned_item_of("B", "app:b")
            })],
        )])
    };

    assert_eq!(
        submenu(false, true).update_from(&submenu(true, false)),
        Update::InPlace(vec![ItemChange {
            command: "app:b".into(),
            enabled: Some(false),
            checked: Some(true),
            ..ItemChange::default()
        }])
    );
}

#[test]
fn pausing_the_keys_rebuilds_when_an_item_has_a_key_or_a_menu_has_a_native_entry() {
    let status = Fake::knowing(&["app:a"]);
    let keyed = [MenuSpec::new(
        "Menu",
        [Entry::Item(Item::new("A", "app:a").key("Mod+K"))],
    )];
    let native = [MenuSpec::new(
        "Menu",
        [item("A", "app:a"), Native::Quit.into()],
    )];
    let neither = [MenuSpec::new("Menu", [item("A", "app:a")])];
    let none = KeyOverrides::new();

    for (what, menus, expected) in [
        ("keyed", &keyed, Update::Rebuild),
        ("native", &native, Update::Rebuild),
        ("neither", &neither, Update::InPlace(vec![])),
    ] {
        let resting = paused(menus, &status, &none);
        let active = plan(menus, &status, &none);

        assert_eq!(resting.update_from(&active), expected, "{what} pausing");
        assert_eq!(active.update_from(&resting), expected, "{what} resuming");
    }
}

#[test]
fn a_menu_shortcut_serializes_in_camel_case_and_round_trips() {
    let shortcut = MenuShortcut {
        menu: "File".into(),
        label: "New".into(),
        command: "app:new".into(),
        default_key: Some("Mod+N".into()),
        key: None,
    };

    let json = serde_json::to_value(&shortcut).unwrap();

    assert_eq!(
        json,
        serde_json::json!({
            "menu": "File",
            "label": "New",
            "command": "app:new",
            "defaultKey": "Mod+N",
            "key": null,
        })
    );
    assert_eq!(
        serde_json::from_value::<MenuShortcut>(json).unwrap(),
        shortcut
    );
}

#[test]
fn shortcuts_list_the_items_that_take_a_key_in_menu_order() {
    let status =
        Fake::knowing(&["app:a", "app:b", "app:c", "app:d", "app:e", "app:q"]).disabling("app:b");
    let menus = [
        MenuSpec::new(
            "File",
            [
                Entry::Item(Item::new("A", "app:a").key("Mod+Shift+K")),
                item("B", "app:b"),
                Entry::Item(Item::new("Q", "app:q").key("Mod+Q").no_key()),
                submenu_entry("recent", "Recent", vec![item("C", "app:c")]),
            ],
        ),
        MenuSpec::new(
            "Edit",
            [
                item("A again", "app:a"),
                Entry::Item(Item::new("E", "app:e").no_key()),
                item("D", "app:d"),
            ],
        ),
    ];
    let overrides = with_override("app:c", Some("Mod+J"));
    let expected =
        |menu: &str, label: &str, command: &str, default: Option<&str>, key: Option<&str>| {
            MenuShortcut {
                menu: menu.into(),
                label: label.into(),
                command: command.into(),
                default_key: default.map(String::from),
                key: key.map(String::from),
            }
        };

    let listed = plan(&menus, &status, &overrides).shortcuts();

    assert_eq!(
        listed,
        vec![
            expected(
                "File",
                "A",
                "app:a",
                Some("Mod+Shift+K"),
                Some("Mod+Shift+K")
            ),
            expected("File", "B", "app:b", None, None),
            expected("File", "C", "app:c", None, Some("Mod+J")),
            expected("Edit", "D", "app:d", None, None),
        ]
    );
    assert_eq!(paused(&menus, &status, &overrides).shortcuts(), listed);
}

fn reserved_table() -> [MenuSpec; 2] {
    [
        MenuSpec::new(
            "App",
            [
                Native::About.into(),
                Native::Hide.into(),
                Native::Quit.into(),
            ],
        ),
        MenuSpec::new(
            "Window",
            [
                item("A", "app:a"),
                Native::Minimize.into(),
                Native::Hide.into(),
            ],
        ),
    ]
}

#[test]
fn a_key_a_native_item_holds_is_refused_for_any_command_in_any_spelling() {
    let status = Fake::knowing(&["app:a"]);
    let menus = reserved_table();

    for shown in [
        plan_of(&menus, &status),
        paused(&menus, &status, &KeyOverrides::new()),
    ] {
        for (command, binding, native) in [
            ("app:a", "Mod+H", Native::Hide),
            ("app:a", "cmd+m", Native::Minimize),
            ("app:none", "Mod+H", Native::Hide),
            ("app:none", "cmd+m", Native::Minimize),
            ("app:none", "cmd+q", Native::Quit),
        ] {
            assert_eq!(
                shown.check_key(command, binding),
                Err(KeyRefusal::Reserved(native)),
                "{command} {binding}"
            );
        }
    }
}

#[test]
fn a_native_item_in_a_submenu_reserves_its_key() {
    let status = Fake::knowing(&["app:a"]);
    let menus = [MenuSpec::new(
        "Menu",
        [
            item("A", "app:a"),
            submenu_entry("more", "More", vec![Native::Hide.into()]),
        ],
    )];

    let shown = plan_of(&menus, &status);

    assert_eq!(shown.reserved, vec![Native::Hide]);
    assert_eq!(
        shown.check_key("app:none", "cmd+h"),
        Err(KeyRefusal::Reserved(Native::Hide))
    );
}

#[test]
fn a_key_no_native_item_of_the_table_holds_is_free() {
    let status = Fake::knowing(&["app:a"]);
    let menus = reserved_table();

    for shown in [
        plan_of(&menus, &status),
        paused(&menus, &status, &KeyOverrides::new()),
    ] {
        assert_eq!(
            shown.check_key("app:none", "cmd+z"),
            Ok("Mod+Z".to_string())
        );
        assert_eq!(
            shown.check_key("app:none", "cmd+shift+z"),
            Ok("Mod+Shift+Z".to_string())
        );
    }
}

#[test]
fn reserved_lists_each_native_with_a_key_once_even_while_the_keys_rest() {
    let status = Fake::knowing(&["app:a"]);
    let menus = reserved_table();
    let expected = vec![Native::Hide, Native::Quit, Native::Minimize];

    assert_eq!(plan_of(&menus, &status).reserved, expected);
    assert_eq!(
        paused(&menus, &status, &KeyOverrides::new()).reserved,
        expected
    );
}

#[test]
fn natives_without_a_key_reserve_nothing() {
    let status = Fake::knowing(&["app:a"]);
    let menus = [MenuSpec::new(
        "Menu",
        [
            Native::About.into(),
            Native::Services.into(),
            Native::ShowAll.into(),
            Native::Maximize.into(),
            Native::BringAllToFront.into(),
            item("A", "app:a"),
        ],
    )];

    assert_eq!(plan_of(&menus, &status).reserved, Vec::<Native>::new());
}

fn lending_table() -> [MenuSpec; 2] {
    [
        MenuSpec::new(
            "File",
            [
                Entry::Item(Item::new("Start Timer", "app:start").key("Mod+Shift+K")),
                submenu_entry(
                    "more",
                    "More",
                    vec![Entry::Item(
                        Item::new("Archive", "app:archive").key("Mod+J"),
                    )],
                ),
            ],
        ),
        MenuSpec::new(
            "Edit",
            [Entry::Item(
                Item::new("Stop Timer", "app:stop").key_of("app:start"),
            )],
        ),
    ]
}

fn lending_status() -> Fake {
    Fake::knowing(&["app:start", "app:archive", "app:stop"])
}

fn borrower_of(menus: &[MenuSpec], overrides: &KeyOverrides, paused_keys: bool) -> PlannedItem {
    let options = PlanOptions {
        keys_paused: paused_keys,
    };
    super::plan_with(menus, &lending_status(), overrides, options)
        .item("app:stop")
        .unwrap()
        .clone()
}

#[test]
fn a_borrowing_item_carries_the_default_key_of_its_lender() {
    let planned = borrower_of(&lending_table(), &KeyOverrides::new(), false);

    assert_eq!(
        planned,
        PlannedItem {
            accelerator: Some("CmdOrCtrl+Shift+K".into()),
            takes_key: false,
            default_key: None,
            key: Some("Mod+Shift+K".into()),
            ..planned_item_of("Stop Timer", "app:stop")
        }
    );
}

#[test]
fn a_borrowing_item_follows_the_owners_binding_for_its_lender() {
    for (binding, accelerator, key) in [
        (Some("Mod+L"), Some("CmdOrCtrl+L"), Some("Mod+L")),
        (None, None, None),
    ] {
        let overrides = with_override("app:start", binding);

        let planned = borrower_of(&lending_table(), &overrides, false);

        assert_eq!(planned.accelerator.as_deref(), accelerator, "{binding:?}");
        assert_eq!(planned.key.as_deref(), key, "{binding:?}");
        assert!(!planned.takes_key, "{binding:?}");
        assert_eq!(planned.default_key, None, "{binding:?}");
    }
}

#[test]
fn a_borrowing_item_ignores_a_binding_the_owner_gave_the_borrower() {
    let overrides = with_override("app:stop", Some("Mod+L"));

    let planned = borrower_of(&lending_table(), &overrides, false);

    assert_eq!(planned.key.as_deref(), Some("Mod+Shift+K"));
}

#[test]
fn a_borrowing_item_finds_a_lender_inside_a_submenu() {
    let mut menus = lending_table();
    menus[1].entries = vec![Entry::Item(
        Item::new("Stop Timer", "app:stop").key_of("app:archive"),
    )];

    let planned = borrower_of(&menus, &KeyOverrides::new(), false);

    assert_eq!(planned.accelerator.as_deref(), Some("CmdOrCtrl+J"));
    assert_eq!(planned.key.as_deref(), Some("Mod+J"));
}

#[test]
fn a_borrowing_item_of_a_lender_the_table_lacks_has_the_owners_binding_or_none() {
    let mut menus = lending_table();
    menus[1].entries = vec![Entry::Item(
        Item::new("Stop Timer", "app:stop").key_of("app:missing"),
    )];

    let without = borrower_of(&menus, &KeyOverrides::new(), false);
    let bound = borrower_of(&menus, &with_override("app:missing", Some("Mod+L")), false);

    assert_eq!((without.accelerator, without.key), (None, None));
    assert_eq!(
        (bound.accelerator.as_deref(), bound.key.as_deref()),
        (Some("CmdOrCtrl+L"), Some("Mod+L"))
    );
}

#[test]
fn a_borrowing_item_with_a_lender_off_the_menu_defaults_to_its_own_key() {
    let menus = [MenuSpec::new(
        "Edit",
        [Entry::Item(
            Item::new("Stop Timer", "app:stop")
                .key("Mod+Shift+K")
                .key_of("app:page"),
        )],
    )];

    let by_default = borrower_of(&menus, &KeyOverrides::new(), false);
    let owner_bound = borrower_of(&menus, &with_override("app:page", Some("Mod+L")), false);
    let owner_cleared = borrower_of(&menus, &with_override("app:page", None), false);

    assert_eq!(
        by_default,
        PlannedItem {
            accelerator: Some("CmdOrCtrl+Shift+K".into()),
            takes_key: false,
            key: Some("Mod+Shift+K".into()),
            ..planned_item_of("Stop Timer", "app:stop")
        }
    );
    assert_eq!(
        (
            owner_bound.accelerator.as_deref(),
            owner_bound.key.as_deref()
        ),
        (Some("CmdOrCtrl+L"), Some("Mod+L"))
    );
    assert_eq!((owner_cleared.accelerator, owner_cleared.key), (None, None));
}

#[test]
fn a_borrowing_item_prefers_the_key_of_a_lender_on_the_menu_to_its_own() {
    let mut menus = lending_table();
    menus[1].entries = vec![Entry::Item(
        Item::new("Stop Timer", "app:stop")
            .key("Mod+J")
            .key_of("app:start"),
    )];

    let planned = borrower_of(&menus, &KeyOverrides::new(), false);

    assert_eq!(planned.key.as_deref(), Some("Mod+Shift+K"));
}

fn status_line_table(item: Item) -> [MenuSpec; 1] {
    [MenuSpec::new("Tray", [item.into(), item_entry_known()])]
}

fn item_entry_known() -> Entry {
    Entry::Item(Item::new("Known", "app:a").key("Mod+K"))
}

#[test]
fn an_action_item_stays_in_the_plan_though_the_bus_does_not_know_it() {
    let menus = status_line_table(Item::action("Status: idle", "tray:status"));

    let shown = plan_of(&menus, &Fake::knowing(&["app:a"]));

    assert_eq!(
        shown.item("tray:status"),
        Some(&PlannedItem {
            takes_key: false,
            action: true,
            ..planned_item_of("Status: idle", "tray:status")
        })
    );
}

#[test]
fn an_action_item_is_enabled_unless_told_otherwise() {
    for (item, expected) in [
        (Item::action("Status", "tray:status"), true),
        (Item::action("Status", "tray:status").enabled(true), true),
        (Item::action("Status", "tray:status").enabled(false), false),
    ] {
        let menus = status_line_table(item);

        let shown = plan_of(&menus, &Fake::knowing(&["app:a"]));

        assert_eq!(shown.item("tray:status").unwrap().enabled, expected);
    }
}

#[test]
fn an_action_item_is_no_command_row_and_takes_no_key() {
    let menus = status_line_table(Item::action("Status", "tray:status"));
    let shown = plan_of(&menus, &Fake::knowing(&["app:a"]));

    let listed: Vec<_> = shown.items().map(|(_, i)| i.command.as_str()).collect();
    let keyed: Vec<_> = shown.shortcuts().into_iter().map(|s| s.command).collect();

    assert_eq!(listed, vec!["app:a"]);
    assert_eq!(keyed, vec!["app:a"]);
    assert_eq!(shown.item("tray:status").unwrap().accelerator, None);
}

#[test]
fn an_item_told_its_enabled_state_ignores_the_bus() {
    let status = Fake::knowing(&["app:a", "app:off"]).disabling("app:off");

    for (command, item, expected) in [
        ("app:a", Item::new("A", "app:a"), true),
        ("app:a", Item::new("A", "app:a").enabled(false), false),
        ("app:off", Item::new("Off", "app:off"), false),
        ("app:off", Item::new("Off", "app:off").enabled(true), true),
    ] {
        let menus = [MenuSpec::new("Menu", [Entry::Item(item)])];

        let shown = plan_of(&menus, &status);

        assert_eq!(shown.item(command).unwrap().enabled, expected, "{command}");
    }
}

#[test]
fn resting_keys_strip_the_accelerator_of_a_borrowing_item() {
    let planned = borrower_of(&lending_table(), &KeyOverrides::new(), true);

    assert_eq!(planned.accelerator, None);
    assert_eq!(planned.key.as_deref(), Some("Mod+Shift+K"));
}

#[test]
fn a_borrowing_item_is_not_offered_for_a_key() {
    let shown = super::plan_with(
        &lending_table(),
        &lending_status(),
        &KeyOverrides::new(),
        PlanOptions::default(),
    );

    let commands: Vec<_> = shown.shortcuts().into_iter().map(|s| s.command).collect();

    assert_eq!(commands, vec!["app:start", "app:archive"]);
}

#[test]
fn a_state_change_of_a_command_with_two_items_asks_for_a_rebuild() {
    let shown = plan_with(vec![
        planned_item_of("A", "app:a"),
        planned_item_of("A again", "app:a"),
    ]);
    let next = plan_with(vec![
        PlannedItem {
            enabled: false,
            ..planned_item_of("A", "app:a")
        },
        PlannedItem {
            enabled: false,
            ..planned_item_of("A again", "app:a")
        },
    ]);

    assert_eq!(next.update_from(&shown), Update::Rebuild);
}

#[test]
fn a_recorded_key_is_accepted_when_a_later_item_of_the_command_takes_one() {
    let menus = [MenuSpec::new(
        "Menu",
        [
            Entry::Item(Item::new("Start", "app:a").no_key()),
            Entry::Item(Item::new("Start again", "app:a")),
        ],
    )];
    let shown = plan_of(&menus, &Fake::knowing(&["app:a"]));

    assert_eq!(shown.check_key("app:a", "cmd+k"), Ok("Mod+K".to_string()));
    assert_eq!(
        shown
            .shortcuts()
            .into_iter()
            .map(|s| s.label)
            .collect::<Vec<_>>(),
        vec!["Start again"]
    );
}

#[test]
fn a_command_whose_items_all_take_no_key_refuses_a_recorded_key() {
    let menus = [MenuSpec::new(
        "Menu",
        [
            Entry::Item(Item::new("Quit", "app:q").no_key()),
            Entry::Item(Item::action("Quit now", "app:q")),
        ],
    )];
    let shown = plan_of(&menus, &Fake::knowing(&["app:q"]));

    assert_eq!(
        shown.check_key("app:q", "cmd+k"),
        Err(KeyRefusal::TakesNoKey)
    );
}

#[test]
fn an_item_that_takes_no_key_borrows_none_even_from_a_lender_with_a_default() {
    let status = Fake::knowing(&["app:start", "app:stop"]);
    for (what, borrower) in [
        (
            "action",
            Item::action("Status", "tray:status").key_of("app:start"),
        ),
        (
            "no_key",
            Item::new("Stop Timer", "app:stop")
                .no_key()
                .key_of("app:start"),
        ),
    ] {
        let command = borrower.command.clone();
        let menus = [MenuSpec::new(
            "Menu",
            [
                Entry::Item(Item::new("Start Timer", "app:start").key("Mod+Shift+K")),
                Entry::Item(borrower),
            ],
        )];

        let shown = plan_of(&menus, &status);

        let planned = shown.item(&command).unwrap();
        assert_eq!(planned.accelerator, None, "{what}");
        assert_eq!(planned.key, None, "{what}");
        assert_eq!(planned.key_hint, None, "{what}");
    }
}

#[test]
fn a_borrowing_item_whose_lender_has_no_key_carries_its_own_key() {
    let menus = [MenuSpec::new(
        "Menu",
        [
            Entry::Item(Item::new("Start Timer", "app:start")),
            Entry::Item(
                Item::new("Stop Timer", "app:stop")
                    .key("Mod+J")
                    .key_of("app:start"),
            ),
        ],
    )];

    let shown = plan_of(&menus, &Fake::knowing(&["app:start", "app:stop"]));

    let planned = shown.item("app:stop").unwrap();
    assert_eq!(planned.accelerator.as_deref(), Some("CmdOrCtrl+J"));
    assert_eq!(planned.key.as_deref(), Some("Mod+J"));
}

#[test]
fn a_reserved_refusal_names_the_native_item() {
    assert_eq!(
        KeyRefusal::Reserved(Native::Hide).to_string(),
        "macOS keeps this key for Hide."
    );
}

#[test]
fn a_recorded_key_is_checked_against_the_commands_menu_item() {
    let status = Fake::knowing(&["app:a", "app:q"]);
    let menus = [MenuSpec::new(
        "Menu",
        [
            item("A", "app:a"),
            Entry::Item(Item::new("Q", "app:q").no_key()),
        ],
    )];
    let shown = plan_of(&menus, &status);

    for (command, binding, expected) in [
        ("app:a", "not a key", Err(KeyRefusal::Unreadable)),
        ("app:none", "not a key", Err(KeyRefusal::Unreadable)),
        ("app:q", "cmd+k", Err(KeyRefusal::TakesNoKey)),
        ("app:a", "Y", Err(KeyRefusal::NotOnMenu("Y".into()))),
        ("app:a", "cmd+k", Ok("Mod+K".to_string())),
        ("app:none", "cmd+k", Ok("Mod+K".to_string())),
        ("app:none", "Y", Ok("Y".to_string())),
    ] {
        assert_eq!(
            shown.check_key(command, binding),
            expected,
            "{command} {binding}"
        );
    }
}
