# Example: Escape Velocity, Lesson 01 — Why Rockets Push

A finished lesson from a demo course built with this skill on 2026-10-18 and
verified in headless Chrome (`L verify 1 --play`: 12 screens, 13 events saved,
balanced shuffle, no overflow on a phone, reduced motion honoured). Copy its
patterns; do not copy its content into another course.

| File | Shows |
|---|---|
| `demo-lesson.html` | every widget in a real lesson: pretest, pre-training screen, big idea + `dfn`, step-through scene (built-in timeline) with labels `s1..s4`, worked example with two faded "your turn" steps and KaTeX, one p5 simulation (initialised with `Learned.whenVisible`, coloured with `Learned.token`), self-explanation with key points, recall + 3 MCQs + match + order, hands-on checklist, ranked verified videos + a tool card + primary source, finish |
| `demo-theme.css` | a branded `theme.css` (night sky + flame). It predates two v1.1.0 rules: its light `--ink-faint` is 4.20:1 on `--surface-2` (`L check` now wants 4.5:1) and its `--motif-opacity` is 0.55 / 0.35 (brand.md §5 says ≤ 0.2). Fix both before reusing its values |
| `demo-logo.svg` | a two-colour logo using `currentColor` and `var(--brand-2, …)` |
| `demo-segments.json` | a narration script written for the ear (numbers spelled out, silence after questions); 2:42, 9 chapters, transcript 100% match |
| `demo-lesson-note.md` | the paired Obsidian note with every required section |

Its asset paths (`assets/…`, `media/…`) resolve only inside a course's
`Lessons/attachments/`. For headings follow `templates/lesson.html`, which is
newer: *By the end you can* is an `h2.l-subhead` and *The one idea* an
`h2.l-eyebrow`. The simulation was checked with:

```bash
L verify 1 --probe "Learned.go(6); await __lv.sleep(500); document.getElementById('sim-fire10').click(); await __lv.sleep(300); return document.getElementById('sim-read').textContent"
```
