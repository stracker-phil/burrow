//! What System Settings → Notifications allows the app, from the UserNotifications framework (feature
//! `notifications`). `read` and `ask` block until macOS answers, so never on the main thread. The framework
//! stops a process without a bundle (`tauri dev`, tests), so outside an `.app` nothing is asked.

use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2::runtime::Bool;
use objc2_foundation::NSError;
use objc2_user_notifications::{
    UNAlertStyle, UNAuthorizationOptions, UNAuthorizationStatus, UNNotificationSettings,
    UNUserNotificationCenter,
};
use serde::Serialize;

/// The notification center answers on its own queue; past this the answer counts as unknown.
const WAIT: Duration = Duration::from_secs(3);
/// macOS's question waits for the owner.
const ASK_WAIT: Duration = Duration::from_secs(60);

/// What the app's notifications may do; sent to the page in camelCase (`notAsked`).
#[derive(Serialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Permission {
    /// Allowed, and each one stays until it is dismissed.
    Persistent,
    /// Allowed, but each one disappears after a few seconds.
    Temporary,
    /// Not allowed, or never shown on the desktop.
    Off,
    /// macOS hasn't asked the owner yet.
    NotAsked,
    /// Not read yet, macOS didn't answer, or this process can't ask.
    #[default]
    Unknown,
}

impl Permission {
    /// The permission an authorization status and alert style amount to.
    pub fn from_settings(status: UNAuthorizationStatus, style: UNAlertStyle) -> Self {
        match status {
            UNAuthorizationStatus::NotDetermined => Self::NotAsked,
            UNAuthorizationStatus::Denied => Self::Off,
            UNAuthorizationStatus::Authorized
            | UNAuthorizationStatus::Provisional
            | UNAuthorizationStatus::Ephemeral => match style {
                UNAlertStyle::Alert => Self::Persistent,
                UNAlertStyle::Banner => Self::Temporary,
                // Allowed, but only in the Notification Center, never on the desktop.
                _ => Self::Off,
            },
            _ => Self::Unknown,
        }
    }
}

fn bundled() -> bool {
    std::env::current_exe()
        .map(|exe| exe.to_string_lossy().contains(".app/Contents/MacOS/"))
        .unwrap_or(false)
}

/// What macOS allows now; `Unknown` outside a bundle or when the center doesn't answer within 3 seconds.
pub fn read() -> Permission {
    if !bundled() {
        return Permission::Unknown;
    }
    let (send, receive) = mpsc::channel();
    let handler = RcBlock::new(move |settings: std::ptr::NonNull<UNNotificationSettings>| {
        // SAFETY: the framework passes a valid settings object for the duration of the call.
        let settings = unsafe { settings.as_ref() };
        let _ = send.send(Permission::from_settings(
            settings.authorizationStatus(),
            settings.alertStyle(),
        ));
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getNotificationSettingsWithCompletionHandler(&handler);
    receive.recv_timeout(WAIT).unwrap_or(Permission::Unknown)
}

/// Shows macOS's one-time question for alerts and sounds (and the Dock badge with `badge`); returns once
/// answered or after a minute. Outside a bundle it returns at once.
pub fn ask(badge: bool) {
    if !bundled() {
        return;
    }
    let (send, receive) = mpsc::channel();
    let handler = RcBlock::new(move |_granted: Bool, _error: *mut NSError| {
        let _ = send.send(());
    });
    let mut options = UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound;
    if badge {
        options |= UNAuthorizationOptions::Badge;
    }
    UNUserNotificationCenter::currentNotificationCenter()
        .requestAuthorizationWithOptions_completionHandler(options, &handler);
    let _ = receive.recv_timeout(ASK_WAIT);
}

/// System Settings → Notifications → the app with this bundle identifier.
pub fn settings_url(bundle_id: &str) -> String {
    format!("x-apple.systempreferences:com.apple.Notifications-Settings.extension?id={bundle_id}")
}

#[cfg(test)]
mod tests {
    use super::*;

    const STYLES: [UNAlertStyle; 3] = [
        UNAlertStyle::None,
        UNAlertStyle::Banner,
        UNAlertStyle::Alert,
    ];

    #[test]
    fn an_allowed_status_maps_by_its_alert_style() {
        for status in [
            UNAuthorizationStatus::Authorized,
            UNAuthorizationStatus::Provisional,
            UNAuthorizationStatus::Ephemeral,
        ] {
            for (style, expected) in [
                (UNAlertStyle::Alert, Permission::Persistent),
                (UNAlertStyle::Banner, Permission::Temporary),
                (UNAlertStyle::None, Permission::Off),
            ] {
                assert_eq!(
                    Permission::from_settings(status, style),
                    expected,
                    "{status:?} {style:?}"
                );
            }
        }
    }

    #[test]
    fn denied_is_off_and_not_determined_is_not_asked_for_every_style() {
        for style in STYLES {
            assert_eq!(
                Permission::from_settings(UNAuthorizationStatus::Denied, style),
                Permission::Off,
                "{style:?}"
            );
            assert_eq!(
                Permission::from_settings(UNAuthorizationStatus::NotDetermined, style),
                Permission::NotAsked,
                "{style:?}"
            );
        }
    }

    #[test]
    fn outside_a_bundle_the_permission_is_unknown_and_nothing_is_asked() {
        ask(true);

        assert_eq!(read(), Permission::Unknown);
    }

    #[test]
    fn the_page_reads_permissions_in_camel_case_and_unknown_is_the_default() {
        assert_eq!(
            serde_json::to_value(Permission::NotAsked).unwrap(),
            serde_json::json!("notAsked")
        );
        assert_eq!(Permission::default(), Permission::Unknown);
    }

    #[test]
    fn the_settings_url_names_the_app_by_bundle_identifier() {
        assert_eq!(
            settings_url("com.example.demo"),
            "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=com.example.demo"
        );
    }
}
