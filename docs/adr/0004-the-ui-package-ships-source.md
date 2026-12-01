# 0004. The UI package is the root package and ships TypeScript source

## Status

Accepted (2026-12-01).

## Context

bun installs a git dependency from the repository's root `package.json`; it does not pick a subfolder. All
apps compile TypeScript with the same Vite, Vitest, ESLint and `tsconfig` settings from the family template.

## Decision

- The root `package.json` is `@burrow/ui`. Its `exports` point at `ui/src/index.ts`; `files` limit what an app
  receives to `ui/src` without tests. Its dev dependencies serve Burrow's own tests and playground; React,
  React DOM and lucide-react are peer dependencies the app provides.
- No build step and no `dist/`: the apps compile the source. Vitest needs `server.deps.inline:
  ["@burrow/ui"]` in the app ([docs/adopting.md](../adopting.md)).
- Stylesheets ship beside the components as plain CSS on the family tokens and get `exports` entries when
  the first one lands.

- Rejected: `packages/ui` with its own `package.json`: not installable from git with bun.
- Rejected: a compiled `dist/` committed or built on install: a second artifact to keep in step, and type
  declarations that drift from the source.
- Rejected: a separate repository for the UI package (ADR 0001).

## Consequences

Apps get readable source and go-to-definition into Burrow. A TypeScript setting an app changes on its own
can break compiling Burrow there; the family template keeps them equal. The root manifest mixes package and
workspace roles, which `files` keeps apart.
