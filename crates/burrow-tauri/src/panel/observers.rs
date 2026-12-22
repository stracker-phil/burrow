//! Key-value observers across the class swap. AppKit and WebKit observe a window with a webview from the moment
//! it is built. Key-value observing files a registration under the object's class, so an observer from before
//! the swap is only found, when it leaves, under the class the window had then; otherwise AppKit throws and
//! the app aborts. The panel class therefore takes note of who came after the swap, and lets everyone else
//! leave under the window's earlier class.

use std::collections::HashMap;
use std::ffi::{CStr, c_char, c_void};
use std::sync::{Mutex, MutexGuard, PoisonError};

use objc2::runtime::{AnyClass, AnyObject, Imp, Sel};
use objc2::{class, ffi, msg_send, sel};

struct Registration {
    observer: usize,
    key_path: Vec<u8>,
    context: usize,
}

/// A window that was observed when it became a panel.
struct Swapped {
    observed_class: &'static AnyClass,
    registered_since: Vec<Registration>,
    /// Foundation's removal with a context calls the one without, which must then pass straight through.
    removing: bool,
}

/// By window address. `before_swap` renews the entry, so a closed window's never speaks for a later one.
static SWAPPED: Mutex<Option<HashMap<usize, Swapped>>> = Mutex::new(None);

fn swapped_windows() -> MutexGuard<'static, Option<HashMap<usize, Swapped>>> {
    SWAPPED.lock().unwrap_or_else(PoisonError::into_inner)
}

fn with_swapped<T>(window: &AnyObject, act: impl FnOnce(&mut Swapped) -> T) -> Option<T> {
    swapped_windows()
        .as_mut()?
        .get_mut(&address(window))
        .map(act)
}

fn address<T>(object: *const T) -> usize {
    object as usize
}

/// Notes the window's class right before the swap; one nobody observes needs no entry.
pub(super) fn before_swap(window: &AnyObject) {
    // SAFETY: `-class` on a live object; key-value observing's own subclass answers with the class it hides.
    let reported: &AnyClass = unsafe { msg_send![window, class] };
    let current = window.class();
    let mut windows = swapped_windows();
    let windows = windows.get_or_insert_default();
    if current == reported {
        windows.remove(&address(window));
        return;
    }
    let entry = Swapped {
        observed_class: current,
        registered_since: Vec::new(),
        removing: false,
    };
    windows.insert(address(window), entry);
}

/// Adds the observer methods to a panel class.
///
/// # Safety
/// `class` is a subclass of `NSPanel` that is not registered yet.
pub(super) unsafe fn add_methods(class: *mut AnyClass) {
    type Add =
        extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject, *mut AnyObject, usize, *mut c_void);
    type Remove = extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject, *mut AnyObject);
    type RemoveContext =
        extern "C-unwind" fn(&AnyObject, Sel, *mut AnyObject, *mut AnyObject, *mut c_void);
    // SAFETY: each function has the signature its selector and type encoding declare.
    unsafe {
        ffi::class_addMethod(
            class,
            sel!(addObserver:forKeyPath:options:context:),
            std::mem::transmute::<Add, Imp>(add_observer),
            c"v@:@@Q^v".as_ptr(),
        );
        ffi::class_addMethod(
            class,
            sel!(removeObserver:forKeyPath:),
            std::mem::transmute::<Remove, Imp>(remove_observer),
            c"v@:@@".as_ptr(),
        );
        ffi::class_addMethod(
            class,
            sel!(removeObserver:forKeyPath:context:),
            std::mem::transmute::<RemoveContext, Imp>(remove_observer_with_context),
            c"v@:@@^v".as_ptr(),
        );
    }
}

extern "C-unwind" fn add_observer(
    window: &AnyObject,
    _: Sel,
    observer: *mut AnyObject,
    key_path: *mut AnyObject,
    options: usize,
    context: *mut c_void,
) {
    let registration = Registration {
        observer: address(observer),
        key_path: bytes(key_path),
        context: address(context),
    };
    // Noted first: with the `initial` option the observer is called, and may leave, during the call.
    with_swapped(window, |window| window.registered_since.push(registration));
    // SAFETY: the caller's own message, sent on to `NSPanel`.
    unsafe {
        let _: () = msg_send![
            super(window, class!(NSPanel)),
            addObserver: observer,
            forKeyPath: key_path,
            options: options,
            context: context
        ];
    }
}

extern "C-unwind" fn remove_observer(
    window: &AnyObject,
    _: Sel,
    observer: *mut AnyObject,
    key_path: *mut AnyObject,
) {
    // SAFETY: the caller's own message, sent on to `NSPanel`.
    remove(window, observer, key_path, None, || unsafe {
        let _: () = msg_send![
            super(window, class!(NSPanel)),
            removeObserver: observer,
            forKeyPath: key_path
        ];
    });
}

extern "C-unwind" fn remove_observer_with_context(
    window: &AnyObject,
    _: Sel,
    observer: *mut AnyObject,
    key_path: *mut AnyObject,
    context: *mut c_void,
) {
    let context_address = Some(address(context));
    // SAFETY: the caller's own message, sent on to `NSPanel`.
    remove(window, observer, key_path, context_address, || unsafe {
        let _: () = msg_send![
            super(window, class!(NSPanel)),
            removeObserver: observer,
            forKeyPath: key_path,
            context: context
        ];
    });
}

/// Runs `send`, Foundation's removal, with the window in the class the registration was filed under.
fn remove(
    window: &AnyObject,
    observer: *mut AnyObject,
    key_path: *mut AnyObject,
    context: Option<usize>,
    send: impl FnOnce(),
) {
    match class_before_swap(window, observer, key_path, context) {
        Some(observed_class) => {
            let panel_class = window.class();
            // SAFETY: `Panel::make` checked that both classes have the window's size and variables.
            unsafe { AnyObject::set_class(window, observed_class) };
            send();
            // SAFETY: as above.
            unsafe { AnyObject::set_class(window, panel_class) };
        }
        None => send(),
    }
    with_swapped(window, |window| window.removing = false);
}

/// The class a registration from before the swap is filed under; `None` for one made on the panel, whose
/// latest match is forgotten.
fn class_before_swap(
    window: &AnyObject,
    observer: *mut AnyObject,
    key_path: *mut AnyObject,
    context: Option<usize>,
) -> Option<&'static AnyClass> {
    let key_path = bytes(key_path);
    with_swapped(window, |window| {
        if window.removing {
            return None;
        }
        let latest = window.registered_since.iter().rposition(|registration| {
            registration.observer == address(observer)
                && registration.key_path == key_path
                && context.is_none_or(|context| registration.context == context)
        });
        let Some(latest) = latest else {
            return Some(window.observed_class);
        };
        window.registered_since.remove(latest);
        window.removing = true;
        None
    })
    .flatten()
}

fn bytes(string: *mut AnyObject) -> Vec<u8> {
    if string.is_null() {
        return Vec::new();
    }
    // SAFETY: a key path is an `NSString`; its UTF-8 text lives until the autorelease pool drains.
    unsafe {
        let text: *const c_char = msg_send![string, UTF8String];
        if text.is_null() {
            return Vec::new();
        }
        CStr::from_ptr(text).to_bytes().to_vec()
    }
}
