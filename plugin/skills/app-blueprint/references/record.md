# Mode: record a decision

Changes the catalog (`references/decisions.md`), `references/ux.md`, `references/apps.md` or `templates/`.
These files are the owner's single source for every app, so **every change goes through the owner**.

## The consent rule

- Never change any file of this skill on your own judgment, not as a side effect of the new-app or align
  modes, not because a decision "clearly" belongs here, not to fix a reference or a typo.
- A change happens only after the owner has seen the **exact text** and answered yes to that text in this
  conversation. "Sounds good" to an idea is not a yes to a diff; show the diff and ask again.
- A general instruction ("keep the catalog up to date", "record whatever you find") is not consent for
  specific edits: it is a reason to propose them.
- One proposal can hold several changes, but the owner must be able to accept some and decline others.
- Declined proposals leave no trace in the files.

### Drift between apps

One exception, from the owner (2026-12-01): where the apps do the same thing differently and neither the
catalog nor an ADR records a preference, the owner has none. A session working on Burrow then picks the option
that serves the implementing apps best, writes it into the catalog with its log line ("drift between <apps>,
decided under the standing instruction"), and reports it afterwards with the reason and what each app changes.
Everything else still needs the owner's yes to the exact text: a new decision, a change to something the
owner decided, a Core entry's meaning, anything that removes a safeguard.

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
3. **Draft** the edit in the catalog's format, plus the line for `log.md`
   (`- <date>: <what changed>, from <App> ADR <NNNN>, approved by the owner.`), plus any template or
   `ux.md` edits it implies. Keep entries as short as the others.
4. **Show** each change as a before/after block (or the full new entry) in chat.
5. **Ask** with AskUserQuestion, one question per change (multi-select when there are several):
   Apply as shown / Apply with my edits (the owner says what) / Discard. If the owner edits, show the new
   text and ask again.
6. **Apply** only the approved changes, exactly as approved, with the log line. Report the files changed.
7. **Propagate?** If the change affects existing apps, offer to run the align mode for them. Never edit
   another app as part of recording.

## The ship-step hint

Each app's `ship-step` ends by asking the owner whether a new ADR of that step is a family decision. When
the owner says yes, the session runs this mode; when the owner says no or doesn't answer, nothing happens.
