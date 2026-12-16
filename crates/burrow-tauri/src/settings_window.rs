//! The Settings window: a window of its own, built on first use and hidden instead of closed, so it comes
//! back on the page it showed. A first ask opens it at `?page=<id>`; a later one tells the open page which
//! one to show, through an event. What differs per app comes in as a `SettingsWindow`.

use tauri::{
    AppHandle, Emitter, LogicalPosition, Manager, Runtime, TitleBarStyle, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};

/// The app's Settings window as data.
#[derive(Debug, Clone, PartialEq)]
pub struct SettingsWindow {
    /// The window's label.
    pub label: String,
    /// The window's title, hidden behind the overlay title bar and read by Mission Control.
    pub title: String,
    /// The page's path in the bundle (`src/windows/settings/index.html`).
    pub path: String,
    /// The event an open window gets with the page id to show.
    pub open_event: String,
    /// Width and height in logical points.
    pub size: (f64, f64),
    /// The smallest width and height.
    pub min_size: (f64, f64),
}

impl SettingsWindow {
    /// A window with the family's size, 880 by 720 and at least 760 by 560.
    pub fn new(
        label: impl Into<String>,
        title: impl Into<String>,
        path: impl Into<String>,
        open_event: impl Into<String>,
    ) -> Self {
        Self {
            label: label.into(),
            title: title.into(),
            path: path.into(),
            open_event: open_event.into(),
            size: (880.0, 720.0),
            min_size: (760.0, 560.0),
        }
    }

    /// Sets the size and the smallest size.
    pub fn sized(mut self, size: (f64, f64), min_size: (f64, f64)) -> Self {
        self.size = size;
        self.min_size = min_size;
        self
    }

    /// The page's URL, with `?page=<id>` (percent-encoded) when a page is asked for.
    pub fn url(&self, page: Option<&str>) -> String {
        let Some(page) = page else {
            return self.path.clone();
        };
        let encoded: String = url::form_urlencoded::byte_serialize(page.as_bytes()).collect();
        // A literal `+` is already `%2B`, so every `+` left stands for a space.
        format!("{}?page={}", self.path, encoded.replace('+', "%20"))
    }

    fn build<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        page: Option<&str>,
    ) -> tauri::Result<WebviewWindow<R>> {
        let url = WebviewUrl::App(self.url(page).into());
        WebviewWindowBuilder::new(app, &self.label, url)
            .title(&self.title)
            .inner_size(self.size.0, self.size.1)
            .min_inner_size(self.min_size.0, self.min_size.1)
            .maximizable(false)
            .visible(false)
            .title_bar_style(TitleBarStyle::Overlay)
            .hidden_title(true)
            .traffic_light_position(LogicalPosition::new(20.0, 22.0))
            .build()
    }

    /// Shows Settings at `page` when given, else where it was, and returns the window for the app to
    /// bring forward its own way; `None` (logged) when it could not be built. Main thread, or an async
    /// command: building a window from a sync command blocks.
    pub fn open<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        page: Option<&str>,
    ) -> Option<WebviewWindow<R>> {
        let window = self.prepare(app, page)?;
        if let Err(e) = window.show() {
            log::warn!("Couldn't show Settings: {e}");
        }
        Some(window)
    }

    /// Like [`open`](Self::open), but leaves a new window hidden, so the app can place it before it shows it.
    pub fn prepare<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        page: Option<&str>,
    ) -> Option<WebviewWindow<R>> {
        let Some(window) = app.get_webview_window(&self.label) else {
            return self
                .build(app, page)
                .inspect_err(|e| log::warn!("Couldn't open Settings: {e}"))
                .ok();
        };
        if let Some(page) = page
            && let Err(e) = window.emit_to(self.label.as_str(), &self.open_event, page)
        {
            log::warn!("Couldn't show the Settings page {page}: {e}");
        }
        Some(window)
    }

    /// Hides the window, keeping its page; true when there was one.
    pub fn hide<R: Runtime>(&self, app: &AppHandle<R>) -> bool {
        let exists = app.get_webview_window(&self.label).is_some();
        crate::window::hide(app, &self.label);
        exists
    }

    /// For the app's `CloseRequested` handler: hides the window when `label` is this one and says so,
    /// and the app then calls `api.prevent_close()`.
    pub fn close_requested<R: Runtime>(&self, app: &AppHandle<R>, label: &str) -> bool {
        label == self.label && self.hide(app)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::App;
    use tauri::test::{MockRuntime, mock_builder, mock_context, noop_assets};

    fn app() -> App<MockRuntime> {
        mock_builder()
            .build(mock_context(noop_assets()))
            .expect("the mock app builds")
    }

    fn open_settings(app: &App<MockRuntime>) {
        window()
            .open(app.handle(), None)
            .expect("the mock window builds");
    }

    #[test]
    fn hiding_a_window_that_does_not_exist_returns_false() {
        let app = app();
        assert!(!window().hide(app.handle()));
    }

    #[test]
    fn hiding_an_open_window_returns_true() {
        let app = app();
        open_settings(&app);

        assert!(window().hide(app.handle()));
    }

    #[test]
    fn a_close_request_for_another_window_is_not_handled() {
        let app = app();
        open_settings(&app);

        assert!(!window().close_requested(app.handle(), "main"));
    }

    #[test]
    fn a_close_request_for_the_open_settings_window_is_handled() {
        let app = app();
        open_settings(&app);

        assert!(window().close_requested(app.handle(), "settings"));
    }

    #[test]
    fn a_close_request_for_a_settings_window_that_is_gone_is_not_handled() {
        let app = app();
        assert!(!window().close_requested(app.handle(), "settings"));
    }

    fn window() -> SettingsWindow {
        SettingsWindow::new(
            "settings",
            "Settings",
            "src/windows/settings/index.html",
            "settings:open",
        )
    }

    #[test]
    fn without_a_page_the_url_is_the_path() {
        assert_eq!(window().url(None), "src/windows/settings/index.html");
    }

    #[test]
    fn a_page_is_appended_percent_encoded() {
        for (page, query) in [
            ("general", "general"),
            ("keyboard shortcuts", "keyboard%20shortcuts"),
            ("a+b", "a%2Bb"),
            ("a b+c", "a%20b%2Bc"),
            ("a&b=c", "a%26b%3Dc"),
        ] {
            assert_eq!(
                window().url(Some(page)),
                format!("src/windows/settings/index.html?page={query}"),
                "{page}"
            );
        }
    }
}
