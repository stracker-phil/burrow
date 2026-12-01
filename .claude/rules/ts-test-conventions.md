---
description: TypeScript test files are written by the write-ts-unit-test agent
paths:
  - "ui/**/*.test.ts"
  - "ui/**/*.test.tsx"
  - "ui/src/test-setup.ts"
  - "tests/**"
---

Don't edit these files inline, not even helpers or fixtures. Spawn the `write-ts-unit-test` agent with the
code under test and the behaviors to cover; it knows the suite's conventions. It never runs what it writes:
verify its output with the `ci` agent.
