//! A window as a non-activating `NSPanel`, like Spotlight: it takes the keyboard without activating the app, so
//! the app in front stays in front and closing it never switches Spaces. The window's class is swapped for an
//! `NSPanel` subclass that repeats the instance variables the window's own class adds to `NSWindow`, so the
//! object keeps its layout whatever tao declares (`focusable` in tao 0.37.1, objc2's `ivars` from 0.37.2); a
//! window whose class is no `NSWindow` or lays its variables out otherwise stays a plain window. Every call
//! runs on the main thread with a live `NSWindow` (`WebviewWindow::ns_window`).

use std::ffi::{CStr, CString, c_void};

use objc2::encode::Encode;
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::{class, ffi, msg_send, sel};

const NONACTIVATING_PANEL: usize = 1 << 7;

/// The association key that marks a window `hide` made invisible; only its address counts.
static HIDDEN_UNSEEN: u8 = 0;
const CAN_JOIN_ALL_SPACES: usize = 1 << 0;
const MOVE_TO_ACTIVE_SPACE: usize = 1 << 1;
const IGNORES_CYCLE: usize = 1 << 6;
const FULL_SCREEN_AUXILIARY: usize = 1 << 8;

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

/// An instance variable a window class adds to `NSWindow`.
struct Ivar {
    name: CString,
    offset: isize,
    encoding: CString,
}

/// The instance variables `class` and its superclasses below `NSWindow` declare, by offset; `None` when
/// `class` is no `NSWindow`. A window macOS observes has a key-value-observing subclass that adds none.
fn window_ivars(class: &AnyClass) -> Option<Vec<Ivar>> {
    let window = class!(NSWindow);
    let mut ivars = Vec::new();
    let mut current = Some(class);
    while let Some(class) = current {
        if class == window {
            ivars.sort_by_key(|ivar: &Ivar| ivar.offset);
            return Some(ivars);
        }
        ivars.extend(class.instance_variables().iter().map(|ivar| Ivar {
            name: ivar.name().to_owned(),
            offset: ivar.offset(),
            encoding: ivar.type_encoding().to_owned(),
        }));
        current = class.superclass();
    }
    None
}

/// The panel class `name`, declared on its first use with the instance variables of `window`; a name keeps
/// the keyboard choice and the layout it was declared with. `None` when `window` is no `NSWindow` or its
/// variables cannot follow `NSPanel`'s own.
fn panel_class(name: &CStr, keyboard: Keyboard, window: &AnyClass) -> Option<&'static AnyClass> {
    if let Some(class) = AnyClass::get(name) {
        return Some(class);
    }
    let ivars = window_ivars(window)?;
    let panel = class!(NSPanel);
    // SAFETY: a new class pair under a name no class has (checked above), filled and registered on this
    // thread, or disposed of when a variable does not fit.
    unsafe {
        let class = ffi::objc_allocateClassPair(panel, name.as_ptr(), 0);
        if class.is_null() {
            return None;
        }
        let ends = ivars
            .iter()
            .skip(1)
            .map(|ivar| ivar.offset)
            .chain([window.instance_size() as isize]);
        let mut end = panel.instance_size() as isize;
        for (ivar, next) in ivars.iter().zip(ends) {
            let size = next - ivar.offset;
            let alignment = ivar.offset.trailing_zeros().min(3) as u8;
            let added = ivar.offset >= end
                && size > 0
                && ffi::class_addIvar(
                    class,
                    ivar.name.as_ptr(),
                    size as usize,
                    alignment,
                    ivar.encoding.as_ptr(),
                )
                .as_bool();
            if !added {
                ffi::objc_disposeClassPair(class);
                return None;
            }
            end = next;
        }
        let types = CString::new(format!(
            "{}{}{}",
            Bool::ENCODING,
            <&AnyObject>::ENCODING,
            Sel::ENCODING
        ))
        .expect("an encoding has no NUL");
        type Answer = extern "C-unwind" fn(&AnyObject, Sel) -> Bool;
        let answer = |answer: Answer| std::mem::transmute::<Answer, Imp>(answer);
        let can_become_key = match keyboard {
            Keyboard::Takes => yes,
            Keyboard::Never => no,
        };
        ffi::class_addMethod(
            class,
            sel!(canBecomeKeyWindow),
            answer(can_become_key),
            types.as_ptr(),
        );
        ffi::class_addMethod(class, sel!(canBecomeMainWindow), answer(no), types.as_ptr());
        ffi::objc_registerClassPair(class);
        Some(&*class)
    }
}

/// Whether an object of `from` can become a `to` in place: the same size, and every variable `from` adds to
/// `NSWindow` where `to` has it.
fn same_layout(from: &AnyClass, to: &AnyClass) -> bool {
    let Some(ivars) = window_ivars(from) else {
        return false;
    };
    from.instance_size() == to.instance_size()
        && ivars.iter().all(|ivar| {
            to.instance_variable(&ivar.name)
                .is_some_and(|found| found.offset() == ivar.offset)
        })
}

/// Runs `act` with the window as a `Panel` on the main thread: right away when called there, else queued.
/// The one place an app needs no `unsafe` of its own for a panel; a window without a native window is
/// logged and skipped.
pub fn with<R: tauri::Runtime>(
    window: &tauri::WebviewWindow<R>,
    act: impl FnOnce(&Panel<'_>) + Send + 'static,
) {
    let target = window.clone();
    let queued = window.run_on_main_thread(move || match target.ns_window() {
        // SAFETY: on the main thread, with the window alive for the call.
        Ok(ns_window) => act(&unsafe { Panel::new(ns_window) }),
        Err(e) => log::warn!("The {} window has no native window: {e}", target.label()),
    });
    if let Err(e) = queued {
        log::warn!("Couldn't reach the main thread for a panel: {e}");
    }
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
    /// unexpected layout or the window is key-value observed: the caller logs that it stays a plain one.
    pub fn make(&self, class: &CStr, keyboard: Keyboard) -> bool {
        let window = self.0;
        // SAFETY: `-class` on a live object.
        let reported: &AnyClass = unsafe { msg_send![window, class] };
        if reported.name() != class {
            // Key-value observing put its own subclass in; swapped away, its observers could never leave.
            if reported != window.class() {
                return false;
            }
            let Some(panel) = panel_class(class, keyboard, reported) else {
                return false;
            };
            if !same_layout(reported, panel) {
                return false;
            }
            // SAFETY: checked above that the panel class matches the window's size and variables.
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
    /// A panel `hide` made invisible is seen again; an alpha the app set since (0 until its page has
    /// painted) stays.
    pub fn show(&self, keyboard: Keyboard) {
        if self.hidden_unseen() {
            self.set_alpha(1.0);
        }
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
        self.mark_hidden_unseen(true);
        let none: Option<&AnyObject> = None;
        // SAFETY: plain NSWindow call on a live window.
        unsafe {
            let _: () = msg_send![self.0, orderOut: none];
        }
    }

    /// The window's opacity: 0 keeps a freshly made panel unseen until its page has painted.
    pub fn set_alpha(&self, alpha: f64) {
        self.mark_hidden_unseen(false);
        // SAFETY: plain NSWindow setter on a live window.
        unsafe {
            let _: () = msg_send![self.0, setAlphaValue: alpha];
        }
    }

    /// Kept on the window itself, since a `Panel` is made anew for every call.
    fn mark_hidden_unseen(&self, hidden: bool) {
        let window = std::ptr::from_ref(self.0).cast_mut();
        let marker = if hidden { window } else { std::ptr::null_mut() };
        // SAFETY: an unretained (assign) association of a live window with itself, only ever compared to nil.
        unsafe {
            ffi::objc_setAssociatedObject(
                window,
                std::ptr::from_ref(&HIDDEN_UNSEEN).cast(),
                marker,
                ffi::OBJC_ASSOCIATION_ASSIGN,
            );
        }
    }

    fn hidden_unseen(&self) -> bool {
        // SAFETY: reads the association `mark_hidden_unseen` sets on a live window.
        unsafe {
            !ffi::objc_getAssociatedObject(self.0, std::ptr::from_ref(&HIDDEN_UNSEEN).cast())
                .is_null()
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

    // Makes sure AppKit is loaded so `NSWindow` and `NSPanel` resolve without the `webkit` feature.
    #[link(name = "AppKit", kind = "framework")]
    unsafe extern "C" {}

    fn panel_of(object: &Retained<NSObject>) -> Panel<'_> {
        // SAFETY: the object is live; `make` rejects it before sending any window selector.
        unsafe { Panel::new(Retained::as_ptr(object) as *mut c_void) }
    }

    #[test]
    fn an_object_that_is_no_window_stays_a_plain_object_for_every_keyboard_choice() {
        for (name, keyboard) in [
            (c"BurrowTestPanelTakes", Keyboard::Takes),
            (c"BurrowTestPanelNever", Keyboard::Never),
        ] {
            let object = NSObject::new();

            assert!(!panel_of(&object).make(name, keyboard), "{name:?}");

            assert_eq!(object.class(), NSObject::class(), "{name:?}");
        }
    }
}
