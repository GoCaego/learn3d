# Research and fact-checking

A 3D lesson makes claims twice: in words and in geometry. Both get checked. A
lesson is not delivered until `L3 facts NN --check` passes.

## Research

Done once per course (the /learned setup session) and topped up per lesson.

- **Trusted sources only**, in this order: primary/official (NASA, NOAA, NIH, USGS,
  ESA, standards bodies, the original paper), then university and textbook pages,
  then established references (Britannica, Wikipedia only with its cited source
  checked). Never parametric knowledge alone: if you can't find a source, the claim
  doesn't go in.
- Use `WebSearch` (standard mode; extended for niche facts) and read pages with
  `WebFetch` (or the web-fetch agent). Record each source in RESOURCES.md.
- For every concept, also research **the spatial facts**: real proportions and
  counts, positions, directions of motion and rotation, which way things face, what
  a cross-section shows, the real values of anything a slider will vary. These are
  what the model will assert.
- Note the common misconceptions with their source: they become pretest
  distractors and the thing the model is built to break.

## The ledger — `tools/factcheck/NNNN-slug.md`

`L3 lesson NN` creates it from `templates/claims.md`. Three tables:

1. **Claims in the text, part keys and narration**: every number, date, name,
   cause and "always/never". One row per claim, quoting the lesson's wording, with
   where it appears, the URL plus what the page says, and a status.
2. **What the 3D models assert**: angles, proportions, positions, directions,
   colours that mean something, formulas behind sliders. A formula row gives the
   formula and its source.
3. **Simplifications the learner is told about**, and where the page says so.

Status: `verified` (the source says it), `corrected` (you changed the lesson to match
the source), `cut` (removed: no source), `simplified` (true in spirit, the page says
how). Arithmetic rows cite the rows they derive from. `unverified` and `FILL` fail
the check, as do fewer than five checked rows, checked rows without a URL, and an
empty `checked_by`.

## Sources go stale (kit 2.11.1)

A rule, price, law or procedure is only as current as its source. Note each source's date, and when a claim is a rule that can change,
search for what has changed since that date before you use it. In a test lesson a 2022 TSA checklist put a shoes-off step in about 17 places, though
the rule had ended on July 8, 2025. If the current page and an older one disagree, the current page wins; if you can't
tell whether a rule still stands, say so on the page. The independent pass gets today's date and checks changing rules against it.

## The independent pass (required)

You wrote the lesson, so you are the worst person to check it. After the ledger is
filled, spawn **one fresh subagent** (general-purpose, it has WebFetch/WebSearch) in
the background with:

- the ledger, lesson HTML and narration JSON paths;
- the coordinate conventions the model code uses (where things are, which axis is
  up, sign conventions) so it can check geometry without guessing;
- the instruction to open **every** cited URL and judge whether the page supports
  the claim *as worded*; to list claims missing from the ledger; to check the model
  code against the geometry rows; to flag overstatement; to edit nothing; and to
  report a compact table (row · verdict · evidence · fix).

Then fix every finding in the lesson **and** the ledger (status `corrected` where
the lesson changed), replace any URL that didn't support its row, add the missing
claims, set `checked_by: "independent pass <date>"` and `checked_on`, and run
`L3 facts NN --check`. Rebuild the narration if it changed (audio.py caches
unchanged segments).

## Reuse: check each fact once per course

Lesson 2 onward, before the independent pass, run `L3 facts NN --reuse`. It lists every claim an earlier,
signed ledger already verified, with its source. When this lesson states the same fact, copy the row: keep
the URL, set Status to `verified`, and add `(reused from NNNN #n)` to the Source. Brief the independent pass
to check every new row, every reused row whose wording changed, and a random 1 in 5 of the unchanged reused
rows. This cuts the most expensive step of a lesson without weakening it. If a spot check fails, the pass
checks all reused rows and fixes the earlier ledger too.

## While writing

- Prefer "about", "around", "roughly" for measured values; give the precise value
  in the part key only when it matters.
- Dates that move year to year (solstices, tides, launches) are given as ranges.
- A model that distorts scale says "Not to scale" on its screen, with the real
  ratio when it's striking (it's often the best fact in the lesson).
