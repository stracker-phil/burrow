# 0008. Code moves in from a working app, which adopts it at once

## Status

Accepted (2026-12-01).

Amended (2026-12-01): until the first release tag, modules move in without an adopting app (ADR 0011).

## Context

Every module Burrow will hold already exists in at least one app, tested and used. A component designed
inside a library first tends to grow options nobody uses and to miss what the real pages need. A module
extracted but adopted by no app is untested in practice and drifts from the copies it was meant to replace.

## Decision

- A module enters Burrow from the most complete app copy, with its tests rewritten against the public API,
  and with the behaviors the other copies do better added and tested ([docs/extracting.md](../extracting.md)).
- Where the copies disagree on behavior, the owner decides first and the decision goes into the catalog;
  [docs/roadmap.md](../roadmap.md) lists the open ones.
- The reference app replaces its copy with the Burrow module in the same piece of work, through a local path,
  and moves to the release tag afterwards. The other apps adopt it from the changelog in their own sessions.
- A UI module gets a section in `playground/` so it can be built and checked outside an app.

- Rejected: designing components in Burrow ahead of need: speculative surface and no real page to prove it.
- Rejected: moving all copies at once in one big step: seven apps changing together hide each other's
  regressions.

## Consequences

Burrow grows one proven module at a time; the roadmap order is the work order. Each extraction costs a
commit in Burrow and one in the reference app.
