---
description: How the family catalog changes
paths:
  - "plugin/skills/app-blueprint/**"
---

# The catalog

Everything under `plugin/skills/app-blueprint/` (the skill, `references/` and `templates/`) is the owner's
single source for every app of the family.

- A session working on Burrow changes it on its own recommendation and reports afterwards; the owner is no
  approval step and corrects what is off later (`plugin/skills/app-blueprint/references/record.md`).
- Every change is committed on its own, with its line in `references/log.md`, and listed in the session's
  final report: what changed and why, one line each. A change that removes or weakens a safeguard (a
  hardening rule, a robustness rule, a check) leads that report.
- A session working in an app never edits the catalog: it names the change for a Burrow session.
- Edit the files here, in the repository. The plugin cache under `~/.claude/plugins/` is a copy that the next
  update overwrites.
- When shared code in `ui/` or `crates/` becomes the reference for a decision, point the catalog entry's
  **Reference** at it.
