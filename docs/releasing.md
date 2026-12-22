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
`CHANGELOG.md`. A change an app notices without changing its code (a toast it did not show, a file it no
longer writes, a mode, a reply, a click that now closes something) adds a line under **Unreleased → Behavior
changes**, which the adopting app checks in its running build. A breaking change adds the steps an app takes
under **Unreleased → Migration**, written so an agent in the app can follow them: what to rename, which prop
to pass, which test to expect to change.

## Cutting a release

Only when the owner asks:

1. Run the `clean-up-code` skill on the diff since the last release (scope: the last tag,
   `git describe --tags --abbrev=0`). A step's cleanup covers its own diff; this pass reads the release as a
   whole, where a name or comment that held in one commit no longer fits after a later one.
2. If it changed anything, finish that like a step (`ship-step`): tests and lint green, one commit.
3. Release:

```sh
scripts/release.sh minor   # or patch; major only with the owner's approval
```

The script refuses a dirty tree or an **Unreleased** section with nothing but its two empty headings. It sets the new version in all four
files, turns **Unreleased** into `## X.Y.Z (date)`, opens a fresh **Unreleased**, commits "Release X.Y.Z"
and tags `vX.Y.Z`. It never pushes: the owner pushes the commit and the tag, after which apps can use the
tag.

## After a release

Each app moves to the new tag in its own session ([adopting.md](adopting.md) → Upgrading). The plugin part
needs no release: it loads in place from the checkout, so every app sees the current catalog at its next
session.
