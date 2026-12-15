//! What a dev script reads from a window's web view: a PNG of the window and the value of a script. Both go
//! through WebKit, not the screen, so a window that is covered, in the background or on another Space works
//! and the owner keeps the keyboard focus. `keep_painting` keeps such a window's page running.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc;
use std::time::Duration;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObjectProtocol};
use objc2::{MainThreadMarker, msg_send, sel};
use objc2_app_kit::{
    NSAffineTransformNSAppKitAdditions, NSBezierPath, NSBitmapImageFileType, NSBitmapImageRep,
    NSCompositingOperation, NSGraphicsContext, NSImage, NSWindingRule, NSWindowButton,
};
use objc2_foundation::{
    NSAffineTransform, NSDictionary, NSError, NSPoint, NSRect, NSSize, NSString,
};
use objc2_web_kit::{WKContentWorld, WKWebView};
use tauri::{Runtime, WebviewWindow};

/// WebKit answers within a frame or two; a window that never paints must not hang the script.
const TIMEOUT: Duration = Duration::from_secs(10);

/// The corner radius of a macOS window with a toolbar, in points.
const CORNER_RADIUS: f64 = 16.0;

/// Why a snapshot or a script brought nothing back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WebViewError {
    /// The window's web view could not be reached (the window is closing, or the runtime has none).
    Unreachable(String),
    /// WebKit or the script reported an error; the snapshot could not be drawn or written.
    Failed(String),
    /// No answer within `TIMEOUT`: the window never painted, or the script never settled.
    TimedOut,
}

impl std::fmt::Display for WebViewError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            WebViewError::Unreachable(why) => write!(f, "Couldn't reach the web view: {why}"),
            WebViewError::Failed(why) => f.write_str(why),
            WebViewError::TimedOut => f.write_str("The web view didn't answer in time"),
        }
    }
}

impl std::error::Error for WebViewError {}

type Reply<T> = Box<dyn FnOnce(Result<T, String>)>;

/// Runs `start` with the window's web view on the main thread and waits for the reply it is handed.
async fn ask<R, T, F>(window: &WebviewWindow<R>, start: F) -> Result<T, WebViewError>
where
    R: Runtime,
    T: Send + 'static,
    F: FnOnce(Retained<WKWebView>, Reply<T>) + Send + 'static,
{
    let (sender, receiver) = mpsc::channel::<Result<T, String>>();
    window
        .with_webview(move |webview| {
            // SAFETY: on macOS `inner` is the window's live WKWebView, and this closure runs on the main thread.
            let Some(web_view) = (unsafe { Retained::retain(webview.inner().cast::<WKWebView>()) })
            else {
                let _ = sender.send(Err("the window has no web view".into()));
                return;
            };
            start(web_view, Box::new(move |result| drop(sender.send(result))));
        })
        .map_err(|e| WebViewError::Unreachable(e.to_string()))?;
    let waited = tauri::async_runtime::spawn_blocking(move || receiver.recv_timeout(TIMEOUT)).await;
    match waited {
        Ok(Ok(result)) => result.map_err(WebViewError::Failed),
        Ok(Err(mpsc::RecvTimeoutError::Timeout)) => Err(WebViewError::TimedOut),
        Ok(Err(mpsc::RecvTimeoutError::Disconnected)) => Err(WebViewError::Unreachable(
            "the web view was never handed over".into(),
        )),
        Err(e) => Err(WebViewError::Unreachable(e.to_string())),
    }
}

/// A reply WebKit's completion block may call more than once; only the first call answers.
fn once<T: 'static>(reply: Reply<T>) -> impl Fn(Result<T, String>) {
    let reply = Mutex::new(Some(reply));
    move |result| {
        if let Some(reply) = reply.lock().ok().and_then(|mut reply| reply.take()) {
            reply(result);
        }
    }
}

/// Writes the window to `path` as a PNG at the screen's pixel density: the page as WebKit painted it, with the
/// window's traffic lights (as a background window draws them) and its rounded corners.
pub async fn snapshot<R: Runtime>(
    window: &WebviewWindow<R>,
    path: &Path,
) -> Result<(), WebViewError> {
    let target: PathBuf = path.to_path_buf();
    ask(window, move |web_view, reply| {
        let reply = once(reply);
        let view = web_view.clone();
        let done = RcBlock::new(move |image: *mut NSImage, error: *mut NSError| {
            // SAFETY: WebKit passes either a valid image or a valid error, each for the block's duration.
            let result = match (unsafe { image.as_ref() }, unsafe { error.as_ref() }) {
                (Some(image), _) => {
                    window_image(image, &view).and_then(|png| write_png(&png, &target))
                }
                (None, Some(error)) => Err(error.localizedDescription().to_string()),
                (None, None) => Err("WebKit returned no image".into()),
            };
            reply(result);
        });
        // SAFETY: no configuration means the visible bounds after the next paint; WebKit retains the block.
        unsafe { web_view.takeSnapshotWithConfiguration_completionHandler(None, &done) };
    })
    .await
}

/// Runs `body` as the body of an async function in the page and returns what it returns, as JSON text; `None`
/// for `undefined`. `return getComputedStyle(document.querySelector(".toolbar")).height` reads a style; an
/// awaited promise is waited for. A thrown error comes back as `Failed` with its message.
pub async fn eval_value<R: Runtime>(
    window: &WebviewWindow<R>,
    body: &str,
) -> Result<Option<String>, WebViewError> {
    let wrapped = format!(
        "const value = await (async () => {{\n{body}\n}})();\n\
         return value === undefined ? null : JSON.stringify(value);"
    );
    ask(window, move |web_view, reply| {
        let Some(mtm) = MainThreadMarker::new() else {
            reply(Err(
                "the web view was handed over off the main thread".into()
            ));
            return;
        };
        let reply = once(reply);
        let done = RcBlock::new(move |value: *mut AnyObject, error: *mut NSError| {
            // SAFETY: WebKit passes a valid value or error (or neither), each for the block's duration.
            let result = match (unsafe { value.as_ref() }, unsafe { error.as_ref() }) {
                (_, Some(error)) => Err(error.localizedDescription().to_string()),
                (Some(value), None) => {
                    Ok(value.downcast_ref::<NSString>().map(NSString::to_string))
                }
                (None, None) => Ok(None),
            };
            reply(result);
        });
        // SAFETY: the page's own world, no arguments and no frame (the main frame); WebKit retains the block.
        unsafe {
            web_view.callAsyncJavaScript_arguments_inFrame_inContentWorld_completionHandler(
                &NSString::from_str(&wrapped),
                None,
                None,
                &WKContentWorld::pageWorld(mtm),
                Some(&done),
            );
        }
    })
    .await
}

/// With `<PREFIX>_BACKGROUND=1` (the windows of the dev scripts), keeps the window's page visible to WebKit
/// while the window is covered or on another Space. WebKit otherwise marks it hidden and stops animation
/// frames, so a sheet that fades in never finishes and a snapshot shows it mid-way. Uses WebKit's private
/// `_setWindowOcclusionDetectionEnabled:` when present; debug builds only.
pub fn keep_painting<R: Runtime>(window: &WebviewWindow<R>, prefix: &str) {
    if !super::background(prefix) {
        return;
    }
    let result = window.with_webview(|webview| {
        // SAFETY: on macOS `inner` is the window's live WKWebView, and this closure runs on the main thread.
        let Some(web_view) = (unsafe { webview.inner().cast::<WKWebView>().as_ref() }) else {
            return;
        };
        let disable = sel!(_setWindowOcclusionDetectionEnabled:);
        if web_view.respondsToSelector(disable) {
            // SAFETY: the selector exists (checked above) and takes one BOOL.
            let _: () = unsafe { msg_send![web_view, _setWindowOcclusionDetectionEnabled: false] };
        }
    });
    if let Err(e) = result {
        log::warn!("Couldn't keep the covered window painting: {e}");
    }
}

/// The web view's snapshot with the window's traffic lights drawn on and its corners cut round.
fn window_image(
    snapshot: &NSImage,
    web_view: &WKWebView,
) -> Result<Retained<NSBitmapImageRep>, String> {
    let tiff = snapshot
        .TIFFRepresentation()
        .ok_or("The snapshot has no bitmap")?;
    let bitmap = NSBitmapImageRep::imageRepWithData(&tiff).ok_or("The snapshot has no bitmap")?;
    let context = NSGraphicsContext::graphicsContextWithBitmapImageRep(&bitmap)
        .ok_or("The snapshot can't be drawn on")?;
    let size = bitmap.size();
    NSGraphicsContext::saveGraphicsState_class();
    NSGraphicsContext::setCurrentContext(Some(&context));
    draw_traffic_lights(&context, web_view, size);
    cut_corners(&context, size);
    context.flushGraphics();
    NSGraphicsContext::restoreGraphicsState_class();
    Ok(bitmap)
}

/// Draws the window's close, minimize and zoom buttons where they sit over the web view; `size` is the
/// drawing's size, which may differ from the web view's in points.
fn draw_traffic_lights(context: &NSGraphicsContext, web_view: &WKWebView, size: NSSize) {
    let Some(window) = web_view.window() else {
        return;
    };
    let view = web_view.convertRect_toView(web_view.bounds(), None);
    let scale = size.width / view.size.width;
    for kind in [
        NSWindowButton::CloseButton,
        NSWindowButton::MiniaturizeButton,
        NSWindowButton::ZoomButton,
    ] {
        let Some(button) = window.standardWindowButton(kind) else {
            continue;
        };
        if button.isHidden() {
            continue;
        }
        let bounds = button.bounds();
        let at = button.convertRect_toView(bounds, None);
        context.saveGraphicsState();
        let place = NSAffineTransform::transform();
        place.scaleBy(scale);
        place.translateXBy_yBy(at.origin.x - view.origin.x, at.origin.y - view.origin.y);
        place.concat();
        button.displayRectIgnoringOpacity_inContext(bounds, context);
        context.restoreGraphicsState();
    }
}

/// Clears what lies outside the window's rounded corners.
fn cut_corners(context: &NSGraphicsContext, size: NSSize) {
    let rect = NSRect::new(NSPoint::new(0.0, 0.0), size);
    let outside = NSBezierPath::bezierPathWithRect(rect);
    outside.appendBezierPath(&NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(
        rect,
        CORNER_RADIUS,
        CORNER_RADIUS,
    ));
    outside.setWindingRule(NSWindingRule::EvenOdd);
    context.setCompositingOperation(NSCompositingOperation::Clear);
    outside.fill();
}

fn write_png(bitmap: &NSBitmapImageRep, path: &Path) -> Result<(), String> {
    // SAFETY: an empty property dictionary is valid for every file type.
    let png = unsafe {
        bitmap.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new())
    }
    .ok_or("The snapshot couldn't be encoded as PNG")?;
    std::fs::write(path, png.to_vec()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::test::{MockRuntime, mock_builder, mock_context, noop_assets};
    use tauri::{App, WebviewUrl, WebviewWindowBuilder};

    fn app_with_window() -> (App<MockRuntime>, WebviewWindow<MockRuntime>) {
        let app = mock_builder()
            .build(mock_context(noop_assets()))
            .expect("the mock app builds");
        let window = WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
            .build()
            .expect("the mock window builds");
        (app, window)
    }

    fn unreachable_without_a_web_view() -> WebViewError {
        WebViewError::Unreachable("the web view was never handed over".into())
    }

    #[test]
    fn errors_read_as_sentences() {
        for (error, expected) in [
            (
                WebViewError::Unreachable("x".into()),
                "Couldn't reach the web view: x",
            ),
            (WebViewError::Failed("boom".into()), "boom"),
            (WebViewError::TimedOut, "The web view didn't answer in time"),
        ] {
            assert_eq!(error.to_string(), expected, "{error:?}");
        }
    }

    #[test]
    fn a_window_whose_runtime_never_hands_over_a_web_view_is_unreachable_for_a_snapshot() {
        let (_app, window) = app_with_window();
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("window.png");

        let result = tauri::async_runtime::block_on(snapshot(&window, &path));

        assert_eq!(result, Err(unreachable_without_a_web_view()));
        assert!(!path.exists());
    }

    #[test]
    fn a_window_whose_runtime_never_hands_over_a_web_view_is_unreachable_for_a_script() {
        let (_app, window) = app_with_window();

        let result = tauri::async_runtime::block_on(eval_value(&window, "return 1 + 1"));

        assert_eq!(result, Err(unreachable_without_a_web_view()));
    }

    #[test]
    fn keeping_a_window_painting_without_the_background_flag_does_nothing() {
        let (_app, window) = app_with_window();

        keep_painting(&window, "BURROW_TEST_KP");
    }
}
