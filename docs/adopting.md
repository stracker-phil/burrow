# Adopting Burrow in an app

What an app of the family does to use Burrow, and to move to a newer release.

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

An app that existed before Burrow adopts the plugin in its own session: run the install, commit
`.claude/settings.json`, and change the `app-blueprint` mentions in `CLAUDE.md`, `docs/README.md` and
`.claude/skills/ship-step/SKILL.md`.

## The UI package

```jsonc
// package.json → dependencies
"@burrow/ui": "github:stracker-phil/burrow#v0.1.0"
```

The package is TypeScript source (ADR 0004). Two settings make the app compile it:

```ts
// vite.config.ts → test
server: { deps: { inline: ["@burrow/ui"] } },   // Vitest transforms it instead of loading it as Node code
```

ESLint and `tsconfig.json` need nothing: `node_modules` is not linted, and the package is written for the
family template's compiler settings (strict, bundler resolution, `react-jsx`).

Styles are imported once, in the app's style entry, before the app's own palettes so the app's tokens win:

```ts
import "@burrow/ui/styles/base.css"; // once the first stylesheet ships; see the release notes
```

### Wrap once, use everywhere

Each component the app uses gets one wrapper in the app that passes the app's own parts:

```tsx
// src/components/Palette.tsx (in the app)
import { CommandPalette } from "@burrow/ui";
import { useT } from "../i18n";
import { useStore } from "../state/store";

export function Palette() {
  const text = useT().shell.palette;
  return <CommandPalette texts={text} layerOpen={() => useStore.getState().menu !== null} /* … */ />;
}
```

Pages import the wrapper. An upgrade that changes the component's props touches the wrapper only.

## The crates

```toml
# src-tauri/Cargo.toml → [dependencies]
burrow-core = { git = "https://github.com/stracker-phil/burrow", tag = "v0.1.0" }
burrow-tauri = { git = "https://github.com/stracker-phil/burrow", tag = "v0.1.0" }
```

Cargo finds both crates in the workspace by name. The app's own no-network test covers them like any other
dependency.

## Working on Burrow and an app at once

While a component moves in or changes, point the app at the local checkout and switch back to a tag before
committing the app:

```toml
# src-tauri/Cargo.toml, temporarily
[patch."https://github.com/stracker-phil/burrow"]
burrow-core = { path = "../../burrow/crates/burrow-core" }
```

```sh
bun add @burrow/ui@file:../burrow   # temporarily; restore the github: line before the commit
```

## Upgrading

1. Read `CHANGELOG.md` from the app's tag to the new one; every breaking change lists its migration steps.
2. Change the tag in `package.json` and `Cargo.toml`, run `bun install` and `cargo update -p burrow-core -p
   burrow-tauri`.
3. Apply the migration steps, run the app's tests and lint, check the changed components in the debug app.
4. Commit as one step: "Update Burrow to X.Y.Z".
