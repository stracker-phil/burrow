# 0011. The first round fills Burrow before any app adopts

## Status

Accepted (2026-12-01). Amends ADR 0008 for the first round only.

## Context

ADR 0008 has the reference app adopt each module in the same piece of work. Apps take Burrow by a pushed tag
(ADR 0002), and agents never push; the token and class decisions (ADR 0010) mean an app cannot adopt one
styled component without first renaming its palette. The owner chose (2026-12-01) to fill Burrow first.

## Decision

- Until the first release tag, modules move in with their tests and a playground section, and no app
  changes. Each module is still taken from the most complete app copy and merged with what the others do
  better, as ADR 0008 says.
- What a module leaves unproven without an app is written in [adoption-notes.md](../adoption-notes.md) → Per module.
- After the first tag, the three surveyed apps adopt in their own sessions, and ADR 0008 holds again:
  a later module moves in together with its adoption in one app.

- Rejected: adopting on branches against a local path: three long-lived branches per round, and the palette
  rename would still gate the first styled component.

## Consequences

Burrow's first release carries code no app has run. Its tests and the playground are the only proof until
then, so the first adoption per app must expect fixes in Burrow and a patch release.
