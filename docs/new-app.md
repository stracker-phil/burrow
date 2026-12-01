# Starting a new app on Burrow

The procedure an agent follows when the owner says "set up a new app with Burrow", whether the session was
started in this repository or in the new app's (empty) folder. The blueprint's `new` mode does the bulk of
the work; this page adds what Burrow changes about it.

## Ground rules

- **All writes go to the new app's folder.** Burrow itself stays as it is; a session started here changes
  nothing in this repository while setting up an app. Ask for the target folder first if the owner has not
  named one (usually `~/Coding/Personal/<app>`).
- The app then follows its own process (its `CLAUDE.md`, rules and `ship-step`), as every app of the family
  does. The first session lays the foundation and commits; code comes in later sessions, one step each.

## 1. Make the plugin available

The marketplace is registered once per Mac, for the user; registering enables nothing.

```sh
claude plugin marketplace list                              # is "burrow" listed?
claude plugin marketplace add ~/Coding/Personal/burrow      # only if it is not
```

The plugin is enabled **per app, at project scope** (step 3), never at user scope: it then loads only in
sessions started in an app of the family, not in every session on the Mac.

## 2. Run the blueprint's new mode

Read `plugin/skills/app-blueprint/SKILL.md` and follow `references/new-app.md` from this repository (the
plugin is not enabled in the new folder yet; its files are the same). Interview, prepare the folder, copy
the templates, founding ADRs, docs, step plan, commit, exactly as written there, with the additions below.

## 3. Burrow's additions to the new mode

Apply these while working through `new-app.md`, until the catalog carries them itself:

| In `new-app.md` | Add |
|---|---|
| §2 Prepare the folder | After `git init`, run in the new folder: `claude plugin install burrow@burrow --scope project`. It writes `"enabledPlugins": { "burrow@burrow": true }` to the app's `.claude/settings.json`, which is committed. If the CLI is not reachable from the session, write that key yourself and ask the owner to run `! claude plugin install burrow@burrow --scope project` once. |
| §3 Copy the templates | Where a copied file names "the user-level `app-blueprint` skill", write "the `burrow` plugin (`burrow:app-blueprint`, `~/Coding/Personal/burrow`)". |
| §3 Copy the templates | Code dependencies, when Burrow has a release (`git -C ~/Coding/Personal/burrow describe --tags --abbrev=0`): `"@burrow/ui": "github:stracker-phil/burrow#<tag>"` in `package.json`, `server: { deps: { inline: ["@burrow/ui"] } }` under `test` in `vite.config.ts`, and `burrow-core` / `burrow-tauri` with `tag = "<tag>"` in `src-tauri/Cargo.toml` once the app uses a module from them ([adopting.md](adopting.md)). Without a release, add none and note it in the step plan. |
| §5 Docs and CLAUDE.md | `CLAUDE.md` and `docs/README.md` name Burrow beside the sibling apps: "Shared code and the catalog: Burrow (`../burrow`), read-only; its modules are used by tag, never copied." |
| §6 Step plan | For every module the skeleton, look and commands steps need, check [roadmap.md](roadmap.md): a module under **Done** is used from Burrow (wrapped once in the app, [adopting.md](adopting.md)); any other is copied from the reference app as `new-app.md` says, and the step notes it as a Burrow candidate. |
| §7 Hand over | Tell the owner the plugin is enabled for this app only, and which Burrow tag the app pins (or that it pins none yet). |

## 4. Afterwards

Nothing in Burrow changes. When the new app's setup showed something Burrow or the catalog should carry, say
so to the owner as a candidate (`.claude/rules/catalog.md` for the catalog, [extracting.md](extracting.md)
for code).
