//! A window as a non-activating `NSPanel`, like Spotlight: it takes the keyboard without activating the app, so
//! the app in front stays in front and closing it never switches Spaces. The window's class is swapped for an
//! `NSPanel` subclass with tao's layout; a window whose class has another layout stays a plain window. Every
//! call runs on the main thread with a live `NSWindow` (`WebviewWindow::ns_window`).

use std::ffi::{CStr, c_void};

use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
use objc2::{class, msg_send, sel};

const NONACTIVATING_PANEL: usize = 1 << 7;
const CAN_JOIN_ALL_SPACES: usize = 1 << 0;
const MOVE_TO_ACTIVE_SPACE: usize = 1 << 1;
const IGNORES_CYCLE: usize = 1 << 6;
const FULL_SCREEN_AUXILIARY: usize = 1 << 8;
/// The ivar tao's `TaoWindow` adds; the panel class repeats it so the swapped window keeps its layout.
const FOCUSABLE: &CStr = c"focusable";

/// Whether the panel takes the keyboard. Both never become the main window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Keyboard {
    /// It becomes key when shown, although it has no title bar (a palette, a quick entry).
    Takes,
    /// It never becomes key: clicks reach it, the app in front keeps the focus (a rail, a badge).
    Never,
}

/// Which Spaces the panel shows on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Spaces {
    /// It appears on the active Space and stays there.
    Active,
    /// It is on every Space (a sticky view).
    All,
}

/// The window level, above or below other apps' windows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    /// `NSFloatingWindowLevel`: above normal windows, below menus.
    Floating,
    /// `NSStatusWindowLevel`: above full-screen windows and floating panels.
    Status,
    /// `NSPopUpMenuWindowLevel`: above other apps' windows, also full-screen ones.
    PopUpMenu,
}

impl Level {
    fn raw(self) -> isize {
        match self {
            Level::Floating => 3,
            Level::Status => 25,
            Level::PopUpMenu => 101,
        }
    }
}

extern "C-unwind" fn yes(_: &AnyObject, _: Sel) -> Bool {
    Bool::YES
}

extern "C-unwind" fn no(_: &AnyObject, _: Sel) -> Bool {
    Bool::NO
}

/// The panel class `name`, declared on its first use; a name keeps the keyboard choice it was declared with.
fn panel_class(name: &CStr, keyboard: Keyboard) -> &'static AnyClass {
    if let Some(class) = AnyClass::get(name) {
        return class;
    }
    let mut builder =
        ClassBuilder::new(name, class!(NSPanel)).expect("checked above that it is new");
    builder.add_ivar::<Bool>(FOCUSABLE);
    type Answer = extern "C-unwind" fn(&'static AnyObject, Sel) -> Bool;
    let (yes, no): (Answer, Answer) = (yes, no);
    let can_become_key = match keyboard {
        Keyboard::Takes => yes,
        Keyboard::Never => no,
    };
    // SAFETY: both selectors take no arguments and return BOOL.
    unsafe {
        builder.add_method(sel!(canBecomeKeyWindow), can_become_key);
        builder.add_method(sel!(canBecomeMainWindow), no);
    }
    builder.register()
}

/// Where `class` or one of its superclasses keeps the `FOCUSABLE` ivar. A window macOS observes has a
/// key-value-observing subclass of `TaoWindow`, which declares no ivars of its own.
fn focusable_offset(class: &AnyClass) -> Option<isize> {
    std::iter::successors(Some(class), |class| class.superclass())
        .find_map(|class| class.instance_variable(FOCUSABLE))
        .map(|ivar| ivar.offset())
}

/// Whether an object of `from` can become a `to` in place: same size and the same ivar where it was.
fn same_layout(from: &AnyClass, to: &AnyClass) -> bool {
    let Some(focusable) = focusable_offset(from) else {
        return false;
    };
    from.instance_size() == to.instance_size() && focusable_offset(to) == Some(focusable)
}

/// A live `NSWindow`, reached on the main thread.
pub struct Panel<'a>(&'a AnyObject);

impl Panel<'_> {
    /// # Safety
    /// `ns_window` is a live `NSWindow`, used only on the main thread while it lives.
    pub unsafe fn new(ns_window: *mut c_void) -> Self {
        // SAFETY: as the caller promises.
        Panel(unsafe { &*ns_window.cast::<AnyObject>() })
    }

    /// Turns the window into a non-activating panel of the class `class` (named after the app, e.g.
    /// `c"TasksPanel"`; one name per `keyboard`). False, and nothing changes, when the window's class has an
    /// unexpected layout: the caller logs that the window stays a plain one.
    pub fn make(&self, class: &CStr, keyboard: Keyboard) -> bool {
        let window = self.0;
        let panel = panel_class(class, keyboard);
        if window.class() != panel {
            if !same_layout(window.class(), panel) {
                return false;
            }
            // SAFETY: checked above that the panel class matches the window's size and ivar.
            unsafe { AnyObject::set_class(window, panel) };
        }
        // SAFETY: plain NSWindow / NSPanel setters on a live window.
        unsafe {
            let mask: usize = msg_send![window, styleMask];
            let _: () = msg_send![window, setStyleMask: mask | NONACTIVATING_PANEL];
            let _: () = msg_send![window, setHidesOnDeactivate: false];
        }
        true
    }

    /// Where the panel shows: on which Spaces and at which level. Either way it shows over a full-screen app
    /// and stays out of ⌘`.
    pub fn place(&self, spaces: Spaces, level: Level) {
        let spaces = match spaces {
            Spaces::Active => MOVE_TO_ACTIVE_SPACE,
            Spaces::All => CAN_JOIN_ALL_SPACES,
        };
        let behavior = spaces | FULL_SCREEN_AUXILIARY | IGNORES_CYCLE;
        // SAFETY: plain NSWindow setters on a live window.
        unsafe {
            let _: () = msg_send![self.0, setCollectionBehavior: behavior];
            let _: () = msg_send![self.0, setLevel: level.raw()];
        }
    }

    /// Brings the window to the front and, with `Keyboard::Takes`, gives it the keys without activating the app.
    pub fn show(&self, keyboard: Keyboard) {
        // SAFETY: plain NSWindow calls on a live window.
        unsafe {
            let _: () = msg_send![self.0, orderFrontRegardless];
            if keyboard == Keyboard::Takes {
                let _: () = msg_send![self.0, makeKeyWindow];
            }
        }
    }

    /// Invisible first, so whatever macOS does with the window afterwards, a closed panel isn't seen.
    pub fn hide(&self) {
        self.set_alpha(0.0);
        let none: Option<&AnyObject> = None;
        // SAFETY: plain NSWindow call on a live window.
        unsafe {
            let _: () = msg_send![self.0, orderOut: none];
        }
    }

    /// The window's opacity: 0 keeps a freshly made panel unseen until its page has painted.
    pub fn set_alpha(&self, alpha: f64) {
        // SAFETY: plain NSWindow setter on a live window.
        unsafe {
            let _: () = msg_send![self.0, setAlphaValue: alpha];
        }
    }

    pub fn is_key(&self) -> bool {
        // SAFETY: plain NSWindow getter on a live window.
        unsafe { msg_send![self.0, isKeyWindow] }
    }

    /// The shadow follows a transparent window's new outline at once instead of after the next redraw.
    pub fn invalidate_shadow(&self) {
        // SAFETY: plain NSWindow call on a live window.
        unsafe {
            let _: () = msg_send![self.0, invalidateShadow];
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use objc2::ClassType;
    use objc2::rc::Retained;
    use objc2::runtime::NSObject;

    // Makes sure AppKit is loaded so `NSPanel` resolves without the `webkit` feature.
    #[link(name = "AppKit", kind = "framework")]
    unsafe extern "C" {}

    fn plain_object() -> Retained<NSObject> {
        NSObject::new()
    }

    fn panel_of(object: &Retained<NSObject>) -> Panel<'_> {
        // SAFETY: the object is live; the tests only call `make`, which rejects it before sending any
        // window selector.
        unsafe { Panel::new(Retained::as_ptr(object) as *mut c_void) }
    }

    #[test]
    fn an_object_with_another_layout_stays_a_plain_object_for_every_keyboard_choice() {
        for (name, keyboard) in [
            (c"BurrowTestPanelTakes", Keyboard::Takes),
            (c"BurrowTestPanelNever", Keyboard::Never),
        ] {
            let object = plain_object();

            assert!(!panel_of(&object).make(name, keyboard), "{name:?}");

            assert_eq!(object.class(), NSObject::class(), "{name:?}");
        }
    }

    #[test]
    fn making_the_same_class_name_again_still_leaves_a_plain_object_alone() {
        let object = plain_object();
        let panel = panel_of(&object);

        let results = [
            panel.make(c"BurrowTestPanelReused", Keyboard::Takes),
            panel.make(c"BurrowTestPanelReused", Keyboard::Takes),
            panel.make(c"BurrowTestPanelReused", Keyboard::Never),
        ];

        assert_eq!(results, [false, false, false]);
        assert_eq!(object.class(), NSObject::class());
    }
}
