# Mode: upgrade an app to a newer Burrow tag

Moves the app to a newer Burrow release, in the app's own process. Writes to the app only; never to Burrow
or the catalog. A first adoption follows the same plan shape (Burrow `docs/adopting.md`).

1. Read the tag the app pins (`@burrow/ui` in `package.json`, `burrow-core` / `burrow-tauri` in
   `src-tauri/Cargo.toml`) and the target: the newest pushed tag in `../burrow` unless the owner named one.
   Stop when they match.
2. Run the align audit first (`align.md` → Audit): its gaps become steps of this plan. It includes the
   catalog changes since this app's last alignment: each `log.md` entry after the date in the app's
   `docs/adapting.md` → Family catalog is one check (no date: every entry).
3. Read `../burrow/CHANGELOG.md` from the release after the pinned tag up to the target: each entry, its
   **Behavior changes** and its **Migration** steps.
4. Write the plan into `docs/plan/` (`.claude/rules/plan.md`), in phases:
   - step 1 pins the target tag in `package.json` and `src-tauri/Cargo.toml` (`bun install`, `cargo update -p
     burrow-core -p burrow-tauri`, no path dependency left) and applies the Migration steps the build needs;
   - hardening: the audit's hardening gaps;
   - process files and the ADR rule: each differing process file upgraded or confirmed, supersede chains
     folded (`align.md` → Audit);
   - modules: the remaining Migration items and every app copy of a Burrow export, one step per module or
     group, naming the files and tests it changes; find the copies by walking `../burrow/docs/ui.md` →
     Before you build it against the app's own components, hooks, helpers and test files;
   - look: the audit's `ux.md` gaps; each variation the app keeps is recorded (an ADR or its `docs/ux.md`);
   - docs: the app's pages that name what changed, and the alignment date in `docs/adapting.md` moved to the
     audit's date;
   - last: one step that checks each Behavior change in the running debug app.
   Show the owner the plan before changing code.
5. Work through the steps in the app's own process (`ship-step`, tests through the agents, one commit per
   step, never push). The app stays on the target tag throughout: a Burrow release that lands meanwhile is
   taken by the next upgrade, after this plan is done.
6. A Migration step that does not fit, or a behavior that breaks a page, stops the step: write it into
   `docs/plan/review.md` as a change request for Burrow (what, where in the app, what Burrow would need)
   and tell the owner. Never change Burrow from the app.
