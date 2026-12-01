//! Text from outside the app (the page, another process) on its way into the log.

const MAX_LOGGED_BYTES: usize = 4096;

/// Bounds outside text and escapes line breaks, so it cannot flood the log or forge log lines.
pub fn sanitize_log_text(text: &str) -> String {
    text[..text.floor_char_boundary(MAX_LOGGED_BYTES)]
        .replace('\n', "\\n")
        .replace('\r', "\\r")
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
        assert_eq!(sanitize_log_text(&"a".repeat(5000)), "a".repeat(4096));
        assert_eq!(sanitize_log_text(&"a".repeat(4096)), "a".repeat(4096));
    }

    #[test]
    fn capping_never_splits_a_multi_byte_character() {
        for (unit, kept) in [("ä", 2048), ("€", 1365)] {
            let capped = sanitize_log_text(&unit.repeat(3000));
            assert_eq!(capped, unit.repeat(kept), "{unit}");
            assert!(capped.len() <= 4096, "{unit}");
        }
    }

    #[test]
    fn a_character_straddling_the_limit_is_dropped_whole() {
        let text = format!("{}é", "a".repeat(4095));
        assert_eq!(sanitize_log_text(&text), "a".repeat(4095));
    }
}
