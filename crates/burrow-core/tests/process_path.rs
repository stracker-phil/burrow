//! The `PATH` a run gets, from an inherited `PATH` this test sets. A binary of its own with one test, so no
//! other thread reads the environment while it changes.

use std::ffi::{OsStr, OsString};
use std::os::unix::ffi::OsStrExt;

use burrow_core::process::{Run, path_with_tools};

#[test]
fn the_tool_folders_come_first_and_the_inherited_path_stays_whole() {
    let folder_with_odd_name = OsStr::from_bytes(b"/Volumes/demo-\xff/bin");
    let mut inherited = OsString::from("/opt/demo/bin:");
    inherited.push(folder_with_odd_name);
    // SAFETY: the only test of this binary; nothing else reads the environment meanwhile.
    unsafe { std::env::set_var("PATH", &inherited) };

    let path = OsString::from(path_with_tools());
    let echoed = Run::program("/bin/sh")
        .args(["-c", "printf %s \"$PATH\""])
        .run()
        .unwrap();

    let home_tools = std::env::home_dir().unwrap().join(".local/bin");
    let mut expected = OsString::from("/opt/homebrew/bin:/usr/local/bin:");
    expected.push(home_tools.as_os_str());
    expected.push(":/usr/bin:/bin:/usr/sbin:/sbin:");
    expected.push(&inherited);
    assert_eq!(path, expected);
    assert_eq!(echoed.stdout, expected.to_string_lossy());
}
