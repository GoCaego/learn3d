# Learning record format

Learning records live in `learning-records/` as `0001-slug.md`, `0002-slug.md`…
`L record --title "…"` creates the next one from the template; replace its `FILL`s. They are the teaching equivalent of
architectural decision records: non-obvious lessons, key insights and stated
prior knowledge that steer future sessions and set the zone of proximal development.

## Template

```md
---
type: Learning Record
title: "{NNNN} — {Short title of what was learned or established}"
description: {one line}
tags: [learning-record]
created: {YYYY-MM-DD}
status: active
---

# {NNNN} — {Short title}

{1–3 sentences: what was learned or established, and why it matters for future sessions.}
```

Optional sections, only when they add value: **Evidence** (how it was
demonstrated — cite event ids / recap), **Implications** (what this unlocks or
rules out), **Supersedes** / `status: superseded by NNNN`.

## Write one when

1. The learner **demonstrated** genuine understanding of something non-trivial.
2. The learner **disclosed prior knowledge** ("I already know X") — record the depth.
3. A **misconception was corrected** — these predict future stumbling blocks.
4. The **mission shifted** — link [[MISSION]] and update it.
5. A **teaching instrument failed** (a widget bug, a flawed measurement) — what
   it invalidated and the rule it earned.

## Never

- Material merely covered. Coverage is not learning.
- Terms already in the glossary.
- Session logs. Records are decision-grade, not a journal.
