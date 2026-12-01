# Burrow technical documentation

For developers and coding agents working on Burrow or adopting it in an app. What Burrow is: the
[project README](../README.md).

| Page | Covers |
|---|---|
| [architecture.md](architecture.md) | The three products, how they reach an app, the design rules, the repository map |
| [new-app.md](new-app.md) | Setting up a new app on Burrow: the blueprint's new mode plus Burrow's additions |
| [adopting.md](adopting.md) | For an app: enabling the plugin, the dependency lines, Vite, Vitest and CSS, upgrading |
| [extracting.md](extracting.md) | Moving a component or module from an app into Burrow, step by step |
| [releasing.md](releasing.md) | Versions, tags, the changelog and migration notes |
| [testing.md](testing.md) | The suites, the agents, the repository checks, the playground |
| [roadmap.md](roadmap.md) | What moves in, from which app, in which order; the open decisions |
| [adr/](adr/README.md) | Decisions about Burrow itself |

The family's decisions about the apps (architecture, UX, security, release, process) are not here: they are
the catalog in [`plugin/skills/app-blueprint/references/`](../plugin/skills/app-blueprint/references/).

Suggested reading order: architecture, then extracting or adopting, then the roadmap row you work on.

The rules in [`.claude/rules/`](../.claude/rules/) are binding for changes:
- [`testing.md`](../.claude/rules/testing.md)
- [`commits.md`](../.claude/rules/commits.md)
- [`demo-data.md`](../.claude/rules/demo-data.md)
- [`catalog.md`](../.claude/rules/catalog.md)
- [`public-api.md`](../.claude/rules/public-api.md)
- [`stable-controls.md`](../.claude/rules/stable-controls.md)
