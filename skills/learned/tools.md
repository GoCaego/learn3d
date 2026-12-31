# Tools — zero cost, one tool per job, loaded only when a lesson needs it

Every tool is free, loads from a pinned CDN URL (all verified 200), and is added
to a lesson **only if that lesson uses it**. Never two tools for the same job.
Never an `<iframe>`. Put the `<script>`/`<link>` tags in the marked block of the
lesson `<head>`; put lesson-specific code at the end of `<body>`.

Screens are hidden until reached, and hidden elements measure zero. **Initialise
any canvas, graph, map or diagram inside `Learned.whenVisible(el, fn)`**, which
runs `fn` once, the first time `el`'s screen is shown (or immediately in
view-all mode). Every tool below honours `Learned.reducedMotion`.

## Which tool for which job

| Job | Tool | Load |
|---|---|---|
| Step-through animation of an idea (default visual) | **Plain SVG/CSS** in `.l-scene`, animated by learned.js's built-in timeline | nothing to load |
| A simulation the learner plays with (≤ 1 per lesson) | **p5.js** | `https://cdn.jsdelivr.net/npm/p5@1.11.3/lib/p5.min.js` |
| 3D the learner rotates | **Three.js** + OrbitControls (ES module, importmap) | `https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js`, `…/examples/jsm/controls/OrbitControls.js` |
| Flowcharts, sequences, timelines, mind maps | **Mermaid** | `https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js` |
| Equations | **KaTeX 0.16.11** | `katex.min.css`, `katex.min.js`, `contrib/auto-render.min.js` under `https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/` |
| Interactive maths graphs (sliders, functions, geometry) | **JSXGraph 1.10.1** | `https://cdn.jsdelivr.net/npm/jsxgraph@1.10.1/distrib/jsxgraphcore.js` + `jsxgraph.css` |
| Topic pack — maps | **Leaflet 1.9.4** | `https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js` + `leaflet.css` |
| Topic pack — music / sound | **Tone.js 15.0.4** | `https://cdn.jsdelivr.net/npm/tone@15.0.4/build/Tone.js` |
| Topic pack — Python in the browser | **Pyodide v0.26.4** | `https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js` |
| Spoken answers | Browser speech recognition | built into `learned.js`: a mic button appears on recall/explain boxes when the browser supports it |
| Course map (vault mode only) | Obsidian Canvas | `L home` writes `Course Map.canvas` |
| Outside web tools (PhET, Desmos, Stellarium Web, NASA Eyes…) | **link card**, styled exactly like a video | `.l-link[data-kind="tool"]` |
| Audio narration | local Kokoro via `audio.py` | — |

## Cut — do not use

KIE.AI or **any paid API** · Remotion · Manim · Matter.js · model-viewer ·
Blender · D3 · FSRS (the review schedule is the simple 1/3/7/16/35-day ladder).
If a lesson seems to need one of these, use the tool above for that job instead.

## Snippets

### Step-through scene (`.l-scene`)

The scene UI (play/pause, prev/next, scrubber, captions) is built by
`learned.js`. You supply the SVG, one caption `<li>` per step, and a builder that
adds **one label per step**: label `sK` marks the moment the stage *shows state
K*, so add it **after** the tweens that lead there (`s1` is the start, at 0).
The builder's `tl` is learned.js's own timeline (1.6.0): it takes GSAP's familiar calls (`to`, `from`,
`fromTo`, `set`, `addLabel`, `stagger`, eases such as `power2.out`, `sine.inOut`, `back.out(1.7)`, positions
`'<'`, `'>'`, `'+=0.3'`, `'<0.3'`), but GSAP itself is never loaded: its licence is not open source.
Animate transforms (`x`, `y`, `scale`, `rotation`), `opacity`, colours and numbers with units; `attr: {}` for SVG
attributes.
Next animates to the next label; Back jumps; the scrubber scrubs. With reduced
motion the stepper jumps between labels instead of tweening.

```html
<div class="l-scene" data-id="scene1" aria-label="Gas pushed out, rocket pushed forward">
  <svg viewBox="0 0 320 180" class="l-stage">
    <g id="rocket"><rect x="140" y="60" width="40" height="70" rx="12"/></g>
    <g id="gas"><circle cx="160" cy="140" r="6"/><circle cx="150" cy="146" r="5"/></g>
  </svg>
  <ol class="l-steps">
    <li>The rocket and its fuel sit still. Total momentum: zero.</li>
    <li>Gas is thrown backwards, fast.</li>
    <li>The rocket moves forwards so the total stays zero.</li>
  </ol>
</div>
<script>
Learned.scene('scene1', function (tl, el) {
  var q = function (s) { return el.querySelector(s); };
  tl.addLabel('s1')
    .to(q('#gas'), { y: 60, opacity: 0, duration: 1.2 })
    .addLabel('s2')
    .to(q('#rocket'), { y: -40, duration: 1.2 })
    .addLabel('s3');
});
</script>
```

No builder needed for simple scenes: omit it and style the states with
`.l-scene.is-step-2 #gas { … }` plus a CSS `transition`. The stepper toggles
`is-step-N` on the scene.

### p5.js simulation (≤ 1 per lesson, instance mode only)

```html
<div class="l-sim" id="sim1" aria-label="Drag the slider to change exhaust speed"></div>
<script>
Learned.whenVisible(document.getElementById('sim1'), function (host) {
  new p5(function (p) {
    p.setup = function () { p.createCanvas(host.clientWidth, 260).parent(host); };
    p.draw = function () { p.background(Learned.token('--surface')); /* … */ };
    p.windowResized = function () { p.resizeCanvas(host.clientWidth, 260); };
  });
});
</script>
```

`Learned.token('--name')` returns the live theme colour, so sims follow light/dark.
Pause `draw` loops (`p.noLoop()`) when `Learned.reducedMotion` is true and offer a
step button instead.

### Three.js (ES module + importmap)

```html
<script type="importmap">{"imports":{
  "three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js",
  "three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
<div class="l-sim" id="orbit3d"></div>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
Learned.whenVisible(document.getElementById('orbit3d'), function (host) {
  const w = host.clientWidth, h = 300;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { host.innerHTML = '<p class="l-sim-note">3D needs WebGL, which this browser has turned off.</p>'; return; }
  renderer.setSize(w, h); host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 100);
  camera.position.set(0, 2, 6);
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16),
    new THREE.MeshStandardMaterial({ color: Learned.token('--brand') })));
  scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 2));
  const controls = new OrbitControls(camera, renderer.domElement);
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
});
</script>
```

### Mermaid

```html
<pre class="mermaid">flowchart TD
  A[Burn fuel] --> B[Hot gas out the back]
  B --> C[Gas pushes back on the engine]
  C --> D[Rocket pushed forward]</pre>
```

**Phone rule: `flowchart TD` by default.** Mermaid scales the whole diagram to
the card's width, so a left-to-right row shrinks its text. Use `LR` only for a
short chain: 2–3 nodes with one-word labels. Measured in a phone-width card
(358px): three one-word `LR` nodes draw their text at about 12px, three
two-to-four-word nodes at about 7px, four at about 5px; the `TD` example above
stays at 15px. The `L verify` phone pass warns when a diagram's text renders
under 11px: switch it to `TD`, shorten the labels, or split it.

`learned.js` initialises Mermaid with theme colours, renders each diagram when
its screen is first shown, and redraws it when the theme changes. No script of
your own.

### KaTeX

Load the three files; `learned.js` runs auto-render on the lesson with `$$…$$`
(display) and `\(…\)` (inline). Write `\(\Delta v = v_e \ln \frac{m_0}{m_f}\)`.

**Phone rule: one step per line, left-aligned.** A phone gives display maths
about 250 px, less inside a worked-example step or an answer box. Split any
chain longer than a short formula into one step per line with `aligned`, each
line starting with `&` so the lines align left, and put the result on its own
line. Do not align on `=` here: a long left-hand side pushes every later line
right and makes the block wider, not narrower.

```latex
$$\begin{aligned} &10 \times (-2000) + 990\,v = 0 \\
  &v = \frac{20\,000}{990} \\
  &v \approx 20.2 \text{ m/s} \end{aligned}$$
```

`learned.js` shrinks any display that still overflows (down to 75%) and, past
that, shows an edge fade and a "swipe" hint so nothing hides silently.
`L verify` fails a lesson whose display maths overflows with no cue, and warns
when the cue is doing the work: treat that warning as "split this line".

### JSXGraph

```html
<div class="l-graph" id="g1"></div>
<script>
Learned.whenVisible(document.getElementById('g1'), function (el) {
  var b = JXG.JSXGraph.initBoard(el.id, { boundingbox: [-1, 10, 10, -1], axis: true,
    showCopyright: false, showNavigation: false });
  var k = b.create('slider', [[1, 9], [6, 9], [0.5, 2, 5]], { name: 'k' });
  b.create('functiongraph', [function (x) { return k.Value() * Math.log(x + 1); }]);
});
</script>
```

### Leaflet (topic pack — maps)

```html
<div class="l-map" id="map1"></div>
<script>
Learned.whenVisible(document.getElementById('map1'), function (el) {
  var m = L.map(el).setView([28.5729, -80.649], 11);  // Kennedy Space Center
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors' }).addTo(m);
});
</script>
```

### Tone.js (topic pack — music)

Audio may only start after a tap: `await Tone.start()` inside the button's click
handler, then play. Never autoplay. Say what to expect if the library did not
load (offline).

```html
<div class="l-card" id="tone1">
  <p>Three notes, C, E and G. Hear them one at a time, then together.</p>
  <div class="l-row">
    <button class="l-btn is-small" type="button" data-play="apart">One at a time</button>
    <button class="l-btn is-small is-soft" type="button" data-play="together">All together</button>
  </div>
  <p class="l-small" aria-live="polite">Tap a button to hear it (sound on).</p>
</div>
<script>
(function () {
  var box = document.getElementById('tone1'), note = box.querySelector('[aria-live]'), synth = null;
  var chord = ['C4', 'E4', 'G4'];
  box.addEventListener('click', async function (e) {
    var b = e.target.closest('[data-play]');
    if (!b) return;
    if (typeof Tone === 'undefined') { note.textContent = 'The sound library did not load. Connect to the internet and reload to hear this.'; return; }
    await Tone.start();  // audio may only start inside a tap
    synth = synth || new Tone.PolySynth(Tone.Synth).toDestination();
    var now = Tone.now();
    if (b.getAttribute('data-play') === 'together') synth.triggerAttackRelease(chord, '2n', now);
    else chord.forEach(function (n, i) { synth.triggerAttackRelease(n, '8n', now + i * 0.5); });
    note.textContent = 'Playing ' + chord.join(', ') + (b.getAttribute('data-play') === 'together' ? ' together.' : ', one after another.');
  });
})();
</script>
```

Tested with Tone.js 15.0.4 from the URL in the table above (both buttons play,
no console errors) and with the library missing (the note explains).

### Pyodide (topic pack — Python)

```html
<div class="l-code" id="py1">
  <textarea class="l-code-src" spellcheck="false">print(sum(range(10)))</textarea>
  <button class="l-btn" type="button">Run</button><pre class="l-code-out"></pre>
</div>
<script>
(function () {
  var box = document.getElementById('py1'), py = null;
  box.querySelector('button').addEventListener('click', async function () {
    var out = box.querySelector('.l-code-out'); out.textContent = 'Loading Python…';
    py = py || await loadPyodide();
    py.setStdout({ batched: function (s) { out.textContent += s + '\n'; } });
    out.textContent = '';
    try { await py.runPythonAsync(box.querySelector('textarea').value); }
    catch (e) { out.textContent += e.message; }
  });
})();
</script>
```

Pyodide is ~10 MB on first run; say so on the button's screen.

## Videos and outside tools — link cards, never embeds

```html
<div class="l-links">
  <a class="l-link" data-kind="video" data-pick href="https://www.youtube.com/watch?v=ID">
    <span class="l-link-title">Exact video title</span>
    <span class="l-link-meta">Channel name · 7:58</span>
    <span class="l-link-why">What this adds that the lesson does not.</span>
  </a>
  <a class="l-link" data-kind="tool" href="https://phet.colorado.edu/…">
    <span class="l-link-title">PhET: Gravity and Orbits</span>
    <span class="l-link-meta">PhET Interactive Simulations · free, in browser</span>
    <span class="l-link-why">Change the Sun's mass and watch the orbit respond.</span>
  </a>
</div>
```

Video rules (carried over from /teach, non-negotiable):

- **2–4 per lesson, ranked**, best first, exactly one `data-pick` (*start here*).
- **≤ 20 minutes** by default. Longer only when nothing good exists at that
  length: add `data-long`, state the duration, and put the worth-watching
  timestamp in `.l-link-why`.
- **Say what each adds** that the lesson does not. A recap of the lesson is wasted time.
- **Never invent one.** Find it by search, then confirm it exists and the
  **channel matches** with YouTube oEmbed
  (`https://www.youtube.com/oembed?url=<watch-url>&format=json` returns the real
  title and `author_name`; 4xx = does not exist). `L check --online --lesson NN`
  runs this for every video link in a lesson. Record confirmed ones in RESOURCES.md.
  If nothing solid turns up, write "No good video found for this yet" — a
  legitimate outcome.
- **Finding candidates**: `L videos "<query>" [--n 8] [--json]` reads YouTube's
  own search results and prints only the ones oEmbed confirms, as
  `id | m:ss | channel | title | views` plus the watch URL, flagging any over
  20 minutes. Pick 2–4 and copy the title, channel and length exactly (oEmbed
  gives no length; it comes from the listing). In testing, WebFetch and
  WebSearch returned no usable YouTube results, so start with this command.
- `L check` reports, for every lesson: an `<iframe>` (error), fewer than 2 or
  more than 4 video cards, a `data-pick` count other than one, a video over
  20:00 without `data-long`, and more than one simulation (warnings).
  `--online` adds an error when a card's title or channel differs from YouTube's.

## Verifying lesson-specific code

`L verify NN --play` clicks every built-in widget. Your own code (a simulation's
buttons, a custom control) needs `--probe "<async JS>"`: navigate with
`Learned.go(i)` (0-based), click, wait with `await __lv.sleep(ms)`, and `return`
what you expect to have changed (`Learned.debug()` is handy). The probe runs
after the walk; its return value and a screenshot land in the report, and any
events it emits are counted with the walk's. `verify.mjs` also has
`--probe-only` (one desktop load, the probe, one screenshot: about 5 s instead
of a full walk), but `L verify` does not pass it through yet, so iterate with
`--probe` and accept the walk.

## Publishing a copy, and the course page

- `L publish NN` inlines the lesson's CSS, JS and images into one HTML file at
  `tools/publish/<page>.html` (`--out` to change it) for a claude.ai artifact.
  Without `--with-audio` the copy drops the audio card; `--with-audio` inlines
  the built audio and chapters instead. Progress cannot reach the course server
  from an artifact, so the learner uses Copy results. Check the copy with
  `L verify tools/publish/<page>.html`.
- `L home` also writes `Lessons/attachments/index.html`, the course landing page
  that `L serve --open` opens: every lesson with its status and scores, planned
  lessons, and reviews due. Pages without screens (the index, the glossary) get a
  small bar with the course name and the theme toggle.
- `L cover` renders `media/cover.png` (logo + name) for the audio cover art.

## The lesson runtime — `Learned` and the extra classes

`learned.js` defines `window.Learned` as soon as it loads in `<head>`, so inline
scripts can register with it before the page is built; `document` gets a
`learned:ready` event when it is.

| Call | Does |
|---|---|
| `Learned.scene(id, builder)` | registers a scene builder (above); `tl` is the built-in timeline |
| `Learned.timeline()` | a standalone built-in timeline (same calls) for any other animation |
| `Learned.whenVisible(el, fn)` | runs `fn(el)` once, the first time `el`'s screen is shown (`el` may be a selector) |
| `Learned.token('--name')` | the live value of a theme token, so canvas colours follow light/dark |
| `Learned.reducedMotion` | `true` when the learner asked for less motion |
| `Learned.go(i)`, `Learned.next()`, `Learned.prev()` | show screen `i` (0-based), the next one, the previous one |
| `Learned.viewAll(true)` / `(false)` | every screen on one scrolling page (the top bar's View all button) |
| `Learned.emit(kind, item, score, prompt, response)` | records an answer from your own code: `kind` and `score` (0, 0.5, 1) as in the event schema, a stable `item` id. It is saved and scheduled for review like a widget's answer, but only built-in widgets count in the check (dossier.md#how-scores-are-counted) |
| `Learned.debug()` | `{version, course, lesson, screens, current, progress, events, shuffle, items}`: what a probe returns to inspect state |

Extra markup, all styled by `learned.css` (no script of your own):

| Markup | Use |
|---|---|
| `<dfn title="definition">term</dfn>` | tap-to-define popover for a new term (pre-training) |
| `ol.l-do[data-id] > li` | hands-on checklist the learner ticks; ticks stay in that browser and are not events |
| `a.l-source` with `.l-callout-title`, `.l-source-title`, `p.l-small` | the primary-source card (template, Go further screen) |
| `div.l-review[data-from="NNNN"]` | wraps interleaved review items that reuse lesson NNNN's ids (pedagogy.md) |
| `.l-callout` (+ `.is-mission`, `.is-tip`, `.is-warn`) with `.l-callout-title` | callouts |
| `.l-card`, `.l-row`, `p.l-lede`, `.l-twocol`, `figure.l-figure` + `figcaption`, `.l-small` | a card, a wrapping row of buttons, a lead paragraph, two columns from 640px, a captioned figure, small text |
| `.l-btn` (+ `.is-small`, `.is-soft`, `.is-ghost`) | buttons |
| `.l-sim`, `.l-graph`, `.l-map`, `.l-3d` | full-width hosts for a sim, a graph, a map, a 3D view (260px tall until a canvas is inside). `L check` counts each `.l-sim` as the lesson's one simulation |
| `div.l-row.l-sim-controls` | a sim's buttons and sliders, right under its host |
| `p.l-sim-note` | a message inside a host, e.g. when WebGL is off or a library did not load |
