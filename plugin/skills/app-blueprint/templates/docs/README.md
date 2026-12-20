# __App__ technical documentation

These docs are for developers and coding agents working on the code. For what the app does and how to
use it, see the [project README](../README.md).

| Page | Covers |
|---|---|
| [architecture.md](architecture.md) | Design rules, process model, data, repository map, webview hardening |
| [ux.md](ux.md) | Design language: window, tokens, type, metrics, menus, tooltips, motion, Settings, keys |
| [testing.md](testing.md) | Unit and integration tests, the test agents, the demo seed, scripts that drive the app, signing |
| [adapting.md](adapting.md) | Identity (names, ids, paths), network hosts, platform-specific code, conventions to keep |
| [adr/](adr/README.md) | Architecture decision records: why the design is the way it is |

Pages for each layer and feature are added with the code they describe, in the same commit.

Suggested reading order: architecture, then the layer you are changing, then adapting.

The rules in [`.claude/rules/`](../.claude/rules/) are binding for changes:
- [`testing.md`](../.claude/rules/testing.md)
- [`commits.md`](../.claude/rules/commits.md)
- [`demo-data.md`](../.claude/rules/demo-data.md)
- [`stable-controls.md`](../.claude/rules/stable-controls.md)
- [`robustness.md`](../.claude/rules/robustness.md)
- [`agents.md`](../.claude/rules/agents.md)
- [`rust-test-conventions.md`](../.claude/rules/rust-test-conventions.md)
- [`ts-test-conventions.md`](../.claude/rules/ts-test-conventions.md)

## Sibling apps and Burrow

__App__ is one app of the owner's family and shares their stack, process and look. When this repo has no
answer yet, look in the family catalog (the `burrow` plugin's `app-blueprint` skill, `../burrow`): its
`references/apps.md` lists the sibling apps and what each is the reference for. Read them; never write to
them.
