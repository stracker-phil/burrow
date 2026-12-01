# Burrow

The shared ground under a family of small macOS apps. Each app is its own Tauri 2 + Rust + React project;
Burrow is where what they have in common lives once, instead of seven times:

- **The agentic framework**: a Claude Code plugin that carries the family's blueprint skill, the catalog
  of every architecture, UX, security, release and process decision, and the templates a new app starts
  from.
- **`@burrow/ui`**: React components, styles and hooks the apps share: the command palette, menus, sheets,
  toasts, tooltips, the Settings window kit, the appearance and motion basics.
- **Rust crates**: app-agnostic infrastructure: `burrow-core` (no Tauri) and `burrow-tauri` (the single
  instance and CLI socket, windows, the command bus).

It is one developer's toolkit, published as source, as-is: no npm or crates.io releases, no support. The
apps that use it are personal tools too.

## Status

Just founded. The plugin carries the blueprint and catalog as they stood when Burrow started; the UI package
and the crates are empty scaffolds. What moves in, in which order, is in [docs/roadmap.md](docs/roadmap.md).

## Layout

| Folder | Holds |
|---|---|
| [`plugin/`](plugin/) | The Claude Code plugin `burrow`: the `app-blueprint` skill, catalog and templates |
| [`.claude-plugin/`](.claude-plugin/) | The marketplace that publishes the plugin |
| [`ui/`](ui/) | The `@burrow/ui` package: TypeScript source and CSS |
| [`crates/`](crates/) | `burrow-core` and `burrow-tauri` |
| [`playground/`](playground/) | A page to build and look at UI components outside an app |
| [`docs/`](docs/README.md) | How Burrow is built, how an app adopts it, how code moves in, the ADRs |

## Starting a new app

Open Claude Code here (or in the new app's empty folder) and ask it to set up a new app with Burrow. It
follows [docs/new-app.md](docs/new-app.md): the blueprint's interview and templates, the plugin enabled for
the new app, and Burrow's code pinned by tag.

## Using it from an app

```sh
# The marketplace, once per Mac; this enables nothing.
# Whoever edits Burrow registers the local checkout; anyone else registers GitHub instead:
claude plugin marketplace add ~/Coding/Personal/burrow
# claude plugin marketplace add stracker-phil/burrow

# The plugin, once per app, run in the app's folder
claude plugin install burrow@burrow --scope project
```

Project scope writes `"enabledPlugins": { "burrow@burrow": true }` to the app's committed
`.claude/settings.json`, so the plugin loads only in that app's sessions, not in every session on the Mac.

```jsonc
// package.json
"@burrow/ui": "github:stracker-phil/burrow#v0.1.0"
```

```toml
# src-tauri/Cargo.toml
burrow-core = { git = "https://github.com/stracker-phil/burrow", tag = "v0.1.0" }
```

Apps pin a release tag; the details (Vite, Vitest, CSS imports, upgrading) are in
[docs/adopting.md](docs/adopting.md).

## Working on Burrow

```sh
bun install
bun run test        # Vitest and the Rust tests
bun run lint        # tsc, ESLint, clippy (warnings are errors)
bun run playground  # the component playground in the browser
```

Coding agents start at [AGENTS.md](AGENTS.md); the maintainer's conventions are in [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE)
