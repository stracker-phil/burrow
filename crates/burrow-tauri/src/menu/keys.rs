//! Key bindings as menu accelerators: from the stored notation (`Mod+Shift+K`) to the text Tauri's menu
//! items take (`CmdOrCtrl+Shift+K`). The parsing is `burrow_core::keys`, shared with the keybindings store.

use burrow_core::keys::Chord;
pub use burrow_core::keys::{KeyOverrides, effective_binding};

/// A binding in Tauri's accelerator text, modifiers in the order `CmdOrCtrl+Ctrl+Alt+Shift`; `None` for
/// text that names no single key an accelerator can hold.
pub fn accelerator(binding: &str) -> Option<String> {
    Chord::parse(binding)?.accelerator()
}

/// The accelerator a menu item may take for a binding: only one that holds ⌘ or ⌃ or is a function key,
/// so a menu item never takes a typed character from a text field.
pub fn menu_accelerator(binding: &str) -> Option<String> {
    Chord::parse(binding)
        .filter(|chord| chord.command || chord.control || chord.is_function_key())?
        .accelerator()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn converted(cases: &[(&str, Option<&str>)], convert: fn(&str) -> Option<String>) {
        for (input, expected) in cases {
            assert_eq!(convert(input).as_deref(), *expected, "{input:?}");
        }
    }

    #[test]
    fn modifiers_come_out_in_one_order_whatever_the_spelling() {
        converted(
            &[
                ("Mod+Shift+K", Some("CmdOrCtrl+Shift+K")),
                ("shift+cmd+k", Some("CmdOrCtrl+Shift+K")),
                ("Shift+Alt+Ctrl+Mod+K", Some("CmdOrCtrl+Ctrl+Alt+Shift+K")),
                ("option+control+j", Some("Ctrl+Alt+J")),
            ],
            accelerator,
        );
    }

    #[test]
    fn punctuation_keys_get_tauris_names() {
        converted(
            &[
                ("Mod+,", Some("CmdOrCtrl+Comma")),
                ("CmdOrCtrl+BracketLeft", Some("CmdOrCtrl+BracketLeft")),
                ("Mod+[", Some("CmdOrCtrl+BracketLeft")),
                ("Mod+\\", Some("CmdOrCtrl+Backslash")),
                ("Mod+=", Some("CmdOrCtrl+Equal")),
            ],
            accelerator,
        );
    }

    #[test]
    fn the_plus_key_is_shift_with_the_equal_key() {
        converted(
            &[
                ("Mod++", Some("CmdOrCtrl+Shift+Equal")),
                ("Mod+Shift++", Some("CmdOrCtrl+Shift+Equal")),
            ],
            accelerator,
        );
    }

    #[test]
    fn named_keys_and_function_keys_are_normalized() {
        converted(
            &[
                ("Mod+Up", Some("CmdOrCtrl+ArrowUp")),
                ("Mod+ArrowUp", Some("CmdOrCtrl+ArrowUp")),
                ("Esc", Some("Escape")),
                ("f5", Some("F5")),
            ],
            accelerator,
        );
    }

    #[test]
    fn text_that_names_no_single_key_has_no_accelerator() {
        converted(
            &[
                ("F25", None),
                ("Mod+Shift", None),
                ("Mod+K+J", None),
                ("Hyper+K", None),
                ("", None),
                ("Mod+é", None),
            ],
            accelerator,
        );
    }

    #[test]
    fn a_menu_item_carries_exactly_the_bindings_the_shared_fixture_puts_on_a_menu() {
        let text = include_str!("../../../../tests/fixtures/keys.json");
        let fixture: serde_json::Value = serde_json::from_str(text).unwrap();
        for case in fixture["bindings"].as_array().unwrap() {
            let input = case["input"].as_str().unwrap();
            let expected = case["menu"]
                .as_bool()
                .unwrap()
                .then(|| case["accelerator"].as_str().unwrap());
            assert_eq!(menu_accelerator(input).as_deref(), expected, "{input:?}");
        }
    }

    #[test]
    fn a_menu_item_only_takes_a_chord_with_command_or_control_or_a_function_key() {
        converted(
            &[
                ("P", None),
                ("Shift+Y", None),
                ("Alt+K", None),
                ("Backspace", None),
                ("Ctrl+Tab", Some("Ctrl+Tab")),
                ("F2", Some("F2")),
                ("Mod+K", Some("CmdOrCtrl+K")),
            ],
            menu_accelerator,
        );
    }

    #[test]
    fn the_effective_binding_is_the_default_unless_the_owner_chose_one() {
        let mut overrides = KeyOverrides::new();
        overrides.insert("app:a".into(), Some("Mod+J".into()));
        overrides.insert("app:b".into(), None);

        assert_eq!(
            effective_binding("app:none", Some("Mod+K"), &overrides),
            Some("Mod+K")
        );
        assert_eq!(effective_binding("app:none", None, &overrides), None);
        assert_eq!(
            effective_binding("app:a", Some("Mod+K"), &overrides),
            Some("Mod+J")
        );
        assert_eq!(effective_binding("app:b", Some("Mod+K"), &overrides), None);
    }
}
