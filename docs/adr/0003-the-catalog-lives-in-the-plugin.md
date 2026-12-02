# 0003. The catalog lives in the plugin; Burrow sessions change it and report

## Status

Accepted (2026-12-01). Changed 2026-12-02: the owner is no approval step; a Burrow session changes the
catalog on its own recommendation, logs it and reports it afterwards.

## Context

The `app-blueprint` skill carries the family catalog (`references/decisions.md`), the design language, the
hardening rules, the app list and the templates. A plugin installation copies only the plugin's own folder
into Claude Code's cache, so anything the skill reads must live inside that folder. The catalog changes only
with the owner's explicit consent to the exact text, which made the owner the bottleneck of every step.

## Decision

- The skill moves into `plugin/skills/app-blueprint/` as it was, apart from the apps' folder being written as
  `~/Coding/Personal/` instead of a full home path (demo-data rule). Its `references/` remain the catalog.
- The marketplace lists one plugin, `burrow`, with `source: "./plugin"`, so the cache holds the plugin and
  not the UI package, the crates or build output.
- A session working on Burrow changes the catalog on its own recommendation, commits each change with its
  log line and reports it afterwards; the owner corrects what is off later (`.claude/rules/catalog.md`,
  `references/record.md`). App sessions never edit it. Edits happen in this repository, never in the plugin
  cache.

- Rejected: the owner's yes to the exact text of every change (the rule until 2026-12-02): every catalog
  line waited for the owner.

- Rejected: the repository root as the plugin: the cache would copy `ui/`, `crates/` and possibly
  `node_modules/` and `target/`.
- Rejected: a separate `catalog/` folder beside the plugin: the installed skill could not read it.
- Rejected: restructuring the catalog during the move: a move and a rewrite in one step hide each other.

## Consequences

Every app sees the same catalog after one update. The user-level copy in `~/.claude/skills/app-blueprint` must
be removed once the plugin is installed, or the skill exists twice.
