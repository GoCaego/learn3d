# course.json format — `.learned/course.json`

The course's machine record. `L new` writes it; you edit it directly for the
syllabus (setup, and when the plan changes) and the prerequisites. Everything
`L` reads from it is below. Keep it valid JSON: `L` stops with a one-line
error when it is not an object or lacks `slug`, `title` or `port`.

```json
{
  "version": 1,
  "slug": "escape-velocity",
  "title": "Escape Velocity",
  "topic": "rocket science",
  "learner": "Sam",
  "mode": "folder",
  "vault": null,
  "port": 8731,
  "created": "2026-10-18",
  "size": "short",
  "why": "Explain to my kid why a rocket works in space",
  "level": "Brand new",
  "voice": "af_heart",
  "review_intervals": [1, 3, 7, 16, 35],
  "explain_acked": [],
  "syllabus": {
    "modules": [
      {"n": 1, "title": "Why rockets move", "lessons": [
        {"nn": "01", "title": "Why Rockets Push", "slug": "why-rockets-push",
         "idea": "A rocket moves forward because it throws mass backward."},
        {"nn": "02", "title": "Thrust", "slug": "thrust",
         "idea": "Thrust is the mass thrown per second times how fast it leaves."}
      ]},
      {"n": 2, "title": "Getting to orbit", "lessons": [
        {"nn": "03", "title": "The Rocket Equation", "slug": "rocket-equation",
         "idea": "The speed a rocket gains grows with the log of its mass ratio."}
      ]}
    ]
  },
  "prerequisites": [
    {"id": "p1", "title": "Speed and velocity", "ticked": true},
    {"id": "p2", "title": "Newton's laws of motion", "ticked": false}
  ]
}
```

## Keys

| Key | Type | Read by | Notes |
|---|---|---|---|
| `slug` | string, required | every command | The course id: registry key, the `course` field of every event, `-c <slug>` |
| `title` | string, required | every command | The course name (brand.md §1); `-c "<title>"` also finds it |
| `port` | whole number, required | `serve`, `lesson`, `home`, `status` | The course server's port, 8710–8899, one per course. `L new` picks a free one and refuses an explicit `--port` another course uses |
| `topic`, `learner`, `why`, `level`, `size` | strings | `list`, `check --fix` (recreating MISSION, NOTES, README) | From the interview flags (interview.md) |
| `mode`, `vault` | `folder` / `vault` / `existing`, and the vault path | `home` (Canvas), `check` | Set by `L new`; do not change by hand |
| `voice` | Kokoro voice | `lesson` (the new segments file's `"voice"`) | `af_heart` (American, young female) default; the voices are listed in `tools/lesson-audio/README.md` |
| `review_intervals` | list of whole days, shortest first | `review`, `status`, `home` | The spaced-review ladder. Missing or empty means `[1, 3, 7, 16, 35]` |
| `explain_acked` | list of keys | `status --ack` | Which self-explanations you have given feedback on. Written by `L status --ack`; never edit it. An older course may hold a timestamp in `explain_ack` instead; the next `--ack` converts it |
| `syllabus.modules[]` | list | `lesson`, `home`, `status`, Canvas | Below |
| `prerequisites[]` | list | you | Below |

## `syllabus`

```
syllabus.modules[]: {n, title, lessons[]: {nn, title, slug, idea}}
```

- **`n`** — the module number (a whole number). Missing → the module's position
  in the list. It becomes the lesson's eyebrow (*Lesson 03 · Module 2*), its
  `module:` frontmatter and `module-N` tag.
- **`title`** — the module's name. In vault mode it labels the module's group on
  `Course Map.canvas`.
- **`lessons[]`**, in teaching order:
  - **`nn`** — `"01"`, `"02"` … (two digits; any whole number 1–9999 works).
  - **`title`** — the lesson title; `L lesson NN` uses it when `--title` is
    left out, and it names the note (`Lesson NN - Title.md`).
  - **`slug`** — dash-case; names the page `Lessons/attachments/NNNN-slug.html`.
    Missing → made from the title.
  - **`idea`** — the one idea, in one sentence. No command shows it: it is
    for you, when you build the lesson.
  - Optional **`module`** — a number that overrides the module the lesson sits
    in. Prefer putting each lesson inside its own module.

`L home` renders START HERE, the index table, `index.html` and (vault mode)
the Canvas from it; `L status` reports the next planned lesson. `L lesson NN`
adds a lesson that is not in the syllabus yet (under `--module`, default 1),
with an empty `idea` for you to fill.

## `prerequisites`

```
prerequisites[]: {id, title, ticked}
```

Written by you after the prerequisite question (interview.md, research and map
§6). No command reads it yet: it is the record that each unticked one has its
🔴 row in GAPS.md (`From: prerequisite`) and its *Before we start* primer.
`ticked: false` covers both "not ticked" and "not answered".
