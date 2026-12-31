# RESOURCES.md format

The curated set of trusted sources. Lessons draw knowledge from here, not from
parametric guesses. **Nothing goes in that was not opened and checked**, and each
entry carries the date it was checked so a dead or drifted link is obvious later.

## Template

```md
---
type: Tracker
title: "Resources"
description: Verified sources, videos and communities for {Course Name}. Every entry checked live before it was added.
tags: [resources, tracker, sources]
created: {YYYY-MM-DD}
updated: {YYYY-MM-DD}
---

# Resources

## Knowledge
| Source | Kind | Checked | Use for |
|---|---|---|---|
| [Title — Author/Org](url) | Textbook / paper / official doc / course | YYYY-MM-DD | One line: what it covers, when to reach for it |

## Videos
| Video | Channel | Length | Checked | Used in | Adds |
|---|---|---|---|---|---|
| [Exact title](https://www.youtube.com/watch?v=ID) | Channel (from oEmbed `author_name`) | 7:58 | YYYY-MM-DD | L01 | What it adds beyond the lesson |

## Outside tools
| Tool | By | Checked | Used in |
|---|---|---|---|

## Wisdom — communities
| Community | For | Status |
|---|---|---|
| r/… / forum / local group | What to ask there | not raised yet / joined / declined |

## Gaps in the sources
- {Areas the mission needs where no good source exists yet}
```

## Rules

- **High-trust only**: primary sources, recognised experts, peer-reviewed work,
  well-moderated communities. Marketing dressed as education stays out.
- **Annotate every entry**: a bare link is useless in three months.
- **Videos: confirm the channel, not just that the link resolves.** oEmbed's
  `author_name` must match. Record near-misses and non-existent IDs in a note.
- **Prune ruthlessly.** Wrong, shallow or off-mission sources are removed.
- **Record community preferences** (e.g. "declined communities 2026-10-18") so
  later sessions don't keep proposing them.
