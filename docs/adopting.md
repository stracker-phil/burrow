# Adopting Burrow in an app

What an app of the family does to use Burrow, and to move to a newer release. `vX.Y.Z` stands for the tag the
app pins; the newest is `git -C ~/Coding/Personal/burrow describe --tags --abbrev=0`.

## The first adoption of an app

One session per app, started in the app's folder, after Burrow has a pushed release tag. Order: Taskboard
(most modules were based on its copies), TimeTracker, then Hamster (translated texts in every wrapper, its
command catalog moves onto the shared bus), then Launcher, Claude Manager, Daybook and DataBee
([adoption-notes.md](adoption-notes.md) → Per app). The session starts from this prompt:

```text
Adopt Burrow <tag> in this app. Burrow is the family's shared library at ../burrow (read-only from here).

Read first, in ../burrow: docs/adopting.md, docs/adoption-notes.md (this app's column and the per-module
checks), docs/ui.md, docs/crates.md, and the Behavior changes and Migration notes in
CHANGELOG.md.

Step 1 is the align audit (burrow:app-blueprint align, its Audit section), including the catalog changes
since this app's last alignment (the date in docs/adapting.md; none means every entry of the catalog's
references/log.md). Its gaps become steps of the plan.

Then copy ../burrow/plugin/skills/app-blueprint/templates/.claude/rules/plan.md into this app's
.claude/rules/ (if it has none) and write the plan into docs/plan/ as that rule lays it out, in phases
(docs/adopting.md → The plan): step 1 pins <tag>; then hardening, process files and the ADR rule, modules
(one step per Burrow module, each naming the app files it deletes or reduces to a wrapper and the tests
that change), look (variations recorded), docs; last a step that checks the changes in the running debug app. Show me the plan before changing code.

Rules: follow this app's own process (CLAUDE.md, ship-step, tests through the agents, one commit per step,
never push). Work through the steps in order, in this session or a later one. Replace the app's copy with
Burrow's export; where the app needs its own texts, store, log or error type, keep one thin wrapper. Don't
change Burrow from here: if a module doesn't fit, stop and say what Burrow would need. Stay on <tag>: a
Burrow release that lands meanwhile is taken by a later upgrade plan, after this one is done.
```

### The plan

The audit comes first because module docs alone miss what the catalog asks beyond the shared code (the
hardening rules, process files, the look). The plan's phases, in order:

1. **Pin:** `@burrow/ui` and both crates on the target tag ([The UI package](#the-ui-package),
   [The crates](#the-crates)), and the plugin ([The plugin](#the-plugin)).
2. **Hardening:** the audit's violations of the catalog's `hardening.md`.
3. **Process files and the ADR rule:** each process file that differs from its template is upgraded or
   confirmed; the template's ADR rule (one record per decision, updated when it changes) is taken, and every
   supersede chain is folded into one record at once.
4. **Modules:** the palette and class rename, the hosts, the components and helpers module by module, then
   the crates ([adoption-notes.md](adoption-notes.md) → Per module).
5. **Look:** the audit's gaps against the catalog's `ux.md`; each variation the app keeps is recorded in an
   ADR or its `docs/ux.md`.
6. **Docs:** the app's pages that name a replaced module, and the alignment date in `docs/adapting.md` →
   Family catalog set to the audit's date.
7. **Check:** each behavior change in the running debug app.

A module that does not fit stops its step and goes into `docs/plan/review.md` as a change for a Burrow
session; the release that carries the change is taken by a later upgrade.

## The plugin

```sh
claude plugin marketplace add ~/Coding/Personal/burrow      # once per Mac, for the user; enables nothing
claude plugin install burrow@burrow --scope project         # once per app, in the app's folder
```

The install writes `"enabledPlugins": { "burrow@burrow": true }` to the app's `.claude/settings.json`; commit
it. The skill is then `burrow:app-blueprint` in that app's sessions and nowhere else; never install at user
scope, which would load it in every session on the Mac. The committed key enables but does not fetch: each
fresh clone runs the install command once. The plugin loads in place from the Burrow checkout, so catalog
changes arrive at the next session or on `/reload-plugins`. The app's `CLAUDE.md` names the plugin where it
used to name the user-level `app-blueprint` skill.

### Which marketplace source

| Source | Register with | Apps see | For |
|---|---|---|---|
| The local checkout | `claude plugin marketplace add ~/Coding/Personal/burrow` | the plugin as checked out, drafts and the current branch included, at the next session or `/reload-plugins` | whoever edits Burrow: the checkout is the catalog's source of truth |
| GitHub | `claude plugin marketplace add stracker-phil/burrow` | what was pushed, copied into the cache; updates with `claude plugin marketplace update burrow` or auto-update, gated by the `version` in `plugin.json` | every other Mac and every other person's clone |

Both sources carry the marketplace name `burrow`, and an app commits only `"burrow@burrow": true`, never the
source. Switching a Mac from one to the other (`claude plugin marketplace remove burrow`, then `add` the
other) moves every app at once without touching any of them. Switch the editor's Mac to GitHub when
uncommitted catalog drafts should stop reaching the apps: then only what the owner pushes arrives.

An app that existed before Burrow adopts the plugin in its own session: run the install, commit
`.claude/settings.json`, and change the `app-blueprint` mentions in `CLAUDE.md`, `docs/README.md` and
`.claude/skills/ship-step/SKILL.md`.

## The UI package

```jsonc
// package.json → dependencies
"@burrow/ui": "github:stracker-phil/burrow#vX.Y.Z"
```

The package is TypeScript source (ADR 0004). One setting makes the app's tests compile it:

```ts
// vite.config.ts → test
server: { deps: { inline: ["@burrow/ui"] } },   // Vitest transforms it instead of loading it as Node code
```

ESLint and `tsconfig.json` need nothing: `node_modules` is not linted, and the package is written for the
family template's compiler settings (strict, bundler resolution, `react-jsx`).

The package imports each lucide icon by its subpath (`lucide-react/icons/<name>`), which needs `lucide-react`
1.63 or later, so an app's dev server and test files load the dozen icons it draws, not the whole set. Its
`package.json` marks only stylesheets as having side effects.

An app that reads through TanStack Query also imports `@burrow/ui/query` ([ui.md](ui.md) → Query helpers); its
own `@tanstack/react-query` dependency satisfies the package's optional peer. An app without it imports
nothing from that entry.

Styles are imported once, in the app's style entry, after the app's palettes and before its own stylesheets:

```ts
// src/styles/index.ts
import "./palettes/light.css";
import "./palettes/dark.css";
import "@burrow/ui/styles.css";
import "./shell.css";
```

The package holds no color: the app's palettes define every token of the contract (`PALETTE_TOKENS`), and
the app may override Burrow's metric tokens after the import ([ui.md](ui.md) → Styles). Every size in the
shared stylesheets is a multiple of `--px` (`1px` by default; hairlines stay in px): an app whose chrome
scales with its text size sets `--px` once (`--px: calc(1rem / <base size>)`, `14` for a 14px root) instead of overriding each metric. A palette test in
the app keeps it complete:

```ts
import { PALETTE_TOKENS } from "@burrow/ui";
// for each palette file: expect every token of PALETTE_TOKENS to be declared in it
```

### One host per window

Each window's root mounts the hosts once; menus, toasts and confirmations then work from anywhere:

```tsx
// src/App.tsx (in the app)
import { ConfirmHost, MenuHost, Toasts, TooltipHost } from "@burrow/ui";

<>
  <Shell />
  <MenuHost />
  <ConfirmHost />
  <Toasts />
  <TooltipHost />
</>
```

### Wrap once, use everywhere

What the app adds to a shared piece (its texts, its log, its error type) goes into one wrapper in the app;
pages import the wrapper, so an upgrade that changes a prop touches one file:

```tsx
// src/components/Toasts.tsx (in a bilingual app)
import { Toasts as BurrowToasts, toast } from "@burrow/ui";
import { api } from "../api";
import { useT } from "../i18n";

export function Toasts() {
  return <BurrowToasts texts={useT().components.toasts} />;
}

/** An error toast that also reaches the log. */
export function toastError(message: string) {
  void api.logError(message).catch(() => {});
  toast("error", message);
}
```

Whether pages import `@burrow/ui` directly or through wrappers follows from the app's texts: an
English-only app imports directly and keeps wrappers only where it adds its log, store or error type; an
app with its own texts wraps the components that take texts, and its pages import the wrappers. An ADR of
the app records which. What every export does and takes is in [ui.md](ui.md).

### In the app's tests

The package keeps the open menu, the toasts, the open question and the overlay registry as its own state.
The app's test setup resets them beside its own store:

```ts
// src/test-setup.ts
import {
  closeMenu, resetConfirm, resetFocusFallback, resetOverlays, resetPageCommands, resetPrompt, resetToasts,
  setUsageRecorder,
} from "@burrow/ui";

afterEach(() => {
  closeMenu();
  resetToasts();
  resetConfirm();
  resetOverlays();
  resetPageCommands();
  resetPrompt();
  resetFocusFallback();
  setUsageRecorder(null);
});
```

## The crates

```toml
# src-tauri/Cargo.toml → [dependencies]
burrow-core = { git = "https://github.com/stracker-phil/burrow", tag = "vX.Y.Z" }
burrow-tauri = { git = "https://github.com/stracker-phil/burrow", tag = "vX.Y.Z" }
```

Cargo finds both crates in the workspace by name; an app lists only the one it uses. Modules and their use
are in [crates.md](crates.md). The app's own no-network test covers them like any other dependency.

`burrow-core`'s test helpers are behind a feature the app turns on for its own tests only:

```toml
[features]
test-util = ["dep:tempfile", "burrow-core/test-util"]
```

## Working on Burrow and an app at once

An adoption or an upgrade runs on its pinned tag. While a Burrow session moves a component in or changes
one, the app may run on the local checkout, so a Burrow fix is tried in minutes instead of after a pushed
tag:

```toml
# src-tauri/Cargo.toml
[patch."https://github.com/stracker-phil/burrow"]
burrow-core = { path = "../../burrow/crates/burrow-core" }
burrow-tauri = { path = "../../burrow/crates/burrow-tauri" }
```

```sh
bun add @burrow/ui@link:../burrow   # a link, so Burrow edits arrive without a reinstall
```

The app commits only on a tag: before committing, put the `github:` line back with the release that
carries the change (once the owner has pushed it) and remove the `[patch]`. An adoption or upgrade in
progress in that app stays on its tag and takes that release with its next upgrade.

## Upgrading

The plugin's `upgrade` mode (`burrow:app-blueprint upgrade`) writes the plan, in the phases of
[The plan](#the-plan):

1. The align audit, with the catalog changes since the date in the app's `docs/adapting.md`; its gaps
   become steps.
2. Read `CHANGELOG.md` from the app's tag to the new one: every breaking change lists its migration steps,
   and every **Behavior changes** line is a check in the running debug app.
3. Step 1 of the plan changes the tag in `package.json` and `Cargo.toml`, runs `bun install` and `cargo
   update -p burrow-core -p burrow-tauri`, and applies the migration steps the build needs: "Update Burrow
   to X.Y.Z".
4. The remaining migration steps and the audit's gaps follow in their phases; the last step checks each
   behavior change in the debug app and moves the alignment date.
