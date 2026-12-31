# Brand step

Every course gets its own identity, so it feels made for this topic and this
learner rather than a template. Budget: ~5 minutes. Everything lives in **one
`theme.css` of tokens** that every component reads — never style a lesson inline.

## 1. Name

A short course name (2–4 words) that fits the topic's culture, not a generic
"Intro to X". Rocket science → *Escape Velocity*. Sourdough → *Wild Yeast*.
Music theory → *Circle of Fifths*. The folder is named after it.

## 2. Logo — Claude-drawn SVG

Write `Lessons/attachments/assets/logo.svg` by hand:

- `viewBox="0 0 64 64"`, a **simple geometric mark** built from 2–6 shapes that
  says something true about the topic (an orbit ellipse cut by a trajectory; a
  sound wave folding into a circle).
- Two colours max, written as **`currentColor`** and **`var(--brand-2, #hex)`**
  so it re-colours with the theme and in dark mode.
- Must read at 24 px (top bar) and at 512 px (cover art). No text in the mark;
  the wordmark is HTML.
- Optional `media/cover.png` for audio cover art: `L cover` renders logo + name.

## 3. Palette — tokens in `theme.css`

Copy `components/theme.css` (already copied by `L new`) and replace values only.
Never rename or delete tokens; `learned.css` depends on them. **Write every
colour token as `#rgb` or `#rrggbb`**: `L check` reads only those, and reports
an `rgb()`, `hsl()`, `oklch()`, named or 8-digit value as an error (`--shadow`
and `--motif` are not colour tokens and keep their own syntax).

| Token | Role | Rule |
|---|---|---|
| `--bg`, `--surface`, `--surface-2` | page, cards, insets | `--bg` is near-neutral; tint toward the brand hue by 2–4% |
| `--rule` | hairlines and borders | a quiet step from `--surface`; no contrast rule |
| `--ink`, `--ink-soft`, `--ink-faint` | text tiers | see the pairs below; `--ink-faint` labels small text, so it needs the full 4.5:1 |
| `--brand`, `--brand-2`, `--on-brand` | identity colour, its partner, text on it | `--on-brand` on `--brand` ≥ 4.5:1 |
| `--accent-1 … --accent-6` | one per lesson (`<html data-accent="N">`) | distinct hues, same family feel; see the pairs below |
| `--on-accent` | text and icons on accent fills (buttons, the play button, step numbers) | ≥ 4.5:1 on every accent |
| `--good`, `--bad`, `--warn` (+ `-bg`) | feedback | keep conventional hues; tune to the palette |
| `--font-display`, `--font-body`, `--font-mono` | type | see §4 |
| `--radius`, `--radius-lg`, `--shadow` | shape | sharper radii for technical topics, softer for crafts |
| `--motif`, `--motif-opacity` | hero background pattern, and how strongly it shows | see §5 |
| `--skin-1…10`, `--hair-1…6`, `--fabric-1…4`, `--wood`, `--metal`, `--paper`, `--floor`, `--wall`, `--glass` | semantic materials for 3D scenes (learn3d kit 2.11): people, clothes, rooms, props | keep skin a full light-to-deep ramp in both modes; floor, wall, paper, metal and glass dim in dark. Optional: the kit has defaults |

**The pairs `L check` measures**, in light and in dark, failing the theme on any miss:

| Text or mark | On | Needs |
|---|---|---|
| `--ink` | `--bg`, `--surface` | 7:1 |
| `--ink-soft` | `--bg` | 4.5:1 |
| `--ink-faint` | `--bg`, `--surface`, `--surface-2` | 4.5:1 |
| `--on-brand` | `--brand` | 4.5:1 |
| each `--accent-N` | `--bg` | 3:1 |
| `--on-accent` | each `--accent-N` | 4.5:1 |
| each accent as small text (`learned.css` mixes it 70% with 30% `--ink`) | `--bg`, `--surface`, and the accent's soft tint (12% accent over `--surface`) | 4.5:1 |

**Both modes.** Fill the light values in `:root` and the dark values in the two
dark blocks (the `prefers-color-scheme` block and `[data-theme="dark"]` must
match; `L check` compares them). Dark is not inverted light: darken `--bg` to a
deep tinted neutral and lift accents ~10% in lightness.

**Lesson accents.** Lesson N uses `data-accent="((N-1) mod 6)+1"` unless a
lesson's content argues for a specific one. The accent colours the progress bar,
buttons, eyebrow and scene highlights for that lesson only.

## 4. Fonts

Google Fonts only (free, allowed in artifacts), loaded by the `@import` at the
top of `theme.css` with `display=swap`; system stacks follow as fallbacks so an
offline lesson still looks right. Pick **one display + one body + one mono**
that fit the topic:

| Topic feel | Display | Body |
|---|---|---|
| Technical / space / engineering | Space Grotesk, Chakra Petch | IBM Plex Sans |
| Science / academic | Fraunces, Newsreader | Source Serif 4, Literata |
| Craft / food / making | Bricolage Grotesque, Recoleta-like (Young Serif) | Work Sans |
| History / humanities | Cormorant, Playfair Display | EB Garamond, Crimson Pro |
| Music / art | Syne, DM Serif Display | DM Sans |
| Code / data | JetBrains Mono (display), Inter Tight | Inter |

Body text ≥ 17 px equivalent, line-height ≥ 1.55, measure ≤ 68ch (learned.css
handles this — just pick legible faces).

## 5. Motif

One recurring visual idea, defined once as `--motif` (an inline SVG data URI
used as a subtle hero background) plus the logo's shapes reused in scene
illustrations. Rocket science: star-field dots + a dashed trajectory arc.
Sourdough: soft bubble circles. Colours inside the data URI are written
`%23rrggbb`.

**`--motif-opacity` sets how strongly the motif shows** behind the hero (the
opacity of the whole pattern; the hero also fades it out toward the bottom
right). The default theme ships `0.2` in light and `0.16` in dark: at those
values even the default motif's strongest dot leaves the eyebrow, title and
subtitle at their full contrast. Stay at or below `0.2`. At `0.2` a star field
with dashed arcs still sits quietly behind the hero text; at `0.55` the same
pattern ran through the eyebrow line. Go lower (0.08–0.12) for a pattern that
is dense, bold or large. The test is the phone and dark screenshots of screen
1: if a dot or line catches the eye through any text, lower the token or thin
the pattern. `L check` does not measure the motif, so look. `brand.html`
previews it at the same value.

## 6. Examples from the learner's world

Write 5–8 concrete hooks into NOTES.md → *Learner's world* (job, city, hobbies,
tools, the project they named). Every lesson's worked example and at least one
question use one of them. "A fire extinguisher on a skateboard" beats "an
object of mass m". Rotate them; never the same hook twice in a row.

## 7. Obsidian theme snippet (vault modes)

`L new` copies `templates/obsidian/learned-theme.css`. Replace its hex values with
the theme's (`--brand`, `--bg`, `--ink`, fonts). It maps the brand onto Obsidian's
own variables (`--interactive-accent`, `--text-accent`, heading colours) for
light and dark. New-vault mode has it switched on already in
`.obsidian/appearance.json`.

## 8. Preview — one screen, before the first lesson

`L new` copies `templates/brand.html` to `Lessons/attachments/brand.html`. It
reads `theme.css` and `logo.svg`, so you only replace its `FILL` text: the
tagline, a headline, a body paragraph and a formula or code sample (in the
display, body and mono faces), a sample Lesson 01 question with its right
answer, two misconceptions and the why, and three learner-world examples.
`L check` reports any `FILL` left in it: a warning before the first lesson
exists, an error after. Then:

1. `L verify brand` — screenshots light, dark and phone.
2. **Look at the screenshots.** Fix contrast, crowding, a logo that reads badly small.
3. Open it for the learner and ask one question: "Keep this look? · ¿Mantener este diseño? · Garder ce style ?" (buttons:
   *Looks great · Me encanta · Parfait* / *Change it · Cambiarlo · Le changer*; interview.md#languages). One revision round at most; then build Lesson 01.
