//! Burrow's own rule (ADR 0005): no crate opens a connection, neither declared nor resolved.

use std::path::PathBuf;

use burrow_core::no_network::{declared_network_dependencies, resolved_network_crates};

fn manifest_path(crate_dir: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join(crate_dir)
        .join("Cargo.toml")
}

#[test]
fn no_burrow_crate_declares_a_network_dependency() {
    for crate_dir in ["burrow-core", "burrow-tauri"] {
        let path = manifest_path(crate_dir);
        let manifest = std::fs::read_to_string(&path).expect("manifest is readable");
        assert_eq!(
            declared_network_dependencies(&manifest),
            Vec::<String>::new(),
            "{crate_dir}"
        );
    }
}

#[test]
fn no_burrow_crate_resolves_a_network_crate() {
    for crate_dir in ["burrow-core", "burrow-tauri"] {
        assert_eq!(
            resolved_network_crates(&manifest_path(crate_dir)),
            Ok(Vec::<String>::new()),
            "{crate_dir}"
        );
    }
}

#[test]
fn a_missing_manifest_is_an_error_not_a_pass() {
    let dir = tempfile::tempdir().expect("temp dir");
    let result = resolved_network_crates(&dir.path().join("Cargo.toml"));
    assert!(result.is_err(), "{result:?}");
}
