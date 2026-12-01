---
description: The family catalog changes only with the owner's consent
paths:
  - "plugin/skills/app-blueprint/**"
---

# The catalog

Everything under `plugin/skills/app-blueprint/` (the skill, `references/` and `templates/`) is the owner's
single source for every app of the family.

- Never change these files on your own judgment: not as a side effect of other work, not because something
  "clearly" belongs there, not to fix an Apps line or a typo.
- A change happens only after the owner has seen the exact text and said yes to that text, following
  `plugin/skills/app-blueprint/references/record.md`. A general go-ahead is a reason to propose, not consent.
- The one exception is drift between apps with no recorded preference (`record.md` → Drift between apps):
  decide, record with the log line, report afterwards.
- Edit the files here, in the repository. The plugin cache under `~/.claude/plugins/` is a copy that the next
  update overwrites.
- A catalog change is committed on its own, with the catalog log line from `record.md`.
- When shared code in `ui/` or `crates/` becomes the reference for a decision, propose pointing the catalog
  entry's **Reference** at it; don't edit the entry yourself.
