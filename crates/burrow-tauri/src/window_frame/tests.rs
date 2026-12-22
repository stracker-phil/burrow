use super::*;

fn frame(x: f64, y: f64, width: f64, height: f64) -> WindowFrame {
    WindowFrame {
        x,
        y,
        width,
        height,
    }
}

fn memory() -> (FrameMemory, Arc<Mutex<Vec<WindowFrame>>>) {
    let saved = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&saved);
    let memory = FrameMemory::new("DEMO", move |frame| sink.lock().unwrap().push(frame));
    (memory, saved)
}

#[test]
fn a_checked_frame_needs_finite_numbers_and_a_positive_size() {
    let valid = frame(-50.0, -20.0, 800.0, 600.0);
    assert_eq!(valid.checked(), Some(valid));

    for bad in [
        frame(f64::NAN, 0.0, 800.0, 600.0),
        frame(0.0, f64::INFINITY, 800.0, 600.0),
        frame(0.0, 0.0, f64::NAN, 600.0),
        frame(0.0, 0.0, 800.0, f64::NEG_INFINITY),
        frame(0.0, 0.0, 0.0, 600.0),
        frame(0.0, 0.0, 800.0, 0.0),
        frame(0.0, 0.0, -800.0, 600.0),
        frame(0.0, 0.0, 800.0, -600.0),
    ] {
        assert_eq!(bad.checked(), None, "{bad:?}");
    }
}

#[test]
fn a_frame_fits_when_at_least_half_of_it_is_on_the_screens() {
    let screen = frame(0.0, 0.0, 1000.0, 800.0);
    let cases = [
        (frame(100.0, 100.0, 400.0, 300.0), true),
        (frame(0.0, 0.0, 1000.0, 800.0), true),
        (frame(900.0, 0.0, 200.0, 100.0), true),
        (frame(950.0, 0.0, 100.0, 100.0), true),
        (frame(951.0, 0.0, 100.0, 100.0), false),
        (frame(-100.0, 0.0, 200.0, 100.0), true),
        (frame(0.0, 750.0, 100.0, 100.0), true),
        (frame(0.0, 751.0, 100.0, 100.0), false),
        (frame(900.0, 700.0, 200.0, 200.0), false),
        (frame(2000.0, 0.0, 400.0, 300.0), false),
        (frame(-500.0, -500.0, 400.0, 300.0), false),
    ];
    for (candidate, expected) in cases {
        assert_eq!(fits(&candidate, &[screen]), expected, "{candidate:?}");
    }
}

#[test]
fn a_frame_spanning_two_screens_fits_by_their_combined_area() {
    let left = frame(0.0, 0.0, 1000.0, 800.0);
    let right = frame(1000.0, 0.0, 1000.0, 800.0);
    let spanning = frame(800.0, 100.0, 400.0, 300.0);
    let mostly_right = frame(1900.0, 100.0, 400.0, 300.0);

    assert!(fits(&spanning, &[left, right]));
    assert!(fits(&spanning, &[right, left]));
    assert!(!fits(&spanning, &[frame(5000.0, 0.0, 100.0, 100.0)]));
    assert!(!fits(&mostly_right, &[left, right]));
}

#[test]
fn a_frame_fits_nowhere_without_screens() {
    assert!(!fits(&frame(0.0, 0.0, 800.0, 600.0), &[]));
}

#[test]
fn a_frame_round_trips_through_json() {
    let saved = frame(10.0, 20.0, 800.0, 600.0);

    let json = serde_json::to_value(saved).unwrap();

    assert_eq!(
        json,
        serde_json::json!({ "x": 10.0, "y": 20.0, "width": 800.0, "height": 600.0 })
    );
    assert_eq!(serde_json::from_value::<WindowFrame>(json).unwrap(), saved);
}

#[test]
fn only_the_first_noted_frame_asks_for_a_save_until_it_is_saved() {
    let (memory, _) = memory();

    assert!(memory.note(frame(0.0, 0.0, 800.0, 600.0)));
    assert!(!memory.note(frame(5.0, 0.0, 800.0, 600.0)));

    memory.save();
    assert!(memory.note(frame(9.0, 0.0, 800.0, 600.0)));
}

#[test]
fn saving_writes_the_frame_noted_last_once() {
    let (memory, saved) = memory();
    memory.note(frame(0.0, 0.0, 800.0, 600.0));
    memory.note(frame(40.0, 30.0, 900.0, 700.0));

    memory.save();
    memory.save();

    assert_eq!(
        *saved.lock().unwrap(),
        vec![frame(40.0, 30.0, 900.0, 700.0)]
    );
}

#[test]
fn saving_without_a_noted_frame_writes_nothing() {
    let (memory, saved) = memory();

    memory.save();

    assert!(saved.lock().unwrap().is_empty());
}

#[test]
fn restoring_on_a_mock_window_without_screens_leaves_it_where_it_is() {
    let app = tauri::test::mock_app();
    let window = tauri::WebviewWindowBuilder::new(&app, "main", tauri::WebviewUrl::default())
        .build()
        .unwrap();

    assert!(!restore(&window, frame(10.0, 20.0, 800.0, 600.0)));
}
