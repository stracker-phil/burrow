//! The check behind an app's "no network" decision: no crate that opens a connection is declared in the
//! manifest or resolved into the dependency tree. An app calls both functions from a test and asserts the
//! results are empty (or equal to the crates its network decision allows).
//!
//! It sees crates only: not `std::net` or `tokio::net` in the app's own code, not a program a `Run` starts
//! (`curl`, `git fetch`), and not the webview's `fetch` (the CSP's job).

use std::path::Path;
use std::process::Command;

/// Crates that make or serve network connections, and the TLS crates any of them needs. A declared
/// dependency whose name contains one of these counts too (`tauri-plugin-http-foo`, `reqwest-middleware`).
pub const NETWORK_CRATES: [&str; 28] = [
    "reqwest",
    "hyper",
    "ureq",
    "isahc",
    "surf",
    "attohttpc",
    "curl",
    "tauri-plugin-updater",
    "tauri-plugin-http",
    "tauri-plugin-websocket",
    "tungstenite",
    "tiny_http",
    "axum",
    "actix-web",
    "warp",
    "minreq",
    "tonic",
    "quinn",
    "git2",
    "ssh2",
    "lettre",
    "hickory-resolver",
    "trust-dns-resolver",
    "rustls",
    "native-tls",
    "openssl",
    "boring",
    "websocket",
];

/// The network dependencies a `Cargo.toml` text declares, in any `*dependencies` section.
pub fn declared_network_dependencies(manifest: &str) -> Vec<String> {
    declared_network_dependencies_with(manifest, &[])
}

/// [`declared_network_dependencies`] that also counts the app's own `extra` crate names.
pub fn declared_network_dependencies_with(manifest: &str, extra: &[&str]) -> Vec<String> {
    dependency_names(manifest)
        .into_iter()
        .filter(|name| banned(extra).any(|banned| name.contains(banned)))
        .collect()
}

fn banned<'a>(extra: &'a [&'a str]) -> impl Iterator<Item = &'a str> {
    NETWORK_CRATES.iter().chain(extra).copied()
}

/// Every dependency a `Cargo.toml` text declares, in any `*dependencies` section, by its package name: a
/// renamed one (`http = { package = "reqwest" }`) by the package it renames.
pub fn dependency_names(manifest: &str) -> Vec<String> {
    let mut in_dependencies = false;
    let mut in_dependency_table = false;
    let mut names = Vec::new();
    for line in manifest.lines().map(str::trim) {
        if let Some(header) = line.strip_prefix('[') {
            let header = header.split('#').next().unwrap_or_default().trim_end();
            let header = header.trim_end_matches(']');
            in_dependencies = header.ends_with("dependencies");
            in_dependency_table = false;
            if let Some((_, name)) = header.split_once("dependencies.") {
                names.push(name.to_string());
                in_dependency_table = true;
            }
            continue;
        }
        if line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim().trim_matches('"');
        if in_dependency_table && key == "package" {
            if let (Some(name), Some(package)) = (names.last_mut(), quoted(value)) {
                *name = package.to_string();
            }
        } else if in_dependencies {
            names.push(package_of(value).unwrap_or(key).to_string());
        }
    }
    names
}

/// The `package` an inline table names: `{ package = "reqwest", version = "0.12" }`.
fn package_of(value: &str) -> Option<&str> {
    let (_, after) = value.split_once("package")?;
    quoted(after.trim_start().strip_prefix('=')?)
}

/// The first double-quoted string in `text`.
fn quoted(text: &str) -> Option<&str> {
    let (_, rest) = text.split_once('"')?;
    rest.split_once('"').map(|(inside, _)| inside)
}

/// The network crates in the resolved tree of normal dependencies for Apple Silicon with every feature of
/// the manifest's package on, asked from `cargo tree --offline`. `Err` when cargo fails or prints an empty tree, so a broken call never passes
/// as "no network".
pub fn resolved_network_crates(manifest_path: &Path) -> Result<Vec<String>, String> {
    resolved_network_crates_with(manifest_path, &[])
}

/// [`resolved_network_crates`] that also looks for the app's own `extra` crate names.
pub fn resolved_network_crates_with(
    manifest_path: &Path,
    extra: &[&str],
) -> Result<Vec<String>, String> {
    let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".into());
    let output = Command::new(cargo)
        .args([
            "tree",
            "--prefix",
            "none",
            "-e",
            "normal",
            "--offline",
            "--all-features",
        ])
        .args(["--target", "aarch64-apple-darwin", "--manifest-path"])
        .arg(manifest_path)
        .output()
        .map_err(|e| format!("cargo tree did not run: {e}"))?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into_owned());
    }
    let tree = String::from_utf8_lossy(&output.stdout);
    let crates: Vec<&str> = tree
        .lines()
        .filter_map(|line| line.split_whitespace().next())
        .collect();
    if crates.is_empty() {
        return Err("cargo tree printed no crate".into());
    }
    Ok(banned(extra)
        .filter(|banned| crates.contains(banned))
        .map(|banned| banned.to_string())
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn declared(manifest: &str) -> Vec<String> {
        declared_network_dependencies(manifest)
    }

    #[test]
    fn a_manifest_with_only_safe_crates_declares_no_network_dependency() {
        let manifest = r#"
[package]
name = "demo"

[dependencies]
serde = "1"
serde_json = "1"
log = "0.4"
"#;
        assert_eq!(declared(manifest), Vec::<String>::new());
    }

    #[test]
    fn a_network_crate_under_dependencies_is_found() {
        let manifest = "[dependencies]\nserde = \"1\"\nreqwest = \"0.13\"\n";
        assert_eq!(declared(manifest), ["reqwest"]);
    }

    #[test]
    fn the_table_header_form_is_found() {
        let manifest = "[dependencies.reqwest]\nversion = \"0.13\"\nfeatures = [\"json\"]\n";
        assert_eq!(declared(manifest), ["reqwest"]);
    }

    #[test]
    fn every_kind_of_dependency_section_counts() {
        for (section, name) in [
            ("[dev-dependencies]", "ureq"),
            ("[build-dependencies]", "curl"),
            ("[target.'cfg(unix)'.dependencies]", "isahc"),
            ("[workspace.dependencies]", "surf"),
        ] {
            let manifest = format!("{section}\n{name} = \"1\"\n");
            assert_eq!(declared(&manifest), [name], "{section}");
        }
    }

    #[test]
    fn a_name_containing_a_network_crate_is_found() {
        for (line, name) in [
            ("reqwest-middleware = \"0.4\"", "reqwest-middleware"),
            ("\"tauri-plugin-http\" = \"2\"", "tauri-plugin-http"),
            (
                "tauri-plugin-http-foo = { version = \"2\" }",
                "tauri-plugin-http-foo",
            ),
        ] {
            let manifest = format!("[dependencies]\n{line}\n");
            assert_eq!(declared(&manifest), [name], "{line}");
        }
    }

    #[test]
    fn several_network_dependencies_are_listed_in_manifest_order() {
        let manifest =
            "[dependencies]\nhyper = \"1\"\nserde = \"1\"\n[dev-dependencies]\nureq = \"3\"\n";
        assert_eq!(declared(manifest), ["hyper", "ureq"]);
    }

    #[test]
    fn a_commented_out_line_is_ignored() {
        let manifest = "[dependencies]\n# reqwest = \"0.13\"\n    # hyper = \"1\"\nserde = \"1\"\n";
        assert_eq!(declared(manifest), Vec::<String>::new());
    }

    #[test]
    fn tls_crates_and_other_clients_are_found() {
        for name in [
            "rustls",
            "native-tls",
            "openssl",
            "minreq",
            "tonic",
            "git2",
            "lettre",
        ] {
            let manifest = format!("[dependencies]\n{name} = \"1\"\n");
            assert_eq!(declared(&manifest), [name], "{name}");
        }
    }

    #[test]
    fn the_server_crates_are_found() {
        for name in ["tiny_http", "axum", "actix-web", "warp"] {
            let manifest = format!("[dependencies]\n{name} = \"0.7\"\n");
            assert_eq!(declared(&manifest), [name], "{name}");
        }
    }

    #[test]
    fn dependency_names_lists_every_declared_name_in_manifest_order() {
        let manifest = r#"
[package]
name = "demo"

[dependencies]
serde = "1"
# commented = "1"
"quoted" = "2"

[dependencies.log]
version = "0.4"

[dev-dependencies]
tempfile = "3"

[features]
extra = []
"#;
        assert_eq!(
            dependency_names(manifest),
            ["serde", "quoted", "log", "tempfile"]
        );
    }

    #[test]
    fn a_renamed_dependency_is_named_by_its_package() {
        let manifest = r#"
[dependencies]
http = { package = "reqwest", version = "0.12" }
plain = "1"

[dependencies.client]
package = "ureq"
version = "3"
"#;

        assert_eq!(dependency_names(manifest), ["reqwest", "plain", "ureq"]);
        assert_eq!(declared(manifest), ["reqwest", "ureq"]);
    }

    #[test]
    fn a_section_header_with_a_comment_still_opens_its_section() {
        let manifest =
            "[package]\nname = \"demo\"\n\n[dependencies] # the app's own\nhyper = \"1\"\n";

        assert_eq!(dependency_names(manifest), ["hyper"]);
    }

    #[test]
    fn extra_names_count_like_the_built_in_ones_by_substring() {
        let manifest =
            "[dependencies]\nserde = \"1\"\nmy-sync-client = \"1\"\nreqwest = \"0.13\"\n";

        assert_eq!(
            declared_network_dependencies_with(manifest, &["sync-client"]),
            ["my-sync-client", "reqwest"]
        );
    }

    #[test]
    fn declared_network_dependencies_equals_the_result_without_extras() {
        let manifest = "[dependencies]\nhyper = \"1\"\nserde = \"1\"\n";

        assert_eq!(
            declared_network_dependencies(manifest),
            declared_network_dependencies_with(manifest, &[])
        );
    }

    #[test]
    fn keys_outside_dependency_sections_are_ignored() {
        let manifest = r#"
[package]
name = "hyper-thing"

[features]
hyper = []
net = ["reqwest"]

[dependencies]
serde = "1"
"#;
        assert_eq!(declared(manifest), Vec::<String>::new());
    }
}
