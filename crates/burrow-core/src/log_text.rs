//! Text from outside the app (the page, another process) on its way into the log.

const MAX_LOGGED_BYTES: usize = 4096;

/// Bounds outside text, marking a cut with `…`, and escapes line breaks, control characters and Unicode's
/// line separators, so it cannot flood the log, forge log lines or send a terminal escape sequence.
pub fn sanitize_log_text(text: &str) -> String {
    let kept = &text[..text.floor_char_boundary(MAX_LOGGED_BYTES)];
    let mut clean = String::with_capacity(kept.len());
    for c in kept.chars() {
        match c {
            '\n' => clean.push_str("\\n"),
            '\r' => clean.push_str("\\r"),
            '\t' => clean.push_str("\\t"),
            '\u{2028}' | '\u{2029}' => clean.extend(c.escape_unicode()),
            c if c.is_control() => clean.extend(c.escape_unicode()),
            c => clean.push(c),
        }
    }
    if kept.len() < text.len() {
        clean.push('…');
    }
    clean
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_breaks_in_logged_text_are_escaped() {
        assert_eq!(
            sanitize_log_text("one\ntwo\r\nthree"),
            "one\\ntwo\\r\\nthree"
        );
        assert_eq!(sanitize_log_text("a\nb\rc"), "a\\nb\\rc");
    }

    #[test]
    fn short_text_is_logged_unchanged() {
        for text in ["plain ü text", "Rent 12 €", ""] {
            assert_eq!(sanitize_log_text(text), text, "{text}");
        }
    }

    #[test]
    fn long_text_is_capped_at_4096_bytes() {
        assert_eq!(
            sanitize_log_text(&"a".repeat(5000)),
            format!("{}…", "a".repeat(4096))
        );
        assert_eq!(sanitize_log_text(&"a".repeat(4096)), "a".repeat(4096));
    }

    #[test]
    fn capping_never_splits_a_multi_byte_character() {
        for (unit, kept) in [("ä", 2048), ("€", 1365)] {
            let capped = sanitize_log_text(&unit.repeat(3000));
            assert_eq!(capped, format!("{}…", unit.repeat(kept)), "{unit}");
        }
    }

    #[test]
    fn a_character_straddling_the_limit_is_dropped_whole() {
        let text = format!("{}é", "a".repeat(4095));
        assert_eq!(sanitize_log_text(&text), format!("{}…", "a".repeat(4095)));
    }

    #[test]
    fn control_characters_and_line_separators_are_escaped() {
        assert_eq!(
            sanitize_log_text("red \u{1b}[31mtext\u{0}\ttab\u{7f}"),
            "red \\u{1b}[31mtext\\u{0}\\ttab\\u{7f}"
        );
        assert_eq!(
            sanitize_log_text("one\u{2028}two\u{2029}three\u{85}four"),
            "one\\u{2028}two\\u{2029}three\\u{85}four"
        );
    }
}
