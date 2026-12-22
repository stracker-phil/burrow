use super::*;
use crate::test_util::temp_config_dir;
use serde::Deserialize;
use std::os::unix::fs::PermissionsExt;

#[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
struct Doc {
    items: Vec<String>,
}

fn doc(item: &str) -> Doc {
    Doc {
        items: vec![item.into()],
    }
}

fn backups(dir: &Path) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| {
            let name = p.file_name().unwrap().to_string_lossy();
            name.starts_with("doc.json.") && name.ends_with(".corrupt")
        })
        .collect();
    found.sort();
    found
}

fn folder_listing(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn chmod(path: &Path, mode: u32) {
    fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
}

fn mode_of(path: &Path) -> u32 {
    fs::metadata(path).unwrap().permissions().mode() & 0o777
}

#[test]
fn path_is_the_one_given_to_new() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    assert_eq!(JsonFile::new(&path).path(), path);
}

#[test]
fn missing_file_loads_default() {
    let dir = temp_config_dir();
    let file = JsonFile::new(dir.path().join("doc.json"));
    assert_eq!(file.load::<Doc>(), Doc::default());
    assert!(backups(dir.path()).is_empty());
}

#[test]
fn saved_value_loads_back_and_creates_parent_dirs() {
    let dir = temp_config_dir();
    let file = JsonFile::new(dir.path().join("nested/doc.json"));
    file.save(&doc("a")).unwrap();
    assert_eq!(file.load::<Doc>(), doc("a"));
}

#[test]
fn corrupt_file_loads_default_and_is_kept_as_backup() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();

    assert_eq!(JsonFile::new(&path).load::<Doc>(), Doc::default());

    let found = backups(dir.path());
    assert_eq!(found.len(), 1);
    assert_eq!(fs::read_to_string(&found[0]).unwrap(), "{ not json");
    assert!(!path.exists());
}

#[test]
fn backup_name_carries_a_utc_timestamp() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();
    JsonFile::new(&path).load::<Doc>();

    let name = backups(dir.path())[0]
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    let stamp = name
        .strip_prefix("doc.json.")
        .and_then(|s| s.strip_suffix(".corrupt"))
        .unwrap();
    assert!(
        chrono::NaiveDateTime::parse_from_str(stamp, "%Y%m%dT%H%M%S").is_ok(),
        "{name}"
    );
}

#[test]
fn non_utf8_file_loads_default_and_keeps_the_original_bytes() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, [0xff, 0xfe]).unwrap();

    assert_eq!(JsonFile::new(&path).load::<Doc>(), Doc::default());

    assert!(!path.exists());
    let found = backups(dir.path());
    assert_eq!(found.len(), 1);
    assert_eq!(fs::read(&found[0]).unwrap(), vec![0xff, 0xfe]);
}

#[test]
fn unreadable_file_is_moved_aside_and_the_next_save_writes_fresh() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["old"]}"#).unwrap();
    chmod(&path, 0o000);
    let file = JsonFile::new(&path);

    assert_eq!(file.load::<Doc>(), Doc::default());
    file.save(&doc("new")).unwrap();

    assert_eq!(file.load::<Doc>(), doc("new"));
    let found = backups(dir.path());
    assert_eq!(found.len(), 1);
    chmod(&found[0], 0o600);
    assert_eq!(
        fs::read_to_string(&found[0]).unwrap(),
        r#"{"items":["old"]}"#
    );
}

#[test]
fn file_that_cannot_be_moved_aside_is_never_overwritten() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["old"]}"#).unwrap();
    chmod(&path, 0o000);
    chmod(dir.path(), 0o500);
    let file = JsonFile::new(&path);

    let loaded = file.load::<Doc>();
    let saved = file.save(&doc("new"));

    chmod(dir.path(), 0o700);
    chmod(&path, 0o600);
    assert_eq!(loaded, Doc::default());
    assert!(matches!(saved, Err(SaveError::Unreadable(ref p)) if *p == path));
    assert_eq!(fs::read_to_string(&path).unwrap(), r#"{"items":["old"]}"#);
}

#[test]
fn second_corruption_keeps_the_first_backup() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let file = JsonFile::new(&path);

    fs::write(&path, "first").unwrap();
    file.load::<Doc>();
    fs::write(&path, "second").unwrap();
    file.load::<Doc>();

    let mut contents: Vec<String> = backups(dir.path())
        .iter()
        .map(|p| fs::read_to_string(p).unwrap())
        .collect();
    contents.sort();
    assert_eq!(contents, vec!["first", "second"]);
}

#[test]
fn quick_successive_quarantines_get_distinct_backups_each_with_its_own_content() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let file = JsonFile::new(&path);
    let mut moved = Vec::new();

    for content in ["first", "second", "third"] {
        fs::write(&path, content).unwrap();
        let (value, loaded) = file.load_reported::<Doc>();
        assert_eq!(value, None, "{content}");
        let Loaded::MovedAside { to } = loaded else {
            panic!("expected MovedAside for {content}, got {loaded:?}");
        };
        moved.push((content, to));
    }

    let mut names: Vec<&PathBuf> = moved.iter().map(|(_, to)| to).collect();
    names.sort();
    names.dedup();
    assert_eq!(names.len(), 3);
    for (content, to) in &moved {
        assert_eq!(fs::read_to_string(to).unwrap(), *content);
    }
    assert_eq!(backups(dir.path()).len(), 3);
    assert!(!path.exists());
}

#[test]
fn save_leaves_no_temp_file_behind() {
    let dir = temp_config_dir();
    let file = JsonFile::new(dir.path().join("doc.json"));
    file.save(&Doc::default()).unwrap();
    file.save(&doc("a")).unwrap();

    assert_eq!(folder_listing(dir.path()), ["doc.json"]);
}

#[test]
fn a_link_planted_at_the_old_predictable_temp_name_is_not_written_through() {
    let dir = temp_config_dir();
    let victim = dir.path().join("victim.txt");
    fs::write(&victim, "keep me").unwrap();
    std::os::unix::fs::symlink(&victim, dir.path().join("doc.json.tmp")).unwrap();
    let file = JsonFile::new(dir.path().join("doc.json"));

    file.save(&doc("a")).unwrap();

    assert_eq!(fs::read_to_string(&victim).unwrap(), "keep me");
    assert!(!dir.path().join("doc.json").is_symlink());
    assert_eq!(file.load::<Doc>(), doc("a"));
}

#[test]
fn a_failed_save_leaves_no_temp_file_behind_and_reports_an_io_error() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("inside"), "x").unwrap();

    let saved = JsonFile::new(&path).save(&doc("a"));

    assert!(matches!(saved, Err(SaveError::Io(_))));
    assert_eq!(folder_listing(dir.path()), ["doc.json"]);
}

#[test]
fn a_failed_save_names_the_file_but_not_its_folder_and_keeps_the_io_kind() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("inside"), "x").unwrap();

    let error = JsonFile::new(&path).save(&doc("a")).unwrap_err();

    let text = error.to_string();
    assert!(text.starts_with("doc.json: "), "{text}");
    assert!(!text.contains(&*dir.path().to_string_lossy()), "{text}");
    let SaveError::Io(io) = error else {
        panic!("not an io error: {error:?}");
    };
    assert_ne!(io.kind(), std::io::ErrorKind::Other);
}

#[test]
fn saved_file_is_private_and_so_is_the_directory_it_creates() {
    let dir = temp_config_dir();
    let path = dir.path().join("nested/doc.json");
    JsonFile::new(&path).save(&Doc::default()).unwrap();

    assert_eq!(mode_of(&path), 0o600);
    assert_eq!(mode_of(path.parent().unwrap()), 0o700);
}

#[test]
fn saving_tightens_an_existing_open_folder() {
    let dir = temp_config_dir();
    let open = dir.path().join("open");
    fs::create_dir(&open).unwrap();
    chmod(&open, 0o755);

    JsonFile::new(open.join("doc.json"))
        .save(&Doc::default())
        .unwrap();

    assert_eq!(mode_of(&open), 0o700);
}

#[test]
fn save_error_messages_name_the_file_without_its_folder() {
    let unreadable = SaveError::Unreadable(PathBuf::from("data/doc.json"));
    assert_eq!(
        unreadable.to_string(),
        "doc.json could not be read or moved aside, so it is not overwritten"
    );
    let io = SaveError::from(std::io::Error::other("disk full"));
    assert_eq!(io.to_string(), "disk full");
}

#[test]
fn save_error_kinds_name_the_variant_or_the_io_kind() {
    let permission_denied =
        SaveError::Io(std::io::Error::from(std::io::ErrorKind::PermissionDenied));
    for (error, expected) in [
        (
            SaveError::Unreadable(PathBuf::from("doc.json")),
            "unreadable",
        ),
        (SaveError::ReadOnly(PathBuf::from("doc.json")), "read-only"),
        (permission_denied, "PermissionDenied"),
    ] {
        assert_eq!(error.kind(), expected, "{error}");
    }
}

#[test]
fn saving_a_read_only_file_fails_with_the_read_only_kind() {
    let dir = temp_config_dir();

    let saved = JsonFile::read_only(dir.path().join("doc.json")).save(&doc("a"));

    assert_eq!(saved.unwrap_err().kind(), "read-only");
}

#[test]
fn read_only_error_message_names_the_file_without_its_folder() {
    let read_only = SaveError::ReadOnly(PathBuf::from("data/doc.json"));
    assert_eq!(read_only.to_string(), "doc.json is open read-only");
}

#[test]
fn a_read_only_file_refuses_to_save_and_creates_nothing() {
    let dir = temp_config_dir();
    let path = dir.path().join("nested/doc.json");

    let saved = JsonFile::read_only(&path).save(&doc("a"));

    assert!(matches!(saved, Err(SaveError::ReadOnly(ref p)) if *p == path));
    assert!(!path.exists());
    assert!(!dir.path().join("nested").exists());
}

#[test]
fn a_read_only_file_that_cannot_be_parsed_stays_where_it_is() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();

    assert_eq!(JsonFile::read_only(&path).load::<Doc>(), Doc::default());

    assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
    assert!(backups(dir.path()).is_empty());
}

#[test]
fn a_read_only_file_loads_a_valid_document() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["a"]}"#).unwrap();

    assert_eq!(JsonFile::read_only(&path).load::<Doc>(), doc("a"));
}

fn dropped_copies(dir: &Path) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| {
            let name = p.file_name().unwrap().to_string_lossy();
            name.starts_with("doc.json.") && name.ends_with(".dropped")
        })
        .collect();
    found.sort();
    found
}

#[test]
fn load_existing_tells_a_missing_file_from_a_valid_one() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let file = JsonFile::new(&path);

    assert_eq!(file.load_existing::<Doc>(), None);
    assert!(folder_listing(dir.path()).is_empty());

    fs::write(&path, r#"{"items":["a"]}"#).unwrap();

    assert_eq!(file.load_existing::<Doc>(), Some(doc("a")));
}

#[test]
fn load_existing_on_a_broken_file_gives_none_and_moves_it_aside() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();

    assert_eq!(JsonFile::new(&path).load_existing::<Doc>(), None);

    let found = backups(dir.path());
    assert_eq!(found.len(), 1);
    assert_eq!(fs::read_to_string(&found[0]).unwrap(), "{ not json");
    assert!(!path.exists());
}

#[test]
fn load_existing_on_a_broken_read_only_file_gives_none_and_leaves_it() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();

    assert_eq!(JsonFile::read_only(&path).load_existing::<Doc>(), None);

    assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
    assert_eq!(folder_listing(dir.path()), ["doc.json"]);
}

#[test]
fn load_reported_says_read_for_a_good_file() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["a"]}"#).unwrap();

    assert_eq!(
        JsonFile::new(&path).load_reported::<Doc>(),
        (Some(doc("a")), Loaded::Read)
    );
}

#[test]
fn load_reported_says_missing_when_there_is_no_file() {
    let dir = temp_config_dir();

    assert_eq!(
        JsonFile::new(dir.path().join("doc.json")).load_reported::<Doc>(),
        (None, Loaded::Missing)
    );
    assert!(folder_listing(dir.path()).is_empty());
}

#[test]
fn load_reported_names_where_a_broken_file_was_moved() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();

    let (value, loaded) = JsonFile::new(&path).load_reported::<Doc>();

    assert_eq!(value, None);
    let Loaded::MovedAside { to } = loaded else {
        panic!("expected MovedAside, got {loaded:?}");
    };
    assert_eq!(backups(dir.path()), std::slice::from_ref(&to));
    assert_eq!(fs::read_to_string(&to).unwrap(), "{ not json");
    assert!(!path.exists());
}

#[test]
fn load_reported_says_broken_for_a_read_only_file_and_leaves_it() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{ not json").unwrap();

    assert_eq!(
        JsonFile::read_only(&path).load_reported::<Doc>(),
        (None, Loaded::Broken)
    );

    assert_eq!(fs::read_to_string(&path).unwrap(), "{ not json");
    assert_eq!(folder_listing(dir.path()), ["doc.json"]);
}

#[test]
fn load_reported_says_broken_for_a_file_that_cannot_be_moved_aside() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["old"]}"#).unwrap();
    chmod(&path, 0o000);
    chmod(dir.path(), 0o500);

    let reported = JsonFile::new(&path).load_reported::<Doc>();

    chmod(dir.path(), 0o700);
    chmod(&path, 0o600);
    assert_eq!(reported, (None, Loaded::Broken));
    assert_eq!(fs::read_to_string(&path).unwrap(), r#"{"items":["old"]}"#);
}

#[test]
fn keep_copy_makes_a_private_dropped_copy_with_the_same_bytes() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":["a"],"extra":1}"#).unwrap();
    chmod(&path, 0o644);

    assert!(JsonFile::new(&path).keep_copy());

    let copies = dropped_copies(dir.path());
    assert_eq!(copies.len(), 1);
    assert_eq!(
        fs::read(&copies[0]).unwrap(),
        br#"{"items":["a"],"extra":1}"#
    );
    assert_eq!(mode_of(&copies[0]), 0o600);
    assert_eq!(fs::read(&path).unwrap(), br#"{"items":["a"],"extra":1}"#);
}

#[test]
fn keep_copy_name_carries_a_utc_timestamp() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{}").unwrap();
    JsonFile::new(&path).keep_copy();

    let name = dropped_copies(dir.path())[0]
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    let stamp = name
        .strip_prefix("doc.json.")
        .and_then(|s| s.strip_suffix(".dropped"))
        .unwrap();
    assert!(
        chrono::NaiveDateTime::parse_from_str(stamp, "%Y%m%dT%H%M%S").is_ok(),
        "{name}"
    );
}

#[test]
fn a_second_keep_copy_makes_a_second_file() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "first").unwrap();
    let file = JsonFile::new(&path);

    assert!(file.keep_copy());
    fs::write(&path, "second").unwrap();
    assert!(file.keep_copy());

    let mut contents: Vec<String> = dropped_copies(dir.path())
        .iter()
        .map(|p| fs::read_to_string(p).unwrap())
        .collect();
    contents.sort();
    assert_eq!(contents, vec!["first", "second"]);
}

#[test]
fn keep_copy_on_a_read_only_file_makes_nothing() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "{}").unwrap();

    assert!(!JsonFile::read_only(&path).keep_copy());

    assert_eq!(folder_listing(dir.path()), ["doc.json"]);
}

#[test]
fn a_failed_keep_copy_returns_false_and_the_file_is_never_saved_over() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let file = JsonFile::new(&path);

    assert!(!file.keep_copy());
    let saved = file.save(&doc("a"));

    assert!(matches!(saved, Err(SaveError::Unreadable(ref p)) if *p == path));
    assert!(folder_listing(dir.path()).is_empty());
}

const TEMP_ID: &str = "0123456789abcdef0123456789abcdef";

fn age(path: &Path, by: std::time::Duration) {
    let file = fs::OpenOptions::new().write(true).open(path).unwrap();
    file.set_modified(std::time::SystemTime::now() - by)
        .unwrap();
}

#[test]
fn opening_removes_a_temp_file_a_crashed_save_left_and_keeps_a_fresh_one() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":[]}"#).unwrap();
    let stale = dir.path().join(format!("doc.json.{TEMP_ID}.tmp"));
    let fresh = dir
        .path()
        .join("doc.json.fedcba9876543210fedcba9876543210.tmp");
    let other = dir.path().join(format!("other.json.{TEMP_ID}.tmp"));
    for temp in [&stale, &fresh, &other] {
        fs::write(temp, "{").unwrap();
    }
    age(&stale, std::time::Duration::from_secs(600));
    age(&other, std::time::Duration::from_secs(600));

    JsonFile::new(&path).load::<Doc>();

    assert!(!stale.exists());
    assert!(fresh.exists());
    assert!(other.exists());
}

#[test]
fn opening_keeps_the_newest_three_backups_of_each_kind() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, r#"{"items":[]}"#).unwrap();
    for name in [
        "doc.json.20260101T080000.corrupt",
        "doc.json.20260102T080000.corrupt",
        "doc.json.20260102T080000-1.corrupt",
        "doc.json.20260103T080000.corrupt",
        "doc.json.20260104T080000.corrupt",
        "doc.json.20260101T080000.dropped",
        "doc.json.20260102T080000.dropped",
    ] {
        fs::write(dir.path().join(name), "old").unwrap();
    }

    JsonFile::new(&path).load::<Doc>();

    assert_eq!(
        folder_listing(dir.path()),
        [
            "doc.json",
            "doc.json.20260102T080000-1.corrupt",
            "doc.json.20260101T080000.dropped",
            "doc.json.20260102T080000.dropped",
            "doc.json.20260103T080000.corrupt",
            "doc.json.20260104T080000.corrupt",
        ]
        .iter()
        .map(|name| name.to_string())
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect::<Vec<_>>()
    );
}

#[test]
fn opening_removes_an_empty_backup() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let empty = dir.path().join("doc.json.20260101T080000.corrupt");
    fs::write(&empty, "").unwrap();

    JsonFile::new(&path).load::<Doc>();

    assert!(!empty.exists());
}

#[test]
fn a_read_only_file_sweeps_nothing() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let stale = dir.path().join(format!("doc.json.{TEMP_ID}.tmp"));
    fs::write(&stale, "{").unwrap();
    age(&stale, std::time::Duration::from_secs(600));
    let empty = dir.path().join("doc.json.20260101T080000.corrupt");
    fs::write(&empty, "").unwrap();

    JsonFile::read_only(&path).load::<Doc>();

    assert!(stale.exists());
    assert!(empty.exists());
}

#[test]
fn keep_copy_of_unchanged_bytes_makes_no_second_copy() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, "first").unwrap();
    let file = JsonFile::new(&path);

    assert!(file.keep_copy());
    assert!(file.keep_copy());

    assert_eq!(dropped_copies(dir.path()).len(), 1);
}

#[test]
fn every_keep_copy_after_the_third_drops_the_oldest() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    let file = JsonFile::new(&path);

    for content in ["one", "two", "three", "four"] {
        fs::write(&path, content).unwrap();
        assert!(file.keep_copy());
    }

    let mut contents: Vec<String> = dropped_copies(dir.path())
        .iter()
        .map(|p| fs::read_to_string(p).unwrap())
        .collect();
    contents.sort();
    assert_eq!(contents, ["four", "three", "two"]);
}

#[test]
fn saving_through_a_link_writes_its_target_and_keeps_the_link() {
    let config = temp_config_dir();
    let dotfiles = temp_config_dir();
    let target = dotfiles.path().join("settings.json");
    fs::write(&target, r#"{"items":["old"]}"#).unwrap();
    let link = config.path().join("doc.json");
    std::os::unix::fs::symlink(&target, &link).unwrap();
    let file = JsonFile::new(&link);

    file.save(&doc("new")).unwrap();

    assert!(link.is_symlink());
    assert_eq!(fs::read_link(&link).unwrap(), target);
    assert_eq!(file.load::<Doc>(), doc("new"));
    assert_eq!(folder_listing(config.path()), ["doc.json"]);
    assert_eq!(folder_listing(dotfiles.path()), ["settings.json"]);
}

#[test]
fn saving_through_a_relative_link_chain_writes_the_last_target() {
    let config = temp_config_dir();
    let shared = config.path().join("shared");
    fs::create_dir(&shared).unwrap();
    fs::write(shared.join("real.json"), r#"{"items":["old"]}"#).unwrap();
    std::os::unix::fs::symlink("real.json", shared.join("middle.json")).unwrap();
    let link = config.path().join("doc.json");
    std::os::unix::fs::symlink("shared/middle.json", &link).unwrap();

    JsonFile::new(&link).save(&doc("new")).unwrap();

    assert!(link.is_symlink());
    assert!(shared.join("middle.json").is_symlink());
    let saved: Doc = serde_json::from_slice(&fs::read(shared.join("real.json")).unwrap()).unwrap();
    assert_eq!(saved, doc("new"));
}

#[test]
fn saving_through_a_link_to_a_missing_file_creates_the_target() {
    let config = temp_config_dir();
    let dotfiles = temp_config_dir();
    let target = dotfiles.path().join("settings.json");
    let link = config.path().join("doc.json");
    std::os::unix::fs::symlink(&target, &link).unwrap();

    JsonFile::new(&link).save(&doc("new")).unwrap();

    assert!(link.is_symlink());
    let saved: Doc = serde_json::from_slice(&fs::read(&target).unwrap()).unwrap();
    assert_eq!(saved, doc("new"));
}

#[test]
fn a_file_that_starts_with_a_byte_order_mark_loads_and_stays_in_place() {
    let dir = temp_config_dir();
    let path = dir.path().join("doc.json");
    fs::write(&path, b"\xEF\xBB\xBF{\"items\":[\"hand edited\"]}").unwrap();
    let file = JsonFile::new(&path);

    let (value, loaded) = file.load_reported::<Doc>();

    assert_eq!(value, Some(doc("hand edited")));
    assert_eq!(loaded, Loaded::Read);
    assert!(backups(dir.path()).is_empty());
}
