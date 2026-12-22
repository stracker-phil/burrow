//! How long one `JsonStore::update` takes on a UI-state-sized file. Prints, never fails on time.

use std::time::{Duration, Instant};

use burrow_core::json_store::JsonStore;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Default)]
struct UiState {
    width: u32,
    recent: Vec<String>,
}

fn per_update(store: &JsonStore<UiState>, change: impl Fn(&mut UiState, u32)) -> Duration {
    let runs = 50u32;
    let started = Instant::now();
    for n in 0..runs {
        store.update(|s| change(s, n)).unwrap();
    }
    started.elapsed() / runs
}

#[test]
#[ignore = "timing: run by hand with --nocapture"]
fn one_update_takes() {
    let dir = tempfile::tempdir().unwrap();
    for (label, store) in [
        (
            "durable",
            JsonStore::<UiState>::open(dir.path().join("a.json")),
        ),
        (
            "coalescing",
            JsonStore::<UiState>::open(dir.path().join("b.json"))
                .coalescing(Duration::from_millis(500)),
        ),
    ] {
        store
            .update(|s| s.recent = (0..50).map(|n| format!("search {n}")).collect())
            .unwrap();
        let changed = per_update(&store, |s, n| s.width = 800 + n);
        let unchanged = per_update(&store, |s, _| s.recent.truncate(50));
        store.flush().unwrap();
        println!("{label}: one changing update {changed:?}, one unchanged update {unchanged:?}");
    }
}
