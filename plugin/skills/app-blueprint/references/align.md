# Mode: align an existing app

Compares an app with the catalog and writes a modernization plan for a later session to carry out. This mode
reads the app and the catalog and writes **only the plan** (`docs/plan/`): no code, ADR or process-file changes, and
never the catalog. Its audit is also step 1 of every Burrow adoption and upgrade (`upgrade.md`, Burrow
`docs/adopting.md`); there its gaps become steps of that plan.

## 1. Audit

For the target app (default: the current repository):

1. Read `CLAUDE.md`, `docs/README.md`, `docs/architecture.md`, `docs/adapting.md`, `docs/adr/README.md`, the
   `.claude/` folder, `package.json`, `src-tauri/Cargo.toml`, both Tauri configs and `scripts/`.
2. For every catalog entry decide one status, with evidence (a file, symbol or ADR). Find the app's record
   by the slug (`grep -rl '<slug>' docs/adr`), then by topic in `docs/adr/README.md`:
   - **adopted**: an ADR or the code holds it as written;
   - **deviates (recorded)**: an ADR declines or varies it with a reason. Leave it alone unless the catalog
     has changed since that ADR;
   - **missing**: no record and the code doesn't do it;
   - **partial or drifted**: started, or done differently without a record;
   - **documented**: the app's docs hold it without an ADR; counts as adopted (no new ADR needed unless it
     deviates);
   - **n/a**: the decision doesn't apply (no secrets, no menus yet).
   A Choice without a record is an owner decision for the plan's last phase, even when the code already
   follows one option.
   **Catalog changes since the last alignment:** each `log.md` entry after the date in the app's
   `docs/adapting.md` → Family catalog (every entry when it has none) is one check: does the app do what
   the entry changed? A gap becomes a plan item even when the entry's slug already reads as adopted.
   Check code, not only ADRs: a CSP string, a `::-webkit-scrollbar` rule, a literal duration, a sign script
   without `--options runtime`, files over ~400 lines of production code, real names or home paths in the
   repo (`demo-data.md`). Easy to miss: the version-equality test in `lib.rs`, the config-contract tests,
   Help → Open Log Folder and Show Data Folder, `scrollbar-gutter`, native `<select>`s or menus,
   `.gitignore` holding `docs/plan/`, `.claude/rules/plan.md`, the `ship-step` catalog question, the `clippy.toml` network fence (only
   with the Listed hosts option).
3. Audit the code against `references/hardening.md`, rule by rule, using each rule's Check column; read the
   app's `review-<app>.md` first (its Open table is already known and goes into the plan as it stands, its
   Fixed table is spot-checked). Report a violation with file, symbol and the concrete failure. The quick
   ones: `bun <skill folder>/scripts/unused-commands.ts <app folder>` (Tauri commands no page code names: each
   goes or gets its caller), sync commands that do I/O, a lock held across a menu or tray call, a fixed temp name, the mode of
   the database files, what a second process loads, deferred write transactions, what a link can do,
   `Command` arguments without `--`, log lines with interpolated text, the key handler (overlay, `repeat`,
   `isComposing`), `invalidateQueries` with `cancelRefetch: false`, views without `key={id}`, intervals in
   hidden windows.
4. Run `bun <skill folder>/scripts/drift.ts <app folder>` (with `--diff` for the lines): it fills in the
   app's names from its Tauri config and lists every template file as missing, same or differs, taking
   `__FILL: …__`, `__DESCRIPTION__` and `__AUTHOR__` as the app's own text. Then judge what differs.
   Diff the process files (`CLAUDE.md`, `AGENTS.md`, `.gitignore`, `.claude/rules/*`, `.claude/agents/*`,
   `.claude/skills/*`, `scripts/**`, `package.json` scripts, `.cargo/config.toml`, both Tauri configs,
   `docs/README.md`, `docs/adr/README.md`) against `templates/`, after replacing the app's names with the placeholders of
   `new-app.md` → Copy the templates (`__FILL: …__` markers stand for app-specific text; the sibling
   paragraph in `CLAUDE.md` and `docs/README.md` leaves out the app's own entry). In prose with `__FILL: …__` markers compare only the rule and step lists.
   Report differences in substance, not wording. Where the template is ahead of the app it came from, that is
   a gap for that app too.
   A template file the app lacks (a new rule, agent or skill) is a difference too.
   An app whose `CLAUDE.md` says ADRs are never edited takes the template's rule. An adoption or upgrade
   plan folds every supersede chain at once, in its phase for process files and the ADR rule; outside one, a
   chain folds when its decision next changes. Folding makes one record of a chain: the newest number
   stays and keeps the current decision, each earlier choice moves to Rejected with a dated Status line, the
   older records are deleted, and references to their numbers in code and docs point to the kept one.
5. Compare the app's `docs/ux.md` with `references/ux.md` by section: Stable controls, Motion, Scrollbars,
   Menus, Tooltips, Overlays, Settings, Keys, Palette checks (an app's "Scheme audit" is its Palette checks).
   A missing or contradicting rule is a gap; different wording or an app-specific addition is not. A Settings
   page named "Data" counts as Privacy & Data.
6. Note where the app is **ahead** of the catalog: a better pattern, a newer decision. These are catalog
   candidates; they go into the plan's last section and to the owner, never into the catalog directly.
7. List the app's own copies of modules Burrow ships (Burrow `docs/ui.md`, `docs/crates.md`). Each is a plan
   item "adopt from Burrow" (`docs/adopting.md` says what the app changes), after the hardening phases.

Fan out with Explore agents when the app is large (one per area: process, backend, frontend, docs), and keep
their reports compact.

## 2. The plan

Write it in this format, the one the family's earlier modernizations used:

```markdown
# Modernize <App> to the family decisions

<Two paragraphs: the reference apps and catalog; what is already done and not repeated; never write to the
sibling repos.>

Work in <App>'s own process: one phase per commit (or several), tests and lint green through the `ci` agent
before each commit (never both at once), docs updated in the same commit, never push. A changed decision updates
its ADR (the old choice moves to Rejected, Status gains a dated line); a decision without a record gets a new
one with <App>'s next number (<NNNN> onwards), saying "Inherited from
the family catalog (app-blueprint: <slug>)" under Status and naming the rejected alternatives.
Use demo values only.

Do the phases in order; stop and ask the owner where a phase says so.

## Phase 1: <the most important gap; data safety and security first>
<What is wrong now, with file and symbol.>
Read in <reference app>: <files>.
1. **<Change>.** <What to do, precisely, with paths and symbols.>
…
## Phase N: Process: rules, skills, agents, docs
## Phase N+1: Decisions to ask the owner about first
<Choice decisions where the app differs or has no record: options, recommendation, what it would cost.>
## Keep: <App> is ahead here
<What not to regress; then "Catalog candidates" for the owner to decide on.>
```

Inside a Burrow adoption or upgrade the plan takes that plan's phases instead (`upgrade.md` step 4):
hardening, process files and the ADR rule, modules, look (variations recorded), docs, then a last step that checks the
changes in the running debug app. Every plan's docs step moves the date in `docs/adapting.md` →
Family catalog to the audit's date.

A Core decision the app breaks without a record, where fixing it changes behavior the owner sees, gets its
own phase with "stop and ask the owner first", placed before the process phase.

The process phase lists every process file that differs from its template, each with one outcome:
**upgrade** (take the template's version, keeping the app's names and its `__FILL: …__` text) or
**confirm** (the owner keeps the app's version; an ADR names the file and the reason, so the next alignment
leaves it alone). The plan recommends one for each file; a confirm is the owner's decision and goes into
`docs/plan/review.md`.

Order the phases by risk: real data in debug builds or in the repo, then hardening violations that can
hang the app, lose data or run code without a click, then signing and webview security, then
release and scripts, then look and interaction, then process files, then owner decisions. Each phase names the
reference files to read and ends in something that can be committed on its own.

## 3. Where it goes

Save it without asking unless the owner named a place: when `docs/plan/` is gitignored, its phases become
steps of the app's plan (`.claude/rules/plan.md`, joining an open step list) and its "Keep" notes, catalog
candidates and owner decisions go into `docs/plan/review.md`; else save it to the session's scratchpad (say
that scratchpad files are cleared later) and add "gitignore `docs/plan/`" to the plan's process phase.
Report where it went,
the top three gaps and the owner decisions in a few lines.
