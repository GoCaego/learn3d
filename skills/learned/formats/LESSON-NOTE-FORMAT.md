# Lesson note format — `Lessons/Lesson NN - Title.md`

Every rendered lesson is paired with this note. Sections and their order are
fixed; `L check` looks for each heading. `L lesson NN` writes it from the
template; the filename keeps only characters a file and a wiki-link can hold
(`/`, `\` and `|` become `-`, `:` becomes ` - `, and `"<>*?#^[]` are dropped),
while the real title stays in the frontmatter and the syllabus.

```md
---
type: Lesson
title: "Lesson NN — Title"
description: One line: what the lesson teaches and the one idea.
tags: [lesson, module-N, …topic tags]
created: {YYYY-MM-DD}
updated: {YYYY-MM-DD}
lesson: "NNNN"
module: N
rendered: attachments/NNNN-slug.html
audio: attachments/media/NNNN-slug.m4a     # or "n/a — reason" (quick mode: "n/a — quick mode")
audio-duration: "m:ss"
audio-voice: kokoro/af_heart
videos: 3
mode: full                                   # or quick (`L lesson NN --quick`)
status: built                                # built → complete (after the learner finishes)
concepts: ["[[Agent loop]]", "[[Stop reason]]"]   # one wiki-link per idea the lesson teaches; L home creates Concepts/<name>.md
score: ""                                    # first-attempt score, written when the learner finishes
gaps: ["[[GAPS]]"]                           # optional: links to the gaps this lesson opens or closes
time: "14 min"                               # written at Finish: active minutes on the page
weak: ["[[Stop reason]]"]                    # written at Finish: concepts under 50% (dossier.md#recap)
finished: 2026-10-31                         # written at Finish
---

# Lesson NN — Title

> [!abstract] Rendered lesson
> **[Open the lesson](http://127.0.0.1:PORT/Lessons/attachments/NNNN-slug.html)** (saves progress)
> · [offline copy](attachments/NNNN-slug.html) — pretest, N screens, quiz, one self-explanation.

Part of [[Lessons - Index]]. Previous: [[Lesson …]]. Next: …

## Listen
![[NNNN-slug.m4a]]
**m:ss, N chapters.** What the audio covers and what it leaves to the screen.

## Watch
| Video | Channel | Length |
|---|---|---|
| [Title](url) — **start here** | Channel | 7:58 |

## The one idea
{One or two sentences. The single thing to keep.}

## Hands-on
{What they do for real, or "n/a — conceptual lesson".}

## Primary source
{The single best source for this lesson, and why it beats the others.}

## See also
[[Lessons - Index]] · [[Reference 01 - Glossary]] · [[GAPS]] · [[RESOURCES]]

## Recap
_Filled after the lesson is taken — `L recap NN --write`._
```

`L home` reads `mode` and `audio` into the index row (`· quick`, `n/a — …`), so
set them here, never in the generated table. In quick mode `## Listen` holds
`n/a — quick mode` instead of the embed. The Recap is written by `L check --fix`
(or `L recap NN --write`) once the lesson is finished, ending in a
`_Teacher's note:_ FILL` line that you replace (dossier.md#recap).


## Concepts, the index and the graph (vault organisation)

`concepts:` names the ideas a lesson teaches, as quoted wiki-links. `L home` (and `check --fix`) creates
`Concepts/<name>.md` for each one from `templates/Concept.md` and keeps its `taught-in:` list current; the
definition under it is the teacher's to write once the term lands. The same run writes `.learned/index.json`:
every lesson (path, title, status, score, concepts), concept (taught in, mastery, status), tracker (open gaps)
and the learner's `materials/`, so an agent finds any note by reading one file. Links in properties show in
Obsidian's graph, so lessons, concepts and gaps form the course map. Keep concept names short and stable: a
rename makes a new note (move the old one to `_archive/`).
