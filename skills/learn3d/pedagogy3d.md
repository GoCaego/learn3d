# Pedagogy for 3D lessons

Everything in /learned's pedagogy.md still holds: pretest, one idea per screen,
worked examples, self-explanation, retrieval, spacing, interleaving, questions
written to its rules. This file adds **when 3D helps, which interaction teaches
what, and how to keep a model from becoming a toy.**

## When 3D earns its place

3D helps when the idea *is* spatial: a direction, an angle, a proportion, an inside
hidden by an outside, things that move relative to each other, a structure whose
parts fit together. Seasons (a tilt that stays fixed while position changes), the
heart (chambers inside, flow direction), molecules (shape decides behaviour), gears,
orbits, crystal lattices, a city's water system, a joint.

It does **not** help with an idea that is a list, a sequence of events, a definition
or an argument. Those get /learned's step-through scene, a diagram, or words. A
lesson on a non-spatial topic still finds its spatial core (a timeline as a path you
walk along, a data set as bars you can turn) or uses fewer views. Never force it.

## The interactions, and what each teaches

| Interaction | Kit | Teaches | Use for |
|---|---|---|---|
| **Turn it** (orbit, zoom) | every view | Shape and relative position from every side | First contact with any model |
| **Tap a part** | `k.part` + `.l3d-key` | Names attached to places (pre-training) | Anatomy, components, vocabulary |
| **Guided tour** | `ol.l3d-steps` + `k.views` | Perspectives the learner wouldn't find alone; signalling | "Look from the Sun", "look from inside", before/after |
| **Explode** | `{ explode: true }` | How parts fit together; what's inside | Machines, organs, buildings |
| **Slice** | `{ cut: 'x' }` | Cross-sections, layers | Earth's layers, a leaf, an engine block |
| **X-ray** | `{ xray: true }` | One part in its context | A bone inside a limb, a wire inside a wall |
| **Change it** (slider/toggle) | `k.slider`, `k.toggle` | Cause and effect, how one variable drives another | Angles, forces, concentrations, speeds |
| **Animate** (play/pause) | `k.tick` | Processes over time | Orbits, pumping, wave motion |
| **Find the part** | `.l3d-find` | Retrieval of where something is (scored) | After Explore, or in Check |
| **Build it** | `.l3d-build` + `k.slot` | Rebuilding the structure from understanding (scored) | Order, position, assembly |
| **Drag freely** | `k.drag` | Exploring a space of possibilities | Placing a satellite, moving a charge |

## Rules for 3D that teaches

1. **Words first, then the model.** The idea is stated in one sentence before any
   model (screen "The one idea"). The model then *shows* that sentence.
2. **One model, one point; a voiced beat every 2–3 screens.** Each view has a single job, and a second point
   is a second screen. Two separate limits replace the old "four views is the ceiling": at most 4 WebGL
   views per lesson (phone memory), and at least one voiced beat every 2–3 screens (attention): 5 in a
   15-screen lesson, 4 in 11 or 12. A view may carry several beats ([Voiced beats](#beats)).
3. **Signal what matters.** Use the tour, `data-focus`, labels and colour to point at
   the part that carries the idea. Grey out or leave out what doesn't (coherence).
   Colour carries meaning only if a key says what it means.
4. **Predict, then manipulate.** Put an MCQ "Predict: …" on the same screen, above
   the slider. The learner commits, then the model shows the truth. A slider with
   no prediction is a toy.
5. **Guide before freedom.** Free orbit with no task loses beginners. Pair every
   view with a one-line instruction ("Keep an eye on which way the axis points").
   The tour comes before free exploration when the perspective is the lesson.
6. **Act on it.** At least one view is scored: a find or a build. They log as
   `mcq`/`match` events and enter spaced review like any other item. (They don't
   count in the page's finish-screen score, which counts built-in widgets; the
   Check screen still carries the lesson's main questions.)
7. **Honest models.** Say on the page when something is not to scale, simplified or
   stylised. Keep real proportions wherever proportion is the point.
8. **Everything reachable without a mouse.** The kit gives every part a button in
   *All parts*, every view a button, and the tour Next/Back. Don't put information
   *only* in the 3D: the `.l3d-key` and the captions carry the words.
9. **Respect reduced motion.** The kit pauses animation and jumps the camera when the
   learner asks for less motion. Never start a fast spin they can't stop.

## Styles: pick one per view, by the view's job

Seven styles, chosen from the Learn3D style board. Every view gets the style that suits
the job it does. The lesson palette colours all of them, so mixed styles still read as one lesson.

| Style | How to make it | Use it when the view… | Pairs with |
|---|---|---|---|
| **Blueprint** | `L3D.view(id, b, { style: 'blueprint' })` | shows how a thing is built: anatomy, parts, measurements, mechanisms | explode, slice, X-ray, `.l3d-build` |
| **Soft Clay** | `{ style: 'clay' }` | gives a friendly first look at an object, for beginners or everyday things | tap-to-learn, hover |
| **Isometric Diorama** | `{ style: 'diorama' }` | shows a place or a system spread over space: ecosystems, cities, a "world" the idea lives in | tours across the scene |
| **Hologram** | `{ style: 'holo' }` | makes the invisible visible: data, signals, fields, AI internals, very big or very small scales | flows (`k.flow`), focus |
| **Risograph Pop** | `{ style: 'riso' }` | lands one memorable *still* moment: a hook image, the big idea, culture or history. **Never a walkthrough or replay** (`L3 check` errors) | a single strong model, few parts |
| **Kinetic Diagram** | `L3D.flow(id, spec)` | the idea is arrows between boxes: a pipeline, a loop, a network, a sequence | tour steps (`data-focus`, `data-edge`) |
| **Physics Playground** | `L3D.physics(id, spec)` | the idea is a force, a limit or a capacity: push, pour, fill, overflow | a prediction MCQ before it |

**Motion and simulation** (kit 2.2) sit on top of any 3D style:

| Use | When the idea is… | Example |
|---|---|---|
| `k.replay` | a process with steps and a changing state: follow one thing through it. **Always voiced**: one narrated line per step (kit.md#replay) | a request going model → tool → result → model; a reaction step by step |
| `k.narrate` | best explained by showing while telling: a guided look the learner can pause and turn | "Watch the loop" with the voice pointing at each part |
| `k.narrate` + shots (kit 2.7) | a journey through the model: the camera pushes in, orbits and rides a path as the voice names each part (kit.md#cinema) | one lap of the loop track, filmed station by station |
| `k.physics` | cause and effect with forces: drop it, tilt it, push harder | friction on a slope, momentum, stacking, collisions |
| `k.field` | something flowing or spreading: currents, fields, heat, data | magnetic field lines, convection, traffic through a network |

Predict first, as always: ask "what happens if you tilt it to 20°?" before the slider moves. A replay's
"what changed" line is the lesson. Name the state keys in the learner's words.

**Variety rule.** A lesson with 3 or more views uses at least 2 styles, and it changes style where the
job changes. A typical lesson: Explore in blueprint, the tour as a kinetic flow, Change it as a physics
playground, Build it in blueprint or clay. Keep one style across views that follow the *same* model
step by step (Explore then Tour of one object), because changing the look mid-object breaks continuity.
Never change style only for the sake of variety. When every view shares one style on purpose, say why in
`<meta name="learn3d-style-note" content="…">`; otherwise `L3 check` warns.

**Colour rule: semantic tokens first, brand accents for emphasis.** Colour what a thing *is* with the semantic
tokens (`--skin-1…10`, `--hair-1…6`, `--fabric-1…4`, `--wood`, `--metal`, `--paper`, `--floor`, `--wall`, `--glass`,
kit.md#people): people get real skin, hair and clothes, rooms get floors and walls. Keep the brand accents
(`--accent`, `--accent-2` … `--accent-6`) for emphasis: the part the voice names, the thing the lesson is about, at
most 4 in one view, each explained by a key. Hex only for colours that mean something physical (the Sun, blood,
leaves). Every style remaps tokens into its own balanced band (semantic ones only about a third of the way, so skin
stays skin), and keeps page surfaces neutral. Risograph prints only with the lesson's accent hues.

**Dressing rule.** A scene of a place is furnished: a room shell (floor, walls, a door, a sign), a chair at every
table, at least three props that belong there, and people built with `k.person` / `k.crowd`, so a group is diverse by
default (skin tones across the whole ramp, hair, clothing, build, age, a mobility aid). Anything mechanical moves.

**Not for 2D views:** `.l3d-find` and `.l3d-build` work only in 3D views. A flow's challenge is its tour,
or a prediction MCQ before it. `studio`, the v2 glass look, is the default for older lessons only. New
lessons pick from the seven.

## Lesson anatomy (the template's order)

| # | Screen | Contents | 3D | Voiced beat |
|---|---|---|---|---|
| 1 | Start | Hero, mission tie, outcomes, audio card | — | — |
| 2 | Guess first | Pretest 2–4 MCQs | — | — |
| 3 | The one idea | The sentence, ≤ 100 words | — | — |
| 4 | **Explore it** | The hero model; tap parts; play if it moves | view 1 | **Hook** (20 s establishing look) |
| 5 | **Every angle** | Guided tour through 3–6 perspectives | view 2 | **Tour** (replay or walkthrough with shots) |
| 6 | **Change it** | Predict MCQ, then a slider/toggle on a model | view 3 | **What if** (25 s, after the prediction) |
| 7 | **Build it** | Take it apart and rebuild, and/or find a part | view 4 | **Process** (a replay, when the idea is a sequence) |
| 8 | Explain it | Self-explanation of what the models showed | — |
| 9 | Check | Recall, MCQs, interleaved review | optional find |
| 10 | Go further | 2–4 verified videos, primary source, tool links (PhET etc.) | — |
| 11 | Finish | Built by learned.js | — |

Adapt the middle four to the topic: a structure-heavy topic may explode and slice
instead of using a slider; a process-heavy one may animate in Explore and build in
order. Keep 8–15 screens and 12–20 minutes; a short course keeps short lessons, a long one adds lessons, not views.
Quick mode: Explore + one of the others, 2 voiced beats.

## Voiced beats  {#beats}

A **voiced beat** is a short two-host walkthrough or replay on a 3D view: 20–40 seconds, 3–6 cues, one camera shot
per cue, one segment per cue, one title card. The budget is **at least one beat every 2–3 screens: 5 in a 15-screen
lesson** (`L3 check` warns below screens ÷ 3; quick mode needs 2). Beats share the lesson's 3–4 views: a view can carry
several (`k.narrate` / `k.replay` called more than once, with a chapter switch), so the budget never adds WebGL views.

| Beat | Where | What it does |
|---|---|---|
| Hook | Explore | A slow establishing look at the hero model, one question it answers |
| Tour | Every angle | Part by part, with push and orbit shots and title cards |
| What if | Change it | After the learner predicts: what the change does, said and shown |
| Process | Build it, or wherever a sequence lives | A replay: one step per line, what changed |
| Recap | Explore again, or the last 3D view | A re-walk with different shots, the takeaway in one line |

Generate them, don't hand-build them: `L3 walk NN <view> --pattern stations` writes the cue block and the
Jenny/Kyle script skeleton together from the view's key, and `L3 walk NN --build` makes all of a lesson's audio in one
run. Every line is still a checked claim. Every beat names its `concept`, so a weak concept can point back to its beat.
Never on the riso style.

## The narration

The audio describes what the learner would see ("in the model, look at Earth in June
from the side…") so it works on its own, while walking. It never says "click".
It says only what the ledger has checked.
