# Examples

- `seasons-lesson.html` — a finished /learn3d lesson, *Why Summer Isn't About Distance*
  (course "Tilted Light"). Rebuilt on kit 2.2: Clay for the orbit views, Blueprint for the measuring view. Four views: Explore (space stage, tappable parts, play a year),
  Every angle (5-step tour with tour-only views), Change it (predict → slider, preset
  buttons, live readout), Build it (take apart and rebuild + find-the-part).
  Built and checked 2026-10-30: `learn3d self-test: OK`, pointer-drag probe 4/4 placed,
  phone/dark screenshots looked at, published one-file copy also OK.
- `seasons-claims.md` — its fact-check ledger after the independent pass (22 text
  claims, 8 geometry claims; the pass found 1 wrong source number and 7 mismatched
  sources, all corrected).
- `seasons-segments.json` — its narration (Kokoro, 98.4% transcribed back).
- `styles-fixture.html` — all seven styles on one page (clay, diorama, holo, blueprint, riso, a kinetic
  flow, a physics playground), the same small machine in each. Copy into a 3D course and `L3 verify` it
  after any kit change; look at the light and dark screenshots.
- `motion-fixture.html` + `motion-walk-segments.json` — a step-through replay (model → tool → result →
  model, with what changed) and a narrated walkthrough. Build the narration with audio.py first.
- `sim-fixture.html` — a Rapier sandbox (tilt, push, grab and throw) and three GPU particle fields (curl in
  hologram, stream in blueprint, vortex in riso).
- `people-fixture.html` (kit 2.11) — a furnished polling room (`k.room` with door, window and sign, `k.table` with
  chairs, booths, props), a seeded diverse `k.crowd`, seated people, a wave pose and a wheelchair user; then a replay
  whose steps carry camera shots (push, orbit, move) with `k.walk`, plus a second voiced piece on the same view (the
  chapter switch). Re-test people, chairs, dark mode and replay shots with `L3 verify` after any kit change.
- `kit-fixture.html` — a one-screen page that exercises explode, slice, X-ray, a
  snapping drag, a toggle, find-by-tap and a 5-step tour. To re-test the kit, copy it
  into any 3D course's `Lessons/attachments/` and run `L3 verify <path>`.

These pages expect to live in a course's `Lessons/attachments/` (they load `assets/…`).
