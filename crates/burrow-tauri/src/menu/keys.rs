//! Key bindings as menu accelerators: from the stored notation (`Mod+Shift+K`) to the text Tauri's menu
//! items take (`CmdOrCtrl+Shift+K`).

use std::collections::BTreeMap;

/// The owner's bindings by command id; `None` means the command has no key.
pub type KeyOverrides = BTreeMap<String, Option<String>>;

/// `(typed character, Tauri's name)` for the punctuation keys an accelerator can name.
const PUNCTUATION: &[(&str, &str)] = &[
    (",", "Comma"),
    (".", "Period"),
    ("[", "BracketLeft"),
    ("]", "BracketRight"),
    ("-", "Minus"),
    ("=", "Equal"),
    ("\\", "Backslash"),
    (";", "Semicolon"),
    ("'", "Quote"),
    ("/", "Slash"),
    ("`", "Backquote"),
];

/// `(spelling, Tauri's name)` for the named keys, each under its own name and its other spellings.
const NAMED: &[(&str, &str)] = &[
    ("Enter", "Enter"),
    ("Return", "Enter"),
    ("Escape", "Escape"),
    ("Esc", "Escape"),
    ("Tab", "Tab"),
    ("Backspace", "Backspace"),
    ("Delete", "Delete"),
    ("Space", "Space"),
    ("ArrowUp", "ArrowUp"),
    ("Up", "ArrowUp"),
    ("ArrowDown", "ArrowDown"),
    ("Down", "ArrowDown"),
    ("ArrowLeft", "ArrowLeft"),
    ("Left", "ArrowLeft"),
    ("ArrowRight", "ArrowRight"),
    ("Right", "ArrowRight"),
    ("Home", "Home"),
    ("End", "End"),
    ("PageUp", "PageUp"),
    ("PageDown", "PageDown"),
];

#[derive(Default)]
struct Chord {
    command: bool,
    control: bool,
    option: bool,
    shift: bool,
    /// Tauri's name of the key.
    key: String,
}

impl Chord {
    /// Either notation in any case and order; `None` without exactly one key Tauri can name.
    fn parse(binding: &str) -> Option<Self> {
        let mut chord = Self::default();
        for part in split(binding.trim()) {
            let part = part.trim();
            if let Some(flag) = chord.modifier(part) {
                *flag = true;
            } else if chord.key.is_empty() {
                chord.key = chord.key_name(part)?;
            } else {
                return None;
            }
        }
        (!chord.key.is_empty()).then_some(chord)
    }

    fn modifier(&mut self, part: &str) -> Option<&mut bool> {
        match part.to_ascii_lowercase().as_str() {
            "mod" | "cmd" | "command" | "meta" | "super" | "cmdorctrl" | "commandorcontrol" => {
                Some(&mut self.command)
            }
            "ctrl" | "control" => Some(&mut self.control),
            "alt" | "option" => Some(&mut self.option),
            "shift" => Some(&mut self.shift),
            _ => None,
        }
    }

    /// Tauri's name for `part`. Accelerators have no `+` key: it is ⇧ with the `=` key.
    fn key_name(&mut self, part: &str) -> Option<String> {
        if part == "+" {
            self.shift = true;
            return Some("Equal".to_string());
        }
        let mut chars = part.chars();
        if let (Some(c), None) = (chars.next(), chars.next()) {
            if c.is_ascii_alphanumeric() {
                return Some(c.to_ascii_uppercase().to_string());
            }
            return PUNCTUATION
                .iter()
                .find(|(typed, _)| *typed == part)
                .map(|(_, name)| name.to_string());
        }
        let named = PUNCTUATION
            .iter()
            .map(|(_, name)| (*name, *name))
            .chain(NAMED.iter().copied())
            .find(|(spelling, _)| spelling.eq_ignore_ascii_case(part))
            .map(|(_, name)| name.to_string());
        named.or_else(|| function_key(part))
    }

    fn is_function_key(&self) -> bool {
        function_key(&self.key).is_some()
    }

    fn accelerator(&self) -> String {
        let modifiers = [
            (self.command, "CmdOrCtrl"),
            (self.control, "Ctrl"),
            (self.option, "Alt"),
            (self.shift, "Shift"),
        ];
        let mut parts: Vec<&str> = modifiers
            .into_iter()
            .filter_map(|(held, name)| held.then_some(name))
            .collect();
        parts.push(&self.key);
        parts.join("+")
    }
}

/// Splits on `+`; a trailing `++` (or a bare `+`) is the `+` key, as in `Mod+Shift++`.
fn split(binding: &str) -> Vec<&str> {
    if binding == "+" {
        return vec!["+"];
    }
    match binding.strip_suffix("++") {
        Some(modifiers) => modifiers.split('+').chain(["+"]).collect(),
        None => binding.split('+').collect(),
    }
}

/// `F1` to `F24`, in upper case.
fn function_key(part: &str) -> Option<String> {
    let number: u8 = part.strip_prefix(['F', 'f'])?.parse().ok()?;
    (1..=24).contains(&number).then(|| format!("F{number}"))
}

/// The binding a command has now: the owner's when there is one (which may be "no key"), else `default`.
pub fn effective_binding<'a>(
    command: &str,
    default: Option<&'a str>,
    overrides: &'a KeyOverrides,
) -> Option<&'a str> {
    match overrides.get(command) {
        Some(binding) => binding.as_deref(),
        None => default,
    }
}

/// A binding in Tauri's accelerator text, modifiers in the order `CmdOrCtrl+Ctrl+Alt+Shift`; `None` for
/// text that names no single key an accelerator can hold.
pub fn accelerator(binding: &str) -> Option<String> {
    Chord::parse(binding).map(|chord| chord.accelerator())
}

/// The accelerator a menu item may take for a binding: only one that holds ⌘ or ⌃ or is a function key,
/// so a menu item never takes a typed character from a text field.
pub fn menu_accelerator(binding: &str) -> Option<String> {
    Chord::parse(binding)
        .filter(|chord| chord.command || chord.control || chord.is_function_key())
        .map(|chord| chord.accelerator())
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
