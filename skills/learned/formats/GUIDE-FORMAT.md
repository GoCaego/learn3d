# Guide format — the research, saved as source

## `Guide - Table of Contents.md` (written once, at setup)

```md
---
type: Guide
title: "Guide — Table of Contents"
description: The research behind {Course Name}, saved as source. Canonical numbering for every lesson.
tags: [guide, toc, source]
created: {YYYY-MM-DD}
updated: {YYYY-MM-DD}
---

# Guide — Table of Contents

## Module 1 — {Title}
| § | Section | Lesson | Key sources |
|---|---|---|---|
| 1.1 | {section} | L01 | [Source](url) |

### Source notes — Module 1
- {Fact, number or claim} — [source](url), checked YYYY-MM-DD
- {What the sources disagree on, and which one wins}
```

The source notes are what make later lessons fast: nothing found at setup is
searched for again. Mark anything with a name, number or "currently" in it with
the date it was checked.

## `Guide - Module N.md` (written the session the course reaches module N)

`L module N --title "…"` creates it from the template (it never overwrites);
replace its `FILL`s.

```md
---
type: Guide
title: "Guide — Module N: {Title}"
description: Source text for module N, written from the saved research.
tags: [guide, module-N, source]
created: {YYYY-MM-DD}
updated: {YYYY-MM-DD}
---

# Module N — {Title}

## N.1 {Section}
{Clear explanatory prose, 300–800 words per section, every non-obvious claim cited inline.}
```

Rules: write from the TOC's source notes, re-checking anything time-sensitive;
cite inline; when a source turns out wrong or stale, record it in
`Lessons/Guide - Corrections.md` with the live evidence and the date.
