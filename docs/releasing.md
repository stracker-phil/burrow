# Releasing

One version for the whole repository: the plugin, the UI package and both crates (ADR 0006).

## Versions

- Semantic versions, tagged `vX.Y.Z`. While Burrow is 0.x, a **minor** bump may break an app and a
  **patch** never does. From 1.0 on, breaking takes a major, and only with the owner's approval.
- The version lives in `package.json`, `Cargo.toml` (`workspace.package.version`),
  `plugin/.claude-plugin/plugin.json` and the plugin entry in `.claude-plugin/marketplace.json`.
  `tests/repo.test.ts` fails when they differ.
- Breaking: renaming, removing or retyping an export or a `pub` item, a prop whose meaning changed, a CSS
  token or class an app relies on. Not breaking: a new export, a new optional prop, a fix that matches the
  documented behavior.

## The changelog

Every commit that changes the plugin, the package or the crates adds a line under **Unreleased** in
`CHANGELOG.md`. A breaking change adds the steps an app takes under **Unreleased → Migration**, written so an
agent in the app can follow them: what to rename, which prop to pass, which test to expect to change.

## Cutting a release

Only when the owner asks:

```sh
scripts/release.sh minor   # or patch; major only with the owner's approval
```

The script refuses a dirty tree or an empty **Unreleased** section. It sets the new version in all four
files, turns **Unreleased** into `## X.Y.Z (date)`, opens a fresh **Unreleased**, commits "Release X.Y.Z"
and tags `vX.Y.Z`. It never pushes: the owner pushes the commit and the tag, after which apps can use the
tag.

## After a release

Each app moves to the new tag in its own session ([adopting.md](adopting.md) → Upgrading). The plugin part
reaches every app at once with `/plugin marketplace update burrow`, because the catalog is meant to be
current everywhere.
