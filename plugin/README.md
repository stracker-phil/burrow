# The burrow plugin

The Claude Code plugin every app of the family installs. It is the entry point for an agent working in any
of the apps: what the family decided, how an app is set up, aligned and reviewed, and where Burrow's shared
code is.

| Part | Path | Holds |
|---|---|---|
| Skill `burrow:app-blueprint` | `skills/app-blueprint/SKILL.md` | The modes new, align, upgrade, record, review and question |
| Catalog | `skills/app-blueprint/references/decisions.md` | Every family decision with its slug, why, rejected, options, reference and each app's ADR number |
| Design language | `skills/app-blueprint/references/ux.md` | The family look |
| Hardening | `skills/app-blueprint/references/hardening.md` | The rules the code reviews produced |
| Apps | `skills/app-blueprint/references/apps.md` | The apps, their paths, identity conventions |
| Templates | `skills/app-blueprint/templates/` | Process files, scripts and config a new app copies |
| Checks | `skills/app-blueprint/scripts/` | `drift.ts` and `unused-commands.ts`, run with `bun` on an app's folder during `align` |
| Skill `burrow:clean-up-code` | `skills/clean-up-code/SKILL.md` | Makes a scope of code self-explanatory before a commit: names, comments, clever code |
| Skill `burrow:change-requests` | `skills/change-requests/SKILL.md` | Works through the owner's list of changes and bug reports in an app: asks once, plans the items as steps, builds and commits them, reports per item |

## Install

```sh
claude plugin marketplace add ~/Coding/Personal/burrow      # once per Mac, for the user; enables nothing
claude plugin install burrow@burrow --scope project         # once per app, in the app's folder
```

The local checkout is the source for whoever edits Burrow; everyone else registers
`claude plugin marketplace add stracker-phil/burrow` ([docs/adopting.md](../docs/adopting.md) → Which
marketplace source). Both are named `burrow`, so apps never notice a switch.

- **Project scope, never user scope.** The install writes `"enabledPlugins": { "burrow@burrow": true }` to the
  app's committed `.claude/settings.json`; the plugin then loads only in sessions started in that app. A user
  scope install would load the skill in every session on the Mac.
- **Each clone installs once.** The committed key enables the plugin but does not fetch it: on a fresh clone
  or a new Mac, `/plugin` reports it as enabled but not installed until the install command runs there.
- **Project plugins load after the folder is trusted.**
- **Edits are live.** A directory marketplace loads the plugin in place from this repository, so a change
  here reaches every app at its next session or on `/reload-plugins`, without a version bump; an
  uncommitted draft is live too.
- **The skill exists once.** A user-level copy (`~/.claude/skills/app-blueprint`) beside the plugin would
  answer with an older catalog; remove it.

## Editing

The catalog changes only with the owner's consent ([`.claude/rules/catalog.md`](../.claude/rules/catalog.md),
`skills/app-blueprint/references/record.md`). Edit the files in this repository, never a copy under
`~/.claude/plugins/`, and commit them like any other change.
