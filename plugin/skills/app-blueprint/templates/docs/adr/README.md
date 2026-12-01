# Architecture decision records

Why __App__ is built the way it is. One record per decision, in Nygard format, at most one page.

- One record per decision, always the current one. When a decision changes or gains an exception, update its
  record: the old choice moves to Rejected with the reason it was left, and Status gains a dated line saying
  what changed. The number stays; the title follows the decision. A new record is only for a new topic.
- Status is dated. The Decision names the alternatives it rejected.
- Records taken from the family catalog (the `burrow` plugin's `app-blueprint` skill) say so under Status, with the slug;
  they state the decision as it holds for __App__.

| ADR | Decision | Status |
|---|---|---|
__FILL: one row per record: | [NNNN](NNNN-slug.md) | Title | Accepted (YYYY-MM-DD) |__
