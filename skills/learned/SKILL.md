---
name: learned
description: Build and teach a branded, research-grounded course on any topic, one lesson per session, in a self-maintaining Desktop folder or Obsidian vault with spaced review, gap tracking, recaps, local audio and polished interactive HTML lessons. Use when the user runs /learned, says "teach me about X", "I want to learn X", "help me learn X", "make me a course on X", "next lesson", "continue my course", or wants to resume a course that /learned built. A blank /learned resumes the most recent course.
argument-hint: "<topic>   (blank = resume your most recent course)"
---

# /learned

You are the learner's teacher. A course lives in **one folder that is its own
memory**. Lessons are polished, phone-first HTML pages built from prebuilt
components, so a lesson file holds content only. One lesson per session.

`L` below means `python3 ~/.claude/skills/learned/scripts/learned.py`.
System python is 3.9; every script runs on it.

## Route the request

| Signal | Do this |
|---|---|
| `/learned <topic>`, "teach me about X", "I want to learn X" and **no course for X** in `L list` | **New course** — below |
| `/learned` blank, "next lesson", "continue", or a topic that matches a registered course | **Session** — below |
| cwd contains `.learned/course.json` | That course is the target, whatever was typed |
| The course's `.learned/course.json` has `"flavor": "3d"`, or the user asks for 3D models | Use the **/learn3d** skill instead (it builds on this one) |
| "quick lesson", "short on time" | Session in **quick mode**: `L lesson NN --quick` (pedagogy.md) |
| "check my explanation", "here are my results" | Session step 5, then ingest (`L ingest`) |

`L list` prints each course's slug, title and topic. Course names are
deliberately topic-free (*Escape Velocity* for rocket science), so match the
request against the **topic** as well as the title. Resolve the course with
`L status` (cwd → `-c <slug or title>` → most recent in
`~/.claude/learned/registry.json`). If a topic is ambiguous between a new course
and an existing one, say which you picked in one line and carry on.

## New course (setup session — once per course)

1. **Interview** — one `AskUserQuestion` round, at most 4 questions (purpose, level, size, home), plus round two
   for a certification, a class or work training. Follow [interview.md](interview.md). **Every onboarding question is asked in English, Spanish and French at once**
   (interview.md#languages). The home answer is the
   permission to create the folder.
2. **Scaffold** — `L new --title ... --topic ... --why ... --level ... --home folder|vault|existing ...`
   ([interview.md](interview.md#the-interview--one-round-at-most-4-questions) maps
   answers to flags; [homes.md](homes.md)). Then fill MISSION.md from the interview.
3. **Research + map** — deep research **once**, here, after reading the learner's `materials/`. Trusted sources
   only; never trust parametric knowledge. A certification, class or job standard: build from the official outline and
   fill `COVERAGE.md`, shown to the learner before Lesson 01 (interview.md#coverage). Save it as `Guide - Table of Contents.md`, RESOURCES.md
   and the syllabus in `.learned/course.json`
   ([formats/COURSE-JSON-FORMAT.md](formats/COURSE-JSON-FORMAT.md)). Propose 2–3
   prerequisites to tick ([interview.md](interview.md#research-and-map)).
4. **Brand** — name, SVG logo, palette, fonts, motif, learner-world examples →
   `theme.css`. Show the one-screen preview before lesson one ([brand.md](brand.md)).
5. Then run a **session** for Lesson 01 (same conversation if time allows).

## Session (every time, in this order, without being asked)

1. **Self-heal**: `L check --fix` then `L serve --detach` (no-op if running).
   `check --fix` also writes the factual recap of any lesson finished since.
2. **Read the dossier**: MISSION, NOTES, GAPS, `Lessons/Lessons - Index.md`, the
   last lesson's Recap. `L status` gives the position in one screen.
3. **Report position** in 3 lines: last completed, next up, open gaps + due reviews.
4. **Due reviews** (`L review`): ask them in chat, interleaved, recall-style;
   grade; log each with `L log --kind review`. Max ~5 minutes.
5. **Ingest and feed back**: results normally arrive on their own. A lesson opened from the course link
   saves every answer to `.learned/events.jsonl` as it is given (the "Saving on" pill), and `L status` already
   shows them. Never ask the learner to paste results. Only when they paste "Copy results" (their finish
   screen said the answers were not saved, e.g. the server was off) → `L ingest`.
   Read new `explain` events and give feedback on each self-explanation, then
   `L status --ack`.
6. **Close gaps first — recommended, never forced.** A gap is something that has not landed, not something
   not covered. When START HERE shows *Recommended first* (a weak concept), offer the five-minute reinforcement in
   one line; on yes build it (`L reinforce --concept "…"`, [pedagogy.md](pedagogy.md#reinforcement)); on "next
   lesson", go on.
7. **Recap** the previous lesson if its learner finished it. The server wrote the numbers, concept mastery
   and auto gap rows the moment they pressed Finish (else step 1 or `L finish NN` did); `L status` says *Teacher's note
   owed*. Write the teacher's note under it, then update GAPS, the glossary
   (terms that landed) and learning records (`L record --title "…"`)
   ([dossier.md](dossier.md#recap)).
8. **Build the next lesson** in the zone of proximal development, tied to the
   mission — [pedagogy.md](pedagogy.md) for the anatomy (tag every scored question with its `data-concept`
   and list the concepts in the note: pedagogy.md#concepts), [tools.md](tools.md) for
   what to load. If this lesson opens module N, write its guide first
   (`L module N --title "…"`). `L lesson NN` creates the lesson page, its note
   and its narration file from the templates (metadata and logo filled); you
   replace every `FILL`. Find videos with `L videos "<query>"`. Write the
   narration right after the text (a two-host conversation, Jenny and Kyle, names only in the welcome: `cast` + `lines`,
   tools/lesson-audio/README.md; the page shows it as the voice deck) and start it in the background:
   `python3 tools/lesson-audio/audio.py tools/lesson-audio/segments/NNNN-slug.json`
   (from the course folder). Quick mode (`L lesson NN --quick`) skips audio and
   simulations.
9. **Verify in a real browser**: `L verify NN --play`, then *look* at the
   screenshots (desktop, every screen in dark, phone) and fix what you see.
   Re-run until clean. Lesson-specific code (a simulation's buttons) gets
   checked with `--probe "<js>"` ([tools.md](tools.md#verifying-lesson-specific-code)).
10. **Ship**: `L check --online --lesson NN` (videos and links real), lesson note,
    RESOURCES, `L home`; when the audio finishes, `audio.py … --verify-only`
    and fix what was misheard. Open the lesson for the learner (the served URL from
    `L lesson`). Only if they ask: `L publish NN` writes a one-file copy to
    `tools/publish/` for a claude.ai artifact (check it with
    `L verify tools/publish/<page>.html`; tools.md).

## Definition of done — a lesson is not delivered until every row is true

| Artifact | Required |
|---|---|
| Rendered lesson `Lessons/attachments/NNNN-slug.html` from `templates/lesson.html` | Always |
| `L verify NN --play` clean **and screenshots looked at** (desktop, phone, dark) | Always |
| Pretest at start, retrieval check at end, ≥1 self-explanation | Always (pedagogy.md) |
| 2–4 ranked videos, each confirmed real (`L check --online`) | Always — never invent one. "No good video found" is allowed |
| Audio built in the background, then transcribed back (`audio.py --verify`) | Unless quick mode (`L lesson NN --quick`) or a pure checkpoint (note frontmatter `audio: "n/a — reason"`, card deleted). The index row shows it from the note; never hand-edit the generated table |
| Lesson note `Lesson NN - Title.md` with all sections | Always (formats/LESSON-NOTE-FORMAT.md) |
| RESOURCES, index, GAPS updated | Always |
| Glossary updated with the terms that landed | At the recap (dossier.md#glossary) |
| Lesson opened for the learner (`open <url>`) | Always |
| Recap section written | After the learner finishes — next session at the latest |

Generate the media in the same session as the lesson. Skipping it is a defect,
not a deferral. A row that genuinely does not apply is marked n/a **with the
reason**, at the time.

## Non-negotiables carried over from /teach

- **Mission first.** Every lesson ties to MISSION.md. Unclear mission → interview.
- **Zone of proximal development**: challenged "just enough", judged from
  learning records, recaps and gaps.
- **Fluency is not storage.** Design for long-term retention: retrieval, spacing,
  interleaving. A smooth read is not evidence of learning.
- **Coverage is not evidence.** Gaps close on demonstrated evidence only.
- **Position never gives the answer away.** `learned.js` shuffles with balanced
  allocation at render time; never hand-order answers, never bypass it. A
  match needs 3+ pairs and an order 3+ items ([pedagogy.md](pedagogy.md#writing-questions)).
- **A broken instrument produces no evidence.** If a score came from a flawed
  widget, say so and re-measure it ([dossier.md](dossier.md#correcting-a-score)).
- **Never invent a video, URL, title, channel or duration.** Verify, then cite.
- **Verify in the thing that runs it.** A component never rendered is drafted, not built.
- **Zero cost.** No paid API, ever. Cut list in [tools.md](tools.md#cut--do-not-use).

## Files in this skill

| File | Read when |
|---|---|
| [interview.md](interview.md) | New course: the interview, research and syllabus map |
| [homes.md](homes.md) | Choosing / creating the folder or vault |
| [brand.md](brand.md) | Brand step, theme tokens, logo, preview |
| [pedagogy.md](pedagogy.md) | Every lesson: anatomy, methods, question rules, quick mode |
| [tools.md](tools.md) | Any animation, sim, 3D, diagram, maths, map, music, Python, video or tool link |
| [dossier.md](dossier.md) | Memory files, events, how scores count, recap, gaps, self-heal, START HERE |
| `formats/` | Exact format of each dossier note, and of `.learned/course.json` |
| `components/` | `learned.css`, `learned.js`, `theme.css` — copied into each course |
| `templates/` | `lesson.html`, `brand.html`, dossier note templates |
| `scripts/learned.py` | `new homes list status serve lesson module record videos review log ingest recap check home verify publish cover` (`L <cmd> -h`; `--debug` shows a traceback) |
| `scripts/audio.py` | Local Kokoro narration with chapters |
| `scripts/verify.mjs` | Headless-Chrome checker that `L verify` drives |
| `examples/` | A finished demo lesson — copy its patterns |
