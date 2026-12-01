# Changelog

One entry per release, newest first. Every change an app must make to upgrade is listed under
**Migration**, as steps an agent can follow ([docs/releasing.md](docs/releasing.md)). Work since the last
release collects under **Unreleased**.

## Unreleased

- The repository: plugin and marketplace, the `@burrow/ui` package and the two crates as empty scaffolds,
  docs and ADRs 0001–0008.
- The `app-blueprint` skill, catalog and templates moved in from the user-level skill, unchanged apart from
  the apps' folder written as `~/Coding/Personal/`.
- The plugin is enabled per app at project scope; `docs/new-app.md` sets up a new app on Burrow.

- `burrow-core`: `lock` (poison-tolerant `lock_unpoisoned`, `read_unpoisoned`, `write_unpoisoned`), `fs`
  (`create_private_dir`, `write_atomic`), `json_file` (`JsonFile`, `SaveError`), `log_text`
  (`sanitize_log_text`) and, behind the `test-util` feature, `test_util::temp_config_dir`.

### Migration

None yet: no app uses Burrow.
