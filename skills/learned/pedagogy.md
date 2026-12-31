# Pedagogy — required for every lesson

Lessons use methods with strong evidence behind them, and nothing else. Each
method below maps to a prebuilt component, so applying it is a matter of
filling content into `templates/lesson.html`, not building UI.

## The methods, and where each lives in a lesson

| Method | What it means here | Component |
|---|---|---|
| **Pretest** | 2–4 questions on the lesson's ideas *before* teaching them. Wrong guesses are expected and help. `.l-pretest` adds the "wrong guesses help" line itself; do not write your own | `.l-pretest` wrapping `.l-mcq` (kind `pretest`) |
| **Pre-training** | Unticked prerequisites and key terms get a short primer screen before the main idea, so the main screen's working memory goes to the idea | a `.l-screen` titled *Before we start*; `<dfn title="definition">term</dfn>` becomes a tap-to-define popover |
| **Segmenting** | **One idea per screen.** A screen fits a phone without much scrolling: one heading, ≤ 120 words, one visual or widget | `.l-screen` (paged, with progress bar) |
| **Dual coding** | Words plus a picture or animation of the same idea, side by side in time — never a decorative image | `.l-scene` (step-through), SVG, Mermaid |
| **Worked example → faded practice** | Show a full solution step by step, then the same kind of problem with later steps left to the learner | `.l-worked` (steps without `data-id` are shown, steps with `data-id` are "your turn" and get that label automatically — don't write "Your turn:" in the prompt) |
| **Self-explanation** | "Explain in your own words why…" — typed or spoken, then compared with a model answer and a key-point checklist. Claude gives feedback on the text next session (or now, if asked) | `.l-explain` |
| **Retrieval practice** | The end check: recall first (harder, stronger), then recognition. Feedback on every answer | `.l-recall`, `.l-mcq`, `.l-match`, `.l-order` |
| **Spaced review** | At the start of every session, due items from earlier lessons, asked in chat (`L review`) on a growing interval: 1, 3, 7, 16, 35 days | `L review` + `L log --kind review` |
| **Interleaving** | Reviews mix lessons. The end check includes 1–2 items from earlier lessons, each **reusing its source item's `data-id`** so the review continues that item's schedule | `L review` order; `.l-review[data-from="NNNN"]` in the check |
| **Concrete examples from the learner's world** | Every worked example and ≥ 1 question uses a hook from NOTES.md → *Learner's world* | content |

**Avoid** — they feel productive and are not: rereading, highlighting,
summaries-as-study, and matching lessons to "learning styles" (visual/auditory
learner). Audio exists because the learner's screen time is scarce, not because
they are an "auditory learner".

## Lesson anatomy (default order)

| # | Screen | Contents | Required |
|---|---|---|---|
| 1 | **Start** | Hero (eyebrow, title, one-line promise), mission tie, "by the end you can…", the audio card | ✓ |
| 2 | **Guess first** | Pretest, 2–4 MCQs | ✓ |
| 3 | *Before we start* | Pre-training primer | only if a prerequisite is unticked or a new term carries the lesson |
| 4 | **The one idea** | The idea in one sentence, big, plus its picture | ✓ |
| 5–7 | **Build it** | 2–3 screens: the scene, the worked example, the faded practice. One idea each | ✓ |
| 8 | **Explain it** | `.l-explain` | ✓ |
| 9 | *Try it* | Hands-on: the real thing, done on the learner's machine or in their world (an `ol.l-do` checklist the learner ticks; ticks stay in their browser); or the one simulation | when the topic is learned by doing |
| 10 | **Check** | 1–2 recall, 2–4 MCQ, optionally a match (3+ pairs) or order (3+ items), + 1–2 interleaved review items | ✓ |
| 11 | **Go further** | Ranked videos, tool link cards, primary source (`a.l-source`) | ✓ |
| 12 | **Finish** | `.l-finish`: pretest vs now, what to revisit, Finish + Copy results | ✓ |

Target 8–12 screens and 10–15 minutes for the learner. If it grows past that,
split the lesson — working memory is the budget, not the topic.

## Writing questions

- **Options are interchangeable in form**: same length (± 3 words), same
  grammar, same specificity. Never "all of the above" / "none of the above".
- **Distractors are real misconceptions**, taken from sources or from this
  learner's past mistakes (recaps). A silly distractor is a free point.
- **Mark the right option with `data-correct`; author order is irrelevant.**
  `learned.js` shuffles every question on every load with **balanced allocation**
  across the page (a refilling bag of positions), so no position is overused.
  Use `data-no-shuffle` only when options have an inherent order (sizes, dates) —
  it is the loophole that reintroduces the bug, so rarely. Known limit: a
  learner who tracks which positions a bag has used can guess the last question
  of each bag by elimination; accepted, because free draws let one position
  dominate a page.
- **A match needs 3+ pairs, an order 3+ items.** With two, any shuffle is a coin
  flip that shows the solved arrangement half the time; `L check` warns. An MCQ
  without exactly one `data-correct` is marked broken on the page ("This
  question is broken: tell Claude"), scores nothing, and `L check` reports it.
- **Every item has a stable `data-id`** (`q1`, `pre2`, `ex1`). Reviews, recaps and
  gaps key on it. Never renumber after the lesson has been taken; add new ids.
- **An interleaved review item reuses its source's id.** Inside
  `<div class="l-review" data-from="0001">`, copy Lesson 01's item with **its own
  `data-id`** (`q2` from Lesson 01 stays `q2`; ids are unique per lesson, and the
  review items count in Lesson 01's scope). Its answer feeds Lesson 01's review
  schedule; it never counts in this lesson's check and never changes Lesson 01's
  score. `L check` errors on a review item with no id and warns on one that is
  not an item of the source page. How every score is counted:
  [dossier.md](dossier.md#how-scores-are-counted).
- `.l-why` explains why the right answer is right **and** why the tempting wrong
  one is wrong. Shown after every answer, right or wrong.
- Pretest and check ask about the **same ideas with different questions**, so the
  recap's pretest → final comparison measures learning, not memory of the item.
- Recall prompts ask for production ("Name the two…", "In one sentence, why…"),
  with a model answer in `.l-answer`. The learner self-rates: *Got it / Partly / Missed it*.

## Concepts and reinforcement  {#concepts}

**Every scored question names the idea it tests**: `data-concept="Stop reason"` on the question (or on a wrapper,
such as a `.l-review` block), two as `"A; B"`. Use the same short names as the lesson note's `concepts:` list
(formats/LESSON-NOTE-FORMAT.md); `L check` warns about an untagged scored question once a note lists concepts.
Pretest questions get tagged too (they show where the learner started) but never count toward mastery.

**Mastery** (learned.js's finish screen and learned.py use the same rule): right ÷ answered, the first attempt at each
question (a partial is ½) in every lesson that tests the concept, plus every later review answer.
**landed** ≥ 80% from 2+ answers · **landing** 50–79% or a single answer · **weak** under 50%.

**Reinforcement {#reinforcement} — recommended, never required.** A weak concept shows on the finish screen and in
START HERE as "Recommended first: a five-minute reinforcement on …". At the next session, offer it in one line;
on yes, `L reinforce --concept "<name>"` (repeat for each) scaffolds `Lessons/Reinforcement RR - <names>.md` and
`attachments/rRR-<slug>.html`: per concept **one new example** (not the lesson's, from the learner's world, sourced
and in the fact-check ledger like any lesson text), **two recall questions** and **one explain-it**, all tagged.
Fill every FILL, verify the page, open it. Its answers (logged as lessons 9001+) feed the same mastery; it never
takes a lesson number and never holds up the next lesson.

## Fluency vs storage strength

Fluency (it feels easy right now) is not storage (it is still there in a
month). Design for storage: retrieval beats rereading, spacing beats massing,
mixing beats blocking. **Difficulty is the enemy while acquiring knowledge** (it
eats working memory) and **the tool while building skill** (effortful retrieval
is what sticks). So: teach screens are clear and light; check screens are
effortful, and that is intended.

## Zone of proximal development

Before choosing the next lesson, read the learning records, the last recap and
GAPS. The next lesson is the most mission-relevant thing the learner can *just*
do with help. Signals: pretest ≥ 80% → it is too easy, compress it and move on;
final < 50% → re-teach the idea differently before advancing (and open a gap).

## Quick mode (~5–10 min to generate)

Triggered by "quick lesson", "short on time", or the learner's NOTES preference.
Text, quizzes and videos only: **no audio, no scene animation, no simulation, no
3D**. Keep pretest, one idea, worked example, explain, check, go further, finish.

Create it with **`L lesson NN --quick`**: the page has no audio card, the note
says `mode: quick` and `audio: "n/a — quick mode"` (its Listen section says the
same), and no narration file is written. `L home` reads those frontmatter keys
into the index row (`📖 ready · quick`, Audio `n/a — quick mode`), so the blank
reads as a decision; never hand-edit the generated table, `L home` rebuilds it.
`L verify` and `L check` report an `.l-audio` card left in a quick lesson as an
error. To make an already-built lesson quick, do by hand what `--quick` does:
set those two keys, delete the `.l-audio` card and its `AUDIO` comment, write
`n/a — quick mode` under `## Listen`, and delete its segments file.

## Print and no-JavaScript

A printed lesson is a **reference sheet**, on purpose: print shows every answer,
explanation, worked step and the full chapter list, in light colours even when
the page is dark. Tell a learner who wants to work on paper to take the lesson
on screen first. With JavaScript off, answers stay hidden and the template's
`<noscript>` notice says the lesson needs JavaScript; keep that notice.

## Speed rules for generation (10–20 min per typical lesson)

- `L lesson NN` copies `templates/lesson.html`; keep its structure, replace
  content. Copy patterns from `examples/demo-lesson.html`.
- Load a tool only if this lesson uses it (tools.md). At most **one simulation**.
- Equations: one step per line, left-aligned, with `\begin{aligned}` (tools.md →
  KaTeX). A phone shows ~250 px of maths, less inside a worked step.
- Write the audio segments JSON right after the lesson text, start
  `audio.py` in the background, and keep working; it finishes while you verify.
- Videos: search once with `L videos "<query>"`, verify the cards with
  `L check --online --lesson NN`, record in RESOURCES so later lessons reuse them.
