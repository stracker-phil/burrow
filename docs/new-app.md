# Starting a new app on Burrow

The procedure an agent follows when the owner says "set up a new app with Burrow", whether the session was
started in this repository or in the new app's (empty) folder. The blueprint's `new` mode does the
work; this page says how to reach it.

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

The plugin is enabled **per app, at project scope** (the new mode does it), never at user scope: it then loads only in
sessions started in an app of the family, not in every session on the Mac.

## 2. Run the blueprint's new mode

Read `plugin/skills/app-blueprint/SKILL.md` and follow `references/new-app.md` from this repository (the
plugin is not enabled in the new folder yet; its files are the same). It covers the interview, the folder,
enabling the plugin at project scope, the templates, Burrow's code by tag, the founding ADRs, the docs, the
step plan and the commit.

## 3. Afterwards

Nothing in Burrow changes. When the new app's setup showed something Burrow or the catalog should carry, say
so to the owner as a candidate (`.claude/rules/catalog.md` for the catalog, [extracting.md](extracting.md)
for code).
