# @burrow/ui

React 19 components, styles and hooks shared by the family's apps. Shipped as TypeScript source from the
repository root's `package.json` (ADR 0004); apps compile it with their own Vite and Vitest.

| Folder | Holds |
|---|---|
| `src/index.ts` | The public API. Only what it exports is a contract (ADR 0006) |
| `src/<component>/` | One folder per component or hook family, with its tests and its CSS |
| `src/styles/` | The shared stylesheets, the token contract (`contract.ts`) |
| `src/testing/` | The test door `@burrow/ui/testing`: `resetWindowState`, DOM stubs, `mockApi`, a pop-up button driver, the style and boundary checks |
| `src/test-setup.ts` | The Vitest setup for this package's own tests |

Rules for code in here ([docs/architecture.md](../docs/architecture.md), ADR 0007):

- No app's store, texts, API module or `@tauri-apps/*` import. Visible text comes in as props with English
  defaults; "is another layer open" and "an overlay is showing" come in as callbacks.
- Styles read the tokens of `src/styles/contract.ts` (the app's palette) and Burrow's own metric and motion
  tokens; no color literal, BEM class names, state as an attribute (ADR 0010).
- A component with visible text takes `texts?: Partial<…Texts>` over English defaults (`src/texts.ts`).
- State a window shares (the open menu, the toasts, the overlays) is module state behind exported functions,
  with a reset function for tests that `resetWindowState` calls (ADR 0009; `tests/window-state.test.ts` checks it).
- Every control follows `.claude/rules/stable-controls.md`.

Every export, the stylesheets and the tokens are described in [docs/ui.md](../docs/ui.md); what moves in
next is in [docs/roadmap.md](../docs/roadmap.md).
