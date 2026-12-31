---
type: Reference
title: "Plugins to install"
description: Optional Obsidian plugins that make this course vault nicer. Nothing in the course needs them.
tags: [reference, obsidian, plugins]
created: {{DATE}}
updated: {{DATE}}
---

# Plugins to install

**None are required.** The course works in a fresh vault: lessons open in your
browser, audio plays inside notes, and the course map is a built-in Canvas.

Install from **Settings → Community plugins → Browse**, only if you want them:

| Plugin | Why you might want it |
|---|---|
| **Dataview** | Live tables over your notes, e.g. every lesson with `status: complete`. Example below |
| **Auto Heading** | Numbers headings automatically, if you like numbered sections |

### A live lesson table with Dataview

````
```dataview
TABLE lesson, status, audio-duration AS "Audio" FROM "Lessons" WHERE type = "Lesson" SORT lesson ASC
```
````

## Core features this course already uses

- **Canvas** — `Course Map.canvas` shows every lesson and where you are.
- **Properties** — the frontmatter at the top of each note.
- **CSS snippets** — `learned-theme` carries the course look into Obsidian
  (Settings → Appearance → CSS snippets).
