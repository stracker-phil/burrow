# Mode: record a decision

Changes the catalog (`references/decisions.md`), `references/ux.md`, `references/apps.md` or `templates/`.
These files are the owner's single source for every app.

## Who changes them

- A session working on Burrow (this plugin's repository) applies the change it recommends and reports it
  afterwards, from the owner (2026-12-02): the owner is no approval step and corrects what is off later.
  Where the apps differ and nothing records a preference, it picks the option that serves the implementing
  apps best.
- Every change gets its line in `log.md` and a line in the session's final report: what changed and why. A
  change that removes or weakens a safeguard (a hardening rule, a robustness rule, a check) leads the report.
- A session working in an app never edits these files, not as a side effect of the new-app or align modes:
  it names the change, and a Burrow session records it.

## Steps

1. **Collect.** From the owner's request or the app's ADR: the decision, why, what was rejected, where it is
   implemented. Read the source ADR and code; don't paraphrase from memory.
2. **Classify** the change:
   - a new entry (pick the section, Kind and a slug that won't need renaming);
   - a changed entry (the decision moved; say which apps now differ);
   - a new option under a Choice;
   - an option's app list (an app took or left an option);
   - a template change (a process file, script or config improved in one app);
   - a design-language change (`ux.md`).
   Check the catalog first: an existing entry may only need an option or a sentence.
3. **Write** the edit in the catalog's format, plus the line for `log.md`
   (`- <date>: <what changed>, from <App> ADR <NNNN>.`), plus any template or `ux.md` edits it implies. Keep
   entries as short as the others.
4. **Commit** it on its own and **report** it afterwards (Who changes them).
5. **Propagate?** If the change affects existing apps, offer to run the align mode for them. Never edit
   another app as part of recording.

## The ship-step hint

Each app's `ship-step` ends by asking the owner whether a new ADR of that step is a family decision. When
the owner says yes, the session runs this mode; when the owner says no or doesn't answer, nothing happens.
