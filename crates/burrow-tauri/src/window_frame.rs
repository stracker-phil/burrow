//! A window's frame kept between launches: noted on every move and resize, saved at most once a second and
//! when the app asks (the window hides, the app quits), and put back before the window first shows when it
//! is still mostly on a connected screen. Where the frame is stored stays the app's: a callback writes it.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use burrow_core::lock::MutexExt;
use serde::{Deserialize, Serialize};
use tauri::{LogicalPosition, LogicalSize, Runtime, WebviewWindow, Window};

const SAVE_DELAY: Duration = Duration::from_secs(1);

/// A rectangle in logical points: a window's outer position with its inner size, or a screen.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq)]
pub struct WindowFrame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl WindowFrame {
    /// `None` unless every number is finite and the size is positive: what a frame read from a file passes
    /// before it is used.
    pub fn checked(self) -> Option<Self> {
        let finite = [self.x, self.y, self.width, self.height]
            .iter()
            .all(|n| n.is_finite());
        (finite && self.width > 0.0 && self.height > 0.0).then_some(self)
    }

    fn area(&self) -> f64 {
        self.width * self.height
    }

    fn overlap(&self, other: &WindowFrame) -> f64 {
        let width = (self.x + self.width).min(other.x + other.width) - self.x.max(other.x);
        let height = (self.y + self.height).min(other.y + other.height) - self.y.max(other.y);
        width.max(0.0) * height.max(0.0)
    }
}

/// Whether at least half of `frame` is on the (non-overlapping) `screens`.
pub fn fits(frame: &WindowFrame, screens: &[WindowFrame]) -> bool {
    let visible: f64 = screens.iter().map(|screen| frame.overlap(screen)).sum();
    visible * 2.0 >= frame.area()
}

/// The window's frame now; `None` while it is minimized or full screen, which keeps the frame it had.
pub fn frame_of<R: Runtime>(window: &Window<R>) -> Option<WindowFrame> {
    if window.is_minimized().unwrap_or(true) || window.is_fullscreen().unwrap_or(true) {
        return None;
    }
    let scale = window.scale_factor().ok()?;
    let position = window.outer_position().ok()?.to_logical::<f64>(scale);
    let size = window.inner_size().ok()?.to_logical::<f64>(scale);
    WindowFrame {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    }
    .checked()
}

/// The connected screens, in logical points.
pub fn screens<R: Runtime>(window: &WebviewWindow<R>) -> Vec<WindowFrame> {
    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|monitor| {
            let scale = monitor.scale_factor();
            let position = monitor.position().to_logical::<f64>(scale);
            let size = monitor.size().to_logical::<f64>(scale);
            WindowFrame {
                x: position.x,
                y: position.y,
                width: size.width,
                height: size.height,
            }
        })
        .collect()
}

/// Puts the window at `saved` if that is still mostly on a connected screen; false, and the window keeps
/// its default place, otherwise (the screen it was on is gone).
pub fn restore<R: Runtime>(window: &WebviewWindow<R>, saved: WindowFrame) -> bool {
    let Some(saved) = saved
        .checked()
        .filter(|frame| fits(frame, &screens(window)))
    else {
        log::info!(
            "The saved frame of the {} window is off screen",
            window.label()
        );
        return false;
    };
    // Failing only means the window is gone.
    let _ = window.set_size(LogicalSize::new(saved.width, saved.height));
    let _ = window.set_position(LogicalPosition::new(saved.x, saved.y));
    true
}

/// The frame of one window waiting to be saved; clones share it. The app keeps one per window it
/// remembers and passes its write as `save`.
#[derive(Clone)]
pub struct FrameMemory {
    inner: Arc<Inner>,
}

struct Inner {
    pending: Mutex<Option<WindowFrame>>,
    scheduled: AtomicBool,
    save: Box<dyn Fn(WindowFrame) + Send + Sync>,
    #[cfg_attr(not(debug_assertions), allow(dead_code))]
    dev_prefix: &'static str,
}

impl FrameMemory {
    /// `save` writes a frame where the app keeps it (its view-state store) and logs a failure, which only
    /// means the next launch uses an older frame. In a debug build a window placed by
    /// `<dev_prefix>_WINDOW_FRAME` notes nothing: that frame is the dev scripts', not the owner's.
    pub fn new(
        dev_prefix: &'static str,
        save: impl Fn(WindowFrame) + Send + Sync + 'static,
    ) -> Self {
        Self {
            inner: Arc::new(Inner {
                pending: Mutex::new(None),
                scheduled: AtomicBool::new(false),
                save: Box::new(save),
                dev_prefix,
            }),
        }
    }

    /// For the window's `Moved` and `Resized` events: notes its frame and saves it a second later, once for
    /// any number of events in between.
    pub fn moved_or_resized<R: Runtime>(&self, window: &Window<R>) {
        #[cfg(debug_assertions)]
        if crate::dev::window_frame(self.inner.dev_prefix).is_some() {
            return;
        }
        if let Some(frame) = frame_of(window)
            && self.note(frame)
        {
            let memory = self.clone();
            std::thread::spawn(move || {
                std::thread::sleep(SAVE_DELAY);
                memory.save();
            });
        }
    }

    /// Keeps `frame` for the next `save`; true when no save is waiting yet, so the caller schedules one.
    pub fn note(&self, frame: WindowFrame) -> bool {
        *self.inner.pending.lock_unpoisoned() = Some(frame);
        !self.inner.scheduled.swap(true, Ordering::SeqCst)
    }

    /// Writes the frame noted last, if any: when the window hides and when the app quits.
    pub fn save(&self) {
        self.inner.scheduled.store(false, Ordering::SeqCst);
        let pending = self.inner.pending.lock_unpoisoned().take();
        if let Some(frame) = pending {
            (self.inner.save)(frame);
        }
    }
}

#[cfg(test)]
mod tests;
