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

fn main() {
    let asked = std::env::args().any(|arg| arg == "--ignored" || arg == "--include-ignored");
    if !asked {
        println!("panel: ignored (needs the window server; run with -- --ignored)");
        return;
    }
    let tests: [(&str, fn()); 4] = [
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
