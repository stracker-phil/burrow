//! The main window and the window in front: shown and brought forward, hidden instead of closed, and asked to
//! run a page command. The app keeps running while its windows are hidden; what a close of another window does
//! (Settings, a panel) stays the app's.

use tauri::{AppHandle, Emitter, Manager, Runtime, WebviewWindow};

/// The event the main window gets when it was hidden and shows again (the page refreshes what went stale).
pub const WINDOW_OPENED_EVENT: &str = "window_opened";
/// The event the main window gets with a page command's id to run (`page:<id>` from the menus).
pub const PAGE_COMMAND_EVENT: &str = "page_command";

/// The app's main window: its label, and the prefix of its debug variables (`<PREFIX>_BACKGROUND=1` keeps it
/// from taking focus, so the dev scripts never steal it).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MainWindow {
    pub label: &'static str,
    pub dev_prefix: &'static str,
}

impl MainWindow {
    /// The window labelled `main`.
    pub const fn new(dev_prefix: &'static str) -> Self {
        Self {
            label: "main",
            dev_prefix,
        }
    }

    /// Shows the hidden or minimized window and brings it to the front.
    pub fn show<R: Runtime>(&self, app: &AppHandle<R>) {
        self.show_in_background(app);
        if let Some(window) = app.get_webview_window(self.label) {
            self.bring_to_front(&window);
        }
    }

    /// Shows the window without bringing the app to the front; sends [`WINDOW_OPENED_EVENT`] when it was hidden.
    pub fn show_in_background<R: Runtime>(&self, app: &AppHandle<R>) {
        let opening = !self.visible(app);
        if let Some(window) = app.get_webview_window(self.label)
            && let Err(e) = window.show()
        {
            log::warn!("Couldn't show the main window: {e}");
        }
        if opening && let Err(e) = app.emit_to(self.label, WINDOW_OPENED_EVENT, ()) {
            log::warn!("Couldn't tell the page the window opened: {e}");
        }
    }

    pub fn visible<R: Runtime>(&self, app: &AppHandle<R>) -> bool {
        is_visible(app, self.label)
    }

    pub fn hide<R: Runtime>(&self, app: &AppHandle<R>) {
        hide(app, self.label);
    }

    /// Shows the window and asks its page to run one of its own commands.
    pub fn run_page_command<R: Runtime>(&self, app: &AppHandle<R>, id: &str) {
        self.show(app);
        if let Err(e) = app.emit_to(self.label, PAGE_COMMAND_EVENT, id) {
            log::warn!("Couldn't ask the window to run {id}: {e}");
        }
    }

    fn bring_to_front<R: Runtime>(&self, window: &WebviewWindow<R>) {
        #[cfg(debug_assertions)]
        if crate::dev::background(self.dev_prefix) {
            return;
        }
        // Failing only means the window is gone; there is nothing left to bring forward.
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn is_visible<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    app.get_webview_window(label)
        .and_then(|window| window.is_visible().ok())
        .unwrap_or(false)
}

/// Hides the window `label`, if it exists.
pub fn hide<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(window) = app.get_webview_window(label)
        && let Err(e) = window.hide()
    {
        log::warn!("Couldn't hide the {label} window: {e}");
    }
}

/// The window in front, if one of the app's is.
pub fn focused_window<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.webview_windows()
        .into_values()
        .find(|window| window.is_focused().unwrap_or(false))
}

/// The label of the window in front, if any.
pub fn focused_label<R: Runtime>(app: &AppHandle<R>) -> Option<String> {
    focused_window(app).map(|window| window.label().to_string())
}

/// ⌘W: asks the window in front to close, so it takes the path of its red button: the app's
/// `CloseRequested` handler decides (hide and `prevent_close` for the main window and Settings, record the
/// close). A window the handler lets close is closed.
pub fn close_focused<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = focused_window(app)
        && let Err(e) = window.close()
    {
        log::warn!("Couldn't close the {} window: {e}", window.label());
    }
}

/// Reloads the page of the window in front (debug builds).
#[cfg(debug_assertions)]
pub fn reload_focused<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = focused_window(app)
        && let Err(e) = window.eval("location.reload()")
    {
        log::warn!("Couldn't reload the page: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};
    use tauri::test::{MockRuntime, mock_builder, mock_context, noop_assets};
    use tauri::{App, Listener, WebviewUrl, WebviewWindowBuilder};

    const MAIN: MainWindow = MainWindow::new("DEMO");

    fn app_without_windows() -> App<MockRuntime> {
        mock_builder()
            .build(mock_context(noop_assets()))
            .expect("the mock app builds")
    }

    fn app_with_main_window() -> (App<MockRuntime>, WebviewWindow<MockRuntime>) {
        let app = app_without_windows();
        let window = WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
            .build()
            .expect("the mock window builds");
        (app, window)
    }

    fn payloads_of(window: &WebviewWindow<MockRuntime>, event: &str) -> Arc<Mutex<Vec<String>>> {
        let received = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&received);
        window.listen(event, move |e| {
            sink.lock().unwrap().push(e.payload().to_string());
        });
        received
    }

    #[test]
    fn a_missing_window_is_not_visible() {
        let app = app_without_windows();
        assert!(!MAIN.visible(app.handle()));
    }

    #[test]
    fn showing_hiding_and_running_commands_on_a_missing_window_do_nothing() {
        let app = app_without_windows();
        let handle = app.handle();

        MAIN.show(handle);
        MAIN.show_in_background(handle);
        MAIN.hide(handle);
        MAIN.run_page_command(handle, "garden.water");
        hide(handle, "ghost");
        close_focused(handle);

        assert!(!MAIN.visible(handle));
    }

    #[test]
    fn a_page_command_reaches_the_main_window_with_its_id() {
        let (app, window) = app_with_main_window();
        let received = payloads_of(&window, PAGE_COMMAND_EVENT);

        MAIN.run_page_command(app.handle(), "garden.water");

        assert_eq!(*received.lock().unwrap(), vec!["\"garden.water\""]);
    }

    #[test]
    fn each_page_command_is_delivered_once_in_order() {
        let (app, window) = app_with_main_window();
        let received = payloads_of(&window, PAGE_COMMAND_EVENT);

        MAIN.run_page_command(app.handle(), "garden.water");
        MAIN.run_page_command(app.handle(), "garden.prune");

        assert_eq!(
            *received.lock().unwrap(),
            vec!["\"garden.water\"", "\"garden.prune\""]
        );
    }

    #[test]
    fn a_window_that_is_already_visible_gets_no_window_opened_event() {
        let (app, window) = app_with_main_window();
        let received = payloads_of(&window, WINDOW_OPENED_EVENT);

        MAIN.show_in_background(app.handle());
        MAIN.show_in_background(app.handle());

        assert!(received.lock().unwrap().is_empty());
    }

    #[test]
    fn no_window_is_in_front_when_none_is_focused() {
        let (app, _window) = app_with_main_window();
        assert_eq!(focused_label(app.handle()), None);
        assert!(focused_window(app.handle()).is_none());
        close_focused(app.handle());
    }

    #[test]
    fn the_event_names_are_the_contract_with_the_page() {
        assert_eq!(WINDOW_OPENED_EVENT, "window_opened");
        assert_eq!(PAGE_COMMAND_EVENT, "page_command");
    }
}
