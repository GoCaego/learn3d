# Dossier — the folder is the memory

The learner should never have to remember where they are. Every fact a future
session needs is in a file, and every file has one job. Formats in `formats/`,
fill-in templates in `templates/`.

## What each file holds

| File | Holds | Written by | When |
|---|---|---|---|
| `MISSION.md` | Why they are learning; success criteria; constraints; out of scope | you | setup; revise only with the learner's OK + a learning record |
| `NOTES.md` | How they like to be taught, **Learner's world** hooks, machine limits, working notes, verification rules earned | you | whenever a preference or a lesson about teaching them appears |
| `GAPS.md` | What has not landed: missed items traced to concepts, unticked prerequisites, deferred questions, unverified claims | you (+ `L recap` suggestions) | every session |
| `RESOURCES.md` | Only sources you opened and checked, with date | you | every lesson that cites something |
| `Guide - Table of Contents.md` | The research, saved: canonical numbering + per-module source notes | you | setup |
| `Guide - Module N.md` | The source text for module N, from that research | you | the session the course reaches module N |
| `Lessons/Lessons - Index.md` | Lesson table (between markers, rebuilt by `L home`) + your notes around it | `L home` + you | every lesson |
| `Lessons/Lesson NN - Title.md` | The lesson note (formats/LESSON-NOTE-FORMAT.md) + its **Recap** | you + `L recap` | lesson build; recap after it is taken |
| `Lessons/Reference 01 - Glossary.md` | Canonical terms (formats/GLOSSARY-FORMAT.md). `L home` renders `ref-01-glossary.html` | you | when a term has *landed*: normally at the recap |
| `Lessons/Guide - Corrections.md` | Where the guide or a source was stale or wrong, with the live evidence | you | whenever a claim fails a check |
| `learning-records/NNNN-slug.md` | Decision-grade insights: demonstrated understanding, disclosed prior knowledge, corrected misconceptions, mission shifts | you (`L record --title` makes the next numbered file) | when one happens (formats/LEARNING-RECORD-FORMAT.md) |
| `START HERE.md` | Position, how to start, what is where | **`L home` only** | every session — never hand-edit |
| `.learned/course.json` | Course metadata, port, syllabus, prerequisites (formats/COURSE-JSON-FORMAT.md) | `L new` + you | setup; syllabus edits |
| `.learned/events.jsonl` | Every answer the learner gave (source of truth for progress). Every write takes `.learned/events.lock`; lines `check --fix` cannot read go to `events.rejected.jsonl` | the server / `L log` / `L ingest` | continuously |
| `.learned/reviews.json` | Review schedule, **derived** from events — safe to delete | `L review` | every session |
| `.learned/server.json` | The running server's pid and port; `serve --status/--stop` and `status` read it | the server | while it runs |

### Why START HERE is generated

A hand-maintained START HERE goes stale: the Teach Me AI vault's kept describing
a NotebookLM workflow long after it was replaced. So `L home` rebuilds it from
`course.json`, the lesson notes, events, GAPS and reviews every session. Write
anything you want to persist in NOTES.md or the index, never in START HERE.

## Event schema (`.learned/events.jsonl`, one JSON object per line)

```json
{"course":"escape-velocity","lesson":"0001","item":"q3","kind":"mcq",
 "score":1,"response":"Gas pushes back on the rocket","prompt":"Why does…","ts":"2026-10-18T14:02:11Z"}
```

`kind` ∈ `pretest mcq recall explain match order review complete`;
`score` ∈ `0 0.5 1` (for `complete`, 1 = finished; `response` holds the summary, with learned.js 1.3 also `seconds`
of active time and the finish screen's per-concept rows). Optional `concept`: the question's `data-concept`
(learned.js 1.3); older events have none and take it from the page.

**Events are append-only.** Never edit, delete or reorder a line, and never
write the file by hand: the server, `L log` and `L ingest` each take
`.learned/events.lock` before they write. `L check --fix` never rewrites good
lines either; it only moves lines it cannot read to `events.rejected.jsonl`,
keeping every other line byte-for-byte.

### Correcting a score

A later event never changes a recorded score: the check counts the **first
attempt** per item (below). When a score is wrong (a broken widget, a misclick
the learner reports), re-measure instead:

- **Run the item again or log a review.** Ask it in chat on a later day and log
  it with `L log --lesson NNNN --item <same id> --kind review --score …`, or
  re-ask it in a later lesson inside `.l-review`. A later answer moves the
  item's review schedule (one step per item per day) and is what recap gap
  hints read; the first-attempt score stays.
- **Say which score is void** in the recap's teacher's note, and in GAPS (and a
  learning record) when the instrument itself was flawed.

## How scores are counted

The finish screen, `L status`, START HERE, the index table, `index.html` and
`L recap` all count the same way:

- **Pretest** — the `.l-pretest` MCQs, first attempt each, out of the number of
  pretest questions on the page.
- **Check** — only this lesson's own scored items: `mcq`, `recall`, `match`,
  `order` and "your turn" worked steps (they log as `recall`), first attempt per
  item. The denominator is every scored widget on the page, answered or not
  (pretest, `.l-explain` and `.l-review` items excluded), so an unanswered item
  scores 0; the recap lists it under **Unanswered**. A broken widget is left out.
- **Review** — items inside `.l-review[data-from="NNNN"]` are reviews of lesson
  NNNN under its own ids (pedagogy.md). They never count in this lesson's check
  and never change lesson NNNN's first-attempt check; they feed the review
  schedule and are reported apart, as *Review of earlier lessons* on the finish
  screen and **Interleaved review** in the recap.
- **Earlier visits** — the page keeps its answers in that browser, so after a
  reload the finish tally and Copy results still include them (it says so). The
  learner may retake a widget; the first attempt is the one that counts.
- Custom code can record an answer with `Learned.emit` (tools.md): it is saved
  and scheduled for review, but only built-in widgets count in the check.

## Gaps

- A gap is **something that has not landed**, never "something not covered yet".
- Sources of gaps: a check item scored 0 (or 0.5 twice), an unticked
  prerequisite, a question the learner asked that exposed a hole, a claim taught
  before a primary source was found.
- Status legend: 🔴 open · 🟠 narrowed · 🔵 closer delivered, awaiting evidence · ✅ closed.
- **A gap closes on evidence only**: a later correct answer on a *different*
  question about the same concept (logged), or a hands-on result reported.
  Delivering a closer is 🔵, not ✅.
- **Gate (recommend, never block)**: when gaps from the previous module are 🔴, recommend
  closing them first (a reinforcement, below) and say so in one line; if the learner says "next lesson", go on.
  Prerequisites the next module itself teaches don't need a mention (say so in the row).
- **Auto rows**: a concept that is *weak* when a lesson finishes gets a `… has not landed: … (auto)` row,
  written by the server at Finish (never twice). When its mastery later reaches *landed*, `L home` marks the row
  🔵 with that evidence; closing it to ✅ stays your call, on evidence, like any gap.
- If an instrument was flawed (a widget bug, a patterned key), the results it
  produced are uninterpretable: reopen what they closed and re-measure.

## Recap

Written **the moment the learner presses Finish** (a `complete` event exists): the course server runs
`finish_lesson` right away, in folder and vault mode. Answers that arrive another way (a pasted results text,
`L ingest`) get the same at the next `L check --fix`, and `L finish NN` does it by hand.

1. **The numbers write themselves.** At Finish (or `check --fix`) the lesson note gets its `## Recap`, its
   `status: complete`, `score`, `time` (active minutes), `weak` (concepts under 50%) and `finished` keys; each
   concept note gets `mastery`, `evidence` and `status`; GAPS.md gets auto rows for weak concepts;
   `.learned/index.json` and START HERE (with "Recommended first") are rebuilt. By hand,
   `L recap NN` prints it and `--write` fills the section; if it is already
   written, `--write` says so and exits cleanly, and `--write --force`
   regenerates the numbers while keeping your teacher's note. `--write` refuses a
   lesson that is not finished unless `--force`. The recap holds: pretest vs check
   (counted as above), active time, **By concept** (pedagogy.md#concepts), **Unanswered**, every item missed or partial (prompt +
   their answer), **Interleaved review**, self-explanations, and gap hints. Gap
   hints read GAPS.md's Open and Closed tables and the *latest* answer to each
   item: "evidence toward closing", "still missed", or "reopen its closed gap?".
2. **Write the teacher's note** under it, replacing its `FILL`, in 2–4 lines:
   what landed, what didn't, why. `L status` shows *Teacher's note owed* until
   you do.
3. Update GAPS (open/close with the evidence), the glossary (the terms that
   landed in this lesson), and write a learning record if something
   decision-grade happened (`L record --title "…"`).
4. Give feedback on each `explain` response in chat — specific, kind, one
   correction at most — then `L status --ack`, so status stops listing them as
   awaiting feedback.

## Self-heal — `L check`

Run at the start of every session (`--fix` repairs what it can). It checks:

| Check | `--fix` does |
|---|---|
| Required files and folders exist | recreates from templates (never overwrites) |
| Dossier notes have frontmatter (`type title description tags created updated`) that YAML reads as written | adds missing keys; reports a line YAML misreads |
| Notes have no leftover `FILL` or `{{PLACEHOLDER}}` | reports only |
| Wiki-links, embeds and relative links resolve (notes and lessons) | reports only |
| Each lesson note has its rendered HTML and required sections | reports only |
| Finished lessons have a Recap (one written before the finish counts as owed) | writes the factual recap (`L recap --write --force`, which keeps a teacher's note) and warns that the teacher's note is still `FILL` |
| Every widget has a usable `data-id`, unique per lesson scope (review items count in their source lesson's scope) | assigns stable ids to the lesson's own items; a review item without an id is an error it cannot fix |
| Lesson pages: no `FILL`, an `.l-finish`, no `<iframe>`, MCQs with exactly one `data-correct`, match/order with 3+ pairs/items, 2–4 video cards with one `data-pick`, no video over 20:00 without `data-long`, at most one simulation, no audio card in a quick lesson | reports only |
| Lesson assets match the skill's `learned.css`/`learned.js` version | refreshes them (`theme.css` and `logo.svg` are never touched) |
| Theme contrast passes in light and dark, colours are `#hex` (brand.md §3) | reports only |
| `brand.html` has no `FILL` left | reports only (a warning before Lesson 01 exists, an error after) |
| `events.jsonl` lines parse and match the schema | moves unreadable lines to `events.rejected.jsonl`; good lines stay byte-for-byte |
| `reviews.json` is current | recomputes |
| START HERE and the index table are current | rebuilds (`L home`) |
| Course is registered with the right path (an existing-vault course sits inside its vault) | re-registers |
| `--online`: every video exists, and its channel and title match the card (oEmbed); every link returns < 400 | reports only — a 200 is not proof: "page moved" stubs return 200, so read a source before citing it. A 401/403/429 from a site that blocks scripts is a warning: open it by hand |

Report what it fixed in one line. Anything it could not fix becomes the first
thing you do this session, before new material.

## Learning records

ADR-style, numbered `0001-slug.md`. Write one when the learner demonstrated
genuine understanding of something non-trivial, disclosed prior knowledge,
corrected a misconception, or the mission shifted. Coverage alone never
qualifies. Supersede rather than delete.

## Glossary

Add a term only once the learner can use it, which is normally at the recap,
when the check shows it landed. While building a lesson, define its new terms
on the page with `<dfn title="…">` popovers instead. One canonical word per
concept, aliases under *Avoid*. Use glossary terms in every later lesson. If a definition
uses a word the learner does not know, that is a bug in the glossary.
