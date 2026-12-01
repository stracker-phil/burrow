# 0010. Shared CSS reads a token contract; the palette is the app's

## Status

Accepted (2026-12-01).

## Context

The apps' stylesheets grew in two lineages with different token names, and three class conventions. Only 17
token names were common to Hamster, Taskboard and TimeTracker, one of them (`--focus-ring`) with two meanings.
TimeTracker sizes controls in rem so its text size setting scales them. The owner decided (2026-12-01) that
every app renames its palette to one vocabulary and that classes are BEM.

## Decision

- Shared stylesheets hold no color. They read the tokens listed in `ui/src/styles/contract.ts`
  (`PALETTE_TOKENS`), which each app's palettes define for both schemes under exactly these names.
  `--focus-ring-color` replaces the ambiguous `--focus-ring`.
- Sizes are tokens with px defaults in `ui/src/styles/metrics.css`; motion tokens and keyframes are in
  `motion.css`. An app overrides a metric to keep its look or to scale with a text size.
- Class names are BEM (`block`, `block__part`, `block--variant`); state is an attribute, never a bare class.
- Nothing imports CSS from TypeScript. The app imports `@burrow/ui/styles.css` (or single files) after its
  palettes and before its own stylesheets.
- `tests/styles.test.ts` enforces the first and third points on the package and a complete playground palette.

- Rejected: an alias file per app mapping its own names to the contract: cheaper today, but two vocabularies
  stay in every app, and an alias silently freezes on a scope that redefines its source token.
- Rejected: flat class names with bare state classes (`.toast.error`, `.active`): they collide with app CSS.
- Rejected: `@layer` for the shared rules: unlayered app resets would then always win.

## Consequences

Adopting Burrow's styles is a rename in each app (largest in TimeTracker). An app test must check that its
palettes define every contract token, because Vitest does not load CSS. A look that tokens cannot express
(a filled destructive button) is the app's own rule on top, or a design decision for the catalog.
