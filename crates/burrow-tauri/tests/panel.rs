//! `Panel::make` on real windows of the two layouts tao gives `TaoWindow`: a hand-declared `focusable` flag
//! (tao 0.37.1) and objc2's single `ivars` variable (tao 0.37.2 on). AppKit makes windows on the main thread
//! only and needs the window server, so this runs without libtest's harness and only when asked:
//! `cargo test -p burrow-tauri --features panel --test panel -- --ignored`.

use std::ffi::{CStr, c_void};

use burrow_tauri::panel::{Keyboard, Panel};
use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder};
use objc2::{class, msg_send};

fn tao_0_37_1_window(name: &CStr) -> &'static AnyClass {
    let mut builder = ClassBuilder::new(name, class!(NSWindow)).unwrap();
    builder.add_ivar::<Bool>(c"focusable");
    builder.register()
}

fn tao_0_38_window(name: &CStr) -> &'static AnyClass {
    let mut builder = ClassBuilder::new(name, class!(NSWindow)).unwrap();
    builder.add_ivar::<[u8; 2]>(c"ivars");
    builder.register()
}

/// A new window of `class`, kept until the process ends.
fn window_of(class: &AnyClass) -> &'static AnyObject {
    // SAFETY: `alloc` then `init` on a window class, on the main thread; the window is never released.
    unsafe {
        let object: *mut AnyObject = msg_send![class, alloc];
        let object: *mut AnyObject = msg_send![object, init];
        &*object
    }
}

fn panel_of(window: &AnyObject) -> Panel<'_> {
    // SAFETY: a live window, used on the main thread.
    unsafe { Panel::new(window as *const AnyObject as *mut c_void) }
}

fn first_byte(window: &AnyObject, variable: &CStr) -> *mut u8 {
    let ivar = window.class().instance_variable(variable).unwrap();
    // SAFETY: both layouts' variables start with one byte of a live object.
    unsafe { ivar.load_ptr::<u8>(window) }
}

fn answers(window: &AnyObject) -> (bool, bool) {
    // SAFETY: plain NSWindow getters.
    unsafe {
        let key: bool = msg_send![window, canBecomeKeyWindow];
        let main: bool = msg_send![window, canBecomeMainWindow];
        (key, main)
    }
}

fn a_window_of_either_layout_becomes_a_panel_and_keeps_its_variables() {
    for (window_class, variable, panel_name) in [
        (
            tao_0_37_1_window(c"DemoWindowFocusable"),
            c"focusable",
            c"DemoPanelFocusable",
        ),
        (
            tao_0_38_window(c"DemoWindowIvars"),
            c"ivars",
            c"DemoPanelIvars",
        ),
    ] {
        let window = window_of(window_class);
        // SAFETY: see `first_byte`.
        unsafe { *first_byte(window, variable) = 1 };

        assert!(
            panel_of(window).make(panel_name, Keyboard::Takes),
            "{panel_name:?}"
        );

        assert_eq!(window.class().name(), panel_name);
        assert!(window.class().superclass() == Some(class!(NSPanel)));
        // SAFETY: see `first_byte`.
        assert_eq!(
            unsafe { *first_byte(window, variable) },
            1,
            "{panel_name:?}"
        );
    }
}

fn the_panel_answers_the_keyboard_choice_and_never_becomes_main() {
    let window_class = tao_0_38_window(c"DemoWindowChoice");
    for (panel_name, keyboard, key) in [
        (c"DemoPanelTakes", Keyboard::Takes, true),
        (c"DemoPanelNever", Keyboard::Never, false),
    ] {
        let window = window_of(window_class);

        assert!(panel_of(window).make(panel_name, keyboard));

        assert_eq!(answers(window), (key, false), "{panel_name:?}");
    }
}

fn making_a_panel_twice_keeps_it_a_panel() {
    let window = window_of(tao_0_38_window(c"DemoWindowTwice"));

    assert!(panel_of(window).make(c"DemoPanelTwice", Keyboard::Takes));
    assert!(panel_of(window).make(c"DemoPanelTwice", Keyboard::Takes));

    assert_eq!(window.class().name(), c"DemoPanelTwice");
}

fn a_panel_name_declared_for_one_layout_refuses_a_window_of_the_other() {
    let first = window_of(tao_0_37_1_window(c"DemoWindowFirst"));
    let other_class = tao_0_38_window(c"DemoWindowOther");
    let other = window_of(other_class);

    assert!(panel_of(first).make(c"DemoPanelShared", Keyboard::Takes));
    assert!(!panel_of(other).make(c"DemoPanelShared", Keyboard::Takes));

    assert!(other.class() == other_class);
}

fn ns_string(text: &CStr) -> &'static AnyObject {
    // SAFETY: an NSString from a C string, retained and kept until the process ends.
    unsafe {
        let string: *mut AnyObject =
            msg_send![class!(NSString), stringWithUTF8String: text.as_ptr()];
        let _: *mut AnyObject = msg_send![string, retain];
        &*string
    }
}

/// Starts key-value observing the window's title, as AppKit or WebKit may observe a window; nothing changes
/// the title while it is observed.
fn observe(window: &AnyObject, observer: &AnyObject) {
    // SAFETY: KVO registration on live objects.
    unsafe {
        let _: () = msg_send![
            window,
            addObserver: observer,
            forKeyPath: ns_string(c"title"),
            options: 0usize,
            context: std::ptr::null_mut::<c_void>()
        ];
    }
}

/// Ends what `observe` started; KVO throws (and the process aborts) when it no longer finds it.
fn unobserve(window: &AnyObject, observer: &AnyObject) {
    // SAFETY: removes the registration `observe` made.
    unsafe {
        let _: () = msg_send![window, removeObserver: observer, forKeyPath: ns_string(c"title")];
    }
}

fn reported_class(window: &AnyObject) -> &'static AnyClass {
    // SAFETY: `-class`, which a KVO subclass answers with the class it observes.
    unsafe { msg_send![window, class] }
}

fn a_window_under_observation_stays_a_plain_window_its_observer_can_leave() {
    let window_class = tao_0_38_window(c"DemoWindowObserved");
    let window = window_of(window_class);
    let observer = window_of(class!(NSObject));
    observe(window, observer);

    assert!(!panel_of(window).make(c"DemoPanelObserved", Keyboard::Takes));

    assert!(reported_class(window) == window_class);
    unobserve(window, observer);
}

fn a_panel_observed_after_it_was_made_stays_a_panel_its_observer_can_leave() {
    let window = window_of(tao_0_38_window(c"DemoWindowMadeFirst"));
    let observer = window_of(class!(NSObject));
    assert!(panel_of(window).make(c"DemoPanelMadeFirst", Keyboard::Takes));
    observe(window, observer);

    assert!(panel_of(window).make(c"DemoPanelMadeFirst", Keyboard::Takes));

    assert_eq!(reported_class(window).name(), c"DemoPanelMadeFirst");
    unobserve(window, observer);
}

fn alpha(window: &AnyObject) -> f64 {
    // SAFETY: plain NSWindow getter.
    unsafe { msg_send![window, alphaValue] }
}

fn made_panel(window_name: &CStr, panel_name: &CStr) -> &'static AnyObject {
    let window = window_of(tao_0_38_window(window_name));
    assert!(panel_of(window).make(panel_name, Keyboard::Takes));
    window
}

fn a_hidden_panel_shown_again_is_seen() {
    let window = made_panel(c"DemoWindowReshown", c"DemoPanelReshown");
    let panel = panel_of(window);
    panel.show(Keyboard::Takes);

    panel.hide();
    panel.show(Keyboard::Takes);

    assert_eq!(alpha(window), 1.0);
}

fn a_hidden_panel_the_app_shows_unseen_stays_unseen_until_it_says_so() {
    let window = made_panel(c"DemoWindowFadesIn", c"DemoPanelFadesIn");
    let panel = panel_of(window);
    panel.show(Keyboard::Takes);
    panel.hide();

    panel.set_alpha(0.0);
    panel.show(Keyboard::Takes);
    assert_eq!(alpha(window), 0.0);

    panel.set_alpha(1.0);
    assert_eq!(alpha(window), 1.0);
}

fn showing_a_panel_again_keeps_the_alpha_the_app_set() {
    let window = made_panel(c"DemoWindowRefocused", c"DemoPanelRefocused");
    let panel = panel_of(window);
    panel.set_alpha(0.0);
    panel.show(Keyboard::Takes);

    panel.show(Keyboard::Takes);

    assert_eq!(alpha(window), 0.0);
}

fn main() {
    let asked = std::env::args().any(|arg| arg == "--ignored" || arg == "--include-ignored");
    if !asked {
        println!("panel: ignored (needs the window server; run with -- --ignored)");
        return;
    }
    let tests: [(&str, fn()); 9] = [
        ("hide then show", a_hidden_panel_shown_again_is_seen),
        (
            "shown unseen",
            a_hidden_panel_the_app_shows_unseen_stays_unseen_until_it_says_so,
        ),
        (
            "shown again",
            showing_a_panel_again_keeps_the_alpha_the_app_set,
        ),
        (
            "observed",
            a_window_under_observation_stays_a_plain_window_its_observer_can_leave,
        ),
        (
            "observed after",
            a_panel_observed_after_it_was_made_stays_a_panel_its_observer_can_leave,
        ),
        (
            "either layout",
            a_window_of_either_layout_becomes_a_panel_and_keeps_its_variables,
        ),
        (
            "keyboard choice",
            the_panel_answers_the_keyboard_choice_and_never_becomes_main,
        ),
        ("twice", making_a_panel_twice_keeps_it_a_panel),
        (
            "other layout",
            a_panel_name_declared_for_one_layout_refuses_a_window_of_the_other,
        ),
    ];
    for (name, test) in tests {
        test();
        println!("panel: {name} ... ok");
    }
}
