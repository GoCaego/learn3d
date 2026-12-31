# Interview, research and map

The setup session for a new course. Budget: interview 1 round, research ~10 min,
brand ~5 min, then Lesson 01.

## The interview — one round, at most 4 questions

Use a single `AskUserQuestion` call. Never a second interview round, except **round two** below,
which only a purpose other than curiosity gets. Two later single questions are part of setup, not a second round: the prerequisite tick
(research and map §6) and the brand preview's "Keep this look?" (brand.md §8).

Before asking, run `L homes` (read-only) to list existing Obsidian vaults from
`~/Library/Application Support/obsidian/obsidian.json`. Never write to that file.

Ask these in all three languages, worded as in [Three languages](#languages) below.

| # | Header | Question | Options (2–4; "Other" is automatic) |
|---|---|---|---|
| 1 | Purpose | "What is this course for?" | *Curiosity* (no exam, no deadline) · *School or college* · *A certification* · *Work training or a career step*. Their "Other" text is the gold: it becomes the mission, and the purpose is then `other` |
| 2 | Level | "Where are you starting from?" | *Brand new* · *I know the basics* · *Comfortable, want depth* · *Expert in a neighbouring field* |
| 3 | Size | "How big should this be?" | *Short course (3–4 lessons)* · *Full course* · *Just one lesson*. Mark *Short* "(Recommended)" for curiosity, *Full* for a certification or a class with an outline to cover |
| 4 | Home | "Where should the course live?" | *Folder on my Desktop (Recommended)* · *New Obsidian vault on my Desktop* · *Inside my vault "{most recent vault name}"* (add a second detected vault as the 4th option if one exists) |

### Three languages: every onboarding question in English, Spanish and French  {#languages}

Every question the setup asks (round one, round two, the prerequisite tick and the brand preview's "Keep this look?")
shows **the same question in English, Spanish and French**, so a learner who reads any of the three can answer. Write it
exactly this way:

- **Question**: the three versions on one line, separated by ` · `, English first.
- **Option label**: the three short forms separated by ` · ` (at most 5 words in all; drop words before dropping a language).
- **Option description**: the three versions separated by ` · `.
- **Header** (12 characters at most): English only; it's a chip, not the question.
- Add "(Recommended)" (English only) to the end of the recommended label, as usual.
- Questions written for this learner (round two's "Which one?", a prerequisite's name) follow the same rule: write all three.
- The answer counts the same whichever language the learner reads; their "Other" text is used in their own words.

Round one, word for word:

| # | Header | Question | Options: label (description) |
|---|---|---|---|
| 1 | Purpose | What is this course for? · ¿Para qué es este curso? · À quoi sert ce cours ? | **Curiosity · Curiosidad · Curiosité** (No exam, no deadline · Sin examen ni fecha límite · Ni examen ni échéance) · **School · Estudios · Études** (School or college · Escuela o universidad · École ou université) · **Certification · Certificación** (A certification exam · Un examen de certificación · Un examen de certification) · **Work · Trabajo · Travail** (Work training or a career step · Formación laboral o un paso en tu carrera · Formation professionnelle ou étape de carrière) |
| 2 | Level | Where are you starting from? · ¿Desde dónde empiezas? · Quel est ton point de départ ? | **New · Nuevo · Débutant** (Brand new to it · Totalmente nuevo en el tema · Tout nouveau sur le sujet) · **Basics · Lo básico · Les bases** (I know the basics · Conozco lo básico · Je connais les bases) · **Depth · Profundizar · Approfondir** (Comfortable, I want depth · Me defiendo, quiero profundizar · À l'aise, je veux approfondir) · **Expert · Experto · Expert** (Expert in a neighbouring field · Experto en un campo cercano · Expert d'un domaine voisin) |
| 3 | Size | How big should this be? · ¿Qué tamaño debe tener? · Quelle taille pour ce cours ? | **Short · Corto · Court** (3–4 lessons · 3–4 lecciones · 3–4 leçons) · **Full · Completo · Complet** (A full course, 8–16 lessons · Un curso completo, 8–16 lecciones · Un cours complet, 8–16 leçons) · **One · Una · Une** (Just one lesson · Solo una lección · Une seule leçon) |
| 4 | Home | Where should the course live? · ¿Dónde guardamos el curso? · Où ranger le cours ? | **Desktop folder · Carpeta · Dossier** (A folder on my Desktop · Una carpeta en mi Escritorio · Un dossier sur mon Bureau) · **New vault · Nueva bóveda · Nouveau coffre** (A new Obsidian vault on my Desktop · Una nueva bóveda de Obsidian en mi Escritorio · Un nouveau coffre Obsidian sur mon Bureau) · **{vault name}** (Inside my vault "{name}" · Dentro de mi bóveda "{name}" · Dans mon coffre « {name} ») |

Later single questions: **"Tick what you already have. · Marca lo que ya tienes. · Coche ce que tu as déjà."** and
**"Keep this look? · ¿Mantener este diseño? · Garder ce style ?"** with *Looks great · Me encanta · Parfait* / *Change it · Cambiarlo · Le changer*.

### Round two: only when the purpose needs it

Curiosity skips this. Any other purpose gets **one more `AskUserQuestion` card** right after round one (this is
the one exception to "one round"). Each question offers the likely answers and leaves "Other" for the real one.

| Purpose | Questions (≤ 4) |
|---|---|
| A certification | **Which one?** (the certifying body and the exact credential, e.g. "ASQ Certified Six Sigma Black Belt"; offer the 2–3 you think they mean) · **When is the exam?** (*Under a month* · *1–3 months* · *Later* · *No date yet*) · **What's the goal?** (*Pass* · *Pass with margin* · *Master it for work*) · **Do you have material?** (*Yes, I'll put files in materials/* · *Yes, links* · *No*) |
| School or college | **Which level and subject?** (*High school* · *College* · *Graduate*, plus the class) · **Is there a syllabus or exam?** · **When does it matter?** · **Do you have material?** |
| Work training or a career step | **What's the job or the skill?** · **Is there a standard?** (a company procedure, a regulation, a framework) · **Who checks it?** (*Nobody* · *A manager* · *An audit or test*) · **Do you have material?** |

Flags: `--purpose certification|school|work|other --credential "<exam, class or standard>" --exam-date "<as said>" --target "<goal>"`.
A purpose other than curiosity makes `COVERAGE.md` (below). "Yes, I'll put files in materials/": scaffold first, tell the learner
the folder's path, and wait for them to say it's there before researching.

### The learner's material

`L new` always makes `materials/` (with a README the learner can read). Read everything in it before researching:
PDFs with Read (page by page), Word and Pages with `textutil -convert txt` (built into macOS), PowerPoint and Keynote
exports as their slide text, Markdown and text as they are, and every link in a `links.md`. It shapes the syllabus,
the examples and the course's vocabulary. **Authority:** the certifying body's outline and primary sources rank first;
where the learner's material disagrees, the lesson says so and the ledger records both. Claims drawn from it are cited
as `materials/<file> p.N` and marked *learner material*. It never leaves the Mac.

### Coverage: say how much of the outline the course can really teach

For a certification, a class with a syllabus, or a job standard, **the official outline is the skeleton**: find the
certifying body's own body of knowledge or exam outline (its site, its PDF; never a prep company's summary), and
build the syllabus from its sections. Then fill `COVERAGE.md` (from the template): one row per outline section with its
weight (the exam's question counts when the body publishes them, else equal), the lessons that teach it, and a status:
**covered** (taught, every claim sourced and checked) · **partial** (the untaught subsections named) · **not sourced**
(no source good enough; name what would unlock it, e.g. the official handbook or the learner's notes). Put the weighted
percentage in the `coverage:` property (partial counts as half). Show the table to the learner **before Lesson 01**, in one
message, with the number first. Never claim more than was checked; update it whenever a lesson ships. For an exam, the
last module is a full practice run against the outline.

Rules:

- **The home answer is the permission** to create the Desktop folder or the
  subfolder in the chosen vault. Do not ask again.
- If the learner picked *New Obsidian vault*, tell them once: a brand-new vault
  needs a one-time **Obsidian → Open folder as vault** click; nothing can do that
  for them.
- **The learner's world.** Pull concrete context from the answers, from memory
  you already hold about this person, and from the "Other" text: job, hobbies,
  city, tools they use, the project they named. That is where every example in
  the course comes from (brand.md). Write it into NOTES.md under *Learner's world*.
- If the "why" is vague ("just curious"), that is a fine mission — say so, and
  make *curiosity → can explain it to a friend* the success criterion.
- **A missing answer** (skipped, blank "Other", or a question you could not ask)
  gets a default, stated to the learner in one line, e.g. "No level given, so I'm
  starting from the basics." Defaults: Purpose → curiosity (above) · Level → *Brand
  new* · Size → *Short course* · an unanswered prerequisite → **unticked** (a
  primer costs a minute; a missing prerequisite costs the lesson) · no answer to
  "Keep this look?" → keep it. **Home has no default**: it is the permission to
  write, so if it is missing, ask that one question again before scaffolding.

Map answers to `L new` flags (they fill MISSION.md, NOTES.md and `course.json`;
a flag left out leaves a `FILL`, or "the learner", for you to replace):

| Answer | Flag |
|---|---|
| Course name (brand.md §1) and the topic as typed | `--title "<Course Name>" --topic "<topic>"` |
| Purpose (question 1) | `--purpose curiosity\|school\|certification\|work\|other`, and `--why "<their words>"` |
| The mission headline you draw from it: a concrete outcome | `--mission "<Explain to my kid why a rocket works in space>"` |
| Level (question 2) | `--level "<their answer>"` |
| The learner's name, if you know it | `--learner "<name>"` (default "the learner") |
| Short / Full / One | `--size short` / `full` / `single` (3–4 / 8–16 / 1 lessons) |
| Folder on Desktop | `--home folder` (path `~/Desktop/<Course Name>`) |
| New vault | `--home vault` (same path, plus `.obsidian/`) |
| Inside vault V | `--home existing --vault "<V path>"` (path `<V>/<Course Name>`; homes.md) |

**Decide the course name before scaffolding** (brand.md §1, takes a minute) so
the folder is created once with its final name. The rest of the brand step
comes after research.

## Research and map

Deep research happens **once, here**, so each later lesson is fast.

1. **Find trusted sources** with WebSearch/WebFetch. Priority: primary sources
   (agency, standards body, original paper, official docs), university courses
   (MIT OCW, open textbooks like OpenStax), recognised experts, then high-quality
   explainers. Skip marketing dressed as education. Never trust parametric
   knowledge for a fact, number, name or date.
2. **Write `Guide - Table of Contents.md`** — the canonical numbering: modules →
   sections → which lesson teaches each. This is the research saved as source.
   Do not write every `Guide - Module N.md` now; each is written the session
   the course reaches that module (formats/GUIDE-FORMAT.md). Save what you found
   per module as source notes inside the TOC so nothing is re-searched.
3. **RESOURCES.md** — only entries you opened and checked (formats/RESOURCES-FORMAT.md).
4. **Syllabus in `.learned/course.json`** —
   `syllabus.modules[]: {n, title, lessons[]: {nn, title, slug, idea}}`, where
   `idea` is the lesson's one idea in a sentence. The exact shape, with a full
   example, is [formats/COURSE-JSON-FORMAT.md](formats/COURSE-JSON-FORMAT.md).
   `L home` renders the index, START HERE and (vault mode) the Canvas map from
   it. Edit the JSON directly; keep `nn` two-digit and `slug` dash-case.
5. **Size it to the answer**: short = 3–4 lessons, single = 1, full = 8–16 in
   2–5 modules. One idea per lesson. Order by dependency, not by the source's
   chapter order.
6. **Prerequisites** — propose 2–3 things the course assumes. Ask with one
   `AskUserQuestion` (`multiSelect: true`): "Tick what you already have. · Marca lo que ya tienes. · Coche ce que tu as déjà." (each prerequisite in all three, #languages) Every
   unticked prerequisite becomes **pre-training**: a short primer screen at the
   start of the first lesson that needs it, and a 🔴 row in GAPS.md until a
   question on it is answered correctly. Unanswered counts as unticked. Record
   them in `course.json → prerequisites[]` as `{id, title, ticked}`
   (formats/COURSE-JSON-FORMAT.md).

Then go to brand.md.
