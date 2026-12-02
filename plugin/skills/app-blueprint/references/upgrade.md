# Mode: upgrade an app to a newer Burrow tag

Moves the app to a newer Burrow release, in the app's own process. Writes to the app only; never to Burrow
or the catalog.

1. Read the tag the app pins (`@burrow/ui` in `package.json`, `burrow-core` / `burrow-tauri` in
   `src-tauri/Cargo.toml`) and the target: the newest tag in `../burrow` unless the owner named one. Stop
   when they match.
2. Read `../burrow/CHANGELOG.md` from the release after the pinned tag up to the target: each entry, its
   **Behavior changes** and its **Migration** steps.
3. Write the plan into `docs/plan/` (`.claude/rules/plan.md`): the first step moves the app onto the local
   checkout (`../burrow/docs/adopting.md` → Working on Burrow and an app at once); one step per Migration
   item or group, naming the files and tests it changes; one step that checks each Behavior change in the
   running debug app; the last step pins the target tag once the owner has pushed it, removes the path
   dependencies and runs tests and lint. Show the owner the plan before changing code.
4. Work through the steps in the app's own process (`ship-step`, tests through the agents, one commit per
   step, never push).
5. A Migration step that does not fit, or a behavior that breaks a page, stops the step: write it into
   `docs/plan/review.md` as a change request for Burrow (what, where in the app, what Burrow would need)
   and tell the owner. Never change Burrow from the app.
