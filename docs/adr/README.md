# Architecture decision records

Why Burrow is built the way it is. One record per decision, in Nygard format, at most one page
([template](0000-template.md)).

These records are about Burrow itself: its products, how apps consume them, how code moves in and how it is
released. The family's decisions about the apps live in the catalog
(`plugin/skills/app-blueprint/references/decisions.md`) and in each app's own ADRs.

- One record per decision, always the current one. When a decision changes or gains an exception, update its
  record: the old choice moves to Rejected with the reason it was left, and Status gains a dated line saying
  what changed. The number stays; the title follows the decision. A new record is only for a new topic.
- Status is dated. The Decision names the alternatives it rejected.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-one-repository-for-what-the-apps-share.md) | One repository holds the plugin, the UI package and the crates | Accepted (2026-12-01) |
| [0002](0002-apps-take-burrow-by-plugin-and-tag.md) | Apps take Burrow by plugin and pinned tag, never as a submodule | Accepted (2026-12-01) |
| [0003](0003-the-catalog-lives-in-the-plugin.md) | The catalog lives in the plugin; Burrow sessions change it and report | Accepted (2026-12-01), changed 2026-12-02 |
| [0004](0004-the-ui-package-ships-source.md) | The UI package is the root package and ships TypeScript source | Accepted (2026-12-01) |
| [0005](0005-two-crates-split-by-tauri.md) | Two crates, split by whether they need Tauri; no network | Accepted (2026-12-01), changed 2026-12-01 |
| [0006](0006-one-version-and-a-changelog-with-migrations.md) | One version, git tags and a changelog with migration steps | Accepted (2026-12-01) |
| [0007](0007-shared-code-knows-no-app.md) | Shared code knows no app; what differs comes in | Accepted (2026-12-01) |
| [0008](0008-code-moves-in-from-a-working-app.md) | Code moves in from a working app, which adopts it at once | Accepted (2026-12-01) |
| [0009](0009-window-state-lives-in-the-package.md) | State a window shares lives in the package, behind functions | Accepted (2026-12-01) |
| [0010](0010-shared-css-reads-a-token-contract.md) | Shared CSS reads a token contract; the palette is the app's | Accepted (2026-12-01) |
| [0011](0011-the-first-round-fills-burrow-before-apps-adopt.md) | The first round fills Burrow before any app adopts | Accepted (2026-12-01) |
