//! The screens and the pointer, for placing a window on the screen the owner works on (an overlay at the
//! top center of the screen under the pointer, like Spotlight). The geometry is pure; `screens` and
//! `pointer` ask AppKit. All in Cocoa coordinates: points, y grows upwards from the bottom of the screen
//! with the menu bar.

use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{class, msg_send};
use objc2_foundation::{NSPoint, NSRect};

/// A rectangle in points.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    pub const fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    /// Left and bottom edges inside, right and top edges outside, so neighbouring screens never both
    /// contain a point.
    pub fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.width && y >= self.y && y < self.y + self.height
    }
}

/// A screen's whole frame (to find it) and its visible frame without menu bar and Dock (to place in).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Screen {
    pub frame: Rect,
    pub visible: Rect,
}

/// The screen containing the point, else the first (the one with the menu bar); `None` without screens.
pub fn screen_at(screens: &[Screen], x: f64, y: f64) -> Option<Screen> {
    screens
        .iter()
        .find(|screen| screen.frame.contains(x, y))
        .or(screens.first())
        .copied()
}

/// How far down its screen an overlay's top edge sits, as a share of the screen's height.
const TOP_SHARE: f64 = 0.2;

/// The frame that centres a window of this size horizontally in `visible` with its top edge a fifth of the
/// way down, kept inside `visible` (a window larger than it keeps its top-left corner there).
pub fn top_center(visible: Rect, width: f64, height: f64) -> Rect {
    let (left, bottom) = (visible.x, visible.y);
    let (right, top) = (left + visible.width, bottom + visible.height);
    let x = (left + (visible.width - width) / 2.0)
        .min(right - width)
        .max(left);
    let top_edge = (top - visible.height * TOP_SHARE)
        .max(bottom + height)
        .min(top);
    Rect::new(x.round(), (top_edge - height).round(), width, height)
}

fn to_rect(rect: NSRect) -> Rect {
    Rect::new(
        rect.origin.x,
        rect.origin.y,
        rect.size.width,
        rect.size.height,
    )
}

/// Every screen, the one with the menu bar first. Main thread only.
pub fn screens() -> Vec<Screen> {
    // SAFETY: `+[NSScreen screens]` returns an array of NSScreen; `frame` and `visibleFrame` are plain
    // getters.
    unsafe {
        let Some(screens): Option<Retained<AnyObject>> = msg_send![class!(NSScreen), screens]
        else {
            return Vec::new();
        };
        let count: usize = msg_send![&screens, count];
        (0..count)
            .map(|i| {
                let screen: Retained<AnyObject> = msg_send![&screens, objectAtIndex: i];
                let frame: NSRect = msg_send![&screen, frame];
                let visible: NSRect = msg_send![&screen, visibleFrame];
                Screen {
                    frame: to_rect(frame),
                    visible: to_rect(visible),
                }
            })
            .collect()
    }
}

/// Where the pointer is.
pub fn pointer() -> (f64, f64) {
    // SAFETY: `+[NSEvent mouseLocation]` takes no arguments and returns a point.
    let point: NSPoint = unsafe { msg_send![class!(NSEvent), mouseLocation] };
    (point.x, point.y)
}

/// The screen under the pointer. Main thread only.
pub fn pointer_screen() -> Option<Screen> {
    let (x, y) = pointer();
    screen_at(&screens(), x, y)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screen(frame: Rect) -> Screen {
        Screen {
            frame,
            visible: frame,
        }
    }

    fn four() -> [Screen; 4] {
        [
            screen(Rect::new(0.0, 0.0, 1440.0, 900.0)),
            screen(Rect::new(1440.0, 0.0, 1920.0, 1080.0)),
            screen(Rect::new(-1280.0, 0.0, 1280.0, 1024.0)),
            screen(Rect::new(0.0, -800.0, 1440.0, 800.0)),
        ]
    }

    #[test]
    fn a_rect_contains_its_left_and_bottom_edges_but_not_its_right_and_top_edges() {
        let rect = Rect::new(10.0, 20.0, 100.0, 50.0);
        for (x, y, expected) in [
            (10.0, 20.0, true),
            (109.9, 69.9, true),
            (110.0, 30.0, false),
            (50.0, 70.0, false),
            (9.9, 30.0, false),
            (50.0, 19.9, false),
        ] {
            assert_eq!(rect.contains(x, y), expected, "({x}, {y})");
        }
    }

    #[test]
    fn screen_at_finds_the_screen_under_the_point() {
        let screens = four();
        for (x, y, index) in [
            (100.0, 100.0, 0),
            (2000.0, 500.0, 1),
            (-500.0, 300.0, 2),
            (700.0, -100.0, 3),
            (1440.0, 100.0, 1),
        ] {
            assert_eq!(
                screen_at(&screens, x, y),
                Some(screens[index]),
                "({x}, {y})"
            );
        }
    }

    #[test]
    fn a_point_on_no_screen_falls_back_to_the_first_and_no_screens_give_none() {
        let screens = four();
        assert_eq!(screen_at(&screens, 9000.0, 9000.0), Some(screens[0]));
        assert_eq!(screen_at(&[], 10.0, 10.0), None);
    }

    #[test]
    fn top_center_puts_the_top_edge_a_fifth_down_and_centers_horizontally() {
        assert_eq!(
            top_center(Rect::new(0.0, 0.0, 1440.0, 875.0), 600.0, 400.0),
            Rect::new(420.0, 300.0, 600.0, 400.0)
        );
        assert_eq!(
            top_center(Rect::new(100.0, 50.0, 1440.0, 875.0), 600.0, 400.0),
            Rect::new(520.0, 350.0, 600.0, 400.0)
        );
    }

    #[test]
    fn top_center_keeps_a_tall_window_on_the_screen() {
        let visible = Rect::new(0.0, 0.0, 1440.0, 875.0);
        assert_eq!(
            top_center(visible, 600.0, 800.0),
            Rect::new(420.0, 0.0, 600.0, 800.0)
        );
        assert_eq!(
            top_center(visible, 2000.0, 1000.0),
            Rect::new(0.0, -125.0, 2000.0, 1000.0)
        );
    }
}
