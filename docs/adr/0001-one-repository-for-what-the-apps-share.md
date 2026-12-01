# 0001. One repository holds the plugin, the UI package and the crates

## Status

Accepted (2026-12-01).

## Context

Seven apps share one stack, architecture, look and process. Until now the sharing happened in prose: the
user-level `app-blueprint` skill held the decisions and templates, unversioned, and each app wrote every
component again from the written decision. A survey found seven command palettes with four layouts and three
ranking algorithms, four Escape behaviours for sheets, four Switch patterns, and Rust files such as `lock.rs`
copied identically into all seven apps, including the same bug in all seven `instance.rs` copies.

## Decision

One git repository, Burrow, holds everything the apps share, as three products with one version:

- `plugin/`: the Claude Code plugin with the blueprint skill, catalog and templates;
- `ui/`: the `@burrow/ui` React package;
- `crates/`: `burrow-core` and `burrow-tauri`.

Burrow follows the family process itself (`.claude/`, tests through agents, local commits, demo data).

- Rejected: a repository per product: one change often spans the catalog and the code that implements it,
  and three version lines would have to be matched by hand.
- Rejected: keeping the skill in `~/.claude/skills`: no history, no review, no way to ship code beside it.
- Rejected: a monorepo of all apps: the apps release on their own and are published separately.

## Consequences

The catalog gets a history and the code a single copy. A fix in a shared module needs a Burrow release and a
tag bump per app instead of an edit in each app. Burrow is an eighth project to keep green.
