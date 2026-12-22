---
name: ship-step
description: Finish a step in Burrow - clean up and review the code, check the public API and the changelog, run tests and lint through the ci agent, look at UI changes in the playground, then commit. Use at the end of every change.
---

1. Run the `clean-up-code` skill on the uncommitted changes.
2. Spawn one `review-code-cleanliness` agent per changed source file (`review CHANGES in <file>`), in
   parallel. Apply the findings that hold; weigh the `Consider` questions and mention open ones in the report.
3. Read the diff against `.claude/rules/public-api.md`: does shared code import anything of an app? Did an
   export, a prop's meaning or a `pub` item change? A breaking change needs its migration steps under
   **Unreleased → Migration** in `CHANGELOG.md`; every change gets a line under **Unreleased**.
4. Run `cargo fmt --all`, then spawn one `ci` agent for "All unit tests", then "Lint" (one after the other).
   If the change touches a module with `#[ignore]` integration tests, also run "Integration". Fix failures
   (test fixes go back to the `write-*-unit-test` agent) and run `ci` again until green.
5. For a UI change: add or update the component's section in `playground/main.tsx` (and a new stylesheet's
   `@import` in `ui/src/styles/index.css`), run
   `bun run check:playground` (every control clicked twice in both schemes; it lists what moved) and look at
   the changed component's screenshots (`.claude/rules/stable-controls.md`). Say in the report what was looked at
   and what only tests cover.
6. Update the affected `docs/` page: a new or changed export gets its row in `docs/ui.md` or
   `docs/crates.md`; a new module goes into `docs/architecture.md` → Repository map and the crate or package
   README; its roadmap row goes and what an app checks on adoption goes into `docs/adoption-notes.md`. Add an ADR for a new decision about Burrow itself (and its
   line in `docs/adr/README.md`). Check that no real data
   slipped in (`.claude/rules/demo-data.md`).
7. A change under `plugin/skills/app-blueprint/` needs no approval: make it, add its line to
   `references/log.md`, commit it on its own and list it in the report (`.claude/rules/catalog.md`).
8. Stage the step's files by path (check `git status` for stray files), then commit following
   `.claude/rules/commits.md`. Never push.
9. When the change is something an app should adopt now, say so and offer a release; release only when the
   owner asks, following `docs/releasing.md` → Cutting a release (cleanup since the last tag first).
10. Report: what changed, the `ci` summary, what was checked in the playground and what by tests only, any
    step skipped and why, open review questions, the changelog and migration lines.
