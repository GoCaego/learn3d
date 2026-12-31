# Glossary format — `Lessons/Reference 01 - Glossary.md`

The canonical language of the course. Every lesson, question and record uses its
terms. `L home` renders it to `attachments/ref-01-glossary.html` with a live
filter, so **keep exactly this shape** — the renderer parses it.

## Template

```md
---
type: Reference
title: "Reference 01 — Glossary"
description: Every term the course has landed so far, defined without assuming neighbouring knowledge.
tags: [reference, glossary]
created: {YYYY-MM-DD}
updated: {YYYY-MM-DD}
rendered: attachments/ref-01-glossary.html
---

# Reference 01 — Glossary

{One or two sentences: what this glossary covers.}

## {Group name}

**Thrust** (L01):
The push a rocket engine produces by throwing mass out of the back.
_Avoid_: power, force of the engine

**Exhaust velocity** (L02):
How fast the gas leaves the nozzle, relative to the rocket.
```

## Rules

- **Add a term only when the learner can use it**, not when it was first
  mentioned: normally at the recap, once the check shows it landed. While the
  lesson is being built, its new terms get `<dfn title="…">` popovers on the page
  instead.
- **Be opinionated**: one word per concept; the rest go under `_Avoid_`.
- **Tight definitions**: one or two sentences saying what the term IS.
- **Use glossary terms inside definitions** once they exist.
- Tag each term with the lesson that landed it: `(L03)`.
- Group under `##` headings when clusters emerge.
- Revise in place as understanding deepens; never leave a stale definition.
