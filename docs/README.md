# Burrow technical documentation

For developers and coding agents working on Burrow or adopting it in an app. What Burrow is: the
[project README](../README.md).

| Page | Covers |
|---|---|
| [architecture.md](architecture.md) | The three products, how they reach an app, the design rules, the repository map |
| [new-app.md](new-app.md) | Setting up a new app on Burrow: the blueprint's new mode plus Burrow's additions |
| [adopting.md](adopting.md) | For an app: enabling the plugin, the dependency lines, styles, hosts, wrappers, test setup, upgrading |
| [ui.md](ui.md) | Reference: every export of `@burrow/ui`, the stylesheets, the token contract, the metric tokens |
| [crates.md](crates.md) | Reference: every public module of `burrow-core` and `burrow-tauri` |
| [extracting.md](extracting.md) | Moving a component or module from an app into Burrow, step by step |
| [releasing.md](releasing.md) | Versions, tags, the changelog and migration notes |
| [testing.md](testing.md) | The suites, the agents, the repository checks, the playground |
| [adoption-notes.md](adoption-notes.md) | For an app's first adoption: the decisions the shared code rests on, what each app and each module changes |
| [roadmap.md](roadmap.md) | What is still to do: next steps, candidates to move in, the plugin's open items |
| [adr/](adr/README.md) | Decisions about Burrow itself |

The family's decisions about the apps (architecture, UX, security, release, process) are not here: they are
the catalog in [`plugin/skills/app-blueprint/references/`](../plugin/skills/app-blueprint/references/).

Reading order by task:

- **Changing Burrow:** architecture, extracting, the roadmap row you work on, testing.
- **Using Burrow in an app:** adopting and adoption-notes, then ui or crates for the piece you need.
- **Setting up a new app:** new-app.
- **Cutting a release:** releasing.

The rules in [`.claude/rules/`](../.claude/rules/) are binding for changes:
- [`testing.md`](../.claude/rules/testing.md)
- [`commits.md`](../.claude/rules/commits.md)
- [`demo-data.md`](../.claude/rules/demo-data.md)
- [`catalog.md`](../.claude/rules/catalog.md)
- [`public-api.md`](../.claude/rules/public-api.md)
- [`stable-controls.md`](../.claude/rules/stable-controls.md)
