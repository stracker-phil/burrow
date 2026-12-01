# @burrow/ui

React 19 components, styles and hooks shared by the family's apps. Shipped as TypeScript source from the
repository root's `package.json` (ADR 0004); apps compile it with their own Vite and Vitest.

| Folder | Holds |
|---|---|
| `src/index.ts` | The public API. Only what it exports is a contract (ADR 0006) |
| `src/<component>/` | One folder per component or hook family, with its tests and its CSS |
| `src/test-setup.ts` | The Vitest setup for this package's own tests |

Rules for code in here ([docs/architecture.md](../docs/architecture.md), ADR 0007):

- No app's store, texts, API module or `@tauri-apps/*` import. Visible text comes in as props with English
  defaults; "is another layer open" and "an overlay is showing" come in as callbacks.
- Styles use the family's design tokens as CSS custom properties; no color literal.
- Every control follows `.claude/rules/stable-controls.md`.

What moves in, and from which app, is in [docs/roadmap.md](../docs/roadmap.md).
