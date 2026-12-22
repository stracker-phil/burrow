//! What one line of the usage log says, and the cleaning that keeps content out of it.

use chrono::{DateTime, Local, SecondsFormat};
use serde::{Deserialize, Serialize};

/// The longest text a line keeps.
const MAX_TEXT: usize = 80;

/// How the app was started.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LaunchHow {
    /// Finder, the Dock or Spotlight.
    Dock,
    /// Another app's menu or a menu bar item.
    Menu,
    Cli,
    Login,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WindowAction {
    Open,
    Focus,
    Close,
}

/// Where a command came from.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Via {
    Key,
    Menu,
    Palette,
    Button,
    /// A context menu.
    Context,
    Tray,
    Cli,
    Link,
    Mcp,
    Notification,
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum OverlayAction {
    Open,
    Close,
}

/// One thing the owner did. Text fields hold ids and kinds only; recording cleans them (`UsageLog::record`).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum UsageEvent {
    Launch {
        how: LaunchHow,
    },
    Quit,
    /// `name` is the window's label.
    Window {
        name: String,
        action: WindowAction,
    },
    /// The kind of page shown (`list/board`, `settings/shortcuts`), never which item or list.
    View {
        route: String,
    },
    Command {
        id: String,
        via: Via,
    },
    /// `kind` is the overlay's kind (`sheet`, `popover`).
    Overlay {
        kind: String,
        action: OverlayAction,
    },
    /// The kind of an error the owner saw.
    Error {
        kind: String,
    },
}

impl UsageEvent {
    /// The event with id characters only in its text, and a command without its family's argument unless
    /// the app's namer already named it exactly.
    pub(super) fn cleaned(self, command_named: bool) -> Self {
        match self {
            Self::Window { name, action } => Self::Window {
                name: clean_text(&name),
                action,
            },
            Self::View { route } => Self::View {
                route: clean_text(&route),
            },
            Self::Command { id, via } => Self::Command {
                id: if command_named {
                    clean_text(&id)
                } else {
                    usage_id(&id)
                },
                via,
            },
            Self::Overlay { kind, action } => Self::Overlay {
                kind: clean_text(&kind),
                action,
            },
            Self::Error { kind } => Self::Error {
                kind: clean_text(&kind),
            },
            Self::Launch { .. } | Self::Quit => self,
        }
    }

    /// Whether only the app's Rust side knows of it, so a page may not report it.
    pub(super) fn rust_only(&self) -> bool {
        matches!(self, Self::Launch { .. } | Self::Quit | Self::Window { .. })
    }
}

fn clean_text(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '/' | ':'))
        .take(MAX_TEXT)
        .collect()
}

/// A command id as the usage log keeps it: id characters only, without the argument of a family
/// (`issue:open:NW-1` is `issue:open`) and without a second segment that holds a path
/// (`switch:/demo/site` is `switch`).
pub fn usage_id(id: &str) -> String {
    let id = clean_text(id);
    let id = match id.match_indices(':').nth(1) {
        Some((cut, _)) => &id[..cut],
        None => &id,
    };
    match id.split_once(':') {
        Some((first, rest)) if rest.contains('/') => first.to_string(),
        _ => id.to_string(),
    }
}

/// Which app writes the lines, and which version of it (`env!("CARGO_PKG_VERSION")`).
#[derive(Clone, Copy, Debug)]
pub struct UsageSource {
    pub app: &'static str,
    pub build: &'static str,
}

#[derive(Serialize)]
struct Line<'a> {
    v: u8,
    at: String,
    app: &'static str,
    build: &'static str,
    #[serde(flatten)]
    event: &'a UsageEvent,
}

/// The JSON line for `event`; `at` keeps its offset, so the line reads in local time.
pub(super) fn line(source: UsageSource, event: &UsageEvent, at: DateTime<Local>) -> Option<String> {
    let line = Line {
        v: 1,
        at: at.to_rfc3339_opts(SecondsFormat::Secs, false),
        app: source.app,
        build: source.build,
        event,
    };
    serde_json::to_string(&line).ok()
}
