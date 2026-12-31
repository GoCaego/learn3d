# The 3D kit — `L3D`

`assets/learn3d.js` (an ES module) wraps Three.js 0.170 so a lesson only builds its
models. It runs on top of learned.js: views mount the first time their screen is
shown (`Learned.whenVisible`), follow the theme (light/dark, accent), respect reduced
motion, pause when off-screen, and emit scored answers with `Learned.emit`.

The template already has the `<head>` lines (importmap → `assets/learn3d.css` →
`<script type="module" src="assets/learn3d.js">`). Lesson code goes in **one
`<script type="module">` at the end of `<body>`**; modules run in order, so `L3D` is
ready. It may `import` any other `three/addons/…` module it needs.

## A view = markup + `L3D.view(id, builder, opts)`

```html
<div class="l-3d" data-l3d="heart" data-height="380" aria-label="A human heart, cut open">
  <dl class="l3d-key">                         <!-- names + sourced facts for tappable parts -->
    <dt data-part="lv">Left ventricle</dt><dd>Thickest wall; pumps blood to the whole body.</dd>
  </dl>
  <ol class="l3d-steps">                       <!-- optional guided tour -->
    <li data-view="reset">Caption…</li>
    <li data-view="inside" data-cut="0.5" data-focus="lv">Caption…</li>
  </ol>
  <div class="l3d-find" data-id="f1" data-answer="lv">   <!-- optional scored question -->
    <p class="l-q">Tap the chamber that pumps blood to the body.</p>
    <div class="l-why"><p>Why…</p></div>
  </div>
  <div class="l3d-build" data-id="b1">                   <!-- optional scored rebuild -->
    <p class="l-q">Take it apart, then put every part back.</p>
    <div class="l-why"><p>Why…</p></div>
  </div>
</div>
```

```js
const { THREE } = L3D;
L3D.view('heart', (k) => {
  const lv = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), k.mat('--accent-2'));
  k.part('lv', lv);                       // tappable, labelled, highlighted, in "All parts"
  k.views({ inside: { pos: [0, 0, 3], target: [0, 0, 0], label: 'Inside' } });
}, { explode: true, cut: { axis: 'x', label: 'Slice' }, xray: true });
```

The builder may be `async`. Without `opts.camera` the kit frames the whole model.

### Options (third argument)

| Option | Effect |
|---|---|
| `camera: { pos, target, fov }` | Starting camera (also the Reset view). On screens narrower than 16:10 the kit widens the FOV to keep the same horizontal framing |
| `space: true` | Dark starry stage whatever the theme (astronomy, physics in vacuum) |
| `explode: true` | "Explode" slider: parts move along `part.explode` vectors (or away from the centre) |
| `cut: 'x' \| {axis, label}` | "Slice" slider: a clipping plane sweeps through the model |
| `xray: true` | "X-ray" button: every part but the selected one turns ghostly |
| `labels: false` | Part labels start hidden (Labels button still there). They also start hidden on stages under 560px wide with more than 5 labelled parts |
| `autoRotate: true` | Slow turn until the learner touches it (off under reduced motion) |
| `play: false` | Animation (`k.tick`) starts paused; it always does under reduced motion |
| `startApart: true` | A `.l3d-build` starts scattered (use when the assembled model would give the answer away) |
| `hint: '…'` | Replace the "Drag to turn…" hint |
| `exposure: 1.05` | Tone-mapping exposure |

### The kit `k` handed to the builder

| Call | Does |
|---|---|
| `k.THREE`, `k.scene`, `k.camera`, `k.controls`, `k.renderer`, `k.root`, `k.lights.{hemi,key,rim}` | Raw Three.js access. Put models in `k.root` (the kit frames, explodes and slices `k.root`). For a scene lit by one source (the Sun), dim the lights and set `k.scene.environment = null` |
| `k.mat(color, opts)` | `MeshStandardMaterial`. `color` is a theme token that **re-tints on theme change**: a semantic token for what a thing is made of (`'--skin-1…10'`, `'--hair-1…6'`, `'--fabric-1…4'`, `'--wood'`, `'--metal'`, `'--paper'`, `'--floor'`, `'--wall'`, `'--glass'`, kit 2.11) or a brand accent for emphasis (`'--accent'`, `'--accent-1'…'--accent-6'`, `'--brand'`, `'--good'`…); or a hex/number for colours that mean something physical (the Sun, blood, leaves) |
| `k.glass(color, opacity)` | Transparent material for shells and containers |
| `k.color(spec)` | A `THREE.Color` from a token or any CSS colour |
| `k.part(id, obj, {name, info, label, labelAt, explode})` | Registers a tappable part. Name/info come from the `.l3d-key` `dt[data-part=id]`/`dd` (preferred: the facts stay in the HTML for the fact-check and for no-JS). `labelAt` is local to `obj`; `label: false` hides its pin; `explode: [x,y,z]` is its offset at full explode. Parts get their own material copies. Nested parts work (tapping the inner one selects it) |
| `k.label(at, text, {kind})` | A text pin (CSS, always crisp). `at` is a position or an object to attach to. `kind: 'note'` (quiet, not tappable), `'axis'` |
| `k.arrow(from, to, {color, radius})` | A solid arrow (vectors, forces, flow) |
| `k.line(points, {color, dashed})`, `k.tube(points, {radius, color, closed})` | Paths, orbits, field lines |
| `k.grid(size, divisions)`, `k.axes(len, {names})` | Ground grid in `--rule`; x/y/z arrows with labels |
| `k.views({ name: { pos, target, label, button } })` | Camera presets. Each gets a toolbar button unless `button: false` (tour-only views that need the model in a certain state) |
| `k.goView(name)`, `k.select(id)`, `k.setExplode(t)`, `k.setXray(on)`, `k.play(on)` | Drive the view from code (tour hooks, buttons) |
| `k.tick((dt, t, k) => …)` | Per-frame animation while playing; adds Play/Pause |
| `k.onStep(n \| '*', (k, n) => …)` | Runs when the tour enters step `n`. Steps can be entered backwards: set state, don't accumulate it |
| `k.animate((t, eased) => …, seconds, ease)` | A promise-returning tween; jumps to the end under reduced motion. `ease` is a name from `k.ease` (kit 2.11, #motion) or a function; default `inOut` |
| `k.slider({label, min, max, step, value, unit, format, onInput})` | A labelled slider under the stage; returns `{value, set(v)}`. `onInput` runs once at start |
| `k.toggle({label, value, onChange})`, `k.button(label, fn)` | Toggle and plain buttons under the stage |
| `k.drag(obj, {plane: 'camera'\|'xz'\|'xy'\|'yz', snap, min, max, onMove, onDrop})` | Make an object draggable (beats orbiting) |
| `k.slot(partId, target, {tol, start, plane})` | A place for a part in the `.l3d-build` challenge; `target` defaults to where the part was built, `start` is where "Take it apart" puts it (default: a ring around the model). Slot parts must be direct children of `k.root` |
| `k.on('select' \| 'step' \| 'answer' \| 'built' \| 'theme', fn)` | Events |

### Tour step attributes (`ol.l3d-steps > li`)

`data-view="name"` · `data-focus="part-id"` (empty clears) · `data-explode="0..1"` ·
`data-cut="0..1"` or `"off"` · `data-xray="on|off"`. The `li` content becomes the
caption; anything else goes in `k.onStep`.

### Scored challenges

- `.l3d-find[data-id][data-answer=partId]`: "Answer: tap the part", then the next
  part tapped (in 3D or in *All parts*) is the answer. First attempt scored 1/0,
  logged as `mcq`.
- `.l3d-build[data-id]` + `k.slot(...)` per part: "Take it apart" scatters the slot
  parts; dropping a part within `tol` of its target snaps it; dropping it on another
  part's empty slot counts a wrong try and bounces it back. Score 1 (no wrong tries),
  0.5 (1–2), 0 (more, or "Show me"), logged as `match`.

## v2 look and feel (kit 2.0)

Every view now renders with studio lighting, soft shadows on a fading grid floor,
selective bloom (only glow finishes, `k.flow` particles and stars glow) and rim-lit
materials. Parts animate in, lift on hover, and the camera flies to a part on
double-tap or the card's **Focus** button. Controls float on the stage as glass:
view chips (top-left), the dock (bottom), and `k.status` (top-centre). Lesson pages
carry `class="l3d-page"` on `<html>` for the modern page layer.

| Call / option | Does |
|---|---|
| `k.mat(color, { finish })` | `satin` (default) · `matte` · `gloss` · `metal` · `glass` · `holo` · `glow`. Extra: `glow: 2.6` (bloom strength), `rimColor: '--token'`, `rim`, `rimPower` |
| `k.glow(color, strength)`, `k.glass(color, opacity)` | Shortcuts for the glow and glass finishes |
| `k.box(w, h, d, { color, finish, radius, material })` | A rounded box (premium edges) |
| `k.flow(points, { count, size, speed, color, glow, closed })` | Glowing particles streaming along a path (data, current, blood). Runs unless reduced motion |
| `k.status(html)` → `{ set(html) }` | A live readout pill pinned to the top of the stage (use instead of a 3D label for slider results) |
| `k.focus(id)`, `k.ambient(fn)` | Fly to a part; per-frame motion that runs even when paused (unless reduced motion) |
| `opts.bloom` (0.85), `opts.floor: false`, `opts.shadows: false`, `opts.intro: false` | Tune or switch off the glow, floor, shadows, intro |

Rules: animate a part's **children**, not the part object itself (the kit eases its
scale for hover). Long label names on phones: lay build pieces out in 2 columns.

## Patterns

- **Space scenes** (`examples/seasons-lesson.html`): `space: true`, a `PointLight` at
  the Sun with `decay 0`, `MeshBasicMaterial({ toneMapped: false })` for the glowing
  body, a sprite glow, kit lights dimmed, `scene.environment = null`.
- **Cause and effect** (seasons "Change it"): one function `set(v)` updates every
  mesh and the readout label from the slider value; preset buttons call `slider.set`.
- **Rebuild** (seasons "Build it"): ghost rings mark the slots, `start` positions in
  a row in front, `plane: 'xz'` for things that live on a plane.
- **Anatomy / machines**: `explode: true` with `explode` vectors chosen by hand so
  parts separate along the direction they assemble; `cut` for the inside; a tour
  that focuses each part in turn.
- **Molecules / lattices**: spheres (`k.mat('--accent-N')` per element, key says
  which colour is which) + cylinders for bonds; `autoRotate: true`; real bond angles
  in the ledger.
- **Graphs in 3D** (surfaces, vector fields): `k.axes`, `k.grid`, `ParametricGeometry`
  from `three/addons/geometries/ParametricGeometry.js`, a slider for the parameter.
- **Textures** come from a `<canvas>` (`THREE.CanvasTexture`), drawn in code: no
  image downloads.

## External models

Prefer models built in code: they're free, tiny, theme-aware and every proportion
is under your control. When a real scanned or detailed model is truly needed (a
skull, a cathedral), use only **CC0 / public-domain glTF** (e.g. NASA 3D Resources,
Smithsonian Open Access CC0, Poly Haven, Khronos sample models), save it under
`Lessons/attachments/models/`, load it with `GLTFLoader` from `three/addons/`, record
the source and licence in RESOURCES.md and the ledger, and keep it under ~5 MB.

## Other tools

A 3D lesson may still use /learned's tools (tools.md) for non-spatial parts:
KaTeX for equations, Mermaid for a flow, a `.l-scene` (learned.js's built-in timeline). Don't add p5.js or
JSXGraph next to 3D views on the same screen.

## Testing interactions

`L3 verify NN --play` runs `L3D.selfTest()` automatically. It checks drawing,
views, tour steps, part descriptions, sliders, finds and builds through the API.
A learner's **hand** (dragging, tapping in the canvas) is tested with a probe that
fires pointer events at projected screen points:

```js
// L3 verify 1 --play --probe "<this>"
Learned.go(6); await __lv.sleep(1500);
const v = L3D.views.build, k = v.k, T = L3D.THREE, cv = k.renderer.domElement;
const scr = (p) => { const r = cv.getBoundingClientRect(), q = p.clone().project(k.camera);
  return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; };
const fire = (type, pt) => cv.dispatchEvent(new PointerEvent(type, { clientX: pt.x, clientY: pt.y,
  pointerId: 1, pointerType: 'mouse', bubbles: true, buttons: type === 'pointerup' ? 0 : 1 }));
document.querySelector('.l3d-buildgo').click(); await __lv.sleep(300);
const a = scr(v.parts.jun.obj.getWorldPosition(new T.Vector3())), b = scr(new T.Vector3(-6, 0, 0));
fire('pointerdown', a);
for (let i = 1; i <= 8; i++) { fire('pointermove', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); await __lv.sleep(20); }
fire('pointerup', b); await __lv.sleep(100);
return v.state.build;   // expect placed: 1
```

`L3D.views[id]` exposes `state`, `parts`, `coverage()` (share of the canvas the
model covers), `goView`, `goStep`, `pick`, `setExplode`, `setXray`, `setCut`,
`scatter`, `solveBuild`. The headless browser renders slowly; the kit updates
matrices before every pick, so a probe needn't wait for frames.

## Performance

- ≤ 4 views per lesson; only the visible one renders.
- Spheres 32–48 segments, tubes ≤ 64; reuse geometries; no shadows (the
  environment light and the key light give enough depth).
- No post-processing, no `MeshPhysicalMaterial` transmission (slow on phones and in
  the software renderer `verify` uses).

## The kit is inlined in every lesson page

Chrome blocks `<script type="module" src>` on pages opened as files (double-clicked in
Finder, `file://`), which used to leave the 3D blank while the rest of the lesson worked.
So `L3 lesson`, `L3 kit`, `L3 check --fix` and `L3 verify` replace the
`<script type="module" src="assets/learn3d.js">` tag with a compacted inline copy:
`<script type="module" data-learn3d-kit="X.Y.Z">…</script>` in the `<head>`. It is
regenerated whenever the kit version changes. Never edit it by hand. When reading a
lesson to edit it, skip that block: it's ~50 KB of kit, not lesson code. Edit the
lesson's own module at the bottom of the page.


## Styles (kit 2.1)

`L3D.view(id, builder, { style })`, where style is one of `clay`, `diorama`, `holo`, `blueprint`, `riso`, or
`studio` (the default, the v2 look). The builder doesn't change: build with `k.mat('--accent-2')`,
`k.box(…, { color: '--accent-3' })` and so on, and the style restyles everything after the builder runs:

| Style | What it does to the scene |
|---|---|
| clay | matte materials, pastel band, soft key light, no grid (only the shadow) |
| diorama | flat shading, a 15° lens that reads as isometric, warm sun, sky tinted by `--accent-2`, no grid |
| holo | every mesh becomes a point cloud sampled from its surface (the mesh stays, invisible, so tapping still works), neon band, bloom, a scanner ring, dark backdrop in both themes |
| blueprint | translucent dark bodies plus edge linework (a light lattice on spheres, tori and cylinders), a drafting-grid backdrop, no shadows |
| riso | matte materials snapped to the lesson's accent hues, then a CMYK halftone screen on paper (both themes) |

Colours go through `L3D.tone(color, band)`, which keeps the hue and remaps saturation and lightness into the
style's band. Near-neutral colours and very dark or very light surfaces stay neutral. Re-tinting on a
light/dark switch keeps the style. Objects added after the builder returns are not restyled: build
everything in the builder. Mark an object `obj.userData.l3dNoStyle = true` to leave it as it is.

## 2D views (kit 2.1)

Same host markup as 3D (`<div class="l-3d" data-l3d="id">` with an optional `.l3d-key` and `ol.l3d-steps`),
the same stage, info card, tour stepper and lesson palette. `L3 check` counts them as views.

```js
L3D.flow('loop', {
  nodes: [{ id: 'model', label: 'Model', sub: 'decides', x: 45, y: 10, color: '--accent' }, …],  // x, y: 0–100
  edges: [['model', 'tools', { label: 'tool call' }], …],
}, { drag: true, packets: true });
```
Nodes drag, tap to open their `.l3d-key` card, and packets travel every edge. Tour steps take
`data-focus="node"` or `data-edge="from>to"`. Keep labels short: about 14 characters fit a box.

```js
L3D.physics('window', {
  zones: [{ id: 'ctx', label: 'Context window', x: 200, y: 140, w: 280, h: 230 }],   // 640×400 stage; open-top bins
  bodies: [{ label: 'prompt', color: '--accent', x: 300, y: 40, w: 90, h: 32 }],     // or r for circles; static: true
  spawn: { items: [{ label: 'file', color: '--accent-3', w: 80, h: 30 }], every: 800, max: 24, x: [240, 440] },
  meter: { zone: 'ctx', label: 'Used', overflow: 'fade-oldest' },                   // or 'none'
  onTick: (s) => `Used: <b>${Math.round(s.fill * 100)}%</b>`,                       // HTML for the status pill
});
```
Matter.js (MIT) loads from jsDelivr the first time a physics view mounts, so it needs internet like
Three.js does. A tap on a zone opens its `.l3d-key` card. Dragging and throwing use the mouse or touch.

`L3D.selfTest()` covers both types: it checks the view draws, every node or zone has a description, and
tour steps run. It reports each view's `style`, and `L3 verify` prints it as `id [style]`.
`examples/styles-fixture.html` has all seven on one page: copy it into any 3D course and run `L3 verify`
on it after changing the kit, then look at the screenshots in both themes.

Call every view with a literal id string (`L3D.view('explore', …)`), never a variable: `L3 check` reads the ids and styles from the page text.


## Kit 2.2: motion, simulation, offline

### Step-through replay: `k.replay({ steps, reset, hold, loop })`  {#replay}
A debugger for a process. Each step is `{ title, text, state, view, focus, glow, explode, xray, do(k, { instant }) }`.
`state` is merged step by step, and the bar shows **what changed** (`key old → new`, new keys, keys set to `null`).
Play, Back/Next and the scrubber are built in. A jump or scrub rebuilds from `reset(k)` and replays the earlier steps
with `instant: true`, so `do` must honour `instant` (pass it to `k.packet`/`k.animate`, which jump when it is true).
`k.packet(fromPart, toPart, { to, color, dur, instant })` sends a glowing packet along an arc and pulses `to` on arrival.
`k.pulse(part)` flashes a part.

**Every replay has a voice (kit 2.4).** Give it `audio: 'media/NNNN-slug-walk-<view>.m4a'`, built by audio.py from
`tools/lesson-audio/segments/NNNN-slug-walk-<view>.json` with one segment per step, ids `r1`, `r2`, … in step order (or set
`seg` on a step). Each line says that step out loud in the walkthrough voice ("Next, the stop check. Your code reads the stop
reason…"), so it adds to the caption rather than reading it. While playing, the voice drives the steps and the "what changed"
pills update as each line starts; Back, Next and the scrubber move the voice with them; pause resumes mid-sentence. Without
the audio (or before it is built) the replay falls back to timed holds and says so. `L3 verify` prints `replay N steps, voiced`.

### Narrated walkthrough: `k.narrate({ audio, cues, reset })`  {#narrate}
The narration's clock drives the scene. Write the walkthrough's own short script as a segments file
(`tools/lesson-audio/segments/NNNN-slug-walk-<view>.json`, `"out": "Lessons/attachments/media/NNNN-slug-walk-<view>.m4a"`)
and build it with `audio.py` (American voice `af_heart` by default). `chapters.js` then carries each segment's start time.
A cue is `{ seg: 'w2', at: 1.5, view, focus, glow, explode, xray, caption, do }`: `seg` plus `at` seconds into it, or an
absolute `t`. Cues fire as playback crosses them. Scrubbing rebuilds the scene to exactly that moment, and the learner
can turn the model mid-sentence. With no audio yet, the walkthrough runs on a silent clock and says so.

### 3D physics: `const P = await k.physics({ gravity })`  {#physics-3d}
Rapier (MIT), offline from the course copy. `P.body(mesh, { type: 'dynamic' | 'fixed' | 'kinematic', shape, mass, bounce,
friction })` returns a record. `P.ground(y)` adds a visible floor sized to the scene. `P.push(rec, [x, y, z])` applies an
impulse. `P.tilt(rec, [rx, ry, rz], degPerSec)` turns a kinematic platform at a real speed, because an instant jump flings
what sits on it. `P.reset()` puts everything back. `P.onStep = (P) => …` runs after each step (readouts). Learners grab and throw
dynamic bodies. Pair it with `k.slider` ("tilt it") and `k.button` ("push harder", "drop another"). Build all
physics in the builder (`await k.physics(…)`; the builder may be async).

### GPU particle field: `k.field({ type, count, bounds, center, colors, speed, life, size, glsl })`  {#field}
Up to about 260k particles simulated on the GPU (WebGL2 float textures). `type` is `curl` (turbulence), `vortex` (rotation),
`stream` (a current from the left; data flow) or `heat` (rising convection). `glsl` replaces it with your own
`vec3 field(vec3 p, float t)` (`curlNoise(p)` and `snoise(p)` are available). Colours blend from `colors[0]` to `colors[1]`
by speed, toned to the view's style. Hologram and blueprint make it glow; riso prints it. Use `floor: false` on the view.

### Offline
Courses carry their own copy of Three.js, the addons, Matter.js and Rapier in `assets/vendor/` (`L3 kit` copies it; `L3 vendor
examples/jsm/<path>.js` adds another addon, with its dependencies). A page opened from the course link loads everything
locally and works offline. A double-clicked page (`file://`) must use the CDN, because browsers block local module files.
The import map is written by a small loader in the page head (`data-learn3d-importmap`). Never hand-write an import map.

### Adaptive quality
Every 3D view watches its frame time in 60-frame windows. If the median is over 28 ms, it drops one notch: glow, then
shadows, then resolution. `opts.quality: 'high'` turns this off, and `'low'` starts at the bottom. Automated browsers
keep full quality, so screenshots stay true.

### Drafts: `L3 verify NN --lite`
Desktop walk and self-test only (no dark, phone or reduced-motion passes). It takes about half the time and gives
about a third of the screenshots. Use it while iterating. The full `L3 verify NN --play` is still required to ship.


## Wide screens (kit 2.3)  {#wide-screens}

On a desktop (≥ 1100 px) every `.l-3d` stage breaks out of the reading column, up to 72rem wide and about 1.3× its
`data-height`, while text keeps its measure (find/build cards stay at reading width). From 1280 px a **lesson map**
rail sits on the left: every screen by title, a `3D` tag where a model is, a question count (copper while it still has
unanswered questions), done and current states mirrored from the progress bar; a tap jumps there. The side margins
get a quiet **backdrop** drawn from the lesson palette and masked off the column:
`<meta name="learn3d-backdrop" content="rings | track | lattice | waves | none">` (default `rings`). Pick the motif
nearest the topic: `rings` for systems of loops and orbits, `track` for a process that goes round, `lattice` for
networks and structures, `waves` for signals and flows. It animates at 30 fps, stands still under reduced motion, and
redraws on a theme switch. Nothing changes below 1100 px. Lesson code needs nothing for any of this.


## Studio motion, type and icons (kit 2.5)  {#studio}

**Motion** (page layer, nothing for lessons to call): a screen arrives from the side you're heading to (a short rise on
phones); the hero title reveals letter by letter, a screen's heading and `.l-big-idea` word by word, through
masks (the Web Animations API since kit 2.11: no library, nothing vendored, works on file://); the hero logo draws
itself; `.l-big-idea em` gets a fine wavy accent underline on every line it wraps onto; nav and hero buttons lean toward the
pointer; `.l-hero`, `.l-link` and `.l-source` tilt and catch light. Icons never move. Reduced motion (system or learned.js)
turns all of it off, and automated browsers (verify) see the settled page, like the 3D intro.

**Type**: a course *may* pick Studio in its `theme.css` (never mandated: pick the pairing that suits the topic, brand.md): `@import url("vendor/fonts/studio.css");`, then
`--font-display: "Instrument Serif"…`, `--font-body: "Inter Tight"…`, `--font-mono: "IBM Plex Mono"…`, `--display-weight: 400`
and `font-synthesis-weight: none` (Instrument Serif has one weight; the kit never fakes a bold). The fonts (OFL, latin) are
stored in `assets/vendor/fonts/`, so lessons work offline. Put the emphasis of a big idea in `<em>`: it sets in italic serif.

**Icons**: one hairline family (`HAIR` in learn3d.js): 24 grid, 1.25 stroke, round ends, no accent dots, no animation. The
twelve core marks are play, pause, previous, next, replay, check, close, expand, audio, cube, book and theme; the 3D toolbar
adds a few in the same drawing (labels, X-ray, explode, slice, focus, collapse). On 3D pages they also replace /learned's chrome
icons (`window.LEARNED_ICONS`, read by learned.js 1.2 at boot). Use icons only on controls; elsewhere let type and numerals
carry it.


## Charts: `L3D.chart` (kit 2.6)  {#charts}

Flat SVG charts in the Studio type and the course palette, for numbers a model can't show as well: how a quantity
grows, a share of a whole, a trend under noise. Put them **next to** the 3D view they explain, not instead of it.

```html
<div class="l3d-charts">   <!-- two side by side on desktop, stacked on phones -->
  <figure class="l3d-chart" data-chart="pile-call" data-height="200"><figcaption><b>Messages call n sends</b><span>2n − 1</span></figcaption></figure>
  <figure class="l3d-chart" data-chart="pile-total" data-height="200"><figcaption><b>Sent so far</b><span>n²</span></figcaption></figure>
</div>
```

```js
const c = L3D.chart('pile-call', {
  type: 'bars',                      // 'bars' | 'lines' | 'donut'
  x: { label: 'Call', values: N },
  series: [{ name: 'Messages sent', values: N.map((n) => 2 * n - 1), color: '--chart-1' }],   // color optional: --chart-1…4 in order
  y: { format: (v) => …, max },      // optional
  ma: { window: 8, name: '8-call average' },   // lines: trailing moving average of series[ma.of || 0], drawn as its own line
  area: true, endLabels: false,      // lines: a 10% wash under the line; hide end values
  colors: ['--chart-3', …], totalLabel: 'messages',   // donut: one colour per slice, the word under the total
  highlight: 9, readout: (i) => i < 0 ? '' : `Call ${i + 1} sends <span class="n">${2 * i + 1}</span>`,
});
c.highlight(i);   // from a slider: dims the other bars or moves the line's marker and crosshair, and updates the readout
```

- **Data is real or derived, and every number is in the ledger.** Compute derived values in code from the formula the
  ledger states; never type a table of them. Or put a `<table>` in the figure (first column = x) and leave out `series`:
  the chart reads it.
- **One axis per chart.** Two measures of different size get two charts (`.l3d-charts`), never a second y-axis.
- **Colour**: `--chart-1…4` in theme.css (falling back to `--brand`, `--brand-2`, `--accent-3`, `--accent-4`). Validate them with the
  dataviz skill's `validate_palette.js` in light and dark (for example light `#009186 #b4511f #4655c9 #9c3274`, dark
  `#1fa598 #d9703a #7480e6 #cc5fa3`). Text never takes the series colour.
- **Built in**: a legend for 2+ series, a hover tooltip (the whole band is the hit target), a "Show the numbers" table (the
  accessible fallback), readout numbers set in italic display serif (`<span class="n">`), grow-in once when first seen (a frame loop;
  never under reduced motion or in automated browsers), redraw on resize, theme switches through CSS variables.
- **Keyboard (2.6.1)**: the plot takes focus; arrow keys, Home and End step through the values and the tooltip reads them out
  (a live region); Esc clears. Its label is the caption plus how to use it.
- **Patterns (2.6.1)**: a quiet "Patterns" text button beside the table turns on hatch fills (45° / 135°, tone-on-tone) for bars, donut
  slices and legend keys, and dashes for lines 2–4, so identity never rests on colour alone. It applies to every chart on the
  page and is remembered (`L3D.patterns(on)` from code). Print always uses them. Never on by default.
- **Tested**: `L3D.selfTest()` checks every `[data-chart]` drew marks and that its table has one row per data point (`L3D.charts`).


## Cinematic shots on a walkthrough (kit 2.7)  {#cinema}

Any `k.narrate` cue can carry a **shot**: the narration directs the camera through the model. The camera's pose is a pure
function of the narration's clock, so scrubbing, Back and Next land on the exact frame, and reduced motion turns every
move into a cut. Each shot starts where the previous one ended (the first from Reset).

```js
{ seg: 'w3', at: 0, focus: 'model', caption: '…', kicker: 'Station 2', title: 'The model',
  shot: { type: 'rail', path: ride(200, 262), look: 'model', fov: 42, dur: 4.2 } }
```

| Shot | Keys | Does |
|---|---|---|
| `move` | `to` (a view name or `{ pos, target }`) | Dolly, crane or truck to a pose |
| `push` | `to` (part or point), `dist` (2.4), `from` (direction) | In on a part along the line of sight until it fills the frame |
| `orbit` | `around` (part or point), `deg` (90; + is anticlockwise from above), `radius`, `height` | Round a centre |
| `rail` | `path` (points), `look` (part/point; default: ahead), `closed`, `blend` (0.15) | Rides a path at an even speed; blends in from the last pose |
| any | `dur` (2.5 s), `fov` (the lens at the end), `ease: 'linear'` | Timing and lens |

- **Title cards**: `title` + `kicker` (+ `hold`, 3.4 s) on a cue show a lower-third card in the display serif, only while the film
  rolls. The `caption` still carries the words (screen readers, the timeline).
- **While rolling**: letterbox bars slide in, the dock, chips and hint step aside, and only the part the voice names (`focus`) keeps its label.
- **The learner's camera**: turning the model hands the camera to the learner; a **Follow the camera** chip, Play or a scrub hands it back
  with a short blend. The director lifts the orbit limits while it holds the camera and restores them on hand-back.
- **Timing**: shots must end before the next shot and before the narration ends; `L3D.selfTest()` checks every shot halfway and at its
  end (it must show the model) and that none runs past the audio. `L3 verify` prints `N shots`.
- **Lens**: start from the view's own lens (diorama's 15°) and widen as the camera comes close (35–45°); a long lens close up flattens
  and crops. Keep rails a little outside and above the model, so parts don't loom.
- Use it for a **guided look where the path through the model is the point** (one lap of a loop, a journey through an organ). Keep
  plain `k.narrate` for a look that stays wide.

## Framing guardrail for shots (kit 2.8)  {#framing}

Every shot keeps the part it is about in frame: the part's whole box and its label stay inside the letterboxed picture (bars
take 8% top and bottom; labels keep about 10% clear of the sides for their text). The subject is the shot's `to`, `around`
or `look` part, or else its cue's `focus`.

- **A `push` fits itself.** `dist` is the tightest it may go: the camera backs off until the part and its label fit at the
  screen's current shape (desktop, phone), and refits when the shape changes. Never fake a tight push with a `move`.
- **`orbit` and `rail` are checked halfway and at the end; `push` and `move` at the end.** The self-test (verify) fails
  with "cuts off the part / its label of X": widen the rail's path, raise the camera or pull it back, then re-run.
- **The title card steps aside.** If the named part's label would sit under the lower-third title, the title moves to the
  right (`.is-right`). If it would cover the label on both sides, verify fails: aim the shot so the label sits higher.
- **A cue's `do` that changes the part's size** (a switch swings open, a part explodes) happens after the push was fitted:
  give that push a larger `dist`. The self-test frames the part as it is at the shot's end, so it catches this.
- **Mechanical things move.** Rotors spin (`k.ambient`), switches open and close on the line that names them (cue `do` +
  `k.animate`), valves turn, pistons pump. If a part moves in real life, the model moves it too.
- **A wide establishing shot** (no focus) is not checked: frame the whole scene with room to spare, and look at it.
- `k.renderNow()` draws one frame on demand, labels included, for capture probes (headless Chrome runs no frame loop).


## Voice deck and two hosts (kit 2.10.2, learned.js 1.5.2, audio.py 1.2)  {#voice}

Whenever narration can play, the page shows a **voice deck**: a dark graphite card where **each host has a lane
of their own**, never one blur of overlapping lines. Both hosts draw the same silk **ribbon** (learned.js 1.5.2), a band
that swells with loudness and folds tighter as the tone brightens: Jenny (voice 1) in cyan, Kyle (voice 2) in lilac
with his own lilt (slightly wider folds, flowing the other way), so they read as one family yet stay distinct. The
**pulse** (a recorder's bar trace) and **beads** styles remain for a cast member who sets `"wave"`; `--voice-1…4` in
theme.css set the colours. The hosts' names are chips that light up while that host speaks, with a red "recording" dot while it plays. Everything is
drawn from the loudness and tone envelope audio.py writes into `.chapters.js` (25 frames a second per speaker), so it
works offline and on `file://` and shows the exact moment when paused or scrubbed.

- **Side panel, no page jumps (kit 2.10).** A replay or walkthrough wraps its stage and bar in `.l3d-duo`. From
  1100 px wide, and in fullscreen from 900 px, the bar is a side panel the height of the stage (voice deck, buttons,
  scrub track on its own line, caption, what changed), so captions changing never push the page; on phones it
  stacks under the stage with room reserved for the caption.
- **Play opens fullscreen.** Pressing play on a replay or walkthrough expands the view (real fullscreen where the
  browser allows it, else the fixed overlay). `fullscreen: false` in the `k.replay` / `k.narrate` spec opts out.
  Esc, the Close button or a page turn closes it.
- **A page turn stops every voice.** learned.js 1.5 pauses every `<audio>` and fires `learned:screen` on Back/Next;
  replays and walkthroughs listen and stop. Kit 2.10.2 also watches the view's own `.l-screen`: leaving it by any
  route (dots, arrow keys, a `#s` link) stops the replay or walkthrough. Never leave narration talking over another screen.
- **Where it appears, with nothing for the lesson to call:** the lesson's `.l-audio` card (between the title and the
  scrubber) and the bar of every voiced `k.replay` and `k.narrate`. `Learned.voice(audio, data, { label })` builds one
  for any other `<audio>` and its chapters.js record.
- **Two hosts by default.** `L lesson` writes the segments file with the cast (Jenny `af_heart`, Kyle `am_michael`) and
  `lines`; write walkthrough and replay segments the same way, one segment per step. Conversation rules are in
  `tools/lesson-audio/README.md` (two hosts).
- Audio built before audio.py 1.2 has no envelope: the deck still shows, with a gentle synthetic wave while playing.
  Rebuild it (cached lines are reused) to get the real one.
- `L3 kit` / `L3 check --fix` now also refresh a course's `learned.js`, `learned.css` and `tools/lesson-audio/audio.py`
  when the skill's copy is newer.


## Kit 2.11: people, props, motion, voiced beats, licences (learned.js 1.6.0, audio.py 1.3.0)

### People, props and rooms  {#people}
Scenes show real people in real rooms, built in code (no assets, no licences), in metres, coloured from the semantic tokens.
Never hand-build a capsule person again (`L3 check` warns on `function person(`).

```js
k.room({ w: 9, d: 7, h: 2.6, floor: 'tile' | 'wood' | 'carpet' | 'plain', door: { wall: 'left', at: 0.7, open: 35, label: 'EXIT' },
         windows: [{ wall: 'back', at: 0.75 }], sign: { text: ['VOTE HERE', 'Check-in'], wall: 'back', at: 0.3 } });
const t = k.table({ w: 2.2, d: 0.8, at: [-1.2, -1.2], chairs: 'auto', sides: 'both' | 'front' | 'back', cloth: 1, items: ['laptop', 'papers', { type: 'sign', text: 'ID' }] });
const clerk = k.person({ skin: 7, hair: 'headscarf', outfit: 'jacket', outfitColor: 2 }); k.seat(clerk, t, 0);
const line = k.crowd(6, { seed: 4, from: [-1.2, 0.6], dir: [0.5, 1], spacing: 0.85 });      // a queue facing its head
k.person({ skin: 9, hair: 'curly', outfit: 'dress', pose: 'wave', at: [2.6, 1.6], facing: -40 });
await k.walk(clerk, [[0, 1], [2, 2]], { instant, face: 180 });                               // in a replay step or cue `do`
```

| Call | Does |
|---|---|
| `k.person({ skin, hair, hairColor, outfit, outfitColor, pantsColor, shirtColor, scarfColor, build, height, age, mobility, glasses, pose, facing, at, seed, idle, parent })` | A jointed person (hips, knees, shoulders, elbows), head 32×24 with eyes, hair and a contact shadow. `skin` 1–10, `hair` `short` `long` `bun` `ponytail` `curly` `buzz` `bald` `headscarf`, `hairColor` 1–6, `outfit` `tee` `polo` `shirt` `jacket` `vest` `sweater` `dress` `apron`, colours 1–4 (fabric) or any token, `build` `slim` `average` `broad`, `age` `child` `adult` `older`, `mobility` `wheelchair` `cane` `walker`, `pose` `stand` `sit` `wave` `point` `hold`. Anything left out is picked from `seed`. Gender expression reads through hair, outfit and build, never a flag. Breathes and glances when idle (off under reduced motion) |
| `k.crowd(n, { seed, layout: 'queue' \| 'row' \| 'grid' \| 'scatter', from, dir, spacing, cols, radius, facing, at: [[x, z], …], people: [{…}], each(i), mobility: false, parent })` | `n` people with skin tones dealt evenly across the ramp from a seeded bag, varied build, height, age, hair and outfit, one mobility aid from 5 people up. The same seed draws the same crowd on every verify |
| `k.walk(p, path, { speed, dur, face, instant, from })` | Walks a path of `[x, z]` or `[x, y, z]` points by arc length: faces the way it goes with a blended turn, swings arms and legs (wheels roll for a wheelchair), bobs and settles. Promise; honours `instant` and reduced motion |
| `k.pose(p, name)`, `k.turnTo(p, target)`, `k.idle(p)`, `k.seat(p, table, i)` | Set a pose (set, never accumulated, so replays can jump), turn to face a point or part, idle motion, sit on a table's chair `i` |
| `k.table({ w, d, h, color, legs, cloth, chairs: 'auto' \| n \| false, sides, chairColor, items })` | A table with chairs on its long sides by default (`chairs: false` only for a counter people stand at); `table.userData.seats` for seating |
| `k.chair`, `k.door({ w, h, open, label })`, `k.sign(text \| lines, { stand, w })`, `k.laptop`, `k.monitor`, `k.papers({ n })`, `k.plant`, `k.bin` | Props; each takes `at: [x, z]`, `facing` (degrees) and `parent` |
| `k.room({ w, d, h, floor, walls: 'back,left,right,front', door, windows, sign, cutaway })` | A room shell. The walls between the camera and the room hide as the camera turns (`cutaway: false` keeps them) |
| `k.contact(obj, { r, w, d, opacity })` | A soft contact shadow under any object (people, chairs, tables and props have one already) |

**Dressing rule.** A place scene has a room shell (or at least floor and back walls), a chair at every table, people built with
`k.person`/`k.crowd`, and at least three props that belong there (signs, papers, a laptop, a plant). Colour what things *are*
with the semantic tokens; keep the brand accents for the part the voice names. The tokens default in learn3d.css with zero
specificity, so a course's theme.css can override any of them; skin keeps its value in both themes, floor, wall, wood and paper dim in
dark. In clay, diorama and riso only about a third of the style band touches them, and less for skin and hair (a dark brown stays dark brown), with roughness per kind. They carry no brand-coloured rim at rest (kit 2.11.1): before that, `--accent` tinted every material in the scene. A selected part still lights up.
`examples/people-fixture.html` shows all of it.

**The opening camera is a composition, not a default (kit 2.11.1).** The stage is about as wide as it is tall (0.8:1 on desktop and phone), so a long room seen square-on cuts off its ends. Shoot it on the diagonal, with whatever the view is about in the foreground. Turn people three-quarters toward that camera: officers facing the lane from the camera's side show only the backs of their heads. `L3D.selfTest()` warns (`warn 3D`) when visible people are outside the frame at the opening camera. With more than about 8 parts in a wide shot, pass `labels: false` to the view: tapping a part or the labels button still shows them.

### Motion and light  {#motion}
- **Easing set** `k.ease`: `inOut` (default), `inOutSine`, `outCubic`, `outQuint`, `outExpo`, `spring` (critically damped), `back`,
  `bounce`, `linear`. Camera moves `inOut` or `inOutSine`; props landing `spring` or `back`; UI reveals `outQuint`; a long pull-back
  `outExpo`. Shots take `ease: 'name'` (orbit and rail default to `inOutSine`). Fly-to time now scales with distance (0.7–1.7 s). A push's `dist` multiplies the part's size: about 1–1.6 for a big part (a room, a long rope), 2–3 for a person or small prop.
- **Shadows**: the key light uses PCF shadows, where `shadow.radius` really softens them (PCFSoft ignored it). The light-mode
  shadow catcher is stronger (0.3), and every person and prop carries its own contact shadow, hidden in holo and blueprint.
- **Dark mode**: clay and diorama have dark tone bands (`clayDark`, `dioramaDark`), so floor slabs and walls sit low instead of glowing.
- People glow gently when selected (a soft rim), never solid accent.

### Several voiced pieces per view, shots on replay steps  {#beats}
`k.replay` and `k.narrate` may be called several times on one view, or with an array; each spec takes a `label`. The bar gets a
chapter switch (1 Hook · 2 Tour · 3 Recap); one piece is active at a time, switching resets the scene through that piece's own
`reset`. This is how a lesson reaches its voiced-beat budget (pedagogy3d.md#beats) on the same 3–4 views, with no new WebGL views.

A **replay step may carry a `shot`** (the same `move`, `push`, `orbit`, `rail` as a walkthrough cue, kit.md#cinema): it runs from
the step's start, a jump or scrub lands on its end pose, the letterbox rolls while the replay plays, and turning the model gives the
camera to the learner. The framing guardrail checks every replay shot's end in `L3D.selfTest()`. Give every existing replay one
`shot` per step and it becomes cinematic with no new audio. Never put a walkthrough on the `riso` style (`L3 check` errors).

### `L3 walk`: scaffold and batch walkthroughs
- `L3 walk NN` prints the lesson's voiced beats against its budget (at least screens ÷ 3, 5 in a 15-screen lesson).
- `L3 walk NN <view> --pattern stations | orbitTour | explodeReveal | beforeAfter | followAlong [--label Hook] [--kind replay] [--concept "…"]`
  reads the view's `.l3d-key`, writes `tools/lesson-audio/segments/NNNN-slug-walk-<view>[-label].json` (Jenny and Kyle, one segment
  per cue, each part's checked key text already in its line, `FILL` where a reaction or framing line goes) and prints the cue block
  (shots, title cards, captions, `concept`) to paste into the view.
- `L3 walk NN --build [--verify]` builds every narration of the lesson (the lesson audio and all walkthroughs) in one audio.py run:
  audio.py 1.3 takes several segments files and loads the Kokoro model once. Lines already built are cached, so five short
  walkthroughs cost about one and a half times one.

### Licences and credits  {#licences}
Everything a course ships is open source and free to sell: three.js (MIT), Rapier (Apache-2.0 + NOTICE), matter-js (MIT), the
fonts (SIL OFL 1.1). The texts live in `components/vendor/licenses/` with `THIRD-PARTY-NOTICES.md`, and `L3 kit` copies them into
every course (`assets/vendor/`); `L3 check` errors when one is missing. GSAP and SplitText are gone (their licence is not open source):
the page motion is the Web Animations API and learned.js has its own scene timeline. Every lesson ends with one credits line
(open-source parts, "AI narration by Kokoro-82M", a link to the notices). Set `"provenance"` in course.json (where the content comes
from, and "Unofficial; not endorsed by …" when it is someone else's material) and `L3 kit` writes it into every page, where the credits
line shows it. Every m4a is tagged "AI narration (Kokoro-82M, Apache-2.0)".

