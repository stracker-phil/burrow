# 0002. Apps take Burrow by plugin and pinned tag, never as a submodule

## Status

Accepted (2026-12-01).

Amended (2026-12-01): the marketplace is registered once per Mac, but the plugin is enabled per app at
project scope (`claude plugin install burrow@burrow --scope project`, committed in the app's
`.claude/settings.json`), so it loads only in the apps' sessions. A directory marketplace loads the plugin in
place, so no update command is needed.

## Context

The plugin and the code need different update speeds. The catalog should be current in every app at once; a
component an app compiles must stay exactly what the app was tested with, so a release builds the same way
twice (the family's frozen-history principle). All apps already have a GitHub remote and use Tauri 2 and
React 19.1.

## Decision

- The plugin is installed once per Mac from Burrow's own marketplace (`.claude-plugin/marketplace.json`) and
  updated with `/plugin marketplace update burrow`.
- The UI package is a git dependency on a tag: `"@burrow/ui": "github:stracker-phil/burrow#vX.Y.Z"`.
- The crates are git dependencies on the same tag: `{ git = "https://github.com/stracker-phil/burrow",
  tag = "vX.Y.Z" }`.
- While a module moves, an app may point at the local checkout (`[patch]`, `file:`), never in a commit.

- Rejected: a git submodule in each app: it pins the catalog as hard as the code, puts the catalog inside
  each app's tree where an agent would edit it as app files, and brings detached heads and recursive clones.
- Rejected: path dependencies on `../burrow` in commits: every app would build against Burrow's newest
  commit, so one change could break seven apps.
- Rejected: npm and crates.io releases: public registry publishing for personal tools.

## Consequences

An app's lockfiles record the exact Burrow commit. Releasing needs a pushed tag before apps can use it.
Upgrades are deliberate steps per app ([docs/adopting.md](../adopting.md)).
