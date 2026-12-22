//! `Panel::make` on real windows of the two layouts tao gives `TaoWindow`: a hand-declared `focusable` flag
//! (tao 0.37.1) and objc2's single `ivars` variable (tao 0.37.2 on), and on a real Tauri window with a webview,
//! which AppKit and WebKit observe from the moment it is built. AppKit makes windows on the main thread only
//! and needs the window server, so this runs without libtest's harness and only when asked:
//! `cargo test -p burrow-tauri --features panel --test panel -- --ignored`.

use std::ffi::{CStr, c_void};
use std::time::Duration;

use burrow_tauri::panel::{Keyboard, Panel};
use objc2::runtime::{AnyClass, AnyObject, Bool, ClassBuilder, Sel};
use objc2::{class, msg_send, sel};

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

/// Starts key-value observing the window's title, as AppKit or WebKit may observe a window. A plain
/// `NSObject` observer throws when notified, so only a `title_observer_class` may watch a title that changes.
fn observe(window: &AnyObject, observer: &AnyObject) {
    observe_with_context(window, observer, std::ptr::null_mut());
}

fn observe_with_context(window: &AnyObject, observer: &AnyObject, context: *mut c_void) {
    // SAFETY: KVO registration on live objects; the context is only compared, never read.
    unsafe {
        let _: () = msg_send![
            window,
            addObserver: observer,
            forKeyPath: ns_string(c"title"),
            options: 0usize,
            context: context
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

/// `unobserve` for the registration `observe_with_context` made with `context`.
fn unobserve_with_context(window: &AnyObject, observer: &AnyObject, context: *mut c_void) {
    // SAFETY: removes the registration `observe_with_context` made.
    unsafe {
        let _: () = msg_send![
            window,
            removeObserver: observer,
            forKeyPath: ns_string(c"title"),
            context: context
        ];
    }
}

fn reported_class(window: &AnyObject) -> &'static AnyClass {
    // SAFETY: `-class`, which a KVO subclass answers with the class it observes.
    unsafe { msg_send![window, class] }
}

fn an_observed_window_becomes_a_panel_its_observer_can_leave() {
    let window = window_of(tao_0_38_window(c"DemoWindowObserved"));
    let observer = window_of(class!(NSObject));
    observe(window, observer);

    assert!(panel_of(window).make(c"DemoPanelObserved", Keyboard::Takes));

    assert_eq!(reported_class(window).name(), c"DemoPanelObserved");
    unobserve(window, observer);
}

fn an_observer_registered_before_and_after_the_swap_can_leave_twice() {
    let window = window_of(tao_0_38_window(c"DemoWindowBothSides"));
    let observer = window_of(class!(NSObject));
    observe(window, observer);
    assert!(panel_of(window).make(c"DemoPanelBothSides", Keyboard::Takes));
    observe(window, observer);

    unobserve(window, observer);
    unobserve(window, observer);

    assert_eq!(reported_class(window).name(), c"DemoPanelBothSides");
}

fn registrations_told_apart_by_context_leave_in_either_order() {
    let window_class = tao_0_38_window(c"DemoWindowContexts");
    let before = std::ptr::without_provenance_mut::<c_void>(1);
    let after = std::ptr::without_provenance_mut::<c_void>(2);
    for order in [[before, after], [after, before]] {
        let window = window_of(window_class);
        let observer = window_of(class!(NSObject));
        observe_with_context(window, observer, before);
        assert!(panel_of(window).make(c"DemoPanelContexts", Keyboard::Takes));
        observe_with_context(window, observer, after);

        for context in order {
            unobserve_with_context(window, observer, context);
        }

        assert_eq!(
            reported_class(window).name(),
            c"DemoPanelContexts",
            "{order:?}"
        );
    }
}

extern "C-unwind" fn note_change(
    observer: *mut AnyObject,
    _: Sel,
    _: *mut AnyObject,
    _: *mut AnyObject,
    _: *mut AnyObject,
    _: *mut c_void,
) {
    // SAFETY: the receiver is a live object of `title_observer_class`; see `first_byte`.
    unsafe { *first_byte(&*observer, c"notified") = 1 };
}

/// An observer class that remembers in `notified` that a change reached it.
fn title_observer_class() -> &'static AnyClass {
    let mut builder = ClassBuilder::new(c"DemoTitleObserver", class!(NSObject)).unwrap();
    builder.add_ivar::<Bool>(c"notified");
    // SAFETY: the function has the signature of the selector.
    unsafe {
        builder.add_method(
            sel!(observeValueForKeyPath:ofObject:change:context:),
            note_change as extern "C-unwind" fn(_, _, _, _, _, _),
        );
    }
    builder.register()
}

fn an_observer_added_to_a_window_observed_before_the_swap_hears_of_changes() {
    let observer_class = title_observer_class();
    let window = window_of(tao_0_38_window(c"DemoWindowNotifies"));
    let earlier = window_of(observer_class);
    let later = window_of(observer_class);
    observe(window, earlier);
    assert!(panel_of(window).make(c"DemoPanelNotifies", Keyboard::Takes));
    observe(window, later);

    // SAFETY: plain NSWindow setter on a live window.
    unsafe {
        let _: () = msg_send![window, setTitle: ns_string(c"Demo")];
    }

    // SAFETY: see `first_byte`.
    assert_eq!(unsafe { *first_byte(later, c"notified") }, 1);
    unobserve(window, later);
    unobserve(window, earlier);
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

/// Lets the event loop carry out what was asked of it.
fn run_event_loop(app: &mut tauri::App) {
    for _ in 0..20 {
        #[allow(deprecated)]
        app.run_iteration(|_, _| {});
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Swaps the content view out and back in, so WebKit's observers leave and return.
fn reattach_content_view(window: &AnyObject) {
    // SAFETY: plain NSWindow and NSView calls on the main thread; the view is retained while it is out.
    unsafe {
        let view: *mut AnyObject = msg_send![window, contentView];
        let _: *mut AnyObject = msg_send![view, retain];
        let none: Option<&AnyObject> = None;
        let _: () = msg_send![window, setContentView: none];
        let _: () = msg_send![window, setContentView: view];
        let _: () = msg_send![view, release];
    }
}

/// Makes the process's only Tauri app (one event loop may exist), so it runs last.
fn a_webview_window_becomes_a_panel_and_survives_its_observers_leaving() {
    let mut app = tauri::Builder::default()
        .build(tauri::test::mock_context(tauri::test::noop_assets()))
        .unwrap();
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);

    for (label, decorations) in [("decorated", true), ("undecorated", false)] {
        let url = tauri::WebviewUrl::External("about:blank".parse().unwrap());
        let webview_window = tauri::WebviewWindowBuilder::new(&app, label, url)
            .visible(false)
            .decorations(decorations)
            .build()
            .unwrap();
        // SAFETY: a live window until `destroy` below, used on the main thread.
        let window = unsafe { &*webview_window.ns_window().unwrap().cast::<AnyObject>() };

        assert!(
            panel_of(window).make(c"DemoPanelWebview", Keyboard::Takes),
            "{label}"
        );

        reattach_content_view(window);
        // Restyling makes AppKit rebuild the frame view, whose observers leave.
        webview_window.set_decorations(!decorations).unwrap();
        run_event_loop(&mut app);
        assert_eq!(
            reported_class(window).name(),
            c"DemoPanelWebview",
            "{label}"
        );

        webview_window.destroy().unwrap();
        run_event_loop(&mut app);
    }
}

fn main() {
    let asked = std::env::args().any(|arg| arg == "--ignored" || arg == "--include-ignored");
    if !asked {
        println!("panel: ignored (needs the window server; run with -- --ignored)");
        return;
    }
    let tests: [(&str, fn()); 13] = [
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
            an_observed_window_becomes_a_panel_its_observer_can_leave,
        ),
        (
            "observed on both sides",
            an_observer_registered_before_and_after_the_swap_can_leave_twice,
        ),
        (
            "observed with contexts",
            registrations_told_apart_by_context_leave_in_either_order,
        ),
        (
            "notified",
            an_observer_added_to_a_window_observed_before_the_swap_hears_of_changes,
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
        (
            "webview window",
            a_webview_window_becomes_a_panel_and_survives_its_observers_leaving,
        ),
    ];
    for (name, test) in tests {
        test();
        println!("panel: {name} ... ok");
    }
}
