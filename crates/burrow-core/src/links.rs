//! Addresses the app hands to the system browser.

/// An `http` or `https` address with a host and no credentials, written without blanks or control
/// characters: the only kind an app passes to `open`, so a `file:` path, a custom scheme or a script
/// address never reaches it.
pub fn is_web_url(text: &str) -> bool {
    // The parser repairs what `open` would still get as written: blanks and line breaks it drops, and
    // `https:///x` or `https:\\x` it reads as a host `x`.
    let written_with_host = text
        .split_once("://")
        .is_some_and(|(_, rest)| !rest.starts_with(['/', '\\']));
    if !written_with_host || text.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return false;
    }
    url::Url::parse(text).is_ok_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host().is_some()
            && url.username().is_empty()
            && url.password().is_none()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn http_and_https_addresses_with_a_host_are_web_urls() {
        for url in [
            "https://example.com",
            "http://example.com",
            "HTTPS://example.com",
            "https://example.com/plans?a=1&b=2#top",
            "http://localhost:8080",
            "http://127.0.0.1:3000/x",
            "https://[::1]/",
        ] {
            assert!(is_web_url(url), "{url}");
        }
    }

    #[test]
    fn other_schemes_and_text_are_no_web_urls() {
        for text in [
            "file:///demo/notes.txt",
            "javascript:alert(1)",
            "mailto:someone@example.com",
            "ftp://example.com",
            "demo-app://open",
            "data:text/html,hi",
            "example.com",
            "-x",
            "not a url",
            "",
        ] {
            assert!(!is_web_url(text), "{text:?}");
        }
    }

    #[test]
    fn an_address_without_a_host_is_no_web_url() {
        for text in [
            "https://",
            "http://",
            "https:///x",
            "https:\\\\example.com",
            "https:example.com",
            "http:",
        ] {
            assert!(!is_web_url(text), "{text:?}");
        }
    }

    #[test]
    fn an_address_with_credentials_is_no_web_url() {
        for text in [
            "https://user:pw@example.com",
            "https://user@example.com",
            "http://:pw@example.com",
        ] {
            assert!(!is_web_url(text), "{text:?}");
        }
    }

    #[test]
    fn blanks_and_control_characters_are_refused_even_where_the_parser_drops_them() {
        for text in [
            " https://example.com",
            "https://example.com ",
            "https://exam\nple.com",
            "https://example.com/\tx",
            "https://example.com/a b",
        ] {
            assert!(!is_web_url(text), "{text:?}");
        }
    }
}
