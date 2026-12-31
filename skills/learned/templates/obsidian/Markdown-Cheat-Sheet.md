---
type: Reference
title: "Markdown cheat sheet"
description: The handful of Markdown and Obsidian syntax this course uses, on one page.
tags: [reference, markdown, obsidian]
created: {{DATE}}
updated: {{DATE}}
---

# Markdown cheat sheet

Every note in this vault is plain Markdown: text you can read anywhere, that
Obsidian renders nicely. These are the only pieces the course uses.

| You type | You get |
|---|---|
| `# Title` · `## Section` · `### Sub` | Headings, three sizes |
| `**bold**` · `*italic*` · `` `code` `` | **bold** · *italic* · `code` |
| `- item` / `1. item` | Bulleted / numbered list |
| `- [ ] task` | A tick box |
| `> quote` | Indented quote |
| `[text](https://…)` | A web link |
| `[[Note name]]` | A link to another note (Obsidian) |
| `[[Note name\|shown text]]` | Same, with different text |
| `![[file.m4a]]` | Embeds a file — audio plays inline |
| `> [!tip] Title` | A coloured callout box (also `note`, `warning`, `abstract`) |
| `---` on its own line | A divider |
| A table: `\| a \| b \|` then `\|---\|---\|` | A table |

## The bit at the top of each note

Between two `---` lines at the very top is **frontmatter** (YAML): labelled facts
about the note, such as `type`, `title`, `tags` and dates. Obsidian shows it as
*Properties*. The course uses it to keep track of lessons; edit with care.

## Two shortcuts worth learning

- **⌘ O** — jump to any note by typing part of its name.
- **⌘ E** — switch a note between editing and reading view.
