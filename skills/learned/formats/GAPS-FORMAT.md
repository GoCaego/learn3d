# GAPS.md format

```md
---
type: Tracker
title: "Learning Gaps"
description: What has not landed yet. Gates progress between modules. Maintained every session.
tags: [gaps, tracker]
created: {YYYY-MM-DD}
updated: {YYYY-MM-DD}
---

# Learning Gaps

Legend: 🔴 open · 🟠 narrowed · 🔵 closer delivered, awaiting evidence · ✅ closed

## Open

| # | Gap | From | Blocks | Status |
|---|---|---|---|---|
| 1 | **Concept, stated as what they can't yet do.** Evidence: item `0002:q4` scored 0 twice | L02 | Module 2 | 🔴 open |

## Closed

| # | Gap | Closed by (evidence) | Date |
|---|---|---|---|

## Module gate

| Module | Gaps open | Clear to advance |
|---|---|---|
```

## Rules

- Keep the table shape: `L status` and `L home` count rows by their status emoji.
- Each gap names its **evidence** (event item ids, a recap, a question asked).
  Write item ids as `NNNN:item` (`0002:q4`): `L recap` matches them exactly in the
  Open and Closed tables to say whether a later answer is evidence toward closing,
  or whether a closed gap should reopen.
- Close only on evidence; delivering a closer is 🔵.
- Unticked prerequisites start here as 🔴 rows with `From: prerequisite`.
