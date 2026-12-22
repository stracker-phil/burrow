//! Key bindings as text: the stored form (`Mod+Shift+K`), read from any spelling the page or a Tauri
//! accelerator uses, and the accelerator text Tauri's menu items take (`CmdOrCtrl+Shift+K`).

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

/// `(spelling, stored name)` for the named keys, each under its own name and its other spellings.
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

/// `(shifted character, key)` for the US digit and punctuation keys. With ⌘ or ⌃ held a key is named by its
/// unshifted character, so ⇧⌘. is `Mod+Shift+.` however it was written; the page reads key presses the same way.
const UNSHIFTED: &[(&str, &str)] = &[
    ("~", "`"),
    ("!", "1"),
    ("@", "2"),
    ("#", "3"),
    ("$", "4"),
    ("%", "5"),
    ("^", "6"),
    ("&", "7"),
    ("*", "8"),
    ("(", "9"),
    (")", "0"),
    ("_", "-"),
    ("+", "="),
    ("{", "["),
    ("}", "]"),
    ("|", "\\"),
    (":", ";"),
    ("\"", "'"),
    ("<", ","),
    (">", "."),
    ("?", "/"),
];

/// Key names a browser reports for a press that is no key of its own.
const NOT_A_KEY: &[&str] = &["CapsLock", "Fn", "Dead", "Unidentified", "Process"];

/// `(stored name, symbol)` for the keys a label shows as a symbol; the page's `chordLabel` has the same table.
const SYMBOLS: &[(&str, &str)] = &[
    ("Enter", "↩"),
    ("Escape", "⎋"),
    ("Tab", "⇥"),
    ("Backspace", "⌫"),
    ("Delete", "⌦"),
    ("ArrowUp", "↑"),
    ("ArrowDown", "↓"),
    ("ArrowLeft", "←"),
    ("ArrowRight", "→"),
    ("PageUp", "⇞"),
    ("PageDown", "⇟"),
    ("Home", "↖"),
    ("End", "↘"),
];

/// One key with its modifiers, for an app's own rules about which keys a command may take.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chord {
    /// ⌘ is held (`Mod`).
    pub command: bool,
    /// ⌃ is held (`Ctrl`).
    pub control: bool,
    /// ⌥ is held (`Alt`).
    pub option: bool,
    /// ⇧ is held (`Shift`).
    pub shift: bool,
    /// In the stored spelling: `K`, `,`, `ArrowUp`, `F5`.
    key: String,
}

impl Chord {
    /// Reads a stored binding or a Tauri accelerator in any case and order; `None` without exactly one key.
    pub fn parse(binding: &str) -> Option<Self> {
        let mut chord = Self {
            command: false,
            control: false,
            option: false,
            shift: false,
            key: String::new(),
        };
        for part in split(binding.trim()) {
            let part = part.trim();
            if let Some(flag) = chord.modifier(part) {
                *flag = true;
            } else if chord.key.is_empty() {
                chord.key = stored_key(part)?;
            } else {
                return None;
            }
        }
        if chord.key.is_empty() {
            return None;
        }
        if chord.shift
            && (chord.command || chord.control)
            && let Some((_, key)) = UNSHIFTED.iter().find(|(shifted, _)| *shifted == chord.key)
        {
            chord.key = (*key).to_string();
        }
        Some(chord)
    }

    fn modifier(&mut self, part: &str) -> Option<&mut bool> {
        match part.to_ascii_lowercase().as_str() {
            "mod" | "cmd" | "command" | "meta" | "super" | "cmdorctrl" | "commandorcontrol" => {
                Some(&mut self.command)
            }
            "ctrl" | "control" => Some(&mut self.control),
            "alt" | "option" | "opt" => Some(&mut self.option),
            "shift" => Some(&mut self.shift),
            _ => None,
        }
    }

    /// The key without its modifiers, as it is stored (`K`, `,`, `ArrowUp`, `F5`).
    pub fn key(&self) -> &str {
        &self.key
    }

    /// Whether the key is `F1` to `F24`, which a menu item may take without ⌘ or ⌃.
    pub fn is_function_key(&self) -> bool {
        function_key(&self.key).is_some()
    }

    /// The one spelling a binding is stored and compared in: `Mod+Ctrl+Alt+Shift+Key`.
    pub fn binding(&self) -> String {
        self.joined(["Mod", "Ctrl", "Alt", "Shift"], self.shift, &self.key)
    }

    /// Tauri's accelerator text, `CmdOrCtrl+Ctrl+Alt+Shift+Key`; `None` for a key Tauri cannot name.
    pub fn accelerator(&self) -> Option<String> {
        // Accelerators have no `+` key: it is ⇧ with the `=` key.
        let (shift, key) = match self.key.as_str() {
            "+" => (true, "Equal"),
            key => (self.shift, accelerator_key(key)?),
        };
        Some(self.joined(["CmdOrCtrl", "Ctrl", "Alt", "Shift"], shift, key))
    }

    /// What a menu row, a palette or a command line shows, as macOS writes it (`⇧⌘K`, `⌥↩`): modifiers in
    /// the order `⌃⌥⇧⌘`, then the key's symbol or its stored name.
    pub fn label(&self) -> String {
        let held = [self.control, self.option, self.shift, self.command];
        let mut label: String = ["⌃", "⌥", "⇧", "⌘"]
            .into_iter()
            .zip(held)
            .filter_map(|(symbol, held)| held.then_some(symbol))
            .collect();
        let symbol = SYMBOLS.iter().find(|(name, _)| *name == self.key);
        label.push_str(symbol.map_or(self.key.as_str(), |(_, symbol)| symbol));
        label
    }

    fn joined(&self, names: [&str; 4], shift: bool, key: &str) -> String {
        let held = [self.command, self.control, self.option, shift];
        let mut parts: Vec<&str> = names
            .into_iter()
            .zip(held)
            .filter_map(|(name, held)| held.then_some(name))
            .collect();
        parts.push(key);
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

/// The stored spelling of a key. A single character is any key the page can record; a longer name is a
/// known key under any of its spellings, or a name of letters and digits kept as written.
fn stored_key(part: &str) -> Option<String> {
    let mut chars = part.chars();
    if let (Some(c), None) = (chars.next(), chars.next()) {
        let mut upper = c.to_uppercase();
        return match (upper.next(), upper.next()) {
            (Some(single), None) => Some(single.to_string()),
            _ => Some(c.to_string()),
        };
    }
    if NOT_A_KEY.iter().any(|name| name.eq_ignore_ascii_case(part)) {
        return None;
    }
    let known = PUNCTUATION
        .iter()
        .map(|(typed, name)| (*name, *typed))
        .chain(NAMED.iter().copied())
        .find(|(spelling, _)| spelling.eq_ignore_ascii_case(part))
        .map(|(_, stored)| stored.to_string());
    known.or_else(|| function_key(part)).or_else(|| {
        let is_name = !part.is_empty() && part.chars().all(|c| c.is_ascii_alphanumeric());
        is_name.then(|| part.to_string())
    })
}

/// Tauri's name for a stored key.
fn accelerator_key(key: &str) -> Option<&str> {
    let mut chars = key.chars();
    if let (Some(c), None) = (chars.next(), chars.next()) {
        if c.is_ascii_alphanumeric() {
            return Some(key);
        }
        return PUNCTUATION
            .iter()
            .find(|(typed, _)| *typed == key)
            .map(|(_, name)| *name);
    }
    let named = NAMED.iter().any(|(_, stored)| *stored == key);
    (named || function_key(key).is_some()).then_some(key)
}

/// `F1` to `F24`, in upper case.
fn function_key(part: &str) -> Option<String> {
    let digits = part.strip_prefix(['F', 'f'])?;
    if !(1..=2).contains(&digits.len()) {
        return None;
    }
    let number: u8 = digits.parse().ok()?;
    (1..=24).contains(&number).then(|| format!("F{number}"))
}

/// A binding in its stored form, from any spelling; `None` for text that names no single key.
pub fn normalize(binding: &str) -> Option<String> {
    Chord::parse(binding).map(|chord| chord.binding())
}

/// The macOS label of a binding in any spelling ([`Chord::label`]); empty for text that names no single key.
pub fn binding_label(binding: &str) -> String {
    Chord::parse(binding).map_or_else(String::new, |chord| chord.label())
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

#[cfg(test)]
mod tests {
    use super::*;

    /// The table `tests/keys-fixture.test.ts` reads for the page too, so both sides agree on every binding in it.
    fn shared_fixture() -> Vec<serde_json::Value> {
        let text = include_str!("../../../tests/fixtures/keys.json");
        let fixture: serde_json::Value = serde_json::from_str(text).unwrap();
        fixture["bindings"].as_array().unwrap().clone()
    }

    #[test]
    fn every_binding_of_the_shared_fixture_has_its_stored_form_label_and_accelerator() {
        for case in shared_fixture() {
            let input = case["input"].as_str().unwrap();
            let chord = Chord::parse(input);
            assert_eq!(
                chord.as_ref().map(Chord::binding).as_deref(),
                case["stored"].as_str(),
                "stored form of {input:?}"
            );
            assert_eq!(
                binding_label(input),
                case["label"].as_str().unwrap(),
                "label of {input:?}"
            );
            assert_eq!(
                chord.and_then(|chord| chord.accelerator()).as_deref(),
                case["accelerator"].as_str(),
                "accelerator of {input:?}"
            );
        }
    }

    #[test]
    fn normalize_gives_one_stored_form_for_every_spelling() {
        for (input, expected) in [
            ("CmdOrCtrl+Shift+K", "Mod+Shift+K"),
            ("shift+cmd+k", "Mod+Shift+K"),
            ("CmdOrCtrl+Comma", "Mod+,"),
            ("Mod+Up", "Mod+ArrowUp"),
            ("Mod++", "Mod++"),
            ("Mod+é", "Mod+É"),
        ] {
            assert_eq!(normalize(input).as_deref(), Some(expected), "{input}");
        }
    }

    #[test]
    fn normalize_refuses_text_without_exactly_one_key() {
        for input in ["Mod+Shift", "", "Mod+K+J"] {
            assert_eq!(normalize(input), None, "{input:?}");
        }
    }

    #[test]
    fn a_plus_key_is_shift_and_equal_in_an_accelerator() {
        let chord = Chord::parse("Mod++").unwrap();

        assert_eq!(
            chord.accelerator().as_deref(),
            Some("CmdOrCtrl+Shift+Equal")
        );
        assert_eq!(chord.binding(), "Mod++");
    }

    #[test]
    fn a_key_tauri_cannot_name_has_no_accelerator() {
        assert_eq!(Chord::parse("Mod+é").unwrap().accelerator(), None);
    }

    #[test]
    fn function_keys_run_from_f1_to_f24() {
        for (input, expected) in [
            ("F24", true),
            ("F25", false),
            ("f5", true),
            ("Mod+K", false),
        ] {
            assert_eq!(
                Chord::parse(input).unwrap().is_function_key(),
                expected,
                "{input}"
            );
        }
    }

    #[test]
    fn a_function_key_is_stored_in_upper_case() {
        assert_eq!(Chord::parse("f5").unwrap().key(), "F5");
    }

    #[test]
    fn the_modifier_flags_are_set_as_written() {
        let chord = Chord::parse("ctrl+alt+Shift+k").unwrap();
        assert!(!chord.command && chord.control && chord.option && chord.shift);

        let chord = Chord::parse("Cmd+K").unwrap();
        assert!(chord.command && !chord.control && !chord.option && !chord.shift);
    }

    #[test]
    fn a_binding_lists_its_modifiers_in_a_fixed_order() {
        assert_eq!(
            Chord::parse("shift+alt+ctrl+cmd+ArrowUp")
                .unwrap()
                .binding(),
            "Mod+Ctrl+Alt+Shift+ArrowUp"
        );
    }

    #[test]
    fn a_label_prints_modifiers_in_the_macos_order() {
        for (input, expected) in [
            ("Mod+Shift+K", "⇧⌘K"),
            ("Mod+Ctrl+Alt+Shift+K", "⌃⌥⇧⌘K"),
            ("shift+cmd+alt+ctrl+k", "⌃⌥⇧⌘K"),
            ("K", "K"),
            ("Alt+Enter", "⌥↩"),
        ] {
            assert_eq!(Chord::parse(input).unwrap().label(), expected, "{input}");
        }
    }

    #[test]
    fn a_label_shows_named_keys_as_symbols_and_leaves_other_keys_as_stored() {
        for (input, expected) in [
            ("Enter", "↩"),
            ("Escape", "⎋"),
            ("Tab", "⇥"),
            ("Backspace", "⌫"),
            ("Delete", "⌦"),
            ("ArrowUp", "↑"),
            ("ArrowDown", "↓"),
            ("ArrowLeft", "←"),
            ("ArrowRight", "→"),
            ("PageUp", "⇞"),
            ("PageDown", "⇟"),
            ("Home", "↖"),
            ("End", "↘"),
            ("Space", "Space"),
            ("F5", "F5"),
            ("Mod+,", "⌘,"),
        ] {
            assert_eq!(Chord::parse(input).unwrap().label(), expected, "{input}");
        }
    }

    #[test]
    fn binding_label_reads_any_spelling() {
        for (input, expected) in [
            ("CmdOrCtrl+Up", "⌘↑"),
            ("cmdorctrl+shift+comma", "⇧⌘,"),
            ("Mod++", "⌘+"),
            ("esc", "⎋"),
        ] {
            assert_eq!(binding_label(input), expected, "{input}");
        }
    }

    #[test]
    fn binding_label_is_empty_for_text_that_names_no_single_key() {
        for input in ["Mod+Shift", "", "Mod+K+J"] {
            assert_eq!(binding_label(input), "", "{input:?}");
        }
    }

    #[test]
    fn opt_is_read_as_alt() {
        assert_eq!(normalize("Opt+K").as_deref(), Some("Alt+K"));
        assert_eq!(normalize("Option+K").as_deref(), Some("Alt+K"));
    }

    #[test]
    fn effective_binding_prefers_the_override_even_when_it_is_no_key() {
        let mut overrides = KeyOverrides::new();
        overrides.insert("a".into(), Some("Mod+J".into()));
        overrides.insert("b".into(), None);

        assert_eq!(
            effective_binding("a", Some("Mod+K"), &overrides),
            Some("Mod+J")
        );
        assert_eq!(effective_binding("b", Some("Mod+K"), &overrides), None);
        assert_eq!(
            effective_binding("c", Some("Mod+K"), &overrides),
            Some("Mod+K")
        );
        assert_eq!(effective_binding("c", None, &overrides), None);
    }
}
