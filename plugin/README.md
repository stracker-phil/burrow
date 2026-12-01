# The burrow plugin

The Claude Code plugin every app of the family installs. It is the entry point for an agent working in any
of the apps: what the family decided, how an app is set up, aligned and reviewed, and where Burrow's shared
code is.

| Part | Path | Holds |
|---|---|---|
| Skill `burrow:app-blueprint` | `skills/app-blueprint/SKILL.md` | The modes new, align, record, review and question |
| Catalog | `skills/app-blueprint/references/decisions.md` | Every family decision with its slug, why, rejected, options, reference and each app's ADR number |
| Design language | `skills/app-blueprint/references/ux.md` | The family look |
| Hardening | `skills/app-blueprint/references/hardening.md` | The rules the code reviews produced |
| Apps | `skills/app-blueprint/references/apps.md` | The apps, their paths, identity conventions |
| Templates | `skills/app-blueprint/templates/` | Process files, scripts and config a new app copies |

## Install

```sh
/plugin marketplace add ~/Coding/Personal/burrow
/plugin install burrow@burrow
```

Claude Code copies the plugin into its cache; `/plugin marketplace update burrow` picks up new commits. Once
installed, remove the old user-level copy (`~/.claude/skills/app-blueprint`) so the skill exists once.

## Editing

The catalog changes only with the owner's consent ([`.claude/rules/catalog.md`](../.claude/rules/catalog.md),
`skills/app-blueprint/references/record.md`). Edit the files in this repository, never the installed copy in
the plugin cache, and commit them like any other change.

## Planned

The generic agents (`ci`, `write-ts-unit-test`, `write-rust-unit-test`, `review-code-cleanliness`) and the
shared skills (`clean-up-code`) join the plugin once they read app-specific commands from the app's own
`CLAUDE.md` instead of a filled-in template ([docs/roadmap.md](../docs/roadmap.md)).
