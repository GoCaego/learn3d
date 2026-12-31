---
name: learn3d
description: Turn any topic into a fact-checked course whose lessons teach through interactive 3D models the learner turns, taps, slices, explodes, changes with sliders and rebuilds, plus local audio narration, verified videos and spaced review. Zero cost, built entirely with Claude Code. Use when the user runs /learn3d, asks to "learn X in 3D", "teach me X with 3D models", "make an interactive 3D lesson about X", "show me X in 3D so I can understand it", wants a visual/hands-on lesson they can rotate and play with, or resumes a course this skill built (course.json "flavor": "3d").
argument-hint: "<topic>   (blank = resume your most recent 3D course)"
---

# /learn3d

/learn3d is **/learned with 3D at the centre**. The course engine, folder, dossier,
spaced review, audio, videos, recaps and verification all come from /learned. This
skill adds a Three.js kit (`L3D`), a 3D-first lesson template, a 3D pedagogy and a
**fact-check ledger** that every lesson has to pass.

Versions: kit `learn3d.js` / `learn3d.css` 2.11.1 · learned.js 1.6.0 · audio.py 1.3.2. Everything a course ships is open
source and free to sell (licence texts in `components/vendor/licenses/`, kit.md#licences); no GSAP.

`L3` below means `python3 ~/.claude/skills/learn3d/scripts/learn3d.py`. It wraps
`learned.py`: every /learned command works through it (`L3 status`, `L3 review`,
`L3 videos "…"`, …), and `new lesson check verify publish` gain 3D behaviour.
**Read /learned's SKILL.md once per session** (`~/.claude/skills/learned/SKILL.md`):
its session order, definition of done and non-negotiables all apply here. This file
lists only what changes.

## Route the request

| Signal | Do this |
|---|---|
| `/learn3d <topic>` and no course for it in `L3 list` | **New course**, below |
| `/learn3d` blank, "next lesson", or a topic matching a course with `"flavor": "3d"` | **Session**, below |
| A /learned course (no flavor) and the user asks for 3D | Keep the course; run `L3 kit -c <slug>` and build the next lesson with `L3 lesson` |
| "quick lesson" | `L3 lesson NN --quick`: no audio, **2 3D views** (not 4), still fact-checked |

## New course

Follow /learned's *New course* steps 1–5 with these changes:

- **Interview: /learned's** (interview.md), every question in English, Spanish and French at once (interview.md#languages): purpose, level, size and home, then round two for a certification,
  a class or work training (which credential, the date, the goal, their material), `materials/` read first, and
  `COVERAGE.md` before Lesson 01. **Home**: offer *The Learn3D vault (Recommended)* = `~/Desktop/Learn3D Courses/<Course Name>` (or `$LEARN3D_HOME/<Course Name>`),
  the skill's own Obsidian vault that holds every /learn3d course (what `L3 new` does with no `--home`; made on first use),
  *A new Obsidian vault* (`--home vault`), or *Inside <vault>* for another detected vault (`--home existing --vault …`,
  `L homes` lists them). Vault courses get
  concept notes, `.learned/index.json` and graph colours (formats/LESSON-NOTE-FORMAT.md, last section).
- **Scaffold with `L3 new …`** (same flags as `L new`). It marks the course 3D and
  installs the kit.
- **Research** ([factcheck.md](factcheck.md#research)): trusted sources only, and
  note for each concept *what it looks like in 3D*: its parts, their real proportions,
  what moves and which way, and what changes when a variable changes. The syllabus
  `idea` for each lesson names its **hero model** (e.g. "the tilted Earth on its orbit").
- **Brand** as /learned's brand.md. The 3D picks up the theme tokens on its own.

## Session

/learned's session order, with these steps swapped in:

8. **Build the lesson** — `L3 lesson NN` (not `L lesson`). It writes the 3D page from
   `templates/lesson3d.html`, the note, the narration file and the fact-check ledger.
   Design the models first ([pedagogy3d.md](pedagogy3d.md)), then write the words
   around them. **Pick a style per view by its job** ([pedagogy3d.md#styles](pedagogy3d.md#styles-pick-one-per-view-by-the-views-job)):
   blueprint, clay, diorama, hologram, risograph, kinetic flow, physics. Vary styles where the job changes;
   colour with semantic tokens first (skin, hair, fabric, wood, metal, paper, floor, wall), brand accents for emphasis.
   **A place is furnished and peopled** ([kit.md#people](kit.md#people)): `k.room`, `k.table({ chairs: 'auto' })`, props, and
   `k.person` / `k.crowd` for people with real variety (skin tones, hair, clothing, build, age, mobility aids). Never capsule blobs.
   **Voiced beats** ([pedagogy3d.md#beats](pedagogy3d.md#beats)): at least one every 2–3 screens, 5 in a 15-screen lesson, on
   the same 3–4 views (a view may carry several: Hook, Tour, What if, Process, Recap). `L3 walk NN <view> --pattern stations`
   scaffolds each one (cue block + Jenny/Kyle segments from the view's key); `L3 walk NN --build` makes all the lesson's audio in one
   run; `L3 walk NN` shows the budget. Replay steps take camera `shot`s too (kit.md#beats). Never a walkthrough on riso.
   Add motion where the idea moves ([kit.md](kit.md) 2.2): `k.replay` for a process (always voiced: one narrated line per step, kit.md#replay), `k.narrate` for a guided
   look (its own short script, built with audio.py; camera `shot`s on its cues make it a cinematic journey through the model, kit.md#cinema; every shot keeps its part in frame, kit.md#framing; anything mechanical moves: rotors spin, switches swing open on the line that names them), `k.physics` for forces, `k.field` for flows, `L3D.chart` for the numbers beside a model (kit.md#charts).
   Tag every scored question, `.l3d-find` and `.l3d-build` with `data-concept` and list the concepts in the note
   (/learned pedagogy.md#concepts): the finish screen scores each idea and recommends a reinforcement for a weak one.
   Lesson 2 onward: `L3 facts NN --reuse` before the independent pass (factcheck.md#reuse). Build each view with the kit ([kit.md](kit.md)); copy the patterns in
   `examples/seasons-lesson.html`.
   Then **fact-check** ([factcheck.md](factcheck.md)): fill the ledger from your
   sources, then run the **independent pass**, a fresh subagent that opens every
   cited URL and checks the text, part keys, narration *and the model geometry*.
   Fix what it finds and sign the ledger. Narration: as /learned, written after the
   fact-check so it says only checked things. **Every narration is a two-host conversation** (Jenny, `af_heart`, and
   Kyle, `am_michael`: young adult American woman and man), the lesson audio and every replay or walkthrough alike:
   `cast` + `lines` in the segments file, reactions and finished sentences, names only when they introduce
   themselves at the start, every claim still in the ledger (`tools/lesson-audio/README.md#two-hosts`). The page shows it as the
   **voice deck**, one wave style per host, beside the 3D in a side panel; play opens fullscreen and a page turn
   stops the voice (kit 2.10, kit.md#voice).
9. **Verify**: while drafting, `L3 verify NN --lite` (desktop only, about half the time); before shipping, `L3 verify NN --play`. It runs /learned's full walk **plus**
   `L3D.selfTest()`, which mounts every view and checks that each one draws, every
   view button and tour step shows something, every part has a description, sliders
   run, and every build challenge can be completed. Then *look* at the screenshots,
   desktop, dark and phone; the 3D is in them. Code that only a learner's hand
   reaches (a drag, a custom control) gets a `--probe` (kit.md#testing-interactions).
10. **Ship**: `L3 check --online --lesson NN` (runs the 3D lint and the ledger check
    too), then /learned's step 10. `L3 publish NN` makes the one-file artifact copy.
11. **Hand over**: open the lesson from the course link (`L3 serve --detach`, then the URL `L3 lesson` printed), not the file,
    so answers save themselves. Tell the learner to just come back and say "next lesson"; no pasting.

## Definition of done (in addition to /learned's)

| Artifact | Required |
|---|---|
| 3–4 `[data-l3d]` views (2 in quick mode), each with its `L3D.view` | Always |
| Voiced beats ≥ screens ÷ 3 (5 in 15 screens; 2 in quick mode), each a Jenny/Kyle walkthrough or replay with shots | Always (`L3 walk NN`) |
| Places furnished and peopled: room shell, chairs at tables, props, `k.person` / `k.crowd` | When a view shows a place |
| `assets/vendor/THIRD-PARTY-NOTICES.md` and `licenses/` in the course; `"provenance"` in course.json when the content comes from someone else's material | Always (`L3 check`) |
| At least one view the learner **acts on**: `.l3d-build`, `.l3d-find`, a slider after a prediction, or a drag | Always |
| Every tappable part has a sourced `<dt data-part>/<dd>` in its `.l3d-key` | Always |
| `tools/factcheck/NNNN-slug.md`: every claim in text, keys, narration and geometry, each `verified/corrected/cut/simplified` with a URL, `checked_by` signed by the independent pass | Always (`L3 facts NN --check`) |
| `L3 verify NN --play` prints `learn3d self-test: OK` **and** the screenshots were looked at | Always |
| Narration (lesson + every replay/walkthrough) written as a Jenny/Kyle conversation, built, and `--verify`ed | Unless quick mode |
| A "not to scale" or similar note wherever the model distorts what it shows | When it does |

## Non-negotiables added by this skill

- **The model is the explanation, not decoration.** Each view shows a relationship
  the words can't (a direction, a proportion, a hidden inside, a cause and its
  effect). If a flat picture would do as well, use one, or /learned's scene.
- **The geometry is a claim.** A wrong tilt, a reversed orbit or an invented part is
  a factual error like a wrong number. It goes in the ledger and gets checked.
- **Styles serve the job, colours come from tokens.** Each view picks one of the seven styles for what
  it teaches; a lesson of 3+ views mixes at least two unless one model runs through them (then say why in
  `learn3d-style-note`). Semantic tokens first (what a thing is made of), brand accents for emphasis; hex only for
  physical colours. Riso is never used for a walkthrough or replay.
- **No mandated look.** Don't force one font trio or one page shell on every course: pick type and palette for the topic
  (brand.md). The kit's defaults are a fallback, not a house style.
- **Never invent a part, label or value.** Unsure → research it or leave it out.
- **Predict before you reveal.** A slider or a tour that shows the answer comes after
  the learner commits to a guess (pedagogy3d.md).
- **Zero cost, 100% open source.** Three.js from jsDelivr, models built in code, local Kokoro audio, no GSAP or any
  other library whose licence is not OSI-approved; ship the licence texts (`L3 kit` does).
  No paid API, no paid model store, no generated 3D assets. Real models only from
  CC0/public-domain sources with the licence recorded (kit.md#external-models).
- **Verify in the thing that runs it.** `learn3d self-test: OK` plus screenshots you
  looked at, or the lesson isn't built.

## Files

| File | Read when |
|---|---|
| [pedagogy3d.md](pedagogy3d.md) | Every lesson: which 3D move teaches what, lesson anatomy, the rules for good 3D learning |
| [kit.md](kit.md) | Building any view: the `L3D` API, markup, patterns, testing, performance |
| [factcheck.md](factcheck.md) | Research, the claims ledger, the independent fact-check pass |
| `components/learn3d.js`, `learn3d.css` | The kit, copied into each course by `L3 kit` / `L3 check --fix`. Bump the `v1.0.0` header when you change them, or courses keep the old copy |
| `templates/lesson3d.html`, `claims.md` | The lesson page and the ledger, filled by `L3 lesson` |
| `scripts/learn3d.py` | `new kit lesson facts check verify publish walk` + everything in learned.py |
| `components/vendor/THIRD-PARTY-NOTICES.md`, `licenses/` | What ships in a course and under which licence; copied into every course |
| `examples/` | A finished lesson (*Why Summer Isn't About Distance*) with its ledger and narration; `people-fixture.html` for people, rooms, replay shots and two voiced pieces on one view |
