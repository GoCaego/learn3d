# Homes — where a course lives

Three homes, **one identical tree**. Obsidian mode only adds files; it never
changes the layout. The home answer in the interview is the permission to create
the folder.

| Home | `L new` flags | Path | Adds |
|---|---|---|---|
| Desktop folder | `--home folder` | `~/Desktop/<Course Name>/` | nothing |
| New Obsidian vault | `--home vault` | `~/Desktop/<Course Name>/` | `.obsidian/` (app, appearance, theme snippet), `Markdown-Cheat-Sheet.md`, `Plugins To Install.md`, `Course Map.canvas` |
| Inside an existing vault | `--home existing --vault "<vault>"` | `<vault>/<Course Name>/` | `Course Map.canvas`, the theme snippet at `tools/obsidian/learned-theme.css` |

`L new` refuses to write into a folder that already exists and is not empty
(a lone `.DS_Store` counts as empty). For *existing*, the vault must contain a
`.obsidian/` folder and the course path must sit inside it; otherwise `L new`
refuses, because Obsidian and the Canvas only see notes inside the vault.

## Detecting vaults — read-only

`L homes` reads `~/Library/Application Support/obsidian/obsidian.json` and prints
each vault's name, path, last-opened time and whether it is open. **Never write
that file**, and never touch a vault's `.obsidian/` folder in *existing* mode:
those are the learner's settings. In existing mode, tell them how to enable the
snippet themselves after the brand step; `L new` prints the exact words in its
`obsidian` field (copy `tools/obsidian/learned-theme.css` into
`<vault>/.obsidian/snippets/`, then Settings → Appearance → CSS snippets → turn
on learned-theme).

## A brand-new vault needs one click

Obsidian only knows a vault after the learner opens it. Say this once, plainly:

> Open Obsidian → **Open folder as vault** → choose `~/Desktop/<Course Name>`.
> The theme snippet is already switched on.

## The tree

```
<Course Name>/
├── README.md                     orientation; points at START HERE
├── START HERE.md                 rebuilt from state by `L home` — never hand-edit
├── MISSION.md  NOTES.md  GAPS.md  RESOURCES.md
├── Guide - Table of Contents.md  research saved as source; canonical numbering
├── Guide - Module N.md           written one module at a time, as the course reaches it
├── Lessons/
│   ├── Lessons - Index.md        table between markers is rebuilt by `L home`
│   ├── Lesson NN - Title.md      the note for each lesson (+ Recap when finished)
│   ├── Reference 01 - Glossary.md
│   ├── Guide - Corrections.md    where sources went stale or were wrong
│   └── attachments/
│       ├── NNNN-slug.html        rendered lessons
│       ├── index.html            course landing page (rebuilt by `L home`; the server opens it)
│       ├── brand.html            the brand preview
│       ├── ref-01-glossary.html  rendered by `L home` from the glossary note
│       ├── assets/               learned.css, learned.js, theme.css, logo.svg
│       └── media/                audio (.m4a + .chapters.js), cover.png, images
├── COVERAGE.md                   official outline → lessons → status (any purpose but curiosity)
├── Concepts/                     one note per idea, made and kept linked by `L home`
├── materials/                    the learner's own files (README explains); read at research time
├── learning-records/             0001-slug.md …
├── tools/
│   ├── lesson-audio/             audio.py (copy), README.md, segments/*.json, cache/
│   ├── publish/                  one-file copies from `L publish`
│   └── Start Server.command      double-click to save progress without Claude
├── _archive/
└── .learned/                     machine state: course.json, events.jsonl (+ events.lock),
                                  reviews.json, server.json while the server runs, verify/,
                                  index.json (every note with its type, status, concepts: an agent reads this, not the vault)
```

## Links that work in both modes

- Notes link with Obsidian wiki-links (`[[GAPS]]`, `[[Lesson 02 - Thrust]]`).
  They read fine as plain text in folder mode.
- The rendered lesson is linked twice in its note: the served URL
  (`http://127.0.0.1:<port>/Lessons/attachments/NNNN-slug.html`, saves progress
  directly) and the relative file (`attachments/NNNN-slug.html`, works offline).
- Audio embeds as `![[NNNN-slug.m4a]]` (Obsidian plays it; folder mode shows the
  filename, and the HTML lesson has the real player).

## Progress saving

`L serve` binds `127.0.0.1:<port>` (per-course, stored in `course.json`) and
records itself in `.learned/server.json` (pid and port), which `serve --status`,
`serve --stop` and `L status` read; `--stop` only stops a process that really is
`learned.py serve`. Pages served by it post to `/__learned/event` same-origin.
Pages opened as `file://` read `<meta name="learned-port">` and post
cross-origin with a `text/plain` body, which needs no preflight. The server
answers only `127.0.0.1` and `localhost` on its own port, accepts cross-origin
posts only from those and from `file://` pages (Origin `null`, an accepted
risk: file pages need it), and never serves anything inside `.learned/` or
outside the course folder. After a post that finishes a lesson it rebuilds
START HERE, the index and `index.html` in the background.

If nothing answers, events queue in the browser and flush on the next open; the
finish screen also offers **Copy results for Claude**, which `L ingest` reads
back. Progress is never lost silently: the save pill in the top bar shows one of
four states — **Not connected** (no server; answers stay in this browser),
**Saving on** (connected), **Saved** (everything so far is in the course folder)
and **Not saved yet** (the server stopped answering; answers are queued). If the
server refused any answer, the pill's tooltip and the finish screen say how many
("… refused by the course server and not saved: tell Claude"). The cause is in
the page (an item or `data-from` the server cannot accept): the browser console
names each refusal, and `L verify NN --play` reports it as fewer events saved
than the page emitted.

## Graph colours

A new vault (`--home vault`) gets `.obsidian/graph.json` from `templates/obsidian/graph.json`: colour groups for
lessons, concepts, trackers (GAPS, COVERAGE), the hubs and learning records, with `_archive`, `tools` and
`materials` filtered out, so Graph view shows the course map. Inside an existing vault, never touch its
`.obsidian/`: the same file is copied to `tools/obsidian/graph-colours.json`; ask the learner before merging
its `colorGroups` into the vault's own `graph.json`.
