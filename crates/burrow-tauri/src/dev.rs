//! Debug-build conveniences for driving an app from its `scripts/dev` without disturbing the owner: window
//! placement, background launches and running JavaScript. Compiled into debug builds only, so the module
//! and every call site carry `#[cfg(debug_assertions)]`. The environment variables are named after the
//! app's prefix, which comes in as an argument (`TASKS` for `TASKS_WINDOW_FRAME`).

#[cfg(feature = "webkit")]
pub mod webkit;

use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, Runtime, WebviewWindow};

/// Where a window goes, in logical points.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Frame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Reads `x,y,width,height`; `None` unless these are four finite numbers with a width and height above zero.
pub fn parse_frame(raw: &str) -> Option<Frame> {
    let numbers: Vec<f64> = raw
        .split(',')
        .map(|part| part.trim().parse().ok())
        .collect::<Option<_>>()?;
    if !numbers.iter().all(|number| number.is_finite()) {
        return None;
    }
    match numbers[..] {
        [x, y, width, height] if width > 0.0 && height > 0.0 => Some(Frame {
            x,
            y,
            width,
            height,
        }),
        _ => None,
    }
}

/// The variable `<PREFIX>_<NAME>`, for an app's own debug settings beside these.
pub fn var(prefix: &str, name: &str) -> Option<String> {
    std::env::var(format!("{prefix}_{name}")).ok()
}

/// Whether `<PREFIX>_<NAME>` is `1`: the form of every debug switch.
pub fn flag(prefix: &str, name: &str) -> bool {
    var(prefix, name).is_some_and(|value| value == "1")
}

/// `<PREFIX>_WINDOW_FRAME="x,y,width,height"` places the main window.
pub fn window_frame(prefix: &str) -> Option<Frame> {
    parse_frame(&var(prefix, "WINDOW_FRAME")?)
}

/// `<PREFIX>_BACKGROUND=1` keeps the windows from taking focus.
pub fn background(prefix: &str) -> bool {
    flag(prefix, "BACKGROUND")
}

/// Moves and sizes the window to the frame; a window that is gone is left alone.
pub fn place<R: Runtime>(window: &WebviewWindow<R>, frame: Frame) {
    let _ = window.set_position(LogicalPosition::new(frame.x, frame.y));
    let _ = window.set_size(LogicalSize::new(frame.width, frame.height));
}

/// The window a script is meant for and the script itself: a first line `@<label>` names another window
/// than `main_label`.
pub fn eval_target<'a>(js: &'a str, main_label: &'a str) -> (&'a str, &'a str) {
    match js.strip_prefix('@').and_then(|rest| rest.split_once('\n')) {
        Some((label, rest)) => (label.trim(), rest),
        None => (main_label, js),
    }
}

/// Runs JavaScript sent by the app's dev script in the window `eval_target` names; nothing happens when
/// that window does not exist.
pub fn eval<R: Runtime>(app: &AppHandle<R>, main_label: &str, js: &str) {
    let (label, js) = eval_target(js, main_label);
    let Some(window) = app.get_webview_window(label) else {
        return;
    };
    if let Err(e) = window.eval(js) {
        log::warn!("Couldn't evaluate the dev script: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn four_finite_numbers_with_a_positive_size_parse_as_a_frame() {
        for (raw, expected) in [
            ("10,20,300,200", (10.0, 20.0, 300.0, 200.0)),
            (" 10 , 20 , 300 , 200 ", (10.0, 20.0, 300.0, 200.0)),
            ("-50,-20,300,200", (-50.0, -20.0, 300.0, 200.0)),
            ("1.5,2.5,300.5,200.25", (1.5, 2.5, 300.5, 200.25)),
        ] {
            let (x, y, width, height) = expected;
            assert_eq!(
                parse_frame(raw),
                Some(Frame {
                    x,
                    y,
                    width,
                    height
                }),
                "{raw}"
            );
        }
    }

    #[test]
    fn anything_else_is_no_frame() {
        for raw in [
            "",
            "10,20,300",
            "10,20,300,200,5",
            "10,20,0,200",
            "10,20,300,0",
            "10,20,-300,200",
            "a,20,300,200",
            "10,20,300,",
            "NaN,20,300,200",
            "inf,20,300,200",
            "10,20,300,inf",
        ] {
            assert_eq!(parse_frame(raw), None, "{raw:?}");
        }
    }

    #[test]
    fn a_first_line_with_a_label_names_the_window_for_the_rest() {
        for (js, expected) in [
            ("@settings\nwindow.go()", ("settings", "window.go()")),
            ("@ settings \nwindow.go()", ("settings", "window.go()")),
            ("@settings\nfirst\nsecond", ("settings", "first\nsecond")),
            ("@settings\n", ("settings", "")),
        ] {
            assert_eq!(eval_target(js, "main"), expected, "{js:?}");
        }
    }

    #[test]
    fn a_script_without_a_label_line_runs_in_the_main_window_whole() {
        for js in ["1 + 1", "@settings", "a\n@settings\nb"] {
            assert_eq!(eval_target(js, "main"), ("main", js), "{js:?}");
        }
    }
}
