use super::*;
use crate::test_util::temp_config_dir;
use serde_json::json;
use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

fn defaults() -> KeyDefaults {
    KeyDefaults::new([("a", Some("Mod+K")), ("b", Some("Mod+J")), ("c", None)])
}

fn ov(entries: &[(&str, Option<&str>)]) -> KeyOverrides {
    entries
        .iter()
        .map(|(id, binding)| (id.to_string(), binding.map(str::to_string)))
        .collect()
}

fn open(dir: &Path) -> KeybindingsStore {
    KeybindingsStore::open(dir.join("keybindings.json"), &[])
}

fn file_json(dir: &Path) -> serde_json::Value {
    serde_json::from_slice(&fs::read(dir.join("keybindings.json")).unwrap()).unwrap()
}

fn names_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn corrupt_siblings(dir: &Path) -> Vec<String> {
    names_in(dir)
        .into_iter()
        .filter(|n| n.starts_with("keybindings.json.") && n.ends_with(".corrupt"))
        .collect()
}

fn store_with(dir: &Path, content: &str) -> KeybindingsStore {
    fs::write(dir.join("keybindings.json"), content).unwrap();
    open(dir)
}

fn break_saving(dir: &Path) {
    let path = dir.join("keybindings.json");
    fs::remove_file(&path).unwrap();
    fs::create_dir(&path).unwrap();
    fs::write(path.join("inside"), "x").unwrap();
}

mod reading {
    use super::*;

    #[test]
    fn a_missing_file_gives_no_overrides_and_creates_nothing() {
        let dir = temp_config_dir();

        let store = open(dir.path());

        assert_eq!(store.overrides(), KeyOverrides::new());
        assert!(names_in(dir.path()).is_empty());
    }

    #[test]
    fn a_file_in_accelerator_spelling_is_read_as_is_and_rewritten_with_the_next_change() {
        let dir = temp_config_dir();
        let raw = r#"{"a":"CmdOrCtrl+Shift+K","b":null}"#;
        let store = store_with(dir.path(), raw);

        assert_eq!(
            store.overrides(),
            ov(&[("a", Some("Mod+Shift+K")), ("b", None)])
        );
        assert_eq!(
            fs::read_to_string(dir.path().join("keybindings.json")).unwrap(),
            raw
        );

        store
            .apply(&KeyEdit::set("c", "Mod+L"), &defaults())
            .unwrap();

        assert_eq!(
            file_json(dir.path()),
            json!({"a": "Mod+Shift+K", "b": null, "c": "Mod+L"})
        );
    }

    #[test]
    fn unreadable_entries_are_dropped_one_by_one_without_moving_the_file_aside() {
        let dir = temp_config_dir();
        let store = store_with(
            dir.path(),
            r#"{"a":"Mod+K","b":5,"c":["x"],"d":"Mod+Shift","e":"","  ":"Mod+J"}"#,
        );

        assert_eq!(store.overrides(), ov(&[("a", Some("Mod+K"))]));
        assert!(corrupt_siblings(dir.path()).is_empty());
    }

    #[test]
    fn a_file_that_is_not_an_object_is_moved_aside() {
        for content in ["[1,2]", "{ not json"] {
            let dir = temp_config_dir();

            let store = store_with(dir.path(), content);

            assert_eq!(store.overrides(), KeyOverrides::new(), "{content}");
            assert_eq!(corrupt_siblings(dir.path()).len(), 1, "{content}");
        }
    }

    #[test]
    fn renamed_commands_keep_their_binding_under_the_new_id() {
        let dir = temp_config_dir();
        fs::write(dir.path().join("keybindings.json"), r#"{"old":"Mod+J"}"#).unwrap();

        let store = KeybindingsStore::open(dir.path().join("keybindings.json"), &[("old", "new")]);

        assert_eq!(store.overrides(), ov(&[("new", Some("Mod+J"))]));
    }

    #[test]
    fn an_entry_under_the_new_id_wins_over_a_renamed_one() {
        let dir = temp_config_dir();
        fs::write(
            dir.path().join("keybindings.json"),
            r#"{"old":"Mod+J","new":"Mod+L"}"#,
        )
        .unwrap();

        let store = KeybindingsStore::open(dir.path().join("keybindings.json"), &[("old", "new")]);

        assert_eq!(store.overrides(), ov(&[("new", Some("Mod+L"))]));
    }

    #[test]
    fn command_ids_are_trimmed() {
        let dir = temp_config_dir();

        let store = store_with(dir.path(), r#"{" a ":"Mod+J"}"#);

        assert_eq!(store.overrides(), ov(&[("a", Some("Mod+J"))]));
    }

    #[test]
    fn an_unreadable_default_counts_as_no_default() {
        let defaults = KeyDefaults::new([("a", Some("Mod+Shift")), ("b", Some("cmd+j"))]);

        assert_eq!(defaults.of("a"), None);
        assert_eq!(defaults.of("b"), Some("Mod+J"));
        assert_eq!(defaults.of("unknown"), None);
    }
}

mod editing {
    use super::*;

    fn mode_of(path: &Path) -> u32 {
        fs::metadata(path).unwrap().permissions().mode() & 0o777
    }

    #[test]
    fn setting_a_key_saves_it_privately_and_the_same_edit_again_changes_nothing() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        let path = dir.path().join("keybindings.json");

        let first = store.apply(&KeyEdit::set("c", "Mod+L"), &defaults());

        assert!(matches!(first, Ok(true)));
        assert_eq!(file_json(dir.path()), json!({"c": "Mod+L"}));
        assert_eq!(mode_of(&path), 0o600);

        fs::remove_file(&path).unwrap();
        let second = store.apply(&KeyEdit::set("c", "Mod+L"), &defaults());

        assert!(matches!(second, Ok(false)));
        assert!(!path.exists());
    }

    #[test]
    fn setting_the_default_in_another_spelling_removes_the_override() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();

        let changed = store.apply(&KeyEdit::set("a", "cmd+k"), &defaults());

        assert!(matches!(changed, Ok(true)));
        assert_eq!(store.overrides(), KeyOverrides::new());
        assert_eq!(file_json(dir.path()), json!({}));
    }

    #[test]
    fn setting_the_default_without_an_override_changes_nothing() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let changed = store.apply(&KeyEdit::set("a", "Mod+K"), &defaults());

        assert!(matches!(changed, Ok(false)));
        assert!(names_in(dir.path()).is_empty());
    }

    #[test]
    fn a_binding_that_names_no_single_key_is_refused_and_nothing_changes() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("c", "Mod+L"), &defaults())
            .unwrap();
        let before = fs::read(dir.path().join("keybindings.json")).unwrap();

        for binding in ["Mod+Shift", "", "Mod+K+J"] {
            let result = store.apply(&KeyEdit::set("a", binding), &defaults());

            assert!(
                matches!(result, Err(KeyError::InvalidBinding(ref text)) if text == binding),
                "{binding:?}"
            );
        }

        assert_eq!(store.overrides(), ov(&[("c", Some("Mod+L"))]));
        assert_eq!(
            fs::read(dir.path().join("keybindings.json")).unwrap(),
            before
        );
    }

    #[test]
    fn an_empty_command_id_is_refused() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let result = store.apply(&KeyEdit::set("  ", "Mod+K"), &defaults());

        assert!(matches!(result, Err(KeyError::NoCommand)));
        assert!(names_in(dir.path()).is_empty());
    }

    #[test]
    fn clearing_a_command_with_a_default_stores_null() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let changed = store.apply(&KeyEdit::clear("a"), &defaults());

        assert!(matches!(changed, Ok(true)));
        assert_eq!(store.overrides(), ov(&[("a", None)]));
        assert_eq!(file_json(dir.path()), json!({"a": null}));
    }

    #[test]
    fn clearing_a_command_without_a_default_stores_no_override() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let changed = store.apply(&KeyEdit::clear("c"), &defaults());

        assert!(matches!(changed, Ok(false)));
        assert_eq!(store.overrides(), KeyOverrides::new());
    }

    #[test]
    fn clearing_a_command_without_a_default_removes_its_override() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("c", "Mod+L"), &defaults())
            .unwrap();

        let changed = store.apply(&KeyEdit::clear("c"), &defaults());

        assert!(matches!(changed, Ok(true)));
        assert_eq!(store.overrides(), KeyOverrides::new());
    }

    #[test]
    fn reset_removes_the_override_and_without_one_changes_nothing() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();

        let first = store.apply(&KeyEdit::reset("a"), &defaults());
        let second = store.apply(&KeyEdit::reset("a"), &defaults());

        assert!(matches!(first, Ok(true)));
        assert!(matches!(second, Ok(false)));
        assert_eq!(store.overrides(), KeyOverrides::new());
    }

    #[test]
    fn reset_all_empties_the_file_and_on_empty_changes_nothing() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();
        store.apply(&KeyEdit::clear("b"), &defaults()).unwrap();

        let first = store.apply(&KeyEdit::reset_all(), &defaults());
        let second = store.apply(&KeyEdit::reset_all(), &defaults());

        assert!(matches!(first, Ok(true)));
        assert!(matches!(second, Ok(false)));
        assert_eq!(store.overrides(), KeyOverrides::new());
        assert_eq!(file_json(dir.path()), json!({}));
    }

    #[test]
    fn taking_a_key_leaves_its_holder_without_one_in_the_same_write() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let changed = store.apply(&KeyEdit::set("a", "Mod+J").taking_from(["b"]), &defaults());

        assert!(matches!(changed, Ok(true)));
        assert_eq!(file_json(dir.path()), json!({"a": "Mod+J", "b": null}));
        assert_eq!(store.effective("a", &defaults()).as_deref(), Some("Mod+J"));
        assert_eq!(store.effective("b", &defaults()), None);
    }

    #[test]
    fn a_holder_with_an_overridden_key_and_no_default_loses_its_override_instead_of_getting_null() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("c", "Mod+L"), &defaults())
            .unwrap();

        store
            .apply(&KeyEdit::set("a", "Mod+L").taking_from(["c"]), &defaults())
            .unwrap();

        assert_eq!(store.overrides(), ov(&[("a", Some("Mod+L"))]));
    }

    #[test]
    fn the_command_taking_a_key_is_never_stripped_of_it_as_a_holder() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        store
            .apply(&KeyEdit::set("a", "Mod+Q").taking_from(["a"]), &defaults())
            .unwrap();

        assert_eq!(store.effective("a", &defaults()).as_deref(), Some("Mod+Q"));
    }

    #[test]
    fn an_empty_holder_id_refuses_the_whole_edit() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let result = store.apply(&KeyEdit::set("a", "Mod+Q").taking_from([" "]), &defaults());

        assert!(matches!(result, Err(KeyError::NoCommand)));
        assert_eq!(store.overrides(), KeyOverrides::new());
        assert!(names_in(dir.path()).is_empty());
    }

    #[test]
    fn resetting_a_command_can_take_over_a_holder_of_its_default() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();
        store
            .apply(&KeyEdit::set("b", "Mod+K"), &defaults())
            .unwrap();

        store
            .apply(&KeyEdit::reset("a").taking_from(["b"]), &defaults())
            .unwrap();

        assert_eq!(store.overrides(), ov(&[("b", None)]));
        assert_eq!(store.effective("a", &defaults()).as_deref(), Some("Mod+K"));
        assert_eq!(store.effective("b", &defaults()), None);
    }

    #[test]
    fn replace_keeps_readable_entries_that_differ_from_their_default() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        store
            .apply(
                &KeyEdit::replace(ov(&[
                    ("a", Some("Mod+K")),
                    ("b", Some("cmdorctrl+x")),
                    ("c", Some("nope+")),
                ])),
                &defaults(),
            )
            .unwrap();

        assert_eq!(store.overrides(), ov(&[("b", Some("Mod+X"))]));
    }

    #[test]
    fn replace_keeps_a_null_override_of_a_command_that_has_a_default() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        store
            .apply(&KeyEdit::set("c", "Mod+L"), &defaults())
            .unwrap();

        store
            .apply(&KeyEdit::replace(ov(&[("a", None)])), &defaults())
            .unwrap();

        assert_eq!(file_json(dir.path()), json!({"a": null}));
    }
}

mod reads {
    use super::*;

    #[test]
    fn effective_is_the_default_the_override_or_none() {
        let dir = temp_config_dir();
        let store = store_with(dir.path(), r#"{"b":null,"c":"Mod+L"}"#);
        let defaults = defaults();

        assert_eq!(store.effective("a", &defaults).as_deref(), Some("Mod+K"));
        assert_eq!(store.effective("c", &defaults).as_deref(), Some("Mod+L"));
        assert_eq!(store.effective("b", &defaults), None);
        assert_eq!(store.effective("unknown", &defaults), None);
    }

    #[test]
    fn holders_lists_the_other_commands_on_that_key() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        assert_eq!(store.holders("a", "Mod+J", &defaults()), ["b"]);

        store.apply(&KeyEdit::clear("b"), &defaults()).unwrap();

        assert_eq!(
            store.holders("a", "Mod+J", &defaults()),
            Vec::<String>::new()
        );
    }

    #[test]
    fn holders_finds_a_command_known_only_through_an_override() {
        let overrides = ov(&[("z", Some("Mod+J"))]);

        assert_eq!(holders(&overrides, &defaults(), "a", "Mod+J"), ["b", "z"]);
    }

    #[test]
    fn holders_never_contains_the_asked_command() {
        assert_eq!(
            holders(&KeyOverrides::new(), &defaults(), "b", "Mod+J"),
            Vec::<String>::new()
        );
    }

    #[test]
    fn holders_ignores_spelling() {
        assert_eq!(
            holders(&KeyOverrides::new(), &defaults(), "a", "cmdorctrl+j"),
            ["b"]
        );
    }

    #[test]
    fn holders_of_an_unreadable_binding_is_empty() {
        assert_eq!(
            holders(&KeyOverrides::new(), &defaults(), "a", "Mod+Shift"),
            Vec::<String>::new()
        );
    }

    #[test]
    fn repaired_normalizes_and_drops_unreadable_entries() {
        let overrides = ov(&[
            (" a ", Some("shift+cmd+k")),
            ("b", Some("Mod+K+J")),
            ("", Some("Mod+J")),
            ("c", None),
        ]);

        assert_eq!(
            repaired(overrides, &[]),
            ov(&[("a", Some("Mod+Shift+K")), ("c", None)])
        );
    }
}

mod known_commands {
    use super::*;

    fn knows_a_and_new(id: &str) -> bool {
        matches!(id, "a" | "new")
    }

    #[test]
    fn a_table_knows_every_listed_id_even_without_a_default() {
        let defaults = defaults();

        for (id, expected) in [("a", true), ("c", true), ("unknown", false), ("", false)] {
            assert_eq!(defaults.knows(id), expected, "{id:?}");
        }
    }

    #[test]
    fn with_adds_commands_and_a_repeated_command_takes_the_new_default() {
        let extended = defaults().with([("a", Some("Mod+L")), ("page", Some("Mod+P"))]);

        assert!(extended.knows("page"));
        assert_eq!(extended.of("page"), Some("Mod+P"));
        assert_eq!(extended.of("a"), Some("Mod+L"));
        assert_eq!(extended.of("b"), Some("Mod+J"));
        assert!(!defaults().knows("page"));
    }

    #[test]
    fn setting_the_default_of_an_added_command_drops_its_override() {
        let extended = defaults().with([("page", Some("Mod+P"))]);
        let mut overrides = ov(&[("page", Some("Mod+Q"))]);

        KeyEdit::set("page", "Mod+P")
            .apply_to(&mut overrides, &extended)
            .unwrap();

        assert_eq!(overrides, KeyOverrides::new());
    }

    #[test]
    fn an_in_memory_store_starts_at_its_overrides_and_applies_edits_without_a_file() {
        let store = KeybindingsStore::in_memory(ov(&[("a", Some("Mod+Q"))]));
        assert_eq!(store.overrides(), ov(&[("a", Some("Mod+Q"))]));

        let changed = store
            .apply(&KeyEdit::set("b", "Mod+Z"), &defaults())
            .unwrap();

        assert!(changed);
        assert_eq!(
            store.overrides(),
            ov(&[("a", Some("Mod+Q")), ("b", Some("Mod+Z"))])
        );
    }

    #[test]
    fn retain_known_keeps_exactly_the_accepted_entries_none_bindings_included() {
        let overrides = ov(&[
            ("a", Some("Mod+Q")),
            ("b", None),
            ("gone", Some("Mod+J")),
            ("also-gone", None),
        ]);

        let kept = retain_known(overrides, |id| defaults().knows(id));

        assert_eq!(kept, ov(&[("a", Some("Mod+Q")), ("b", None)]));
    }

    #[test]
    fn retain_known_with_a_predicate_that_accepts_nothing_leaves_no_overrides() {
        let kept = retain_known(ov(&[("a", Some("Mod+Q"))]), |_| false);

        assert_eq!(kept, KeyOverrides::new());
    }

    #[test]
    fn open_known_applies_renames_first_so_a_renamed_id_survives() {
        let dir = temp_config_dir();
        fs::write(
            dir.path().join("keybindings.json"),
            r#"{"old":"Mod+J","a":null,"retired":"Mod+L"}"#,
        )
        .unwrap();

        let store = KeybindingsStore::open_known(
            dir.path().join("keybindings.json"),
            &[("old", "new")],
            knows_a_and_new,
        );

        assert_eq!(
            store.overrides(),
            ov(&[("a", None), ("new", Some("Mod+J"))])
        );
    }

    #[test]
    fn open_known_leaves_the_file_unchanged_until_the_next_apply() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        let raw = r#"{"old":"Mod+J","retired":"Mod+L"}"#;
        fs::write(&path, raw).unwrap();
        let store = KeybindingsStore::open_known(&path, &[("old", "new")], knows_a_and_new);

        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
        assert!(corrupt_siblings(dir.path()).is_empty());

        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();

        assert_eq!(
            file_json(dir.path()),
            json!({"a": "Mod+Q", "new": "Mod+J", "retired": "Mod+L"})
        );
    }

    #[test]
    fn open_known_keeps_an_unknown_commands_key_in_the_file_for_the_next_launch() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        fs::write(&path, r#"{"plugin.sync":"Mod+L"}"#).unwrap();
        let store = KeybindingsStore::open_known(&path, &[], knows_a_and_new);

        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();
        let reopened = KeybindingsStore::open_known(&path, &[], |_| true);

        assert_eq!(
            reopened.overrides(),
            ov(&[("a", Some("Mod+Q")), ("plugin.sync", Some("Mod+L"))])
        );
    }

    #[test]
    fn open_known_answers_without_an_unknown_commands_key() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        fs::write(&path, r#"{"plugin.sync":"Mod+L"}"#).unwrap();
        let store = KeybindingsStore::open_known(&path, &[], knows_a_and_new);

        assert_eq!(store.overrides(), KeyOverrides::new());
        assert!(store.holders("a", "Mod+L", &defaults()).is_empty());
        assert_eq!(store.effective("plugin.sync", &defaults()), None);
    }

    #[test]
    fn an_edit_that_names_an_unknown_command_takes_its_old_key_out_of_the_file() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        fs::write(&path, r#"{"plugin.sync":"Mod+L"}"#).unwrap();
        let store = KeybindingsStore::open_known(&path, &[], knows_a_and_new);

        store
            .apply(
                &KeyEdit::set("a", "Mod+L").taking_from(["plugin.sync"]),
                &defaults(),
            )
            .unwrap();

        assert_eq!(
            file_json(dir.path()),
            json!({"a": "Mod+L", "plugin.sync": null})
        );
    }

    #[test]
    fn reset_all_also_drops_the_keys_of_unknown_commands() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        fs::write(&path, r#"{"a":"Mod+Q","plugin.sync":"Mod+L"}"#).unwrap();
        let store = KeybindingsStore::open_known(&path, &[], knows_a_and_new);

        let changed = store.apply(&KeyEdit::reset_all(), &defaults()).unwrap();

        assert!(changed);
        assert_eq!(file_json(dir.path()), json!({}));
    }

    #[test]
    fn open_known_on_a_missing_file_gives_no_overrides_and_creates_nothing() {
        let dir = temp_config_dir();

        let store =
            KeybindingsStore::open_known(dir.path().join("keybindings.json"), &[], knows_a_and_new);

        assert_eq!(store.overrides(), KeyOverrides::new());
        assert!(names_in(dir.path()).is_empty());
    }

    #[test]
    fn open_known_on_a_good_file_says_read_with_renames_applied_and_unknown_commands_dropped() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        fs::write(&path, r#"{"old":"Mod+J","a":null,"retired":"Mod+L"}"#).unwrap();

        let store = KeybindingsStore::open_known(&path, &[("old", "new")], knows_a_and_new);

        assert_eq!(store.loaded(), &Loaded::Read);
        assert_eq!(
            store.overrides(),
            ov(&[("a", None), ("new", Some("Mod+J"))])
        );
    }

    #[test]
    fn open_known_on_a_missing_file_says_missing_with_no_overrides() {
        let dir = temp_config_dir();

        let store =
            KeybindingsStore::open_known(dir.path().join("keybindings.json"), &[], knows_a_and_new);

        assert_eq!(store.loaded(), &Loaded::Missing);
        assert_eq!(store.overrides(), KeyOverrides::new());
    }

    #[test]
    fn open_known_on_a_file_that_is_not_an_object_names_the_moved_copy_and_still_saves() {
        let dir = temp_config_dir();
        let path = dir.path().join("keybindings.json");
        fs::write(&path, r#"["Mod+J"]"#).unwrap();

        let store = KeybindingsStore::open_known(&path, &[], knows_a_and_new);

        let Loaded::MovedAside { to } = store.loaded().clone() else {
            panic!("expected MovedAside, got {:?}", store.loaded());
        };
        assert!(to.exists());
        assert_eq!(to.parent(), path.parent());
        assert_eq!(fs::read_to_string(&to).unwrap(), r#"["Mod+J"]"#);
        assert_eq!(store.overrides(), KeyOverrides::new());

        store
            .apply(&KeyEdit::set("a", "Mod+Q"), &defaults())
            .unwrap();

        assert_eq!(file_json(dir.path()), json!({"a": "Mod+Q"}));
    }
}

mod unknown_commands {
    use super::*;

    #[test]
    fn clearing_a_command_the_table_does_not_know_keeps_the_null_override() {
        let mut map = KeyOverrides::new();

        KeyEdit::clear("x")
            .apply_to(&mut map, &KeyDefaults::default())
            .unwrap();

        assert_eq!(map, ov(&[("x", None)]));
    }

    #[test]
    fn clearing_through_the_store_with_an_empty_table_writes_null() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let changed = store.apply(&KeyEdit::clear("x"), &KeyDefaults::default());

        assert!(matches!(changed, Ok(true)));
        assert_eq!(file_json(dir.path()), json!({"x": null}));
    }

    #[test]
    fn setting_a_key_on_an_unknown_command_keeps_it() {
        let mut map = KeyOverrides::new();

        KeyEdit::set("x", "Mod+K")
            .apply_to(&mut map, &KeyDefaults::default())
            .unwrap();

        assert_eq!(map, ov(&[("x", Some("Mod+K"))]));
    }

    #[test]
    fn replace_with_an_empty_table_keeps_null_entries_and_bindings() {
        let mut map = ov(&[("old", Some("Mod+J"))]);

        KeyEdit::replace(ov(&[("x", None), ("y", Some("cmd+k"))]))
            .apply_to(&mut map, &KeyDefaults::default())
            .unwrap();

        assert_eq!(map, ov(&[("x", None), ("y", Some("Mod+K"))]));
    }

    #[test]
    fn a_known_command_without_a_default_still_drops_a_null_override() {
        let defaults = KeyDefaults::new([("y", None::<&str>)]);
        let mut map = KeyOverrides::new();

        KeyEdit::replace(ov(&[("y", None), ("x", None)]))
            .apply_to(&mut map, &defaults)
            .unwrap();
        KeyEdit::clear("y").apply_to(&mut map, &defaults).unwrap();

        assert_eq!(map, ov(&[("x", None)]));
    }

    #[test]
    fn a_known_commands_override_equal_to_its_default_is_still_dropped() {
        let mut map = KeyOverrides::new();

        KeyEdit::replace(ov(&[("a", Some("cmd+k")), ("x", Some("Mod+K"))]))
            .apply_to(&mut map, &defaults())
            .unwrap();

        assert_eq!(map, ov(&[("x", Some("Mod+K"))]));
    }

    #[test]
    fn taking_a_key_leaves_unknown_holders_with_a_null_override() {
        let mut map = KeyOverrides::new();

        KeyEdit::set("a", "Mod+J")
            .taking_from(["x", "y"])
            .apply_to(&mut map, &KeyDefaults::default())
            .unwrap();

        assert_eq!(map, ov(&[("a", Some("Mod+J")), ("x", None), ("y", None)]));
    }
}

mod sharing_and_failure {
    use super::*;

    #[test]
    fn a_failed_save_is_a_save_error_and_leaves_the_overrides() {
        let dir = temp_config_dir();
        let store = store_with(dir.path(), r#"{"c":"Mod+L"}"#);
        break_saving(dir.path());

        let result = store.apply(&KeyEdit::set("a", "Mod+Q"), &defaults());

        assert!(matches!(result, Err(KeyError::Save(_))));
        assert_eq!(store.overrides(), ov(&[("c", Some("Mod+L"))]));
    }

    #[test]
    fn a_clone_sees_the_other_ones_edit() {
        let dir = temp_config_dir();
        let store = open(dir.path());
        let other = store.clone();

        other
            .apply(&KeyEdit::set("c", "Mod+L"), &defaults())
            .unwrap();

        assert_eq!(store.overrides(), ov(&[("c", Some("Mod+L"))]));
    }

    #[tokio::test]
    async fn apply_async_gives_the_same_results_as_apply() {
        let dir = temp_config_dir();
        let store = open(dir.path());

        let first = store
            .apply_async(KeyEdit::set("c", "Mod+L"), defaults())
            .await;
        let again = store
            .apply_async(KeyEdit::set("c", "Mod+L"), defaults())
            .await;
        let refused = store
            .apply_async(KeyEdit::set("c", "Mod+Shift"), defaults())
            .await;

        assert!(matches!(first, Ok(true)));
        assert!(matches!(again, Ok(false)));
        assert!(matches!(refused, Err(KeyError::InvalidBinding(_))));
        assert_eq!(file_json(dir.path()), json!({"c": "Mod+L"}));
    }

    #[tokio::test]
    async fn apply_async_with_a_failed_save_is_a_save_error() {
        let dir = temp_config_dir();
        let store = store_with(dir.path(), r#"{"c":"Mod+L"}"#);
        break_saving(dir.path());

        let result = store
            .apply_async(KeyEdit::set("a", "Mod+Q"), defaults())
            .await;

        assert!(matches!(result, Err(KeyError::Save(_))));
        assert_eq!(store.overrides(), ov(&[("c", Some("Mod+L"))]));
    }

    #[test]
    fn apply_to_changes_a_plain_map_like_the_store_does() {
        let mut map = ov(&[("c", Some("Mod+L"))]);

        KeyEdit::set("a", "Mod+J")
            .taking_from(["b"])
            .apply_to(&mut map, &defaults())
            .unwrap();

        assert_eq!(
            map,
            ov(&[("a", Some("Mod+J")), ("b", None), ("c", Some("Mod+L"))])
        );
    }

    #[test]
    fn apply_to_leaves_the_map_untouched_on_an_error() {
        let mut map = ov(&[("c", Some("Mod+L"))]);

        let result = KeyEdit::set("a", "Mod+J")
            .taking_from([" "])
            .apply_to(&mut map, &defaults());

        assert!(matches!(result, Err(KeyError::NoCommand)));
        assert_eq!(map, ov(&[("c", Some("Mod+L"))]));
    }

    #[test]
    fn an_invalid_binding_error_does_not_repeat_the_binding_text() {
        let message = KeyError::InvalidBinding("Mod+Shift".into()).to_string();

        assert_eq!(message, "the key binding names no single key");
    }
}

mod page_edits {
    use super::*;

    fn edit(value: serde_json::Value) -> KeyEdit {
        serde_json::from_value(value).unwrap()
    }

    fn applied(value: serde_json::Value, start: KeyOverrides) -> KeyOverrides {
        let mut overrides = start;
        edit(value).apply_to(&mut overrides, &defaults()).unwrap();
        overrides
    }

    #[test]
    fn a_set_from_the_page_takes_the_key_from_the_named_commands_in_one_step() {
        let result = applied(
            json!({"action": "set", "command": "c", "binding": "CmdOrCtrl+K", "takenFrom": ["a"]}),
            KeyOverrides::new(),
        );

        assert_eq!(result, ov(&[("a", None), ("c", Some("Mod+K"))]));
    }

    #[test]
    fn a_set_without_taken_from_changes_only_its_command() {
        let result = applied(
            json!({"action": "set", "command": "c", "binding": "Mod+L"}),
            ov(&[("b", Some("Mod+Q"))]),
        );

        assert_eq!(result, ov(&[("b", Some("Mod+Q")), ("c", Some("Mod+L"))]));
    }

    #[test]
    fn a_clear_from_the_page_leaves_the_command_without_a_key() {
        let result = applied(
            json!({"action": "clear", "command": "a"}),
            KeyOverrides::new(),
        );

        assert_eq!(result, ov(&[("a", None)]));
    }

    #[test]
    fn a_reset_from_the_page_removes_the_override_and_takes_the_default_from_its_holder() {
        let result = applied(
            json!({"action": "reset", "command": "a", "takenFrom": ["c"]}),
            ov(&[("a", Some("Mod+L")), ("c", Some("Mod+K"))]),
        );

        assert_eq!(result, KeyOverrides::new());
    }

    #[test]
    fn reset_all_from_the_page_removes_every_override() {
        let result = applied(
            json!({"action": "resetAll"}),
            ov(&[("a", None), ("b", Some("Mod+L"))]),
        );

        assert_eq!(result, KeyOverrides::new());
    }

    #[test]
    fn edits_of_two_windows_both_survive_in_the_store() {
        let store = KeybindingsStore::in_memory(KeyOverrides::new());

        store
            .apply(
                &edit(json!({"action": "set", "command": "a", "binding": "Mod+L"})),
                &defaults(),
            )
            .unwrap();
        store
            .apply(
                &edit(json!({"action": "clear", "command": "b"})),
                &defaults(),
            )
            .unwrap();

        assert_eq!(store.overrides(), ov(&[("a", Some("Mod+L")), ("b", None)]));
    }

    #[test]
    fn an_unknown_action_or_a_set_without_a_binding_is_refused() {
        for value in [
            json!({"action": "swap", "command": "a"}),
            json!({"action": "set", "command": "a"}),
            json!({"command": "a", "binding": "Mod+K"}),
        ] {
            assert!(
                serde_json::from_value::<KeyEdit>(value.clone()).is_err(),
                "{value}"
            );
        }
    }
}
