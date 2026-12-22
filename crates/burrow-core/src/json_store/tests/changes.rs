//! Changes from outside the store's memory, files from another build, coalesced writes, re-entry.

use super::*;
use std::time::{Duration, Instant};

fn file_json(path: &Path) -> serde_json::Value {
    serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
}

fn dropped_siblings(dir: &Path) -> Vec<String> {
    folder_listing(dir)
        .into_iter()
        .filter(|n| n.ends_with(".dropped"))
        .collect()
}

#[test]
fn an_update_keeps_a_hand_edit_made_while_the_store_was_open() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path);
    store.update(push("mine")).unwrap();
    write_doc(&path, &["mine", "edited by hand"]);

    store.update(push("later")).unwrap();

    assert_eq!(current(&store), doc(&["mine", "edited by hand", "later"]));
    assert_eq!(
        current(&JsonStore::<Doc>::open(&path)),
        doc(&["mine", "edited by hand", "later"])
    );
}

#[test]
fn two_stores_on_one_file_lose_none_of_each_others_changes() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let main = JsonStore::<Doc>::open(&path);
    let settings = JsonStore::<Doc>::open(&path);

    main.update(push("from main")).unwrap();
    settings.update(push("from settings")).unwrap();
    main.update(push("from main again")).unwrap();

    assert_eq!(
        current(&JsonStore::<Doc>::open(&path)),
        doc(&["from main", "from settings", "from main again"])
    );
}

#[test]
fn reload_takes_in_a_change_and_says_whether_the_value_changed() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    write_doc(&path, &["a"]);
    let store = JsonStore::<Doc>::open(&path);

    assert!(!store.reload());
    write_doc(&path, &["b"]);

    assert!(store.reload());
    assert_eq!(current(&store), doc(&["b"]));
}

#[test]
fn a_read_only_store_reads_what_the_app_saved_after_it_opened() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    write_doc(&path, &["at open"]);
    let reader = JsonStore::<Doc>::open_read_only(&path, |d| d);

    JsonStore::<Doc>::open(&path)
        .update(push("saved later"))
        .unwrap();

    assert_eq!(current(&reader), doc(&["at open", "saved later"]));
}

#[test]
fn a_broken_hand_edit_is_moved_aside_and_the_next_update_writes_the_value_in_memory() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path);
    store.update(push("kept")).unwrap();
    fs::write(&path, "{ not json").unwrap();

    store.update(push("next")).unwrap();

    assert_eq!(current(&store), doc(&["kept", "next"]));
    assert_eq!(
        current(&JsonStore::<Doc>::open(&path)),
        doc(&["kept", "next"])
    );
    let moved = corrupt_siblings(dir.path());
    assert_eq!(moved.len(), 1);
    assert_eq!(
        fs::read_to_string(dir.path().join(&moved[0])).unwrap(),
        "{ not json"
    );
}

#[test]
fn a_file_deleted_while_open_keeps_the_value_and_the_next_change_writes_it() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path);
    store.update(push("a")).unwrap();
    fs::remove_file(&path).unwrap();

    assert!(!store.reload());
    store.update(push("b")).unwrap();

    assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["a", "b"]));
}

#[test]
fn top_level_keys_the_value_does_not_know_survive_a_save() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["a"],"addedLater":{"on":true}}"#).unwrap();
    let store = JsonStore::<Doc>::open(&path);

    store.update(push("b")).unwrap();

    assert_eq!(
        file_json(&path),
        serde_json::json!({"items": ["a", "b"], "addedLater": {"on": true}})
    );
}

#[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
struct Migrated {
    #[serde(default)]
    items: Vec<String>,
    #[serde(default, rename = "oldItems", skip_serializing)]
    old_items: Vec<String>,
}

#[test]
fn a_field_the_value_reads_but_does_not_write_is_not_kept() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"oldItems":["a"]}"#).unwrap();
    let store = JsonStore::<Migrated>::open_with(&path, |mut m| {
        m.items.append(&mut m.old_items);
        m
    });

    store.update(|m| m.items.push("b".into())).unwrap();

    assert_eq!(file_json(&path), serde_json::json!({"items": ["a", "b"]}));
}

#[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
enum Theme {
    #[default]
    Light,
    Dark,
}

#[derive(Serialize, Deserialize, Clone, Default, PartialEq, Debug)]
struct Look {
    #[serde(default)]
    theme: Theme,
    #[serde(default)]
    size: u32,
}

#[test]
fn a_field_that_does_not_fit_costs_that_field_and_the_original_is_kept_aside() {
    let dir = temp_config_dir();
    let path = dir.path().join("look.json");
    let original = r#"{"theme":"sepia","size":14}"#;
    fs::write(&path, original).unwrap();

    let store = JsonStore::<Look>::open(&path);

    assert_eq!(store.loaded(), &Loaded::Read);
    assert_eq!(
        store.read(Look::clone),
        Look {
            theme: Theme::Light,
            size: 14
        }
    );
    let kept: Vec<String> = folder_listing(dir.path())
        .into_iter()
        .filter(|n| n.ends_with(".dropped"))
        .collect();
    assert_eq!(kept.len(), 1);
    assert_eq!(
        fs::read_to_string(dir.path().join(&kept[0])).unwrap(),
        original
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), original);
}

#[test]
fn a_file_that_holds_nothing_of_the_value_is_moved_aside() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "[1, 2]").unwrap();

    let store = JsonStore::<Doc>::open(&path);

    assert!(matches!(store.loaded(), Loaded::MovedAside { .. }));
    assert_eq!(current(&store), Doc::default());
    assert!(!path.exists());
}

fn version_two() -> u32 {
    2
}

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
struct Versioned {
    #[serde(default = "version_two")]
    version: u32,
    #[serde(default)]
    items: Vec<String>,
}

impl Default for Versioned {
    fn default() -> Self {
        Self {
            version: version_two(),
            items: Vec::new(),
        }
    }
}

#[test]
fn a_file_from_a_newer_build_loads_as_far_as_it_fits_and_is_never_saved_over() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let original = r#"{"version":3,"items":["a"],"tags":["new"]}"#;
    fs::write(&path, original).unwrap();

    let store = JsonStore::<Versioned>::open(&path);

    assert_eq!(store.loaded(), &Loaded::Newer);
    assert_eq!(store.read(|v| v.items.clone()), ["a"]);
    let refused = store.update(|v| v.items.push("b".into()));
    assert!(matches!(refused, Err(SaveError::ReadOnly(_))));
    assert!(matches!(store.save(), Err(SaveError::ReadOnly(_))));
    assert_eq!(fs::read_to_string(&path).unwrap(), original);
    assert!(dropped_siblings(dir.path()).is_empty());
}

#[test]
fn a_file_of_this_builds_version_or_older_saves_as_usual() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"version":1,"items":["a"]}"#).unwrap();

    let store = JsonStore::<Versioned>::open(&path);
    store.update(|v| v.items.push("b".into())).unwrap();

    assert_eq!(store.loaded(), &Loaded::Read);
    assert_eq!(file_json(&path)["items"], serde_json::json!(["a", "b"]));
}

#[test]
fn open_repairing_tells_a_file_from_a_newer_build() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"version":9}"#).unwrap();

    let store = JsonStore::<Versioned>::open_repairing(&path, |_| Versioned::default());

    assert_eq!(store.loaded(), &Loaded::Newer);
}

#[test]
fn a_coalescing_store_changes_memory_at_once_and_the_file_on_flush() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path).coalescing(Duration::from_secs(60));

    store.update(push("a")).unwrap();
    store.update(push("b")).unwrap();

    assert_eq!(current(&store), doc(&["a", "b"]));
    assert!(!path.exists());
    store.flush().unwrap();
    assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["a", "b"]));
}

#[test]
fn a_coalescing_store_writes_on_its_own_after_the_delay() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path).coalescing(Duration::from_millis(20));

    store.update(push("a")).unwrap();

    let deadline = Instant::now() + Duration::from_secs(5);
    while !path.exists() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["a"]));
}

#[test]
fn flush_on_a_store_with_nothing_waiting_writes_nothing() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path);

    store.flush().unwrap();

    assert!(!path.exists());
}

#[test]
fn a_read_inside_an_update_sees_the_value_before_the_change() {
    let dir = temp_config_dir();
    let store = JsonStore::<Doc>::open(dir.path().join("doc.json"));
    store.update(push("a")).unwrap();

    let seen = store.update(|d| {
        d.items.push("b".into());
        store.read(|before| before.items.len())
    });

    assert_eq!(seen.unwrap(), 1);
}

#[cfg(debug_assertions)]
#[test]
#[should_panic(expected = "inside its own read or update closure")]
fn an_update_inside_a_read_panics_in_a_debug_build() {
    let store = JsonStore::in_memory(Doc::default());

    let _ = store.read(|_| store.update(push("a")));
}

#[cfg(debug_assertions)]
#[test]
#[should_panic(expected = "inside its own read or update closure")]
fn a_save_inside_an_update_panics_in_a_debug_build() {
    let store = JsonStore::in_memory(Doc::default());

    let _ = store.update(|_| store.save());
}

#[test]
fn two_stores_may_call_each_other() {
    let first = JsonStore::in_memory(Doc::default());
    let second = JsonStore::in_memory(Doc::default());

    first.read(|_| second.update(push("a"))).unwrap();

    assert_eq!(current(&second), doc(&["a"]));
}

#[tokio::test]
async fn try_update_async_with_an_error_keeps_value_and_file() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let raw = write_doc(&path, &["a"]);
    let store = JsonStore::<Doc>::open(&path);

    let refused: Result<(), SaveError> = store
        .try_update_async(|d| {
            d.items.push("b".into());
            Err(SaveError::ReadOnly(PathBuf::from("refused")))
        })
        .await;

    assert!(refused.is_err());
    assert_eq!(current(&store), doc(&["a"]));
    assert_eq!(fs::read_to_string(&path).unwrap(), raw);
}

#[tokio::test]
async fn try_update_async_saves_and_returns_the_result() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::<Doc>::open(&path);

    let len = store
        .try_update_async(|d| {
            d.items.push("a".into());
            Ok::<_, SaveError>(d.items.len())
        })
        .await
        .unwrap();

    assert_eq!(len, 1);
    assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["a"]));
}

#[tokio::test]
async fn save_async_writes_the_value() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let store = JsonStore::in_memory(doc(&["unused"]));
    store.save_async().await.unwrap();
    let on_disk = JsonStore::<Doc>::open(&path);
    on_disk.update(push("a")).unwrap();
    fs::remove_file(&path).unwrap();

    on_disk.save_async().await.unwrap();

    assert_eq!(current(&JsonStore::<Doc>::open(&path)), doc(&["a"]));
}
