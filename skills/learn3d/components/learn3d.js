/* learn3d.js v2.11.1 — the 3D kit for /learn3d lessons (built on /learned's learned.js).
   ES module. The lesson <head> needs the importmap for "three" and "three/addons/" before this script:
     <script type="module" src="assets/learn3d.js"></script>
   Lesson code goes in a <script type="module"> at the end of the body; module scripts run in document
   order, so window.L3D exists by then. Register each view with L3D.view(id, builder, opts).
   v2: studio lighting, soft shadows on a fading grid floor, bloom for glow finishes, rim-lit materials
   (k.mat finishes), hover lift, fly-to focus, intro assembly, flowing particles, floating glass controls.
   v2.1: per-view styles (opts.style: clay, diorama, holo, blueprint, riso; default studio) coloured from the
   lesson palette through toneColor(), and two 2D view types: L3D.flow (kinetic diagram) and L3D.physics.
   v2.11: people and props (k.person, k.crowd, k.walk, k.table, k.chair, k.room, k.sign…) on semantic tokens
   (--skin-*, --hair-*, --fabric-*, --wood, --metal, --paper, --floor, --wall), a named easing set, contact shadows,
   working soft shadows, dark tone bands for clay and diorama, several voiced pieces per view (k.replay / k.narrate
   take arrays), camera shots on replay steps, and no GSAP (Web Animations API).
   API reference: ~/.claude/skills/learn3d/kit.md */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js';

const VERSION = '2.11.1';
const docEl = document.documentElement;
const Lr = () => window.Learned || null;
let testing = false;   // selfTest: every move jumps to its end so measurements are of settled states
const reduced = () => testing || !!((Lr() && Lr().reducedMotion) || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutBack = (t) => { const c = 1.45; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
/* kit 2.11: a small named easing set, chosen per use (kit.md#motion): camera moves inOut or inOutSine, props landing
   spring or back, UI reveals outQuint, a long pull-out outExpo. k.animate(fn, seconds, 'spring'); shots take ease: 'name'. */
const EASE = {
  linear: (t) => t,
  inOut: ease,
  inOutSine: (t) => (1 - Math.cos(Math.PI * t)) / 2,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  outQuint: (t) => 1 - Math.pow(1 - t, 5),
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  spring: (t) => (t >= 1 ? 1 : (1 - (1 + 9 * t) * Math.exp(-9 * t)) / (1 - 10 * Math.exp(-9))),   // critically damped: fast, no overshoot
  back: easeOutBack,
  bounce: (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; },
};
const easeOf = (e) => (typeof e === 'function' ? e : EASE[e] || ease);
const v3 = (a) => (a instanceof THREE.Vector3 ? a.clone() : Array.isArray(a) ? new THREE.Vector3(a[0] || 0, a[1] || 0, a[2] || 0) : new THREE.Vector3());
const isDark = () => { const t = docEl.getAttribute('data-theme'); return t === 'dark' || (!t && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); };

function h(tag, attrs, html) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === 'class') e.className = attrs[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
  }
  if (html != null) e.innerHTML = html;
  return e;
}

/* ---------- colours: theme tokens resolve live, so the 3D follows light/dark ---------- */
const probeEl = h('span', { 'aria-hidden': 'true', style: 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden' });
const probeCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function cssColor(spec, fallback) {
  if (typeof spec === 'number') return new THREE.Color(spec);
  if (spec instanceof THREE.Color) return spec.clone();
  let s = String(spec || fallback || '#888');
  if (s.startsWith('--')) s = `var(${s})`;
  if (!probeEl.isConnected) document.body.appendChild(probeEl);
  probeEl.style.color = '';
  probeEl.style.color = s;
  const computed = getComputedStyle(probeEl).color || '#888';
  probeCtx.clearRect(0, 0, 1, 1);
  probeCtx.fillStyle = '#888';
  probeCtx.fillStyle = computed;
  probeCtx.fillRect(0, 0, 1, 1);
  const d = probeCtx.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
}
const cssHex = (spec) => '#' + cssColor(spec).getHexString(THREE.SRGBColorSpace);

/* ---------- finishes: physical materials with a fresnel rim that hover/selection can brighten ---------- */
const FINISH = {
  satin: { roughness: 0.42, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.35, rim: 0.28 },
  matte: { roughness: 0.86, metalness: 0.0, clearcoat: 0.0, rim: 0.16 },
  gloss: { roughness: 0.16, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.06, rim: 0.32 },
  metal: { roughness: 0.26, metalness: 0.9, clearcoat: 0.4, clearcoatRoughness: 0.2, rim: 0.2 },
  glass: { roughness: 0.06, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false, rim: 0.85, rimPower: 2.2 },
  holo: { roughness: 0.2, metalness: 0.1, clearcoat: 1.0, transparent: true, opacity: 0.55, depthWrite: false, rim: 1.2, rimPower: 1.6 },
  glow: { roughness: 0.4, metalness: 0.0, glow: 2.6, rim: 0.4 },
};

/* ---------- styles: one look per view, coloured only from the lesson's own palette ----------
   Every colour a style shows is the lesson's token run through toneColor(): the hue is kept, and
   saturation and lightness are remapped into that style's band. So a loud brand and a soft brand both
   come out balanced, and two styles in one lesson still read as one family. */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const TONE = {
  clay: { s: [0.30, 0.55], l: [0.62, 0.82] },
  clayDark: { s: [0.26, 0.50], l: [0.22, 0.60] },      // kit 2.11: dark mode keeps clay matte and low, so the floor slab no longer glows
  diorama: { s: [0.40, 0.62], l: [0.46, 0.66] },
  dioramaDark: { s: [0.34, 0.58], l: [0.18, 0.56] },
  holo: { s: [0.80, 1.00], l: [0.58, 0.70] },
  line: { s: [0.40, 0.65], l: [0.76, 0.88] },        // blueprint linework
  fill: { s: [0.45, 0.62], l: [0.17, 0.24] },        // blueprint bodies
  riso: { s: [0.62, 0.85], l: [0.42, 0.58] },
  flowDark: { s: [0.55, 0.80], l: [0.60, 0.72] },
  flowLight: { s: [0.50, 0.72], l: [0.40, 0.52] },
};
let INK_HUES = null;                                   // riso: the lesson's accent hues, the only inks it prints with
const hueOf = (c) => { const o = {}; c.getHSL(o, THREE.SRGBColorSpace); return o; };
function readInks() { INK_HUES = ['--accent', '--accent-2', '--accent-3', '--accent-4'].map((t) => hueOf(cssColor(t))).filter((o) => o.s > 0.12).map((o) => o.h); }
function nearestInk(h0) {
  if (!INK_HUES || !INK_HUES.length) return h0;
  let best = INK_HUES[0], bd = 9;
  INK_HUES.forEach((x) => { const d = Math.min(Math.abs(x - h0), 1 - Math.abs(x - h0)); if (d < bd) { bd = d; best = x; } });
  return best;
}
/* kit 2.11: semantic material tokens. Skin, hair, fabric, wood, metal, paper, floor and wall keep most of their own colour in
   every style (only about a third of the style band is applied), so clay stays matte but skin stays skin. Brand accents
   (--accent-1…6) stay for emphasis: the part the voice names. */
const KIND_RE = /^--(skin|hair|fabric)-\d+$|^--(wood|metal|paper|floor|wall|glass)$/;
const kindOf = (spec) => { const m = typeof spec === 'string' && KIND_RE.exec(spec); return m ? (m[1] || m[2]) : null; };
const KIND_TONE = { hair: 0.1, skin: 0.15 };   // kit 2.11.1: the style band lifted dark hair to orange and pulled dark skin toward the middle
const KIND_ROUGH = { skin: 0.72, hair: 0.62, fabric: 0.94, wood: 0.68, metal: 0.42, paper: 0.9, floor: 0.86, wall: 0.95, glass: 0.1 };
function toneColor(c, tone, amt) {
  const T = TONE[(tone === 'clay' || tone === 'diorama') && isDark() ? tone + 'Dark' : tone];
  if (!T) return c.clone();
  if (amt != null && amt < 1) return c.clone().lerp(toneColor(c, tone), amt);
  const o = hueOf(c);
  // whites, greys and page surfaces (very dark or very light, however tinted) stay neutral, just moved into the band
  const neutral = o.s < 0.18 || o.l < 0.18 || o.l > 0.92;
  const hh = tone === 'riso' && !neutral ? nearestInk(o.h) : o.h;
  const s = neutral ? Math.min(o.s, 0.25) * 0.4 : clamp(T.s[0] + o.s * (T.s[1] - T.s[0]), T.s[0], T.s[1]);
  const l = T.l[0] + o.l * (T.l[1] - T.l[0]);
  return new THREE.Color().setHSL(hh, s, l, THREE.SRGBColorSpace);
}
const STYLE = {
  studio: { tone: null, bloom: null },                                   // the v2 default look
  clay: { tone: 'clay', bloom: 0.3, fov: 36, hemi: 1.0, key: 2.3, rim: 0.5, shadow: [0.18, 0.4] },
  diorama: { tone: 'diorama', bloom: 0.35, fov: 15, hemi: 0.95, key: 2.7, rim: 0.35, shadow: [0.26, 0.5], flat: true },
  holo: { tone: 'holo', bloom: 0.6, dark: true, noShadow: true },
  blueprint: { tone: 'line', bloom: 0.2, dark: true, noShadow: true },
  riso: { tone: 'riso', bloom: 0, hemi: 0.75, key: 2.4, rim: 0.3, shadow: [0.34, 0.34], paper: true },
};
const RISO_FRAG = `uniform sampler2D tDiffuse; uniform vec2 res; varying vec2 vUv;
  float dots(vec2 px, float ang, float cell, float amt){ float c = cos(ang), s = sin(ang);
    vec2 f = fract((mat2(c, -s, s, c) * px) / cell) - 0.5; float r = sqrt(clamp(amt, 0.0, 1.0)) * 1.15;
    return 1.0 - smoothstep(r - 0.12, r + 0.12, length(f) * 2.0); }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){ vec2 px = vUv * res; float cell = max(4.5, res.y / 110.0);
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    vec3 cmy = 1.0 - col; float k = min(cmy.r, min(cmy.g, cmy.b)); cmy = (cmy - k) / max(1.0 - k, 0.001);
    float C = dots(px + vec2(1.2, 0.0), 0.26, cell, cmy.r * 0.95), M = dots(px, 1.31, cell, cmy.g * 0.95);
    float Y = dots(px - vec2(0.0, 1.0), 0.0, cell, cmy.b * 0.95), K = dots(px, 0.785, cell * 0.85, k * 0.92);
    vec3 c = vec3(0.96, 0.93, 0.86) - hash(floor(px)) * 0.035;
    c *= mix(vec3(1.0), vec3(0.0, 0.62, 0.86), C * 0.92); c *= mix(vec3(1.0), vec3(0.93, 0.16, 0.48), M * 0.92);
    c *= mix(vec3(1.0), vec3(1.0, 0.86, 0.0), Y * 0.92); c *= 1.0 - K * 0.88;
    gl_FragColor = vec4(c, 1.0); }`;
function installRim(m) {
  const r = m.userData.l3dRim;
  if (!r) return m;
  const U = { rimColor: { value: cssColor(r.token || '--accent') }, rimStrength: { value: r.base }, rimPower: { value: r.power } };
  m.userData.l3dRimU = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor; uniform float rimStrength; uniform float rimPower;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float l3dF = pow(1.0 - clamp(dot(normalize(-vViewPosition), normal), 0.0, 1.0), rimPower); totalEmissiveRadiance += rimColor * l3dF * rimStrength; }');
  };
  m.customProgramCacheKey = () => 'l3drim';
  return m;
}
function makeMat(spec, o) {
  o = Object.assign({}, o || {});
  const fin = FINISH[o.finish || 'satin'] || FINISH.satin;
  delete o.finish;
  const rimTok = o.rimColor || '--accent';
  const glow = o.glow != null ? o.glow : fin.glow;
  const props = Object.assign({}, fin, o);
  ['rim', 'rimPower', 'glow', 'rimColor', 'color', 'radius', 'material'].forEach((k) => delete props[k]);   // kit options, not material props
  const m = new THREE.MeshPhysicalMaterial(props);
  m.color = cssColor(spec);
  if (typeof spec === 'string' && /^(--|var\()/.test(spec)) m.userData.l3dToken = spec;
  const kind = kindOf(spec); if (kind) m.userData.l3dKind = kind;
  if (glow) { m.emissive = cssColor(spec); m.emissiveIntensity = glow; m.userData.l3dGlow = glow; if (m.userData.l3dToken) m.userData.l3dEmissiveToken = spec; }
  // kit 2.11.1: a material with its own colour (skin, hair, fabric, wood…) carries no brand-coloured rim at rest; a selected part still lights up
  m.userData.l3dRim = { token: rimTok, base: kind ? 0 : o.rim != null ? o.rim : fin.rim, power: o.rimPower || fin.rimPower || 2.6 };
  return installRim(m);
}
function cloneMat(m) {
  const c = m.clone();
  if (m.userData.l3dRim) { c.userData = JSON.parse(JSON.stringify(m.userData)); installRim(c); }
  return c;
}

/* ---------- icons (kit 2.5, Studio): hairlines drawn after Instrument Serif. 24 grid, 1.25 stroke, round ends, no
   fills except the theme half-disc, nothing animated. One family for the kit's controls and, on 3D pages, /learned's chrome. */
const HAIR = {
  play: 'M9 6.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L9.9 6.3a.6.6 0 0 0-.9.5z',
  pause: 'M9.5 6.5v11M14.5 6.5v11',
  prev: 'M14.5 6.5 9 12l5.5 5.5', next: 'M9.5 6.5 15 12l-5.5 5.5',
  up: 'M6.5 14.5 12 9l5.5 5.5', down: 'M6.5 9.5 12 15l5.5-5.5',
  reset: 'M5.6 13.4A6.6 6.6 0 1 0 7.5 7.3M7.6 3.9v3.6H4',
  check: 'M5.5 12.6l4 4 9-9.1', close: 'M7 7l10 10M17 7 7 17',
  max: 'M5 9.5V5h4.5M19 9.5V5h-4.5M5 14.5V19h4.5M19 14.5V19h-4.5', min: 'M9.5 5v4.5H5M14.5 5v4.5H19M9.5 19v-4.5H5M14.5 19v-4.5H19',
  audio: 'M5.5 10.5v3M8.75 8v8M12 5v14M15.25 8v8M18.5 10.5v3',
  cube: 'M12 3.8l7.2 4.1v8.2L12 20.2l-7.2-4.1V7.9zM4.8 7.9 12 12l7.2-4.1M12 12v8.2',
  book: 'M4 6.4c2.6-1 5.4-.9 8 .6 2.6-1.5 5.4-1.6 8-.6v11.4c-2.6-1-5.4-.9-8 .6-2.6-1.5-5.4-1.6-8-.6zM12 7v11.4',
  mic: 'M12 4a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0v-4A2.5 2.5 0 0 1 12 4zM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20',
  sun: 'M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1.1 1.1M16.9 16.9 18 18M6 18l1.1-1.1M16.9 7.1 18 6',
  moon: 'M18.5 14.4A7 7 0 1 1 9.6 5.5a5.6 5.6 0 0 0 8.9 8.9z',
  all: 'M10 4.5h8a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM6 8v10.5a1 1 0 0 0 1 1h8',
  tool: 'M13.5 5H19v5.5M19 5l-8 8M17 13.5V18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4.5',
  labels: 'M5 6.5h14a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5h-7.5L8 18.5v-3H5a.5.5 0 0 1-.5-.5V7a.5.5 0 0 1 .5-.5z',
  explode: 'M12 4v3.5M12 16.5V20M4 12h3.5M16.5 12H20M6.6 6.6l2.3 2.3M15.1 15.1l2.3 2.3M17.4 6.6l-2.3 2.3M8.9 15.1l-2.3 2.3',
  cut: 'M12 4 4.5 8 12 12l7.5-4zM4.5 12l7.5 4 7.5-4M4.5 16l7.5 4 7.5-4',
  focus: 'M4.5 9V5.5a1 1 0 0 1 1-1H9M15 4.5h3.5a1 1 0 0 1 1 1V9M19.5 15v3.5a1 1 0 0 1-1 1H15M9 19.5H5.5a1 1 0 0 1-1-1V15M12 10.4a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2z',
};
const hairSvg = (d, extra = '') => `<svg class="l3d-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${extra}<path d="${d}"/></svg>`;
const ICON = Object.fromEntries(Object.entries(HAIR).map(([k, d]) => [k, hairSvg(d)]));
ICON.xray = '<svg class="l3d-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"><circle cx="12" cy="12" r="7.5" stroke-dasharray="1.6 2.4"/><circle cx="12" cy="12" r="2.6"/></svg>';
const THEME_HALF = '<svg class="l3d-ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25"><circle cx="12" cy="12" r="7.5"/><path d="M12 4.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" stroke="none"/></svg>';
// /learned's chrome uses the same family on 3D pages (learned.js 1.2 reads window.LEARNED_ICONS at boot)
if (document.documentElement.classList.contains('l3d-page')) {
  window.LEARNED_ICONS = { play: ICON.play, pause: ICON.pause, prev: ICON.prev, next: ICON.next, up: ICON.up, down: ICON.down, mic: ICON.mic,
    sun: ICON.sun, moon: ICON.moon, auto: THEME_HALF, all: ICON.all, video: ICON.play, tool: ICON.tool,
    check: hairSvg(HAIR.check).replace('stroke-width="1.25"', 'stroke-width="1.7"'), cross: hairSvg(HAIR.close).replace('stroke-width="1.25"', 'stroke-width="1.7"') };
}

/* ---------- people and props (kit 2.11, kit.md#people) ----------
   Built in code from primitives (no assets, no licences), coloured from the semantic tokens, sized in metres.
   k.person · k.crowd · k.walk · k.idle · k.pose · k.seat · k.table · k.chair · k.room · k.door · k.sign · k.laptop ·
   k.monitor · k.papers · k.plant · k.bin · k.contact. Gender expression reads through hair, outfit and build, never a flag. */
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let contactTex = null;
function contactTexture() {   // a soft round shadow, shared by every contact shadow on the page
  if (contactTex) return contactTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.45, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  contactTex = new THREE.CanvasTexture(c); return contactTex;
}
const FLOOR_TEX = {};
function floorTexture(kind) {   // a grey pattern multiplied with the --floor token, so the floor still follows light/dark
  if (FLOOR_TEX[kind]) return FLOOR_TEX[kind];
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  if (kind === 'tile') { g.strokeStyle = 'rgba(0,0,0,0.24)'; g.lineWidth = 3; for (let i = 0; i <= 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } }
  else if (kind === 'wood') { for (let y = 0; y < 256; y += 32) { g.fillStyle = `rgba(0,0,0,${0.03 + ((y / 32) % 3) * 0.025})`; g.fillRect(0, y, 256, 31); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, y + 31, 256, 1); const off = ((y / 32) * 97) % 256; g.fillRect(off, y, 1, 31); } }
  else if (kind === 'carpet') { const rnd = mulberry32(3); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  FLOOR_TEX[kind] = t; return t;
}
function textTexture(lines, o) {   // a sign face: dark text on paper, drawn once (signs are physical things, they don't re-tint)
  o = o || {}; lines = [].concat(lines);
  const w = o.px || 512, hh = Math.round(w * (o.ratio || 0.42)), c = document.createElement('canvas'); c.width = w; c.height = hh;
  const g = c.getContext('2d'); g.fillStyle = o.bg || '#f7f4ec'; g.fillRect(0, 0, w, hh);
  g.strokeStyle = o.rule || 'rgba(20,24,30,0.25)'; g.lineWidth = w * 0.012; g.strokeRect(w * 0.02, w * 0.02, w - w * 0.04, hh - w * 0.04);
  g.fillStyle = o.fg || '#1b2128'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fam = o.font || 'system-ui, -apple-system, "Segoe UI", sans-serif';
  lines.forEach((t, i) => { const big = i === 0; let size = hh / (lines.length + 0.9) * (big ? 0.78 : 0.6); g.font = `${big ? 700 : 500} ${size}px ${fam}`;
    while (g.measureText(t).width > w * 0.9 && size > 8) { size -= 2; g.font = `${big ? 700 : 500} ${size}px ${fam}`; }
    g.fillText(t, w / 2, (hh / (lines.length + 1)) * (i + 1)); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const HAIR_STYLES = ['short', 'long', 'bun', 'curly', 'bald', 'headscarf', 'ponytail', 'buzz'];
const OUTFITS = ['tee', 'polo', 'shirt', 'jacket', 'vest', 'dress', 'apron', 'sweater'];
const tok = (v, fam, n) => (v == null ? null : typeof v === 'number' ? `--${fam}-${Math.max(1, Math.min(n, Math.round(v)))}` : v);

function installProps(k, env) {
  const { always, ambient, camera } = env;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mats = {};
  const M = (spec, o) => { const key = spec + JSON.stringify(o || {}); return mats[key] || (mats[key] = k.mat(spec, Object.assign({ finish: 'matte' }, o || {}))); };
  const SKINM = (t) => M(t, { roughness: 0.62, rim: 0.12 });
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const capsule = (r, len, mat) => new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 16), mat);
  const rbox = (w, hh, d, mat, rad) => new THREE.Mesh(new RoundedBoxGeometry(w, hh, d, 3, Math.min(w, hh, d) * (rad == null ? 0.25 : rad)), mat);
  const deg = (d) => (d || 0) * Math.PI / 180;
  const place = (g, o) => { if (o.at) g.position.copy(v3(o.at.length === 2 ? [o.at[0], 0, o.at[1]] : o.at)); if (o.facing != null) g.rotation.y = deg(o.facing); if (o.parent !== false) (o.parent || k.root).add(g); return g; };

  function contact(obj, o) {   // a soft shadow on the floor under an object: grounds it even where shadow maps are off or blurry
    o = o || {};
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: contactTexture(), color: 0x000000, transparent: true, opacity: o.opacity != null ? o.opacity : 0.36, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.scale.set(o.w || (o.r || 0.4) * 2, o.d || (o.r || 0.4) * 2, 1); m.position.set(o.x || 0, (o.y || 0) + 0.006, o.z || 0);
    m.renderOrder = 1; m.raycast = () => {}; m.userData.l3dNoStyle = true; m.userData.l3dNoShadow = true; m.userData.l3dContact = true;
    obj.add(m); return m;
  }

  // ---- a person: jointed limbs (hips, knees, shoulders, elbows) so poses, a gait and sitting all work
  function person(o) {
    o = o || {};
    const rnd = mulberry32(o.seed != null ? o.seed : Math.floor(Math.random() * 1e9));
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const age = o.age || 'adult', child = age === 'child';
    const skinT = tok(o.skin != null ? o.skin : 1 + Math.floor(rnd() * 10), 'skin', 10);
    const hairStyle = o.hair || pick(['short', 'long', 'bun', 'curly', 'short', 'headscarf', 'ponytail', 'buzz', 'long', 'bald']);
    const hairT = tok(o.hairColor != null ? o.hairColor : age === 'older' ? 6 : 1 + Math.floor(rnd() * 5), 'hair', 6);
    const outfit = o.outfit || pick(OUTFITS);
    const fab = [1, 2, 3, 4], outT = tok(o.outfitColor != null ? o.outfitColor : pick(fab), 'fabric', 4);
    const pantsT = tok(o.pantsColor != null ? o.pantsColor : outT === '--fabric-1' ? pick([2, 4]) : pick([1, 1, 2]), 'fabric', 4);
    const under = tok(o.shirtColor != null ? o.shirtColor : outT === '--fabric-4' ? 1 : 4, 'fabric', 4);
    const scarfT = tok(o.scarfColor != null ? o.scarfColor : pick(fab.filter((x) => `--fabric-${x}` !== outT)), 'fabric', 4);
    const W = ({ slim: 0.86, average: 1, broad: 1.18 })[o.build || pick(['slim', 'average', 'broad', 'average'])] || 1;
    const H = (o.height || 1) * (child ? 1.2 : age === 'older' ? 1.64 : 1.7), u = H / 1.7;
    const mob = o.mobility || null;
    const skin = SKINM(skinT), hairM = M(hairT, { roughness: 0.55, rim: 0.15 }), top = M(outT), pants = M(pantsT), shoeM = M('--hair-1', { roughness: 0.5 }), metal = M('--metal', { finish: 'satin', metalness: 0.5, roughness: 0.38 });
    const L = 0.5 * H, T = 0.31 * H, R = (child ? 0.078 : 0.065) * H, thighL = L * 0.5, shinL = L * 0.5 - 0.05 * u;
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body); g.userData.l3dPerson = true;
    const rig = { H, L, T, R, u, W, body, mobility: mob, stride: 0.72 * u, seatH: 0.46, walking: false, phase: rnd() * 6.28 };
    // legs: hip pivot → thigh → knee pivot → shin → shoe
    const legR = 0.058 * W * u, hipX = 0.082 * W * u, dress = outfit === 'dress';
    ['l', 'r'].forEach((side) => {
      const sx = side === 'l' ? 1 : -1, hip = new THREE.Group(); hip.position.set(sx * hipX, L, 0); body.add(hip);
      const thigh = capsule(legR, thighL - legR * 2, dress ? skin : pants); thigh.position.y = -thighL / 2; hip.add(thigh);
      const knee = new THREE.Group(); knee.position.y = -thighL; hip.add(knee);
      const shin = capsule(legR * 0.86, shinL - legR * 1.7, dress ? skin : pants); shin.position.y = -shinL / 2; knee.add(shin);
      const shoe = rbox(0.1 * W * u, 0.07 * u, 0.24 * u, shoeM, 0.35); shoe.position.set(0, -shinL - 0.015 * u, 0.045 * u); knee.add(shoe);
      rig[side + 'Hip'] = hip; rig[side + 'Knee'] = knee;
    });
    // torso, pelvis, outfit details
    const tw = 0.36 * W * u, td = 0.21 * W * u;
    const torso = rbox(tw, T * 0.9, td, outfit === 'vest' || outfit === 'apron' ? M(outfit === 'apron' ? under : outT) : top, 0.32);
    torso.position.y = L + T * 0.47; body.add(torso); rig.torso = torso;
    const pelvis = rbox(tw * 0.96, 0.13 * u, td * 0.98, dress ? top : pants, 0.35); pelvis.position.y = L + 0.02 * u; body.add(pelvis);
    if (dress) { const sk = mesh(new THREE.CylinderGeometry(tw * 0.5, tw * 0.78, thighL + 0.1 * u, 24, 1, true), top, 0, L - thighL / 2 + 0.02 * u, 0); sk.material.side = THREE.DoubleSide; body.add(sk); }
    if (outfit === 'apron') { const ap = rbox(tw * 0.82, T * 0.55 + thighL * 0.7, 0.012, M(outT), 0.2); ap.position.set(0, L + T * 0.2 - thighL * 0.25, td / 2 + 0.008); body.add(ap); }
    if (outfit === 'jacket' || outfit === 'vest') { const v = rbox(tw * 0.22, T * 0.42, 0.01, M(under), 0.3); v.position.set(0, L + T * 0.72, td / 2 + 0.004); body.add(v); }
    if (outfit === 'polo' || outfit === 'shirt') { const col = rbox(tw * 0.42, 0.04 * u, td * 0.75, M(outfit === 'polo' ? outT : under), 0.4); col.position.set(0, L + T * 0.93, 0.01 * u); body.add(col); }
    if (outfit === 'sweater') { const band = rbox(tw * 1.01, 0.05 * u, td * 1.02, M(outT, { roughness: 1 }), 0.4); band.position.y = L + 0.06 * u; body.add(band); }
    // arms: shoulder pivot → upper arm → elbow pivot → forearm → hand
    const armR = 0.04 * W * u, upL = 0.175 * H, foreL = 0.16 * H, longSleeve = /shirt|jacket|sweater/.test(outfit) || (outfit === 'vest' || outfit === 'apron');
    ['l', 'r'].forEach((side) => {
      const sx = side === 'l' ? 1 : -1, sh = new THREE.Group(); sh.position.set(sx * (tw / 2 + armR * 0.9), L + T * 0.86, 0); sh.rotation.z = sx * 0.07; body.add(sh);
      const sleeveM = longSleeve ? M(outfit === 'vest' || outfit === 'apron' ? under : outT) : skin;
      const up = capsule(armR, upL - armR * 2, sleeveM); up.position.y = -upL / 2; sh.add(up);
      if (!longSleeve) { const sl = mesh(new THREE.CylinderGeometry(armR * 1.32, armR * 1.25, upL * 0.5, 16), top, 0, -upL * 0.22, 0); sh.add(sl); }
      const el = new THREE.Group(); el.position.y = -upL; el.rotation.x = -0.12; sh.add(el);
      const fore = capsule(armR * 0.88, foreL - armR * 1.8, longSleeve ? sleeveM : skin); fore.position.y = -foreL / 2; el.add(fore);
      const hand = mesh(new THREE.SphereGeometry(armR * 1.18, 16, 12), skin, 0, -foreL - armR * 0.4, 0); hand.scale.set(0.85, 1.15, 0.7); el.add(hand);
      rig[side + 'Sh'] = sh; rig[side + 'El'] = el; rig[side + 'Hand'] = hand;
    });
    // neck and head (32×24 so push shots stay smooth), eyes, nose, hair, optional glasses
    const neck = mesh(new THREE.CylinderGeometry(0.042 * u, 0.048 * u, 0.07 * u, 16), skin, 0, L + T + 0.012 * u, 0); body.add(neck);
    const head = new THREE.Group(); head.position.y = L + T + 0.035 * H + R; body.add(head); rig.head = head;
    const skull = mesh(new THREE.SphereGeometry(R, 32, 24), skin); skull.scale.set(0.94, 1.08, 1); head.add(skull);
    const eyeM = M(0x231d1a, { roughness: 0.3 });
    [-1, 1].forEach((sx) => head.add(mesh(new THREE.SphereGeometry(R * 0.11, 12, 8), eyeM, sx * R * 0.34, R * 0.12, R * 0.9)));
    head.add(mesh(new THREE.SphereGeometry(R * 0.14, 12, 8), skin, 0, -R * 0.08, R * 0.98));
    const cap = (r, tilt, theta) => { const c = mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI * (theta || 0.56)), hairM); c.rotation.x = -(tilt == null ? 0.38 : tilt); c.scale.set(0.97, 1.08, 1.03); return c; };
    if (hairStyle === 'short' || hairStyle === 'long' || hairStyle === 'bun' || hairStyle === 'ponytail') head.add(cap(R * 1.06));
    if (hairStyle === 'buzz') head.add(cap(R * 1.02, 0.3, 0.5));
    if (hairStyle === 'long') { const b = capsule(R * 0.82, R * 1.5, hairM); b.scale.set(1.05, 1, 0.45); b.position.set(0, -R * 0.75, -R * 0.55); head.add(b); }
    if (hairStyle === 'bun') head.add(mesh(new THREE.SphereGeometry(R * 0.42, 20, 14), hairM, 0, R * 0.62, -R * 0.78));
    if (hairStyle === 'ponytail') { const pt = capsule(R * 0.22, R * 1.1, hairM); pt.position.set(0, -R * 0.2, -R * 1.08); pt.rotation.x = 0.35; head.add(pt); }
    if (hairStyle === 'curly') {
      head.add(cap(R * 1.1, 0.3, 0.6));
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, el = 0.35 + (i % 3) * 0.22; const p = V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(R * 1.02);
        if (p.z > R * 0.55 && p.y < R * 0.7) continue; head.add(mesh(new THREE.SphereGeometry(R * 0.36, 14, 10), hairM, p.x, p.y + R * 0.05, p.z - R * 0.08)); }
    }
    if (hairStyle === 'headscarf') {
      const scarf = M(scarfT), open = 1.05;
      const sc = mesh(new THREE.SphereGeometry(R * 1.13, 32, 20, Math.PI / 2 + open, Math.PI * 2 - open * 2, 0, Math.PI * 0.82), scarf); sc.material.side = THREE.DoubleSide; sc.scale.set(0.97, 1.06, 1.02); head.add(sc);
      const drape = mesh(new THREE.CylinderGeometry(R * 0.95, R * 1.55, R * 1.5, 28, 1, true), scarf, 0, -R * 1.25, -R * 0.08); drape.material.side = THREE.DoubleSide; head.add(drape);
    }
    if (o.glasses) { const gm = M(0x2a2a2e, { roughness: 0.4 }); [-1, 1].forEach((sx) => { const ring = mesh(new THREE.TorusGeometry(R * 0.24, R * 0.035, 6, 24), gm, sx * R * 0.34, R * 0.12, R * 0.98); head.add(ring); });
      head.add(mesh(new THREE.BoxGeometry(R * 0.22, R * 0.04, R * 0.04), gm, 0, R * 0.14, R * 1.0)); }
    // mobility aids
    if (mob === 'wheelchair') {
      const wc = new THREE.Group(), tyre = M(0x24262a, { roughness: 0.8 }), seatM = M('--fabric-1');
      wc.add(mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), seatM, 0, rig.seatH - 0.03, 0.02));
      const back = rbox(0.44, 0.42, 0.04, seatM, 0.2); back.position.set(0, rig.seatH + 0.22, -0.2); back.rotation.x = -0.12; wc.add(back);
      rig.wheels = [];
      [-1, 1].forEach((sx) => {
        const wh = new THREE.Group(); wh.position.set(sx * 0.29, 0.31, -0.06); wc.add(wh); rig.wheels.push(wh);
        const t1 = mesh(new THREE.TorusGeometry(0.29, 0.022, 10, 40), tyre); t1.rotation.y = Math.PI / 2; wh.add(t1);
        const rimm = mesh(new THREE.TorusGeometry(0.25, 0.008, 6, 40), metal, sx * 0.03, 0, 0); rimm.rotation.y = Math.PI / 2; wh.add(rimm);
        for (let i = 0; i < 6; i++) { const sp = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 4), metal); sp.rotation.x = (i / 6) * Math.PI; wh.add(sp); }
        const cast = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), tyre, sx * 0.2, 0.06, 0.26); cast.rotation.z = Math.PI / 2; wc.add(cast);
        wc.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), metal, sx * 0.21, 0.27, 0.24));
        const handle = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8), metal, sx * 0.21, rig.seatH + 0.25, -0.24); wc.add(handle);
      });
      wc.add(mesh(new THREE.BoxGeometry(0.36, 0.02, 0.14), metal, 0, 0.09, 0.36));
      g.add(wc); rig.chair = wc;
    } else if (mob === 'cane') {
      const cane = new THREE.Group(); cane.add(mesh(new THREE.CylinderGeometry(0.011 * u, 0.011 * u, 0.86 * u, 8), M('--wood', { finish: 'satin' }), 0, 0.43 * u, 0));
      const hook = mesh(new THREE.TorusGeometry(0.045 * u, 0.011 * u, 8, 16, Math.PI), M('--wood', { finish: 'satin' }), -0.045 * u, 0.86 * u, 0); cane.add(hook);
      cane.position.set(-(tw / 2 + 0.14 * u), 0, 0.16 * u); body.add(cane); rig.cane = cane;
    } else if (mob === 'walker') {
      const wk = new THREE.Group(), hgt = 0.82 * u;
      [[-0.26, 0.28], [0.26, 0.28], [-0.26, 0.62], [0.26, 0.62]].forEach(([x, z]) => wk.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, hgt, 8), metal, x * u, hgt / 2, z * u)));
      [-0.26, 0.26].forEach((x) => { const r = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.36 * u, 8), metal, x * u, hgt, 0.45 * u); r.rotation.x = Math.PI / 2; wk.add(r); });
      const fr = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.52 * u, 8), metal, 0, hgt * 0.7, 0.62 * u); fr.rotation.z = Math.PI / 2; wk.add(fr);
      g.add(wk); rig.walker = wk;
    }
    contact(g, { r: mob === 'wheelchair' ? 0.5 : mob === 'walker' ? 0.46 : 0.3 * W * u + 0.06, opacity: 0.4 });
    g.userData.rig = rig;
    pose(g, mob === 'wheelchair' ? 'sit' : o.pose || 'stand');
    if (o.idle !== false) idle(g);
    return place(g, o);
  }

  // ---- poses: set, not accumulated, so a replay can jump to any step
  function pose(p, name) {
    const r = p.userData.rig; if (!r) return p;
    const set = (j, x, z) => { if (r[j]) { r[j].rotation.x = x || 0; if (z != null) r[j].rotation.z = z; } };
    r.pose = name; r.body.position.y = 0;
    set('lHip', 0); set('rHip', 0); set('lKnee', 0); set('rKnee', 0); set('lSh', 0, 0.07); set('rSh', 0, -0.07); set('lEl', -0.12); set('rEl', -0.12);
    if (name === 'sit') { set('lHip', -Math.PI / 2); set('rHip', -Math.PI / 2); set('lKnee', Math.PI / 2); set('rKnee', Math.PI / 2); r.body.position.y = r.seatH - r.L; set('lSh', -0.35, 0.07); set('rSh', -0.35, -0.07); set('lEl', -0.95); set('rEl', -0.95); }
    if (name === 'wave') { set('rSh', 0, -2.55); set('rEl', -0.5); }
    if (name === 'point') { set('rSh', -1.45, -0.07); set('rEl', 0); }
    if (name === 'hold') { set('lSh', -0.4, 0.07); set('rSh', -0.4, -0.07); set('lEl', -1.1); set('rEl', -1.1); }
    if (r.mobility === 'walker') { set('lSh', -0.75, 0.07); set('rSh', -0.75, -0.07); set('lEl', -0.35); set('rEl', -0.35); }
    if (r.mobility === 'cane' && name === 'stand') { set('rSh', -0.18, -0.25); set('rEl', -0.3); }
    if (r.mobility === 'wheelchair') { set('lSh', -0.25, 0.12); set('rSh', -0.25, -0.12); set('lEl', -0.55); set('rEl', -0.55); }
    return p;
  }
  // ---- idle: a slow breath and a small head turn, so a still crowd is not frozen (off under reduced motion)
  function idle(p) {
    const r = p.userData.rig; if (!r || r.idling) return p; r.idling = true;
    ambient.push((dt, t) => { if (r.walking || !p.visible) return; r.torso.scale.y = 1 + 0.012 * Math.sin(t * 1.5 + r.phase); r.head.rotation.y = 0.07 * Math.sin(t * 0.33 + r.phase); });
    return p;
  }
  function gait(r, ph, amp, dist) {
    if (r.mobility === 'wheelchair') { (r.wheels || []).forEach((w) => { w.rotation.x = dist / 0.31; }); const push = 0.25 + 0.3 * Math.max(0, Math.sin(ph)) * amp; r.lSh.rotation.x = -push; r.rSh.rotation.x = -push; return; }
    const s = Math.sin(ph), sw = r.mobility ? 0.3 : 0.42;
    r.lHip.rotation.x = -s * sw * amp; r.rHip.rotation.x = s * sw * amp;
    r.lKnee.rotation.x = amp * (0.08 + 0.55 * Math.max(0, s)); r.rKnee.rotation.x = amp * (0.08 + 0.55 * Math.max(0, -s));
    if (!r.mobility) { r.lSh.rotation.x = s * 0.34 * amp; r.rSh.rotation.x = -s * 0.34 * amp; r.lEl.rotation.x = -0.15 - 0.15 * Math.max(0, -s) * amp; r.rEl.rotation.x = -0.15 - 0.15 * Math.max(0, s) * amp; }
    if (r.walker) r.walker.position.z = 0.04 * Math.sin(ph * 0.5) * amp;
    r.body.position.y = 0.022 * r.u * Math.abs(Math.cos(ph)) * amp - 0.01 * r.u * amp;
  }
  // ---- walk along a path by arc length: faces the way it goes (blended), swings limbs, bobs, settles; honours instant
  function walk(p, path, o) {   // o.with: people inside a moved group who walk along; o.onMove(pos): carried things follow
    o = o || {}; const riders = [p].concat(o.with || []).filter((q) => q && q.userData && q.userData.rig), r = (riders[0] && riders[0].userData.rig) || {};
    const pts = path.map((q) => (Array.isArray(q) ? (q.length === 2 ? V(q[0], p.position.y, q[1]) : v3(q)) : q.clone()));
    if (o.from !== false) pts.unshift(p.position.clone());
    const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : new THREE.LineCurve3(pts[0], pts[1]);
    const len = curve.getLength(), speed = (o.speed || (r.mobility === 'cane' || r.mobility === 'walker' ? 0.7 : 1.15)) * (r.u || 1);
    const dur = o.dur || Math.max(0.5, len / speed);
    const tanAt = (e) => curve.getTangentAt(clamp(e, 0.001, 0.999));
    const endYaw = o.face != null ? deg(o.face) : len > 1e-3 ? Math.atan2(tanAt(1).x, tanAt(1).z) : p.rotation.y;
    const finish = () => { p.position.copy(curve.getPointAt(1)); p.rotation.y = endYaw; riders.forEach((q) => { const rr = q.userData.rig; rr.walking = false; pose(q, rr.pose === 'sit' && rr.mobility !== 'wheelchair' ? 'stand' : rr.pose || 'stand'); }); if (o.onMove) o.onMove(p.position); };
    if (o.instant || reduced() || len < 1e-3) { finish(); return Promise.resolve(); }
    riders.forEach((q) => { q.userData.rig.walking = true; }); let yaw = p.rotation.y;
    return k.animate((t) => {
      const e = EASE.inOutSine(t), d = e * len; p.position.copy(curve.getPointAt(e));
      const tn = tanAt(e), want = Math.atan2(tn.x, tn.z); let dy = want - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * 0.18; p.rotation.y = yaw;
      riders.forEach((q) => { const rr = q.userData.rig; if (rr.lHip) gait(rr, (d / rr.stride) * Math.PI + rr.phase, Math.min(1, t * 5, (1 - t) * 5), d); });
      if (o.onMove) o.onMove(p.position);
    }, dur, 'linear').then(finish);
  }
  function turnTo(p, target, o) {   // face a point (or a part) with an eased turn
    o = o || {}; const at = target && target.isObject3D ? target.getWorldPosition(V(0, 0, 0)) : v3(target);
    const from = p.rotation.y, want = Math.atan2(at.x - p.position.x, at.z - p.position.z); let dy = Math.atan2(Math.sin(want - from), Math.cos(want - from));
    return k.animate((t, e) => { p.rotation.y = from + dy * e; }, o.instant ? 0 : o.dur || 0.5, 'inOutSine');
  }

  // ---- furniture
  function chair(o) {
    o = o || {}; const g = new THREE.Group(), seatM = M(o.color || '--fabric-1'), legM = M(o.legs || '--metal', { finish: 'satin', metalness: 0.4, roughness: 0.4 });
    const seat = rbox(0.44, 0.05, 0.42, seatM, 0.3); seat.position.y = 0.455; g.add(seat);
    [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]].forEach(([x, z]) => g.add(mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.44, 8), legM, x, 0.22, z)));
    if (o.back !== false) { const b = rbox(0.42, 0.34, 0.035, seatM, 0.3); b.position.set(0, 0.74, -0.2); b.rotation.x = -0.08; g.add(b);
      [-0.19, 0.19].forEach((x) => g.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 8), legM, x, 0.62, -0.2))); }
    contact(g, { r: 0.32, opacity: 0.26 });
    return place(g, o);
  }
  function table(o) {
    o = o || {}; const w = o.w || 1.8, d = o.d || 0.76, hh = o.h || 0.74, g = new THREE.Group();
    const top = rbox(w, 0.045, d, M(o.color || '--wood', { finish: 'satin', roughness: 0.55, clearcoat: 0.15 }), 0.2); top.position.y = hh - 0.022; g.add(top);
    if (o.cloth) { const cl = rbox(w + 0.02, hh - 0.03, d + 0.02, M(tok(o.cloth, 'fabric', 4)), 0.03); cl.position.y = (hh - 0.03) / 2; g.add(cl); }
    else { const legM = M(o.legs || '--metal', { finish: 'satin', metalness: 0.4, roughness: 0.4 }), ix = w / 2 - 0.07, iz = d / 2 - 0.07;
      [[-ix, -iz], [ix, -iz], [-ix, iz], [ix, iz]].forEach(([x, z]) => g.add(mesh(new THREE.CylinderGeometry(0.022, 0.02, hh - 0.04, 10), legM, x, (hh - 0.04) / 2, z))); }
    contact(g, { w: w * 1.25, d: d * 1.5, opacity: 0.22 });
    // chairs on the long sides: 'auto' (default) fills both, or a number, or false; sides: 'both' | 'front' (+z) | 'back' (−z)
    const seats = []; g.userData.seats = seats; g.userData.chairs = [];
    const per = o.chairs === false || o.chairs === 0 ? 0 : typeof o.chairs === 'number' ? o.chairs : Math.max(1, Math.floor((w + 0.1) / 0.72));
    const sides = o.sides || 'both';
    [['front', 1], ['back', -1]].forEach(([nm, sz]) => {
      if (!per || (sides !== 'both' && sides !== nm)) return;
      for (let i = 0; i < per; i++) {
        const x = per === 1 ? 0 : -w / 2 + w * (i + 0.5) / per, z = sz * (d / 2 + 0.2);
        const c = chair({ color: o.chairColor, parent: g, at: [x, 0, z], facing: sz > 0 ? 180 : 0 }); g.userData.chairs.push(c);
        seats.push({ pos: V(x, 0, sz * (d / 2 + 0.24)), facing: sz > 0 ? 180 : 0, chair: c });
      }
    });
    (o.items || []).forEach((it, i, all) => {
      const spec = typeof it === 'string' ? { type: it } : it, x = spec.x != null ? spec.x : -w / 2 + w * (i + 0.5) / all.length;
      const at = [x, hh, spec.z || 0], f = spec.facing != null ? spec.facing : 0;
      const make = { laptop, monitor, papers, plant, bin, sign: (q) => sign(spec.text || 'SIGN', Object.assign({ stand: true }, q)) }[spec.type];
      if (make) make(Object.assign({}, spec, { at, facing: f, parent: g }));
    });
    return place(g, o);
  }
  function seat(p, tbl, i, o) {   // sit a person on a table's chair i (its own pose and facing)
    const s = tbl.userData.seats && tbl.userData.seats[i]; if (!s) return p;
    tbl.updateMatrixWorld(true); const wp = tbl.localToWorld(s.pos.clone()); const par = p.parent || k.root; par.updateMatrixWorld(true);
    p.position.copy(par.worldToLocal(wp)); p.rotation.y = tbl.rotation.y + deg(s.facing); if (!(o && o.stand)) pose(p, 'sit');
    if (s.chair) { const r = p.userData.rig; if (r) r.seatH = 0.48; pose(p, 'sit'); }
    return p;
  }
  // ---- small props
  function laptop(o) { o = o || {}; const g = new THREE.Group(), body = M('--metal', { finish: 'satin', metalness: 0.45, roughness: 0.35 });
    g.add(mesh(new THREE.BoxGeometry(0.33, 0.018, 0.23), body, 0, 0.009, 0)); const lid = new THREE.Group(); lid.position.set(0, 0.018, -0.115); lid.rotation.x = -0.32; g.add(lid);
    lid.add(mesh(new THREE.BoxGeometry(0.33, 0.22, 0.01), body, 0, 0.11, 0)); const scr = mesh(new THREE.PlaneGeometry(0.3, 0.19), M(0x1f2a36, { roughness: 0.25 }), 0, 0.11, 0.0055); lid.add(scr);
    return place(g, o); }
  function monitor(o) { o = o || {}; const g = new THREE.Group(), body = M('--hair-1', { roughness: 0.4 });
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.012, 0.14), body, 0, 0.006, 0)); g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 8), body, 0, 0.1, -0.02));
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.31, 0.025), body, 0, 0.33, 0)); g.add(mesh(new THREE.PlaneGeometry(0.47, 0.28), M(0x22303d, { roughness: 0.25 }), 0, 0.33, 0.0135)); return place(g, o); }
  function papers(o) { o = o || {}; const g = new THREE.Group(), pm = M('--paper', { roughness: 0.9 }); const n = o.n || 3;
    for (let i = 0; i < n; i++) { const s = mesh(new THREE.BoxGeometry(0.21, 0.004, 0.297), pm, (i % 2) * 0.008, 0.002 + i * 0.0045, -(i % 3) * 0.006); s.rotation.y = (i - 1) * 0.06; g.add(s); } return place(g, o); }
  function plant(o) { o = o || {}; const g = new THREE.Group(), s = o.size || 1;
    g.add(mesh(new THREE.CylinderGeometry(0.16 * s, 0.12 * s, 0.3 * s, 20), M('--fabric-3'), 0, 0.15 * s, 0));
    const leaf = M(0x4e7a4c, { roughness: 0.8 }); for (let i = 0; i < 7; i++) { const a = i * 2.4, l = mesh(new THREE.SphereGeometry(0.11 * s, 12, 8), leaf, Math.cos(a) * 0.09 * s, (0.42 + (i % 3) * 0.12) * s, Math.sin(a) * 0.09 * s); l.scale.set(0.7, 1.6, 0.7); l.rotation.z = Math.cos(a) * 0.5; l.rotation.x = Math.sin(a) * 0.5; g.add(l); }
    contact(g, { r: 0.22 * s, opacity: 0.3 }); return place(g, o); }
  function bin(o) { o = o || {}; const g = new THREE.Group(), m = mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.36, 24, 1, true), M('--metal', { finish: 'satin', metalness: 0.4 }), 0, 0.18, 0); m.material.side = THREE.DoubleSide; g.add(m); contact(g, { r: 0.2, opacity: 0.3 }); return place(g, o); }
  function sign(text, o) {   // a sign: on a wall (default), on a floor stand (stand: true) or a table tent
    o = o || {}; const lines = [].concat(text), w = o.w || Math.max(0.5, Math.min(1.6, 0.16 + 0.055 * Math.max(...lines.map((t) => String(t).length)))), hh = o.h || w * 0.42;
    const g = new THREE.Group(), board = rbox(w + 0.03, hh + 0.03, 0.02, M(o.frame || '--metal', { finish: 'satin' }), 0.2), y0 = o.stand ? (o.y != null ? o.y : 1.15) : 0;
    board.position.y = y0; g.add(board);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: textTexture(lines, { ratio: hh / w, bg: o.bg, fg: o.fg }), toneMapped: false }));
    face.position.set(0, y0, 0.011); face.userData.l3dNoStyle = true; g.add(face);
    if (o.stand) { const pole = M('--metal', { finish: 'satin', metalness: 0.5 }); g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, y0, 8), pole, 0, y0 / 2, -0.02)); g.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.025, 24), pole, 0, 0.012, -0.02)); contact(g, { r: 0.22, opacity: 0.3 }); }
    g.userData.face = face; return place(g, o);
  }
  function door(o) {   // a door in its frame (a standalone prop; k.room puts one in a wall); open: degrees
    o = o || {}; const w = o.w || 0.92, hh = o.h || 2.1, g = new THREE.Group(), frameM = M(o.frame || '--paper', { finish: 'satin' });
    [-1, 1].forEach((sx) => g.add(mesh(new THREE.BoxGeometry(0.06, hh, 0.14), frameM, sx * (w / 2 + 0.03), hh / 2, 0)));
    g.add(mesh(new THREE.BoxGeometry(w + 0.12, 0.06, 0.14), frameM, 0, hh + 0.03, 0));
    const hinge = new THREE.Group(); hinge.position.set(-w / 2, 0, 0); hinge.rotation.y = -deg(o.open || 0); g.add(hinge);
    const leaf = rbox(w - 0.01, hh - 0.01, 0.045, M(o.color || '--wood', { finish: 'satin', roughness: 0.55 }), 0.05); leaf.position.set(w / 2, hh / 2, 0); hinge.add(leaf);
    hinge.add(mesh(new THREE.SphereGeometry(0.03, 12, 8), M('--metal', { finish: 'metal' }), w - 0.1, hh * 0.47, 0.04));
    if (o.label) { const s = sign(o.label, { parent: hinge, w: Math.min(w * 0.7, 0.6) }); s.position.set(w / 2, hh * 0.72, 0.03); }
    g.userData.leaf = hinge; return place(g, o);
  }
  // ---- a room: floor, walls with door and window openings, a sign; the walls between the camera and the room hide
  function room(o) {
    o = o || {}; const w = o.w || 8, d = o.d || 6, hh = o.h || 2.6, t = 0.1, g = new THREE.Group();
    const fkind = o.floor || 'tile', fm = M(o.floorColor || '--floor', { roughness: 0.82 });
    if (fkind !== 'plain') { fm.map = floorTexture(fkind); fm.map.repeat.set(w / (fkind === 'tile' ? 1.2 : 2.4), d / (fkind === 'tile' ? 1.2 : 2.4)); fm.needsUpdate = true; }
    const fl = mesh(new THREE.BoxGeometry(w, 0.06, d), fm, 0, -0.03, 0); fl.receiveShadow = true; g.add(fl);
    const wallM = M(o.wallColor || '--wall', { roughness: 0.95 }), trimM = M(o.trim || '--paper', { finish: 'satin' });
    const want = o.walls === false ? [] : (o.walls || 'back,left,right,front').split(/[\s,]+/);
    const openings = {}; const addOpen = (q, kind) => { (openings[q.wall || 'back'] = openings[q.wall || 'back'] || []).push(Object.assign({ kind }, q)); };
    if (o.door) [].concat(o.door).forEach((q) => addOpen(Object.assign({ w: 0.95, h: 2.1, at: 0.3 }, q), 'door'));
    (o.windows || []).forEach((q) => addOpen(Object.assign({ w: 1.4, h: 1.1, sill: 0.95, at: 0.5 }, q), 'window'));
    const walls = [];
    const WALL = { back: { len: w, pos: [0, 0, -d / 2], rot: 0, n: [0, 0, -1] }, front: { len: w, pos: [0, 0, d / 2], rot: Math.PI, n: [0, 0, 1] },
      left: { len: d, pos: [-w / 2, 0, 0], rot: Math.PI / 2, n: [-1, 0, 0] }, right: { len: d, pos: [w / 2, 0, 0], rot: -Math.PI / 2, n: [1, 0, 0] } };
    want.forEach((name) => {
      const W0 = WALL[name]; if (!W0) return;
      const wg = new THREE.Group(); wg.position.set(...W0.pos); wg.rotation.y = W0.rot; g.add(wg);
      const ops = (openings[name] || []).map((q) => ({ c: (q.at - 0.5) * W0.len, w: q.w, y0: q.kind === 'door' ? 0 : q.sill, y1: q.kind === 'door' ? q.h : q.sill + q.h, q })).sort((a, b) => a.c - b.c);
      let x = -W0.len / 2;
      const seg = (x0, x1, y0, y1) => { if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return; const m = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, t), wallM, (x0 + x1) / 2, (y0 + y1) / 2, 0); m.receiveShadow = true; wg.add(m); };
      ops.forEach((op) => { const a = op.c - op.w / 2, b = op.c + op.w / 2; seg(x, a, 0, hh); seg(a, b, op.y1, hh); seg(a, b, 0, op.y0); x = b;
        if (op.q.kind === 'door') { const dr = door(Object.assign({}, op.q, { at: [op.c, 0, 0], parent: wg, w: op.w, h: op.h, open: op.q.open != null ? op.q.open : 0 })); dr.rotation.y = 0; }
        else { const gl = mesh(new THREE.BoxGeometry(op.w, op.y1 - op.y0, 0.02), k.glass('--glass', 0.28), op.c, (op.y0 + op.y1) / 2, 0); wg.add(gl);
          wg.add(mesh(new THREE.BoxGeometry(op.w + 0.08, 0.05, t + 0.06), trimM, op.c, op.y0 - 0.025, 0)); } });
      seg(x, W0.len / 2, 0, hh);
      wg.add(mesh(new THREE.BoxGeometry(W0.len, 0.08, t + 0.02), trimM, 0, 0.04, 0));   // skirting
      walls.push({ g: wg, name, n: v3(W0.n), c: v3(W0.pos).setY(hh / 2) });
    });
    [].concat(o.sign || []).forEach((sg) => { const W0 = WALL[sg.wall || 'back']; if (!W0) return; const s = sign(sg.text, { parent: g, w: sg.w });
      const c = (sg.at != null ? sg.at - 0.5 : 0) * W0.len, inward = v3(W0.n).multiplyScalar(-(t / 2 + 0.012)), along = new THREE.Vector3(Math.cos(W0.rot), 0, -Math.sin(W0.rot)).multiplyScalar(c);
      s.position.copy(v3(W0.pos)).add(inward).add(along).setY(sg.y || 1.75); s.rotation.y = W0.rot; });
    // cut-away: a wall whose outer face points at the camera stands between the camera and the room, so it hides
    if (o.cutaway !== false) { const cp = new THREE.Vector3(); always.push(() => { g.updateMatrixWorld(); cp.copy(camera.position); g.worldToLocal(cp);
      walls.forEach((wl) => { const show = cp.clone().sub(wl.c).dot(wl.n) <= 0.05; if (wl.g.visible !== show) wl.g.visible = show; }); }); }
    g.userData.walls = walls; g.userData.size = [w, d, hh];
    return place(g, o);
  }

  // ---- a crowd: skin tones dealt evenly across the ramp from a seeded bag, varied build, height, age, hair and outfit;
  // identical on every verify run. layout: 'queue' (default) | 'row' | 'grid' | 'scatter', or at: [[x, z], …]
  function crowd(n, o) {
    o = o || {}; const rnd = mulberry32(o.seed != null ? o.seed : 7), bag = [];
    const deal = () => { if (!bag.length) { for (let i = 1; i <= 10; i++) bag.push(i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } } return bag.pop(); };
    const from = v3(o.from ? (o.from.length === 2 ? [o.from[0], 0, o.from[1]] : o.from) : [0, 0, 0]), dir = v3(o.dir ? (o.dir.length === 2 ? [o.dir[0], 0, o.dir[1]] : o.dir) : [0, 0, 1]).normalize();
    const gap = o.spacing || 0.8, layout = o.layout || 'queue', cols = o.cols || Math.ceil(Math.sqrt(n));
    const mobIdx = o.mobility === false || n < 5 ? -1 : Math.floor(n * 0.6);
    const out = [];
    for (let i = 0; i < n; i++) {
      const extra = (o.people && o.people[i]) || {}, age = extra.age || (rnd() < 0.18 ? 'older' : 'adult');
      const spec = Object.assign({ seed: Math.floor(rnd() * 1e9), skin: deal(), age, height: 0.92 + rnd() * 0.14 }, i === mobIdx ? { mobility: ['wheelchair', 'cane', 'walker'][Math.floor(rnd() * 3)] } : {}, o.each ? o.each(i) : {}, extra, { parent: o.parent || k.root });
      let at;
      if (o.at && o.at[i]) at = o.at[i];
      else if (layout === 'grid') at = from.clone().add(V((i % cols) * gap, 0, Math.floor(i / cols) * gap));
      else if (layout === 'scatter') { const a = rnd() * 6.283, rr = Math.sqrt(rnd()) * (o.radius || 2); at = from.clone().add(V(Math.cos(a) * rr, 0, Math.sin(a) * rr)); }
      else if (layout === 'row') at = from.clone().add(V(dir.z, 0, -dir.x).multiplyScalar((i - (n - 1) / 2) * gap));
      else at = from.clone().addScaledVector(dir, i * gap).add(V((rnd() - 0.5) * 0.12, 0, (rnd() - 0.5) * 0.08));
      spec.at = Array.isArray(at) ? at : at.toArray();
      if (spec.facing == null) spec.facing = o.facing != null ? o.facing : layout === 'queue' ? Math.atan2(-dir.x, -dir.z) * 180 / Math.PI : layout === 'scatter' ? rnd() * 360 : 0;
      out.push(person(spec));
    }
    return out;
  }
  Object.assign(k, { person, crowd, walk, idle, pose, turnTo, seat, table, chair, room, door, sign, laptop, monitor, papers, plant, bin, contact, ease: EASE });
}

/* ---------- registry ---------- */
const pending = {};
const live = {};
let themeHooked = false;

function view(id, builder, opts) {
  const host = document.querySelector(`[data-l3d="${CSS.escape(id)}"]`);
  if (!host) { console.warn('learn3d: no element with data-l3d="' + id + '"'); return; }
  pending[id] = { builder, opts: opts || {} };
  hookTheme();
  const L = Lr();
  if (L && L.whenVisible) L.whenVisible(host, () => mount(id, host));
  else mount(id, host);
}

function hookTheme() {
  if (themeHooked) return;
  themeHooked = true;
  const all = () => Object.values(live).forEach((v) => v.retint());
  new MutationObserver(all).observe(docEl, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
  if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', all);
}

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
  catch (e) { return false; }
}

/* the backdrop: a soft studio gradient (or a night sky) drawn into a texture, so bloom and shadows sit on it */
function backdropTexture(space, style) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const acc = hueOf(cssColor('--accent')).h, hsl = (s, l) => '#' + new THREE.Color().setHSL(acc, s, l, THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
  if (style === 'holo') {                       // deep night in the lesson's accent hue
    const r = g.createRadialGradient(256, 200, 10, 256, 256, 420);
    r.addColorStop(0, hsl(0.45, 0.11)); r.addColorStop(1, hsl(0.5, 0.025));
    g.fillStyle = r; g.fillRect(0, 0, 512, 512);
  } else if (style === 'blueprint') {           // drafting paper: deep accent with a fine grid
    const lin = g.createLinearGradient(0, 0, 0, 512); lin.addColorStop(0, hsl(0.55, 0.25)); lin.addColorStop(1, hsl(0.6, 0.13));
    g.fillStyle = lin; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = hsl(0.5, 0.75) + '14'; g.lineWidth = 1;
    for (let x = 0; x <= 512; x += 16) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 512); g.stroke(); g.beginPath(); g.moveTo(0, x + 0.5); g.lineTo(512, x + 0.5); g.stroke(); }
    const v = g.createRadialGradient(256, 256, 160, 256, 256, 400); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = v; g.fillRect(0, 0, 512, 512);
  } else if (style === 'riso') {                // printing paper, in both themes: it is a print
    g.fillStyle = '#f4eee2'; g.fillRect(0, 0, 512, 512);
  } else if (style === 'diorama') {             // a warm sky tinted by the lesson's second accent
    const a2 = hueOf(cssColor('--accent-2')).h, sky = (l) => '#' + new THREE.Color().setHSL(a2, 0.55, l, THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
    const lin = g.createLinearGradient(0, 0, 0, 512); lin.addColorStop(0, sky(isDark() ? 0.26 : 0.86)); lin.addColorStop(1, cssHex('--surface'));
    g.fillStyle = lin; g.fillRect(0, 0, 512, 512);
  } else if (space) {
    const r = g.createRadialGradient(256, 190, 20, 256, 256, 420);
    r.addColorStop(0, '#1d2446'); r.addColorStop(0.55, '#0b0f22'); r.addColorStop(1, '#04050c');
    g.fillStyle = r; g.fillRect(0, 0, 512, 512);
  } else {
    const top = cssHex('--surface'), bot = cssHex('--bg'), acc = cssHex('--accent');
    const lin = g.createLinearGradient(0, 0, 0, 512);
    lin.addColorStop(0, top); lin.addColorStop(1, bot);
    g.fillStyle = lin; g.fillRect(0, 0, 512, 512);
    const r = g.createRadialGradient(256, 150, 10, 256, 200, 380);
    r.addColorStop(0, acc + (isDark() ? '20' : '1c')); r.addColorStop(1, acc + '00');
    g.fillStyle = r; g.fillRect(0, 0, 512, 512);
    const v = g.createRadialGradient(256, 256, 200, 256, 256, 400);       // a gentle vignette
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, isDark() ? 'rgba(0,0,0,0.35)' : 'rgba(20,30,40,0.07)');
    g.fillStyle = v; g.fillRect(0, 0, 512, 512);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* a grid that fades out from the centre: reads as an infinite studio floor */
function gridFloor(size, color) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: color }, uSize: { value: size }, uFade: { value: size * 0.5 }, uAlpha: { value: 0.3 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uColor; uniform float uSize; uniform float uFade; uniform float uAlpha; varying vec3 vW;
      float line(float cell){ vec2 c = vW.xz / cell; vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c); return 1.0 - min(min(g.x, g.y), 1.0); }
      void main(){ float d = length(vW.xz); float fade = 1.0 - smoothstep(uFade * 0.35, uFade, d);
        float a = max(line(uSize / 24.0) * 0.4, line(uSize / 6.0) * 0.85) * fade; if (a < 0.01) discard;
        gl_FragColor = vec4(uColor, a * uAlpha); }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size * 2), mat);
  m.rotation.x = -Math.PI / 2; m.renderOrder = -1;
  return m;
}

/* ---------- one interactive 3D view ---------- */
async function mount(id, host) {
  if (live[id]) return;
  const { builder, opts } = pending[id];
  if (opts.style && !STYLE[opts.style]) console.warn(`learn3d: unknown style "${opts.style}" in ${id}; use one of ${Object.keys(STYLE).join(', ')}`);
  const S = STYLE[opts.style] ? opts.style : 'studio', SC = STYLE[S];
  host.classList.add('l3d-on');
  host.dataset.l3dStyle = S;
  const H = parseInt(host.dataset.height || opts.height || 380, 10);
  host.style.setProperty('--l3d-h', H + 'px');
  if (!webglOK()) {
    host.prepend(h('p', { class: 'l-sim-note' }, 'This 3D model needs WebGL, which this browser has turned off. The part list and captions below still work.'));
    host.classList.add('l3d-nogl');
    live[id] = { id, ready: true, nogl: true, retint() {} };
    return;
  }

  // ---- DOM: the stage holds the canvas and the floating controls
  const stage = h('div', { class: 'l3d-stage' + (opts.space ? ' l3d-space' : ''), tabindex: '0', role: 'application',
    'aria-label': (host.getAttribute('aria-label') || '3D model') + '. Drag to turn, pinch or scroll to zoom, tap a part to learn about it.' });
  const hint = h('div', { class: 'l3d-hint' }, `${ICON.cube}<span>${opts.hint || 'Drag to turn · pinch to zoom'}</span>`);
  const chips = h('div', { class: 'l3d-chips', role: 'toolbar', 'aria-label': 'Camera views' });
  const dock = h('div', { class: 'l3d-dock l3d-bar', role: 'toolbar', 'aria-label': '3D view controls' });
  const loader = h('div', { class: 'l3d-loader', 'aria-hidden': 'true' }, '<span></span>');
  const controlsBox = h('div', { class: 'l3d-controls' });
  const info = h('div', { class: 'l3d-info', 'aria-live': 'polite' });
  stage.append(loader, chips, hint, dock);
  host.prepend(stage, controlsBox, info);

  // ---- three
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(DPR);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = opts.exposure || 1.0;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = !opts.space && opts.shadows !== false && !SC.noShadow;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // kit 2.11: PCF honours shadow.radius (PCFSoft ignored it, so shadows were hard)
  stage.prepend(renderer.domElement);
  const labelR = new CSS2DRenderer();
  labelR.domElement.className = 'l3d-labels';
  stage.insertBefore(labelR.domElement, chips);

  const scene = new THREE.Scene();
  scene.background = backdropTexture(!!opts.space, S);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = opts.space ? 0.35 : 0.85;
  const root = new THREE.Group();
  scene.add(root);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, opts.space ? 0.25 : 0.55);
  const key = new THREE.DirectionalLight(0xfff4e6, opts.space ? 0.4 : 2.1);
  key.position.set(5, 10, 6);
  key.castShadow = renderer.shadowMap.enabled;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0xffffff, opts.space ? 0.2 : 1.1);
  rim.position.set(-6, 4, -8);
  scene.add(hemi, key, key.target, rim);
  if (SC.hemi != null) hemi.intensity = SC.hemi;
  if (SC.key != null) key.intensity = SC.key;
  if (SC.rim != null) rim.intensity = SC.rim;
  if (S === 'diorama') { key.color.set(0xffe2bf); hemi.color.set(0xfff0dd); }
  if (S === 'clay') { key.color.set(0xfff4e8); scene.environmentIntensity = 0.55; }
  if (opts.space) {
    const n = 900, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      pos.set([r * Math.cos(a) * 400, u * 400, r * Math.sin(a) * 400], i * 3);
      const b = 0.55 + rnd() * 0.45, tint = rnd();
      col.set([b * (tint > 0.8 ? 1 : 0.85), b * 0.9, b * (tint < 0.3 ? 1 : 0.95)], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false })));
  }

  const cam = opts.camera || {};
  const baseFov = cam.fov || SC.fov || 40;   // diorama: a long lens reads as isometric
  const camera = new THREE.PerspectiveCamera(baseFov, 1, 0.01, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reduced();
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.8;
  controls.zoomSpeed = 0.8;
  controls.autoRotateSpeed = 0.9;

  // ---- post: selective bloom. Only glow finishes, flows and stars bloom; everything else stays crisp in
  // both themes. Pass 1 renders the glowing things alone (the rest blacked out) and blurs them; pass 2
  // renders the scene and adds that glow on top.
  let composer = null, bloom = null, bloomComposer = null, risoPass = null;
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x000000 }), stash = new Map();
  const glowing = (o) => o.userData.l3dBloom || (o.isPoints && opts.space) || [].concat(o.material || []).some((m) => m.userData && m.userData.l3dGlow);
  function darken() {
    stash.clear();
    stash.set(scene, scene.background); scene.background = null;
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints) || !o.visible || glowing(o)) return;
      const tr = [].concat(o.material || []).some((m) => m.transparent && m.opacity < 0.6) || o.isLine || o.isPoints || (o.material && o.material.isShaderMaterial) || (o.material && o.material.isShadowMaterial);
      if (tr) { stash.set(o, 'hidden'); o.visible = false; } else { stash.set(o, o.material); o.material = darkMat; }
    });
  }
  function restore() {
    stash.forEach((v, o) => { if (o === scene) scene.background = v; else if (v === 'hidden') o.visible = true; else o.material = v; });
    stash.clear();
  }
  try {
    bloomComposer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));
    bloomComposer.renderToScreen = false;
    bloomComposer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), opts.bloom != null ? opts.bloom : SC.bloom != null ? SC.bloom : 0.85, 0.5, 0.0);
    bloomComposer.addPass(bloom);
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const mix = new ShaderPass(new THREE.ShaderMaterial({
      uniforms: { baseTexture: { value: null }, bloomTexture: { value: bloomComposer.renderTarget2.texture } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D baseTexture; uniform sampler2D bloomTexture; varying vec2 vUv; void main(){ gl_FragColor = texture2D(baseTexture, vUv) + texture2D(bloomTexture, vUv); }',
    }), 'baseTexture');
    mix.needsSwap = true;
    composer.addPass(mix);
    composer.addPass(new OutputPass());
    if (S === 'riso') {   // the print screen runs last, on the finished sRGB picture
      risoPass = new ShaderPass(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: RISO_FRAG }));
      composer.addPass(risoPass);
    }
  } catch (e) { console.warn('learn3d: post-processing off', e); composer = null; bloomComposer = null; }
  let bloomOff = false;
  function renderFrame() {
    if (!composer) { renderer.render(scene, camera); return; }
    if (!bloomOff) { darken(); try { bloomComposer.render(); } finally { restore(); } }
    composer.render();
  }
  // ---- adaptive quality: a slow device steps down one notch at a time (glow, then shadows, then
  // resolution) until it runs smoothly. Automated browsers keep full quality so screenshots are true.
  if (opts.quality === 'low') setTimeout(() => { while (quality > 0) stepDown(); });
  const automatedUA = navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent);
  let quality = 3, qSamples = [], qSkip = 30, qMeasure = opts.quality !== 'high' && !automatedUA;
  function stepDown() {
    quality--;
    if (quality === 2 && composer) {   // glow off: render the bloom target black once, then skip it
      bloom.strength = 0; darken(); try { bloomComposer.render(); } finally { restore(); } bloomOff = true;
    } else if (quality === 1) {
      renderer.shadowMap.enabled = false; key.castShadow = false;
      scene.traverse((o) => [].concat(o.material || []).forEach((m) => { m.needsUpdate = true; }));
    } else if (quality <= 0) { renderer.setPixelRatio(1); if (composer) composer.setPixelRatio(1); resize(); qMeasure = false; }
    host.dataset.l3dQuality = quality;
    qSamples = []; qSkip = 20;
  }
  function measure(dtMs) {
    if (!qMeasure || quality <= 0) return;
    if (qSkip > 0) { qSkip--; return; }   // the first frames after showing include shader compiles
    qSamples.push(dtMs);
    if (qSamples.length < 60) return;
    const med = qSamples.slice().sort((a, b) => a - b)[30];
    if (med > 28) stepDown(); else qSamples = [];   // ~35 fps or better: keep this quality, keep watching in 60-frame windows
  }

  // ---- state
  const always = [];   // per-frame work that runs even with reduced motion (physics a learner drives, GPU fields)
  const parts = {}, ticks = [], ambient = [], stepHooks = {}, sliders = [], drags = [], slots = {}, views = {}, listeners = {};
  let selected = null, hovered = null, playing = false, xray = false, explodeT = 0, cutOn = false;
  let tween = null, frames = 0, visible = false, maxed = false, dragging = null, findActive = null;
  let setPlaying = (on) => { playing = !!on; };
  const keyMap = {};
  host.querySelectorAll('.l3d-key [data-part]').forEach((dt) => {
    const dd = dt.nextElementSibling && dt.nextElementSibling.tagName === 'DD' ? dt.nextElementSibling : null;
    keyMap[dt.dataset.part] = { name: dt.textContent.trim(), info: dd ? dd.innerHTML : '' };
  });

  const emitEvt = (name, ...a) => (listeners[name] || []).forEach((fn) => { try { fn(...a); } catch (e) { console.warn('learn3d', e); } });
  const allMats = () => { const out = []; scene.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; ms.forEach((m) => out.push(m)); }); return out; };
  function meshesOf(obj) { const out = []; obj.traverse((o) => { if (o.isMesh) out.push(o); }); return out; }
  function matsOf(obj) { const out = []; meshesOf(obj).forEach((m) => [].concat(m.material || []).forEach((x) => out.push(x))); return out; }
  function partOf(o) { while (o) { if (o.userData && o.userData.l3dPart) return parts[o.userData.l3dPart]; o = o.parent; } return null; }

  /* ---- the kit handed to the builder ---- */
  const k = {
    THREE, scene, camera, controls, renderer, root, host, stage, version: VERSION, lights: { hemi, key, rim },
    get reducedMotion() { return reduced(); },
    renderNow() { controls.update(); renderFrame(); labelR.render(scene, camera); declutter(); },   // one frame on demand (verify captures; headless Chrome runs no frame loop)
    color: (spec) => cssColor(spec),
    mat: (spec, o) => makeMat(spec, o),
    glass: (spec, opacity) => makeMat(spec, { finish: 'glass', opacity: opacity == null ? 0.16 : opacity }),
    glow: (spec, strength) => makeMat(spec, { finish: 'glow', glow: strength || 2.6 }),
    box: (w, hh, d, o) => new THREE.Mesh(new RoundedBoxGeometry(w, hh, d, 4, Math.min(w, hh, d) * ((o && o.radius) || 0.16)), (o && o.material) || makeMat((o && o.color) || '--accent', o)),
    line(points, o) {
      o = o || {};
      const g = new THREE.BufferGeometry().setFromPoints(points.map(v3));
      const m = o.dashed ? new THREE.LineDashedMaterial({ dashSize: o.dash || 0.15, gapSize: o.gap || 0.1, transparent: true, opacity: o.opacity || 0.85 }) : new THREE.LineBasicMaterial({ transparent: true, opacity: o.opacity || 0.85 });
      m.color = cssColor(o.color || '--ink-soft');
      if (typeof (o.color || '--ink-soft') === 'string') m.userData.l3dToken = o.color || '--ink-soft';
      const l = new THREE.Line(g, m);
      if (o.dashed) l.computeLineDistances();
      return l;
    },
    tube(points, o) {
      o = o || {};
      const curve = points.isCurve ? points : new THREE.CatmullRomCurve3(points.map(v3), !!o.closed);
      return new THREE.Mesh(new THREE.TubeGeometry(curve, o.segments || 96, o.radius || 0.04, 12, !!o.closed), makeMat(o.color || '--accent', o));
    },
    arrow(from, to, o) {
      o = o || {};
      const a = v3(from), b = v3(to), dir = b.clone().sub(a), len = dir.length();
      const r = o.radius || Math.max(0.015, len * 0.025), head = Math.min(len * 0.35, r * 6);
      const g = new THREE.Group(), m = makeMat(o.color || '--accent', o);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r, Math.max(len - head, 0.0001), 16), m);
      shaft.position.y = (len - head) / 2;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 2.6, head, 24), m);
      cone.position.y = len - head / 2;
      g.add(shaft, cone);
      g.position.copy(a);
      if (len > 0) g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      return g;
    },
    grid(size, divisions) {
      const g = new THREE.GridHelper(size || 10, divisions || 10);
      g.material.transparent = true; g.material.opacity = 0.5;
      g.material.color = cssColor('--rule'); g.material.userData.l3dToken = '--rule';
      g.material.vertexColors = false;
      return g;
    },
    axes(len, o) {
      o = o || {};
      const g = new THREE.Group(), L = len || 2;
      [['x', [L, 0, 0], '--accent-2'], ['y', [0, L, 0], '--accent-3'], ['z', [0, 0, L], '--accent-5']].forEach(([n, p, c]) => {
        g.add(k.arrow([0, 0, 0], p, { color: c, radius: L * 0.012 }));
        if (o.labels !== false) g.add(k.label(p.map((x) => x * 1.08), (o.names && o.names[n]) || n, { kind: 'axis' }));
      });
      return g;
    },
    label(at, text, o) {
      o = o || {};
      const el = h('span', { class: 'l3d-label' + (o.kind ? ' is-' + o.kind : '') }, `<span class="l3d-label-text">${text}</span>`);
      const obj = new CSS2DObject(el);
      if (at && at.isObject3D) { at.add(obj); obj.position.copy(v3(o.offset || [0, 0, 0])); }
      else obj.position.copy(v3(at));
      obj.userData.l3dLabel = true;
      Object.defineProperty(obj, 'text', { set(t) { el.querySelector('.l3d-label-text').innerHTML = t; } });
      return obj;
    },
    part(pid, obj, o) {
      o = o || {};
      const km = keyMap[pid] || {};
      obj.userData.l3dPart = pid;
      meshesOf(obj).forEach((m) => { m.material = Array.isArray(m.material) ? m.material.map(cloneMat) : (m.material ? cloneMat(m.material) : m.material); });
      const p = { id: pid, obj, name: o.name || km.name || pid, info: o.info || km.info || '', base: obj.position.clone(),
        explode: o.explode ? v3(o.explode) : null, label: null, lift: 0, scale0: obj.scale.clone() };
      if (o.label !== false) {
        const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3());
        const lift = box.getSize(new THREE.Vector3()).y * 0.06;
        const at = o.labelAt ? v3(o.labelAt) : new THREE.Vector3(c.x, box.max.y + lift, c.z).sub(obj.getWorldPosition(new THREE.Vector3()));
        p.label = k.label(null, p.name, { kind: 'part' });
        p.label.position.copy(at);
        obj.add(p.label);
        p.label.element.addEventListener('click', (e) => { e.stopPropagation(); pick(pid, 'label'); });
      }
      parts[pid] = p;
      if (!obj.parent) root.add(obj);
      return obj;
    },
    /* glowing particles that stream along a path (data moving, current flowing, blood pumping) */
    flow(points, o) {
      o = o || {};
      const curve = points.isCurve ? points : new THREE.CatmullRomCurve3(points.map(v3), o.closed !== false);
      const n = o.count || 24, size = o.size || 0.06;
      const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 12, 8), makeMat(o.color || '--accent', { finish: 'glow', glow: o.glow || 3.2 }), n);
      mesh.castShadow = false; mesh.userData.l3dNoShadow = true; mesh.userData.l3dBloom = true;
      const dummy = new THREE.Object3D(), speed = o.speed || 0.12;
      const place = (t) => {
        for (let i = 0; i < n; i++) {
          const u = ((((i / n) + t * speed) % 1) + 1) % 1;   // JS % keeps the sign: wrap into [0, 1)
          dummy.position.copy(curve.getPointAt(u));
          const s = o.taper === false ? 1 : 0.55 + 0.45 * Math.sin(u * Math.PI * (o.closed === false ? 1 : 2) * (o.waves || 1)) ** 2;
          dummy.scale.setScalar(s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      };
      place(0);
      ambient.push((dt, t) => { if (mesh.visible) place(t); });
      return mesh;
    },
    views(map) { Object.assign(views, map); },
    tick(fn) { ticks.push(fn); },
    ambient(fn) { ambient.push(fn); },
    onStep(n, fn) { (stepHooks[n] = stepHooks[n] || []).push(fn); },
    on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
    slider(o) {
      const sid = 'l3d-' + id + '-s' + sliders.length;
      const out = h('output', { for: sid });
      const inp = h('input', { type: 'range', id: sid, min: o.min, max: o.max, step: o.step || 'any', value: o.value != null ? o.value : o.min });
      const fmt = o.format || ((v) => (+v).toLocaleString(undefined, { maximumFractionDigits: 3 }) + (o.unit ? (/^[°%′″]/.test(o.unit) ? '' : ' ') + o.unit : ''));
      const row = h('label', { class: 'l3d-slider', for: sid }, `<span class="l3d-slider-label">${o.label}</span>`);
      row.append(out, inp);
      controlsBox.append(row);
      const s = { o, inp, get value() { return +inp.value; }, set(v) { inp.value = v; upd(); } };
      const upd = () => {
        const p = (+inp.value - +o.min) / ((+o.max - +o.min) || 1);
        inp.style.setProperty('--p', (p * 100).toFixed(2) + '%');
        out.textContent = fmt(+inp.value);
        try { o.onInput && o.onInput(+inp.value); } catch (e) { console.warn('learn3d slider', e); }
      };
      inp.addEventListener('input', upd);
      sliders.push(s);
      requestAnimationFrame(upd);
      return s;
    },
    toggle(o) {
      const b = h('button', { type: 'button', class: 'l3d-toggle', role: 'switch', 'aria-checked': o.value ? 'true' : 'false', 'aria-pressed': o.value ? 'true' : 'false' }, `<span class="l3d-switch"></span><span>${o.label}</span>`);
      b.addEventListener('click', () => { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); b.setAttribute('aria-pressed', on); o.onChange && o.onChange(on); });
      controlsBox.append(b);
      if (o.value && o.onChange) requestAnimationFrame(() => o.onChange(true));
      return b;
    },
    /* a live readout pinned to the top of the stage (results of a slider, a state) */
    status(html) {
      let el = stage.querySelector('.l3d-status');
      if (!el) { el = h('div', { class: 'l3d-status', 'aria-live': 'polite' }); stage.append(el); }
      const api = { set(t) { el.innerHTML = t; el.classList.remove('is-in'); void el.offsetWidth; el.classList.add('is-in'); }, el };
      if (html != null) api.set(html);
      return api;
    },
    button(label, fn) { const b = h('button', { type: 'button', class: 'l3d-chipbtn' }, label); b.addEventListener('click', fn); controlsBox.append(b); return b; },
    drag(obj, o) { drags.push({ obj, o: o || {} }); obj.userData.l3dDrag = true; return obj; },
    slot(pid, target, o) { o = o || {}; slots[pid] = { target: target ? v3(target) : null, tol: o.tol || 0.35, start: o.start ? v3(o.start) : null, plane: o.plane, placed: true }; },
    animate(fn, dur, how) {   // how: an easing name from k.ease (kit 2.11) or a function; default inOut
      const ez = easeOf(how);
      return new Promise((res) => {
        if (reduced() || !dur) { fn(1, 1); res(); return; }
        const t0 = performance.now();
        const stepper = () => { const t = Math.min(1, (performance.now() - t0) / (dur * 1000)); fn(t, ez(t)); if (t < 1) requestAnimationFrame(stepper); else res(); };
        requestAnimationFrame(stepper);
      });
    },
    frame(obj, pad) { fit(obj || root, pad); },
    goView(name, instant) { goView(name, instant); },
    focus(pid) { focusPart(pid); },
    select(pid) { pick(pid, 'code'); },
    setExplode(t) { setExplode(t); },
    setXray(on) { setXray(on); },
    play(on) { setPlaying(on !== false); },
    /* flash a part's rim (a "this one, now" cue for tours, replays and walkthroughs) */
    pulse(pid, strength) {
      const p = parts[pid]; if (!p) return;
      const now = performance.now();
      matsOf(p.obj).forEach((m) => { const U = m.userData.l3dRimU; if (U) { U.rimStrength.value = strength || 2.6; m.userData.l3dFlash = now; } });
    },
    /* a glowing packet travels from one part (or point) to another along a gentle arc; resolves on arrival */
    packet(from, to, o) {
      o = o || {};
      const at = (x) => (typeof x === 'string' && parts[x] ? new THREE.Box3().setFromObject(parts[x].obj).getCenter(new THREE.Vector3()) : v3(x));
      if (o.instant || reduced()) return Promise.resolve(null);
      const a = at(from), b = at(to);
      const mat = makeMat(o.color || '--accent', { finish: 'glow', glow: 3 });
      if (SC.tone) { mat.color = toneColor(mat.color, SC.tone === 'line' ? 'holo' : SC.tone); mat.emissive = mat.color.clone(); }
      const m = new THREE.Mesh(new THREE.SphereGeometry(o.size || SPAN * 0.022, 18, 12), mat);
      m.userData.l3dNoStyle = true; m.raycast = () => {};
      const mid = a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, a.distanceTo(b) * (o.arc != null ? o.arc : 0.22), 0));
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      m.position.copy(a); scene.add(m);
      return k.animate((u, e) => m.position.copy(curve.getPoint(e)), o.dur || 0.9).then(() => {
        if (o.to && parts[o.to]) k.pulse(o.to);
        if (!o.keep) { scene.remove(m); m.geometry.dispose(); }
        return m;
      });
    },
    /* a step-through process replay (a debugger for ideas): kit.md#replay */
    replay(spec) { [].concat(spec).forEach((x) => x && voiced.push({ kind: 'replay', spec: x })); },
    /* a 3D rigid-body sandbox (Rapier): kit.md#physics-3d. await it inside the builder. */
    async physics(o) { physics3d = await makePhysics3d(o || {}); return physics3d; },
    /* a GPU particle field: tens of thousands of particles flowing through a vector field (kit.md#field) */
    field(o) { const f = makeField(o || {}); fields.push(f); return f; },
    /* a narrated walkthrough: the audio drives camera, focus and glow; kit.md#narrate */
    narrate(spec) { [].concat(spec).forEach((x) => x && voiced.push({ kind: 'narrate', spec: x })); },
  };

  installProps(k, { always, ambient, camera });   // kit 2.11: k.person, k.crowd, k.table, k.room… (kit.md#people)

  // ---- the view's style: materials, linework or point clouds, all toned from the lesson palette
  function markTone(m, tone) {
    const u = m.userData; u.l3dTone = tone;
    if (!u.l3dToken && m.color) u.l3dBase = '#' + m.color.getHexString(THREE.SRGBColorSpace);
    if (u.l3dGlow && !u.l3dEmissiveToken && m.emissive) u.l3dBaseE = '#' + m.emissive.getHexString(THREE.SRGBColorSpace);
  }
  function copyTone(from, to, tone) {
    const u = from.userData, v = to.userData;
    if (u.l3dToken) v.l3dToken = u.l3dToken; if (u.l3dBase) v.l3dBase = u.l3dBase; v.l3dTone = tone;
  }
  function addEdges(mesh, src) {
    let eg = new THREE.EdgesGeometry(mesh.geometry, 24), lattice = false;
    if (eg.attributes.position.count < 24) {   // smooth shapes have no hard edges: draw a light lattice instead
      const p = mesh.geometry.parameters || {}, ty = mesh.geometry.type;
      const lo = ty === 'SphereGeometry' ? new THREE.SphereGeometry(p.radius, 16, 10)
        : ty === 'TorusGeometry' ? new THREE.TorusGeometry(p.radius, p.tube, 6, 40)
          : ty === 'CylinderGeometry' ? new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 20, 1, p.openEnded) : null;
      eg.dispose(); eg = lo ? new THREE.WireframeGeometry(lo) : new THREE.EdgesGeometry(mesh.geometry, 8); lattice = !!lo;
    }
    const lm = new THREE.LineBasicMaterial({ transparent: true, opacity: lattice ? 0.5 : 0.95, depthWrite: false });
    copyTone(src, lm, 'line');
    const ls = new THREE.LineSegments(eg, lm); ls.userData.l3dNoStyle = true; ls.raycast = () => {};
    mesh.add(ls);
  }
  let holoBudget = 60000;
  function addPoints(mesh, src) {
    if (holoBudget <= 0) return;
    const sampler = new MeshSurfaceSampler(mesh).build();
    const area = sampler.distribution ? sampler.distribution[sampler.distribution.length - 1] : 1;
    const n = Math.min(holoBudget, Math.round(clamp(area / (span * span) * 26000, 120, 6000)));
    holoBudget -= n;
    const pos = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { sampler.sample(v); pos.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const size = span * 0.0062;
    const pm = new THREE.PointsMaterial({ size, sizeAttenuation: true, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
    copyTone(src, pm, 'holo');
    const pts = new THREE.Points(g, pm);
    pts.userData.l3dNoStyle = true; pts.userData.l3dBloom = true; pts.userData.l3dHoloBase = size; pts.raycast = () => {};
    mesh.add(pts); holoPts.push(pts);
  }
  function applyStyle() {
    if (S === 'studio') return;
    const all = []; root.traverse((o) => { if (!o.userData.l3dNoStyle) all.push(o); });
    all.forEach((o) => {
      if (o.isLine && o.material) {
        [].concat(o.material).forEach((m) => { markTone(m, S === 'holo' ? 'holo' : S === 'blueprint' ? 'line' : SC.tone); if (S === 'holo') { m.blending = THREE.AdditiveBlending; m.transparent = true; } });
        return;
      }
      if (!o.isMesh) return;
      const mats = [].concat(o.material || []).filter((m) => m && m.color);
      mats.forEach((m) => {
        markTone(m, S === 'blueprint' ? 'fill' : SC.tone);
        if (!m.isMeshStandardMaterial) return;
        if (S === 'clay' || S === 'riso' || S === 'diorama') {
          m.roughness = S === 'clay' ? 0.9 : 0.82; m.metalness = 0;
          if ('clearcoat' in m) m.clearcoat = 0;
          if ('transmission' in m) m.transmission = 0;
        }
        if (m.userData.l3dKind && (S === 'clay' || S === 'diorama' || S === 'riso')) {   // kit 2.11: skin stays skin, wood stays wood
          m.userData.l3dToneAmt = S === 'riso' ? 0.45 : (KIND_TONE[m.userData.l3dKind] || 0.35); m.roughness = KIND_ROUGH[m.userData.l3dKind] || m.roughness;
          if (m.userData.l3dKind === 'metal') m.metalness = 0.35;
        } else if (!m.userData.l3dToken && m.userData.l3dBase && (S === 'clay' || S === 'diorama')) m.userData.l3dToneAmt = 0.5;   // a physical hex colour (an orange bag) keeps half its own colour
        if (S === 'diorama') m.flatShading = true;
        if (S === 'clay' && m.userData.l3dRim) m.userData.l3dRim.base *= 0.5;
        if (S === 'riso' && m.userData.l3dGlow) m.emissiveIntensity = Math.min(m.emissiveIntensity, 0.8);
        if (S === 'blueprint') { m.transparent = true; m.opacity = Math.min(m.opacity, 0.55); m.roughness = 1; m.metalness = 0; if ('clearcoat' in m) m.clearcoat = 0; }
        if (S === 'holo' && !o.isInstancedMesh) { m.colorWrite = false; m.depthWrite = false; }
        m.needsUpdate = true;
      });
      if (!mats.length || !o.geometry || o.isInstancedMesh) return;
      if (S === 'blueprint') addEdges(o, mats[0]);
      if (S === 'holo') addPoints(o, mats[0]);
    });
  }

  const voiced = [];   // kit 2.11: { kind: 'replay' | 'narrate', spec }, in the order the builder called them
  let SPAN = 1, physics3d = null;
  const fields = [];

  // ---- 3D physics (Rapier, MIT). The course's own copy first (offline), the CDN when opened as a file.
  async function makePhysics3d(o) {
    let R;
    // the course copy, relative to the page however the kit was loaded; the CDN when opened as a file
    try { R = await import(new URL('assets/vendor/rapier3d-compat.mjs', document.baseURI).href); } catch (e) { R = await import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js'); }
    R = R.default || R; await R.init();
    const world = new R.World({ x: 0, y: o.gravity != null ? o.gravity : -9.81, z: 0 });
    const bodies = [];
    const shapeOf = (mesh, b) => {
      const g = mesh.geometry, pr = g.parameters || {}, s = mesh.scale;
      if (b.shape === 'ball' || g.type === 'SphereGeometry' || g.type === 'IcosahedronGeometry') { g.computeBoundingSphere(); return R.ColliderDesc.ball((pr.radius || g.boundingSphere.radius) * s.x); }
      if (b.shape === 'cylinder' || g.type === 'CylinderGeometry') return R.ColliderDesc.cylinder((pr.height || 1) * s.y / 2, (pr.radiusTop || pr.radiusBottom || 0.5) * s.x);
      if (b.shape === 'hull') { const v = g.attributes.position.array; return R.ColliderDesc.convexHull(new Float32Array(v)) || R.ColliderDesc.cuboid(0.5, 0.5, 0.5); }
      g.computeBoundingBox(); const sz = g.boundingBox.getSize(new THREE.Vector3());
      return R.ColliderDesc.cuboid(sz.x * s.x / 2, sz.y * s.y / 2, sz.z * s.z / 2);
    };
    const api = {
      R, world, bodies,
      /* add a mesh: { type: 'dynamic' | 'fixed' | 'kinematic', shape, mass, bounce, friction, drag: true } */
      body(mesh, b) {
        b = b || {};
        mesh.updateMatrixWorld(true);
        const wp = mesh.getWorldPosition(new THREE.Vector3()), wq = mesh.getWorldQuaternion(new THREE.Quaternion());
        const ty = b.type || 'dynamic';
        const desc = ty === 'fixed' ? R.RigidBodyDesc.fixed() : ty === 'kinematic' ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic();
        desc.setTranslation(wp.x, wp.y, wp.z).setRotation({ x: wq.x, y: wq.y, z: wq.z, w: wq.w });
        if (b.damping != null) desc.setLinearDamping(b.damping);
        const rb = world.createRigidBody(desc);
        const cd = shapeOf(mesh, b).setRestitution(b.bounce != null ? b.bounce : 0.2).setFriction(b.friction != null ? b.friction : 0.6);
        if (b.mass != null) cd.setMass(b.mass);
        world.createCollider(cd, rb);
        const rec = { mesh, rb, type: ty, home: { p: wp.clone(), q: wq.clone() }, drag: b.drag !== false && ty === 'dynamic' };
        bodies.push(rec); return rec;
      },
      // a solid floor you can see (things that fall off must land somewhere visible); o.visible: false hides it
      ground(y, size, o) {
        const d = R.RigidBodyDesc.fixed().setTranslation(0, (y || 0) - 0.05, 0); const rb = world.createRigidBody(d);
        world.createCollider(R.ColliderDesc.cuboid(size || 50, 0.05, size || 50).setFriction(0.8), rb);
        if (!o || o.visible !== false) {
          const bb = new THREE.Box3().setFromObject(root), sz = bb.isEmpty() ? new THREE.Vector3(4, 0, 4) : bb.getSize(new THREE.Vector3());
          const rad = size && size < 50 ? size : Math.max(2, Math.max(sz.x, sz.z) * 0.62);   // sized to the scene so the camera keeps its framing
          const g = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.08, 64), makeMat((o && o.color) || '--surface-2', { finish: 'matte' }));
          g.position.y = (y || 0) - 0.04; g.receiveShadow = true; root.add(g);
        }
        return rb;
      },
      push(rec, v) { rec.rb.wakeUp(); rec.rb.applyImpulse({ x: v[0], y: v[1], z: v[2] }, true); },
      // a platform turns toward the angle at a real speed: an instant jump would fling whatever sits on it
      tilt(rec, euler, degPerSec) { rec.tiltTo = new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler)); rec.tiltRate = THREE.MathUtils.degToRad(degPerSec || 45); },
      reset() { bodies.forEach((x) => { const { p: pp, q } = x.home; x.rb.setTranslation(pp, true); x.rb.setRotation(q, true); if (x.type === 'dynamic') { x.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); x.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); } }); },
      step(seconds) { const n = Math.round((seconds || 0) * 60); for (let i = 0; i < n; i++) world.step(); sync(); },
      onStep: null,
    };
    function sync() {
      bodies.forEach((x) => {
        if (x.type === 'fixed') return;
        const tr = x.rb.translation(), r = x.rb.rotation();
        const wp = new THREE.Vector3(tr.x, tr.y, tr.z), wq = new THREE.Quaternion(r.x, r.y, r.z, r.w);
        const par = x.mesh.parent;
        if (par) { par.updateMatrixWorld(true); par.worldToLocal(wp); wq.premultiply(par.getWorldQuaternion(new THREE.Quaternion()).invert()); }
        x.mesh.position.copy(wp); x.mesh.quaternion.copy(wq);
      });
    }
    let acc = 0;
    function easeTilts(h) {
      bodies.forEach((x) => {
        if (!x.tiltTo) return;
        const r = x.rb.rotation(), cur = new THREE.Quaternion(r.x, r.y, r.z, r.w), ang = cur.angleTo(x.tiltTo);
        if (ang < 1e-4) { x.tiltTo = null; return; }
        cur.rotateTowards(x.tiltTo, x.tiltRate * h);
        x.rb.setNextKinematicRotation({ x: cur.x, y: cur.y, z: cur.z, w: cur.w });
        bodies.forEach((y) => { if (y.type === 'dynamic') y.rb.wakeUp(); });
      });
    }
    const stepOnce = () => { easeTilts(1 / 60); world.step(); };
    api.step = (seconds) => { const n = Math.round((seconds || 0) * 60); for (let i = 0; i < n; i++) stepOnce(); sync(); };
    always.push((dt) => { acc = Math.min(acc + dt, 0.1); while (acc >= 1 / 60) { stepOnce(); acc -= 1 / 60; } sync(); if (api.onStep) api.onStep(api); });
    // grab and throw: a spring pulls the grabbed body toward the pointer on a plane through the grab point
    let grab = null; const rc = new THREE.Raycaster(), nd = new THREE.Vector2(), plane = new THREE.Plane(), hitP = new THREE.Vector3();
    const toN = (e) => { const r = renderer.domElement.getBoundingClientRect(); nd.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); rc.setFromCamera(nd, camera); };
    renderer.domElement.addEventListener('pointerdown', (e) => {
      toN(e);
      const list = bodies.filter((x) => x.drag).map((x) => x.mesh);
      const xs = list.length ? rc.intersectObjects(list, true) : [];
      if (!xs.length) return;
      let m = xs[0].object; while (m && !bodies.find((x) => x.mesh === m)) m = m.parent;
      const rec = bodies.find((x) => x.mesh === m); if (!rec) return;
      e.stopImmediatePropagation(); controls.enabled = false; hint.classList.add('is-gone');
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), xs[0].point);
      grab = { rec, target: xs[0].point.clone() }; renderer.domElement.setPointerCapture(e.pointerId); stage.classList.add('is-dragging');
    }, true);
    renderer.domElement.addEventListener('pointermove', (e) => { if (!grab) return; toN(e); if (rc.ray.intersectPlane(plane, hitP)) grab.target.copy(hitP); }, true);
    const release = () => { if (!grab) return; grab = null; controls.enabled = true; stage.classList.remove('is-dragging'); };
    renderer.domElement.addEventListener('pointerup', release, true);
    renderer.domElement.addEventListener('pointercancel', release, true);
    always.unshift(() => {
      if (!grab) return;
      const rb = grab.rec.rb, tr = rb.translation(), v = rb.linvel(), k2 = 60, c = 12, m = rb.mass();
      rb.wakeUp();
      rb.applyImpulse({ x: ((grab.target.x - tr.x) * k2 - v.x * c) * m / 60, y: ((grab.target.y - tr.y) * k2 - v.y * c + 9.81) * m / 60, z: ((grab.target.z - tr.z) * k2 - v.z * c) * m / 60 }, true);
    });
    return api;
  }

  // ---- GPU particle field (WebGL2 float textures via GPUComputationRenderer)
  const NOISE_GLSL = `vec4 l3dPerm(vec4 x){return mod(((x*34.0)+1.0)*x,289.0);} vec4 l3dTis(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
i=mod(i,289.0);vec4 p=l3dPerm(l3dPerm(l3dPerm(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
float n_=1.0/7.0;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;
vec4 h=1.0-abs(x)-abs(y);vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
vec4 norm=l3dTis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
vec3 curlNoise(vec3 p){const float e=0.1;vec3 dx=vec3(e,0,0),dy=vec3(0,e,0),dz=vec3(0,0,e);
float x1=snoise(p+dy+vec3(31.4))-snoise(p-dy+vec3(31.4)),x2=snoise(p+dz+vec3(-19.2))-snoise(p-dz+vec3(-19.2));
float y1=snoise(p+dz)-snoise(p-dz),y2=snoise(p+dx+vec3(31.4))-snoise(p-dx+vec3(31.4));
float z1=snoise(p+dx+vec3(-19.2))-snoise(p-dx+vec3(-19.2)),z2=snoise(p+dy)-snoise(p-dy);
return vec3(x1-x2,y1-y2,z1-z2)/(2.0*e);}
float l3dHash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}`;
  const FIELDS = {
    curl: 'vec3 field(vec3 p, float t){ return curlNoise(p * 0.35 + vec3(0.0, t * 0.08, 0.0)); }',
    vortex: 'vec3 field(vec3 p, float t){ vec3 s = vec3(-p.z, 0.0, p.x) / (0.6 + length(p.xz)); return s * 1.6 - vec3(p.x, p.y * 0.8, p.z) * 0.12 + curlNoise(p * 0.5 + t * 0.05) * 0.25; }',
    stream: 'vec3 field(vec3 p, float t){ return vec3(1.0, 0.0, 0.0) + curlNoise(p * 0.45 + vec3(t * 0.1, 0.0, 0.0)) * 0.35; }',
    heat: 'vec3 field(vec3 p, float t){ return vec3(0.0, 1.0, 0.0) * (1.2 - abs(p.x) * 0.15) + curlNoise(p * 0.6 + vec3(0.0, -t * 0.2, 0.0)) * 0.55; }',
  };
  function makeField(o) {
    const side = Math.max(16, Math.min(512, Math.ceil(Math.sqrt(o.count || 32768)))), n = side * side;
    const B = v3(o.bounds || [6, 4, 6]), C0 = v3(o.center || [0, 0, 0]);
    const gpu = new GPUComputationRenderer(side, side, renderer);
    const p0 = gpu.createTexture(), vel0 = gpu.createTexture(), a = p0.image.data;
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { a[i * 4] = (rnd() - 0.5) * B.x; a[i * 4 + 1] = (rnd() - 0.5) * B.y; a[i * 4 + 2] = (rnd() - 0.5) * B.z; a[i * 4 + 3] = rnd() * (o.life || 6); }
    const fieldSrc = o.glsl || FIELDS[o.type || 'curl'] || FIELDS.curl;
    const common = `uniform float uTime; uniform float uDt; uniform vec3 uB; uniform float uSpeed; uniform float uLife; uniform float uEmitX;\n${NOISE_GLSL}\n${fieldSrc}\n`;
    const velVar = gpu.addVariable('tVel', common + `void main(){ vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tPos, uv); vec4 V = texture2D(tVel, uv);
      vec3 f = field(P.xyz, uTime) * uSpeed; gl_FragColor = vec4(mix(V.xyz, f, 0.12), 1.0); }`, vel0);
    const posVar = gpu.addVariable('tPos', common + `void main(){ vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 P = texture2D(tPos, uv); vec3 V = texture2D(tVel, uv).xyz;
      P.xyz += V * uDt; P.w -= uDt; vec3 h = uB * 0.5;
      if (P.w < 0.0 || any(greaterThan(abs(P.xyz), h * 1.05))) {
        float r1 = l3dHash(uv + uTime), r2 = l3dHash(uv * 1.7 + uTime * 1.3), r3 = l3dHash(uv * 2.3 - uTime);
        P.xyz = (vec3(r1, r2, r3) - 0.5) * uB; if (uEmitX > 0.5) P.x = -h.x; P.w = uLife * (0.5 + 0.5 * r2); }
      gl_FragColor = P; }`, p0);
    gpu.setVariableDependencies(velVar, [posVar, velVar]); gpu.setVariableDependencies(posVar, [posVar, velVar]);
    [velVar, posVar].forEach((vv) => Object.assign(vv.material.uniforms, { uTime: { value: 0 }, uDt: { value: 0.016 }, uB: { value: B }, uSpeed: { value: o.speed || 1.4 }, uLife: { value: o.life || 6 }, uEmitX: { value: o.type === 'stream' ? 1 : 0 } }));
    const err = gpu.init();
    if (err) { console.warn('learn3d field: GPU particles unavailable (' + err + ')'); host.prepend(h('p', { class: 'l-sim-note' }, 'This device cannot run the particle field.')); return { ok: false, count: 0 }; }
    const ref = new Float32Array(n * 2); for (let i = 0; i < n; i++) { ref[i * 2] = ((i % side) + 0.5) / side; ref[i * 2 + 1] = (Math.floor(i / side) + 0.5) / side; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('ref', new THREE.BufferAttribute(ref, 2));
    const cA = new THREE.Color(), cB = new THREE.Color();
    const tint = () => { const tone = SC.tone === 'line' ? 'holo' : SC.tone; [[cA, o.colors ? o.colors[0] : '--accent'], [cB, o.colors ? o.colors[1] : '--accent-2']].forEach(([c, tok]) => { const base = cssColor(tok); c.copy(tone ? toneColor(base, tone) : base); }); };
    tint();
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: S === 'riso' || S === 'clay' ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { tPos: { value: null }, tVel: { value: null }, uSize: { value: (o.size || 1) * SPAN * 0.0045 }, uA: { value: cA }, uB2: { value: cB }, uLife: { value: o.life || 6 }, uScale: { value: 300 } },
      vertexShader: `uniform sampler2D tPos; uniform sampler2D tVel; uniform float uSize; uniform float uScale; uniform float uLife; attribute vec2 ref; varying float vS; varying float vA;
        void main(){ vec4 P = texture2D(tPos, ref); vec3 V = texture2D(tVel, ref).xyz; vS = clamp(length(V) / 2.0, 0.0, 1.0);
          vA = smoothstep(0.0, 0.6, P.w) * smoothstep(uLife, uLife - 0.6, P.w);
          vec4 mv = modelViewMatrix * vec4(P.xyz, 1.0); gl_PointSize = uSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uA; uniform vec3 uB2; varying float vS; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float a = smoothstep(0.5, 0.1, d) * vA;
          gl_FragColor = vec4(mix(uA, uB2, vS), a * 0.9); }`,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false; pts.position.copy(C0); pts.userData.l3dBloom = true; pts.userData.l3dNoStyle = true; pts.raycast = () => {};
    root.add(pts);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(B.x, B.y, B.z), new THREE.MeshBasicMaterial({ visible: false })); bb.position.copy(C0); bb.userData.l3dNoStyle = true; bb.raycast = () => {}; root.add(bb);   // so framing and the floor see the field's extent
    let tt = 0, frames2 = 0;
    const api = { ok: true, count: n, points: pts, set speed(v) { [velVar, posVar].forEach((vv) => { vv.material.uniforms.uSpeed.value = v; }); }, get frames() { return frames2; } };
    always.push((dt) => {
      tt += dt; frames2++;
      [velVar, posVar].forEach((vv) => { vv.material.uniforms.uTime.value = tt; vv.material.uniforms.uDt.value = Math.min(dt, 0.033); });
      gpu.compute();
      mat.uniforms.tPos.value = gpu.getCurrentRenderTarget(posVar).texture; mat.uniforms.tVel.value = gpu.getCurrentRenderTarget(velVar).texture;
      mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    });
    k.on('theme', tint);
    for (let i = 0; i < 90; i++) always[always.length - 1](1 / 60);   // pre-warm so the first frame is already flowing
    return api;
  }
  // ---- build the content
  try { await builder(k); }
  catch (e) { console.error('learn3d: the builder for "' + id + '" failed', e); loader.remove(); host.prepend(h('p', { class: 'l-sim-note' }, 'This 3D model failed to build. Tell Claude in your course session.')); return; }

  // ---- shadows + floor fitted to the content (shaders are compiled after, once the scene is complete)
  const box0 = new THREE.Box3().setFromObject(root);
  const size0 = box0.getSize(new THREE.Vector3()), c0 = box0.getCenter(new THREE.Vector3());
  const span = Math.max(size0.x, size0.z, size0.y, 1);
  SPAN = span;
  const holoPts = [];
  applyStyle();
  root.traverse((o) => { if (o.isMesh && !o.userData.l3dNoShadow) { const tr = [].concat(o.material || []).some((m) => m.transparent && m.opacity < 0.6); o.castShadow = !tr; o.receiveShadow = !tr; } });
  let floor = null, shadowCatch = null;
  if (!opts.space && opts.floor !== false && isFinite(box0.min.y)) {
    const fy = box0.min.y - span * 0.004;
    shadowCatch = new THREE.Mesh(new THREE.PlaneGeometry(span * 4, span * 4), new THREE.ShadowMaterial({ opacity: isDark() ? 0.45 : 0.3 }));
    shadowCatch.rotation.x = -Math.PI / 2; shadowCatch.position.set(c0.x, fy, c0.z); shadowCatch.receiveShadow = true;
    floor = gridFloor(span * 1.6, cssColor('--ink-faint'));
    floor.position.set(c0.x, fy + 0.001, c0.z);
    scene.add(shadowCatch, floor);
  }
  if (floor && (S === 'clay' || S === 'riso' || S === 'diorama')) floor.visible = false;   // these sit on their shadow alone
  if (S === 'holo' || S === 'blueprint') root.traverse((o) => { if (o.userData.l3dContact) o.visible = false; });   // contact shadows belong to lit, solid styles
  if (S === 'holo' && isFinite(box0.min.y)) {   // a scanner ring sweeping up through the model
    const scan = new THREE.Mesh(new THREE.RingGeometry(span * 0.6, span * 0.63, 96), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    scan.material.color = toneColor(cssColor('--accent'), 'holo'); scan.rotation.x = -Math.PI / 2; scan.position.set(c0.x, box0.min.y, c0.z);
    scan.userData.l3dBloom = true; scan.raycast = () => {}; scene.add(scan);
    ambient.push((dt, ta) => { scan.position.y = box0.min.y + ((ta * 0.22) % 1) * size0.y * 1.05; });
  }
  key.position.copy(c0).add(new THREE.Vector3(span * 0.6, span * 1.25, span * 0.75));
  key.target.position.copy(c0);
  const sc = key.shadow.camera; sc.left = sc.bottom = -span * 1.2; sc.right = sc.top = span * 1.2; sc.near = 0.1; sc.far = span * 5; sc.updateProjectionMatrix();

  // ---- camera: authored, or fitted to the content
  function fit(obj, pad) {
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const d = (r * (pad || 1.2)) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
    const dir = new THREE.Vector3(0.55, 0.45, 1).normalize();
    camera.position.copy(c).addScaledVector(dir, d);
    controls.target.copy(c);
    camera.near = Math.max(d / 200, 0.005); camera.far = d * 40; camera.updateProjectionMatrix();
    controls.maxDistance = d * 3; controls.minDistance = r * 0.25;
  }
  if (cam.pos) {
    camera.position.copy(v3(cam.pos)); controls.target.copy(v3(cam.target || [0, 0, 0]));
    const d = camera.position.distanceTo(controls.target);
    camera.near = Math.max(d / 200, 0.005); camera.far = d * 40; camera.updateProjectionMatrix();
    controls.maxDistance = d * 3; controls.minDistance = d * 0.12;
  } else fit(root);
  views.reset = views.reset || { pos: camera.position.toArray(), target: controls.target.toArray(), label: 'Reset' };
  // compile every shader now, without blocking the page, so the first frame doesn't stall
  try { if (renderer.compileAsync && renderer.getContext().getExtension('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera); } catch (e) { /* compiles on first frame instead */ }
  controls.autoRotate = !!opts.autoRotate && !reduced();
  controls.maxPolarAngle = opts.space ? Math.PI : Math.PI * 0.49;   // studio scenes never go under the floor
  controls.update();

  function goView(name, instant) {
    const vw = views[name];
    if (!vw) { console.warn('learn3d: no view "' + name + '" in ' + id); return; }
    flyTo(v3(vw.pos), v3(vw.target || controls.target), instant);
    chips.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === name ? 'true' : 'false'));
  }
  function flyTo(p1, t1, instant) {
    if (instant || reduced()) { camera.position.copy(p1); controls.target.copy(t1); controls.update(); tween = null; return; }
    const far = p1.distanceTo(camera.position) + t1.distanceTo(controls.target);   // kit 2.11: a longer move takes longer
    tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1, t1, start: performance.now(), dur: clamp(650 + (far / Math.max(span, 1e-3)) * 420, 700, 1700) };
  }
  function focusPart(pid) {   // fly in to a part, keeping the current viewing direction
    const p = parts[pid]; if (!p) return;
    const box = new THREE.Box3().setFromObject(p.obj), c = box.getCenter(new THREE.Vector3());
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, span * 0.08);
    const dir = camera.position.clone().sub(controls.target).normalize();
    const d = Math.max((r * 2.4) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)), controls.minDistance * 1.1);
    flyTo(c.clone().addScaledVector(dir, d), c);
    if (selected !== pid) pick(pid, 'focus');
  }

  // ---- explode / x-ray / cut
  const partList = () => Object.values(parts);
  const rootCenter = () => new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  let autoVec = null;
  function setExplode(t) {
    explodeT = +t;
    if (!autoVec) { const c = rootCenter(); autoVec = {}; partList().forEach((p) => { const pc = new THREE.Box3().setFromObject(p.obj).getCenter(new THREE.Vector3()); autoVec[p.id] = pc.sub(c).multiplyScalar(0.9); }); }
    partList().forEach((p) => { if (slots[p.id] && !slots[p.id].placed) return; const vec = p.explode || autoVec[p.id]; p.obj.position.copy(p.base).addScaledVector(vec, explodeT); });
    const s = dock.querySelector('.l3d-explode input'); if (s && +s.value !== explodeT) { s.value = explodeT; s.style.setProperty('--p', explodeT * 100 + '%'); }
  }
  function paintMaterials() {   // transparency for x-ray; rim targets for hover/selection (eased in the loop)
    partList().forEach((p) => matsOf(p.obj).forEach((mt) => {
      const u = mt.userData;
      if (u.l3dOrig === undefined) u.l3dOrig = { transparent: mt.transparent, opacity: mt.opacity, depthWrite: mt.depthWrite };
      const ghost = xray && p.id !== selected;
      const was = mt.transparent;
      mt.transparent = ghost ? true : u.l3dOrig.transparent;
      mt.opacity = ghost ? Math.min(0.12, u.l3dOrig.opacity) : u.l3dOrig.opacity;
      mt.depthWrite = ghost ? false : u.l3dOrig.depthWrite;
      if (was !== mt.transparent) mt.needsUpdate = true;
      const soft = !!p.obj.userData.l3dPerson || p.obj.children.some((c) => c.userData && c.userData.l3dPerson);   // kit 2.11: a person glows gently, never solid accent
      if (u.l3dRimU) u.l3dRimTarget = p.id === selected ? (soft ? 0.42 : 1.15) : p.id === hovered ? (soft ? 0.28 : 0.75) : u.l3dRim.base;
      else if ('emissive' in mt && !u.l3dGlow) { const on = p.id === selected ? 0.35 : p.id === hovered ? 0.15 : 0; mt.emissive = on ? cssColor('--accent') : new THREE.Color(0); mt.emissiveIntensity = on || 1; }
    }));
  }
  function setXray(on) { xray = !!on; const b = dock.querySelector('.l3d-xray'); if (b) b.setAttribute('aria-pressed', xray); paintMaterials(); }
  const cutCfg = opts.cut ? (typeof opts.cut === 'string' ? { axis: opts.cut } : opts.cut) : null;
  const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  function setCut(t) {
    if (!cutCfg) return;
    const box = new THREE.Box3().setFromObject(root), ax = cutCfg.axis || 'x';
    const n = { x: [-1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] }[ax];
    plane.normal.set(n[0], n[1], n[2]);
    const lo = box.min[ax], hi = box.max[ax];
    cutOn = t !== 'off' && +t < 1;
    plane.constant = lo + (hi - lo) * (cutOn ? +t : 1) + 1e-4;
    const mats = []; root.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.push(m)); });
    mats.forEach((m) => { m.clippingPlanes = cutOn ? [plane] : []; if (cutOn) m.side = THREE.DoubleSide; m.needsUpdate = true; });
    const s = dock.querySelector('.l3d-cut input'); if (s && t !== 'off' && +s.value !== +t) { s.value = t; s.style.setProperty('--p', (+t) * 100 + '%'); }
  }

  // ---- selecting a part
  function pick(pid, how) {
    if (findActive && pid) { answerFind(findActive, pid); return; }
    selected = pid && parts[pid] ? pid : null;
    paintMaterials();
    host.querySelectorAll('.l3d-partbtn').forEach((b) => b.setAttribute('aria-pressed', b.dataset.part === selected ? 'true' : 'false'));
    partList().forEach((p) => p.label && p.label.element.classList.toggle('is-on', p.id === selected));
    if (selected) {
      const p = parts[selected];
      info.innerHTML = `<div class="l3d-info-head"><span class="l3d-info-dot"></span><p class="l3d-info-name">${p.name}</p>`
        + `<button type="button" class="l3d-info-focus" aria-label="Fly to ${p.name}">${ICON.focus}<span>Focus</span></button>`
        + `<button type="button" class="l3d-info-close" aria-label="Close">${ICON.close}</button></div>`
        + (p.info ? `<div class="l3d-info-text">${p.info}</div>` : '');
      info.querySelector('.l3d-info-focus').addEventListener('click', () => focusPart(selected));
      info.querySelector('.l3d-info-close').addEventListener('click', () => pick(null, 'close'));
      info.classList.remove('is-on'); void info.offsetWidth; info.classList.add('is-on');
      if (how === 'list') focusPart(selected);
    } else { info.innerHTML = ''; info.classList.remove('is-on'); }
    emitEvt('select', selected, how);
  }

  // ---- floating controls: view chips (top), the dock (bottom)
  const mkBtn = (parent, html, cls, fn, extra) => { const b = h('button', Object.assign({ type: 'button', class: 'l3d-btn ' + (cls || '') }, extra || {}), html); b.addEventListener('click', fn); parent.append(b); return b; };
  const viewNames = Object.keys(views).filter((n) => n !== 'reset' && views[n].button !== false);
  viewNames.forEach((n) => mkBtn(chips, views[n].label || n, 'l3d-chip l3d-viewbtn', () => goView(n), { 'data-view': n, 'aria-pressed': 'false' }));
  if (!viewNames.length) chips.classList.add('is-empty');
  mkBtn(dock, ICON.reset, 'l3d-reset', () => { goView('reset'); pick(null); }, { 'data-view': 'reset', 'aria-label': 'Reset view', title: 'Reset view' });
  if (partList().some((p) => p.label)) {
    // a build challenge needs every piece named, so its labels are never hidden
    const crowded = !Object.keys(slots).length && stage.clientWidth < 560 && partList().filter((p) => p.label).length > 5;
    const labelsOn = opts.labels !== false && !crowded;
    const lb = mkBtn(dock, ICON.labels, 'l3d-labelsbtn', () => { const on = lb.getAttribute('aria-pressed') !== 'true'; lb.setAttribute('aria-pressed', on); stage.classList.toggle('l3d-nolabels', !on); }, { 'aria-pressed': labelsOn ? 'true' : 'false', 'aria-label': 'Labels', title: 'Labels' });
    if (!labelsOn) stage.classList.add('l3d-nolabels');
  }
  if (opts.xray) mkBtn(dock, ICON.xray, 'l3d-xray', () => setXray(!xray), { 'aria-pressed': 'false', 'aria-label': 'X-ray', title: 'X-ray' });
  if (ticks.length) {
    const pb = mkBtn(dock, '', 'l3d-play', () => setPlaying(!playing), { 'aria-label': 'Play', title: 'Play' });
    setPlaying = (on) => { playing = !!on; pb.innerHTML = playing ? ICON.pause : ICON.play; pb.setAttribute('aria-label', playing ? 'Pause' : 'Play'); pb.title = playing ? 'Pause' : 'Play'; pb.setAttribute('aria-pressed', playing); };
    setPlaying(opts.play !== false && !reduced());
  } else setPlaying(opts.play !== false && !reduced());
  const mkRange = (cls, icon, label, value, fn) => {
    const w = h('label', { class: 'l3d-range ' + cls, title: label }, `${icon}<span class="l3d-range-label">${label}</span>`);
    const r = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value, 'aria-label': label });
    r.style.setProperty('--p', value * 100 + '%');
    r.addEventListener('input', () => { r.style.setProperty('--p', r.value * 100 + '%'); fn(+r.value); });
    w.append(r); dock.append(w);
  };
  if (opts.explode) mkRange('l3d-explode', ICON.explode, 'Explode', 0, setExplode);
  if (cutCfg) mkRange('l3d-cut', ICON.cut, cutCfg.label || 'Slice', 1, setCut);
  mkBtn(dock, ICON.max, 'l3d-maxbtn', () => setMax(!maxed), { 'aria-pressed': 'false', 'aria-label': 'Expand', title: 'Expand' });
  // kit 2.10: Expand is real fullscreen where the browser allows it (else the fixed overlay alone), and pressing
  // play on a replay or walkthrough opens it (spec `fullscreen: false` opts out). Esc, Close or a page turn closes it.
  function setMax(on) {
    maxed = !!on; host.classList.toggle('l3d-max', maxed); document.body.classList.toggle('l3d-lock', maxed);
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (maxed && !fsEl && !navigator.webdriver) { const rq = host.requestFullscreen || host.webkitRequestFullscreen; if (rq) { try { const pr = rq.call(host); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* overlay only */ } } }
    if (!maxed && fsEl === host) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { try { const pr = ex.call(document); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* already out */ } } }
    const b = dock.querySelector('.l3d-maxbtn'); b.setAttribute('aria-pressed', maxed); b.innerHTML = maxed ? ICON.min : ICON.max;
    b.setAttribute('aria-label', maxed ? 'Close' : 'Expand'); b.title = maxed ? 'Close' : 'Expand';
  }
  host.addEventListener('keydown', (e) => { if (e.key === 'Escape' && maxed) setMax(false); });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach((ev) => document.addEventListener(ev, () => { if (maxed && !(document.fullscreenElement || document.webkitFullscreenElement)) setMax(false); }));
  document.addEventListener('learned:screen', () => { if (maxed) setMax(false); });
  // kit 2.10.2: leaving this view's screen by any route (Next, Back, the dots, arrows, a #s link) stops its voice.
  // The page-turn event covers the usual ways; watching the screen itself catches the rest.
  const leaveFns = [], myScreen = host.closest('.l-screen');
  const onLeave = (fn) => { leaveFns.push(fn); document.addEventListener('learned:screen', fn); };
  if (myScreen) new MutationObserver(() => { if (!myScreen.classList.contains('is-current') && !document.querySelector('main.l-all')) leaveFns.forEach((fn) => fn()); })
    .observe(myScreen, { attributes: true, attributeFilter: ['class'] });

  // ---- part list (keyboard + screen-reader route to every part; also what verify clicks)
  if (partList().length) {
    const det = h('details', { class: 'l3d-parts' }, `<summary>${ICON.cube}<span>All parts</span><span class="l3d-count-pill">${partList().length}</span></summary>`);
    const row = h('div', { class: 'l3d-partlist' });
    partList().forEach((p) => { const b = h('button', { type: 'button', class: 'l3d-partbtn', 'data-part': p.id, 'aria-pressed': 'false' }, p.name); b.addEventListener('click', () => pick(selected === p.id && !findActive ? null : p.id, findActive ? 'tap' : 'list')); row.append(b); });
    det.append(row);
    info.after(det);
  }

  // ---- guided tour from <ol class="l3d-steps">
  const stepsOl = host.querySelector('ol.l3d-steps');
  const steps = stepsOl ? [...stepsOl.children] : [];
  let stepN = 0;
  const tourBox = steps.length ? h('div', { class: 'l3d-tour' }) : null;
  async function goStep(n) {
    stepN = Math.max(1, Math.min(steps.length, n));
    const li = steps[stepN - 1], d = li.dataset;
    const cap = tourBox.querySelector('.l3d-cap');
    cap.classList.remove('is-in'); cap.innerHTML = li.innerHTML; void cap.offsetWidth; cap.classList.add('is-in');
    tourBox.querySelector('.l3d-count').innerHTML = `Step <b>${stepN}</b> of ${steps.length}`;
    tourBox.querySelectorAll('.l3d-seg').forEach((s, i) => { s.classList.toggle('is-done', i < stepN - 1); s.classList.toggle('is-now', i === stepN - 1); });
    tourBox.querySelector('.l3d-prev').disabled = stepN === 1;
    tourBox.querySelector('.l3d-next').disabled = stepN === steps.length;
    if (d.view) goView(d.view);
    if (d.explode != null) { const from = explodeT, to = +d.explode; k.animate((t, e) => setExplode(from + (to - from) * e), 0.8); }
    if (d.xray) setXray(d.xray === 'on');
    if (d.cut) setCut(d.cut);
    if (d.focus !== undefined) pick(d.focus || null, 'tour');
    (stepHooks[stepN] || []).concat(stepHooks['*'] || []).forEach((fn) => { try { fn(k, stepN); } catch (e) { console.warn('learn3d step', e); } });
    emitEvt('step', stepN);
  }
  if (tourBox) {
    tourBox.innerHTML = `<div class="l3d-tourhead"><p class="l3d-count"></p><div class="l3d-segs">${steps.map((_, i) => `<button type="button" class="l3d-seg" aria-label="Step ${i + 1}"></button>`).join('')}</div></div>`
      + `<div class="l3d-cap" aria-live="polite"></div>`
      + `<div class="l3d-tournav"><button type="button" class="l3d-round l3d-prev" aria-label="Back">${ICON.prev}</button><button type="button" class="l3d-round is-primary l3d-next" aria-label="Next">${ICON.next}<span>Next</span></button></div>`;
    tourBox.querySelector('.l3d-prev').addEventListener('click', () => goStep(stepN - 1));
    tourBox.querySelector('.l3d-next').addEventListener('click', () => goStep(stepN + 1));
    tourBox.querySelectorAll('.l3d-seg').forEach((s, i) => s.addEventListener('click', () => goStep(i + 1)));
    stage.after(tourBox);
  }

  // ---- shared timeline bar (replay and walkthrough): play, step, scrub, caption, what changed
  function timelineBar(kind, o) {
    const bar = h('div', { class: 'l3d-timeline is-' + kind });
    bar.innerHTML = `<div class="l3d-tl-row">`
      + `<button type="button" class="l3d-round is-primary l3d-tl-play" aria-label="Play">${ICON.play}</button>`
      + (o.steps ? `<button type="button" class="l3d-round l3d-tl-prev" aria-label="Previous step">${ICON.prev}</button><button type="button" class="l3d-round l3d-tl-next" aria-label="Next step">${ICON.next}</button>` : '')
      + `<div class="l3d-tl-track" role="slider" tabindex="0" aria-label="${o.steps ? 'Step' : 'Time'}" aria-valuemin="0" aria-valuemax="${o.max}"><div class="l3d-tl-fill"></div>`
      + (o.ticks || []).map((x) => `<span class="l3d-tl-tick" style="left:${(100 * x / Math.max(o.max, 0.001)).toFixed(2)}%"></span>`).join('')
      + `<div class="l3d-tl-knob"></div></div><span class="l3d-tl-count"></span></div>`
      + `<div class="l3d-tl-cap" aria-live="polite"></div>` + (o.diff ? `<div class="l3d-tl-diff" aria-live="polite"></div>` : '');
    let duo = stage.parentNode.classList.contains('l3d-duo') ? stage.parentNode : null;   // kit 2.10: the bar sits beside the stage on wide screens
    if (!duo) { duo = h('div', { class: 'l3d-duo' }); stage.before(duo); duo.append(stage); }
    duo.append(bar);
    const track = bar.querySelector('.l3d-tl-track');
    const pos = (x) => { const r = track.getBoundingClientRect(); return clamp((x - r.left) / r.width, 0, 1) * o.max; };
    track.addEventListener('pointerdown', (e) => {
      track.setPointerCapture(e.pointerId); o.onScrub(pos(e.clientX), false);
      const mv = (ev) => o.onScrub(pos(ev.clientX), false);
      const up = (ev) => { track.removeEventListener('pointermove', mv); track.removeEventListener('pointerup', up); o.onScrub(pos(ev.clientX), true); };
      track.addEventListener('pointermove', mv); track.addEventListener('pointerup', up);
    });
    track.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); o.onKey(e.key === 'ArrowRight' ? 1 : -1); } });
    bar.querySelector('.l3d-tl-play').addEventListener('click', () => { if (!bar.classList.contains('is-playing') && o.full !== false && !maxed) setMax(true); o.onPlay(); });
    if (o.steps) { bar.querySelector('.l3d-tl-prev').addEventListener('click', () => o.onKey(-1)); bar.querySelector('.l3d-tl-next').addEventListener('click', () => o.onKey(1)); }
    return {
      bar,
      set(v, count) { const f = 100 * v / Math.max(o.max, 0.001); bar.querySelector('.l3d-tl-fill').style.width = f + '%'; bar.querySelector('.l3d-tl-knob').style.left = f + '%'; track.setAttribute('aria-valuenow', v); bar.querySelector('.l3d-tl-count').innerHTML = count; },
      playing(on) { const b = bar.querySelector('.l3d-tl-play'); b.innerHTML = on ? ICON.pause : ICON.play; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); bar.classList.toggle('is-playing', on); },
      cap(html) { const c = bar.querySelector('.l3d-tl-cap'); if (c.innerHTML === html) return; c.classList.remove('is-in'); c.innerHTML = html || ''; void c.offsetWidth; c.classList.add('is-in'); },
      diff(html) { const d = bar.querySelector('.l3d-tl-diff'); if (d) d.innerHTML = html; },
    };
  }
  const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const applyCommon = (st, instant) => {   // the declarative keys shared by replay steps and walkthrough cues
    if (st.view) goView(st.view, instant);
    if (st.explode != null) setExplode(+st.explode);
    if (st.xray != null) setXray(!!st.xray);
    if (st.focus !== undefined) pick(st.focus || null, 'tour');
    if (!instant) [].concat(st.glow || []).forEach((pid) => k.pulse(pid));
  };

  // ---- voice stage (kit 2.9): live waves for the walkthrough's voices, from learned.js 1.4 (Learned.voice)
  const voiceDeck = (bar, audio, meta, label) => {
    if (!bar || !audio || !meta || !(window.Learned && window.Learned.voice)) return;
    const old = bar.querySelector('.l-voice'); if (old) old.remove();
    const v = window.Learned.voice(audio, meta, { label });
    v.classList.add('l3d-voice');
    bar.insertBefore(v, bar.firstChild);
  };
  // ---- camera shots (kit 2.7 + 2.8; lifted to the view in 2.11 so replay steps can carry shots too, kit.md#cinema)
  // Types: move (to a view or pose), push (in on a part), orbit (round a part or point), rail (ride a path). `fov` on any
  // shot changes the lens; `ease` picks from k.ease (orbit and rail default to inOutSine, the rest to inOut).
  const shotEase = (s) => easeOf(s.ease || (s.type === 'orbit' || s.type === 'rail' ? 'inOutSine' : 'inOut'));
  const rad = THREE.MathUtils.degToRad;
  const lensFor = (f) => (camera.aspect >= 1.6 ? f : Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(f) / 2) * 1.6 / camera.aspect))));
  const boxOf = (x) => new THREE.Box3().setFromObject(parts[x].obj);
  const ptOf = (x) => (typeof x === 'string' && parts[x] ? boxOf(x).getCenter(new THREE.Vector3()) : v3(x));
  const sizeOf = (x) => (typeof x === 'string' && parts[x] ? Math.max(boxOf(x).getSize(new THREE.Vector3()).length() / 2, span * 0.06) : span * 0.1);
  const poseOf = (vw, fov) => { vw = typeof vw === 'string' ? views[vw] : vw; return { pos: v3(vw.pos), target: v3(vw.target || [0, 0, 0]), fov: fov || vw.fov || baseFov }; };
  const lerpPose = (a, b, e) => ({ pos: a.pos.clone().lerp(b.pos, e), target: a.target.clone().lerp(b.target, e), fov: a.fov + (b.fov - a.fov) * e });
  // ---- framing guardrail (kit 2.8, kit.md#framing): the part a shot is about, box and label, stays inside the
  // letterboxed frame. A push backs off until it fits at this screen's shape; the self-test checks every shot.
  const SAFE = { x: 0.93, y: 0.78, lx: 0.8, ly: 0.7 };   // NDC: the bars take 8% top and bottom; labels need room for their text
  const camAt = (p) => { const c = camera.clone(); c.position.copy(p.pos); c.fov = lensFor(p.fov); c.updateProjectionMatrix(); c.lookAt(p.target); c.updateMatrixWorld(); return c; };
  const labelPt = (pid) => (parts[pid] && parts[pid].label ? parts[pid].label.getWorldPosition(new THREE.Vector3()) : null);
  function framing(p, pid) {   // what of part pid falls outside the safe frame at pose p
    if (!p || !parts[pid]) return { ok: true, out: [] };
    const c = camAt(p), b = boxOf(pid), out = [];
    let worst = 0;
    for (let i = 0; i < 8; i++) {
      const q = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(c);
      worst = Math.max(worst, Math.abs(q.x) / SAFE.x, Math.abs(q.y) / SAFE.y, q.z > 1 ? 9 : 0);
    }
    if (worst > 1) out.push('the part');
    const lp = labelPt(pid);
    if (lp) { const q = lp.project(c); if (Math.abs(q.x) > SAFE.lx || q.y > SAFE.ly || q.y < -SAFE.y || q.z > 1) out.push('its label'); }
    return { ok: !out.length, out, worst };
  }
  function fitPush(c, dir, d, fov, pid) {   // back a push off (never closer) until the part and its label fit
    if (!parts[pid]) return d;
    for (let i = 0; i < 40; i++) { if (framing({ pos: c.clone().addScaledVector(dir, d), target: c, fov }, pid).ok) return d; d *= 1.07; }
    return d;
  }
  function shotPose(sh, u) {
    const s = sh.s, p0 = sh.p0, e = shotEase(s)(u), fov1 = s.fov || p0.fov, fov = p0.fov + (fov1 - p0.fov) * e;
    if (s.type === 'orbit') {           // round a centre: deg of sweep (+ is anticlockwise seen from above), optional new radius and height
      const c = ptOf(s.around != null ? s.around : p0.target), off = p0.pos.clone().sub(c);
      const r0 = Math.hypot(off.x, off.z), r = r0 + ((s.radius || r0) - r0) * e, y = off.y + ((s.height != null ? s.height : off.y) - off.y) * e;
      const a = Math.atan2(off.z, off.x) - rad(s.deg != null ? s.deg : 90) * e;
      return { pos: new THREE.Vector3(c.x + Math.cos(a) * r, c.y + y, c.z + Math.sin(a) * r), target: p0.target.clone().lerp(c, e), fov };
    }
    if (s.type === 'push') {            // in on a part, along the current line of sight (or s.from), until it fills the frame
      const c = ptOf(s.to), dir = (s.from ? v3(s.from) : p0.pos.clone().sub(p0.target)).normalize();
      if (sh.fitA !== camera.aspect) { sh.fitA = camera.aspect; sh.fitD = fitPush(c, dir, (sizeOf(s.to) * (s.dist || 2.4)) / Math.sin(rad(lensFor(fov1) / 2)), fov1, s.to); }
      return lerpPose(p0, { pos: c.clone().addScaledVector(dir, sh.fitD), target: c, fov: fov1 }, e);
    }
    if (s.type === 'rail') {            // ride a path at an even speed, looking ahead (or at s.look); blends in from the last pose
      sh.curve = sh.curve || new THREE.CatmullRomCurve3(s.path.map(v3), !!s.closed, 'centripetal');
      const q = s.ease && s.ease !== 'linear' ? easeOf(s.ease)(u) : u, pos = sh.curve.getPointAt(Math.min(q, 1));
      const target = s.look != null ? ptOf(s.look) : pos.clone().addScaledVector(sh.curve.getTangentAt(Math.min(q, 1)), span * 0.35).add(v3(s.lookOffset || [0, -span * 0.04, 0]));
      const b = ease(Math.min(1, u / (s.blend || 0.15)));
      return { pos: p0.pos.clone().lerp(pos, b), target: p0.target.clone().lerp(target, b), fov };
    }
    return lerpPose(p0, s.to ? poseOf(s.to, s.fov) : Object.assign({}, p0, { fov: fov1 }), e);   // move: dolly, crane or truck
  }
  function setPose(p) { camera.position.copy(p.pos); controls.target.copy(p.target); tween = null; const f = lensFor(p.fov); if (Math.abs(camera.fov - f) > 1e-3) { camera.fov = f; camera.updateProjectionMatrix(); } }
  let camSaved = null;
  function gripCam(on) {   // while a shot holds the camera, the orbit limits and damping stand aside
    if (on && !camSaved) {
      camSaved = { min: controls.minDistance, max: controls.maxDistance, polar: controls.maxPolarAngle, damp: controls.enableDamping };
      controls.minDistance = 0; controls.maxDistance = Infinity; controls.maxPolarAngle = Math.PI; controls.enableDamping = false;
    } else if (!on && camSaved) {
      const sv = camSaved, d = camera.position.distanceTo(controls.target);
      controls.minDistance = Math.min(sv.min, d); controls.maxDistance = Math.max(sv.max, d); controls.maxPolarAngle = Math.max(sv.polar, Math.acos(clamp((camera.position.y - controls.target.y) / Math.max(d, 1e-6), -1, 1)));
      controls.enableDamping = sv.damp; camSaved = null;
    }
  }
  let barsMade = false;
  function ensureBars() { if (barsMade) return; barsMade = true; stage.classList.add('l3d-cine'); stage.append(h('div', { class: 'l3d-cine-bar is-top', 'aria-hidden': 'true' }), h('div', { class: 'l3d-cine-bar is-bot', 'aria-hidden': 'true' })); }
  const showEl = (el, on) => { if (el) el.style.display = on ? '' : 'none'; };
  const subjectOfShot = (s, q) => [s.to, s.around, s.look, q && q.focus].find((x) => typeof x === 'string' && parts[x]) || null;
  const pieces = [];   // kit 2.11: every voiced replay and walkthrough on this view; one is active at a time

  // ---- step-through replay: each step changes the 3D state and the bar says what changed
  function makeReplay(R, idx) {
    const steps = R.steps || []; if (!steps.length) return null;
    let active = false;
    // kit 2.11: a step may carry a camera `shot` (the same shots a walkthrough cue takes). It runs from the step's start; a
    // jump or scrub lands on its end pose. Shots chain: each starts where the previous one ended (the first from Reset).
    const shots = steps.map((st) => (st.shot ? { s: st.shot, q: st } : null)), hasShots = shots.some(Boolean);
    let shotAspect = null, camRun = null;
    const chainShots = () => { let pose = poseOf('reset'); shots.forEach((sh) => { if (!sh) return; sh.p0 = pose; sh.fitA = null; sh.p1 = shotPose(sh, 1); pose = sh.p1; }); shotAspect = camera.aspect; };
    const runShot = (i, instant) => { const sh = shots[i]; if (!sh) return; if (shotAspect !== camera.aspect) chainShots(); if (instant || reduced()) { camRun = null; setPose(sh.p1); } else camRun = { sh, t0: performance.now(), dur: sh.s.dur || 2.5 }; };
    if (hasShots) {
      always.push(() => { if (!active || !camRun) return; const u = Math.min(1, (performance.now() - camRun.t0) / (camRun.dur * 1000)); setPose(shotPose(camRun.sh, u)); if (u >= 1) camRun = null; });
      controls.addEventListener('start', () => { if (active) camRun = null; });   // the learner turned the model: the shot gives way
    }
    let cur = -1, playing = false, timer = 0, busy = Promise.resolve();
    const stateAt = (n) => Object.assign({}, ...steps.slice(0, n + 1).map((s) => s.state || {}));
    const diffHtml = (n) => {
      const a = n > 0 ? stateAt(n - 1) : {}, b = stateAt(n), out = [];
      Object.keys(Object.assign({}, a, b)).forEach((key) => {
        const was = a[key], now = b[key];
        if (was === now) return;
        if (now == null) out.push(`<span class="l3d-chg is-gone"><b>${esc(key)}</b> ${esc(was)} → gone</span>`);
        else if (was == null) out.push(`<span class="l3d-chg is-new"><b>${esc(key)}</b> ${esc(now)}</span>`);
        else out.push(`<span class="l3d-chg"><b>${esc(key)}</b> ${esc(was)} → ${esc(now)}</span>`);
      });
      return out.length ? `<span class="l3d-tl-label">What changed</span>${out.join('')}` : '<span class="l3d-tl-label">Nothing changed</span>';
    };
    const run = async (st, instant, i) => { applyCommon(st, instant); runShot(i, instant); if (st.do) await st.do(k, { instant: !!instant }); };
    async function go(n, o) {
      o = o || {};
      n = clamp(Math.round(n), 0, steps.length - 1);
      if (n === cur && !o.force) return;
      const instant = !!o.instant || reduced();
      if (n !== cur + 1 || o.force) {        // a jump (back, skip, scrub): rebuild from the start so the state is exact
        if (R.reset) await R.reset(k);
        for (let i = 0; i < n; i++) await run(steps[i], true, i);
      }
      cur = n;
      ui.set(n, `Step <b>${n + 1}</b> of ${steps.length}`);
      ui.cap(`<b>${esc(steps[n].title || '')}</b>${steps[n].text ? ' ' + steps[n].text : ''}`);
      ui.diff(diffHtml(n));
      await run(steps[n], instant, n);
      emitEvt('replay', n);
    }
    // voiced replay (kit 2.4): R.audio + chapters.js; step i starts at its segment (step.seg, default 'r1', 'r2'…).
    // The voice drives the steps while playing; Back/Next/scrub move the voice with them. No audio yet → timed holds.
    const audio = R.audio ? new Audio() : null;
    let meta = null, times = null, raf = 0;
    const stepT = (i) => (times ? times[i] : null);
    const watch = () => {
      if (!playing || !times) return;
      const t = audio.currentTime;
      let n = 0; times.forEach((x, i) => { if (x <= t + 0.02) n = i; });
      if (n > cur) busy = busy.then(() => go(n));
      raf = requestAnimationFrame(watch);
    };
    const stop = () => { playing = false; clearTimeout(timer); cancelAnimationFrame(raf); raf = 0; if (audio) audio.pause(); ui.playing(false); if (hasShots) stage.classList.remove('is-rolling'); };
    const playVoice = () => {
      const c = Math.max(cur, 0), t = audio.currentTime, end = stepT(c + 1) != null ? stepT(c + 1) : (meta.duration || Infinity);
      if (t < stepT(c) - 0.05 || t >= end - 0.1) audio.currentTime = stepT(c);   // resume inside this step's sentence, else start it
      audio.play().then(() => { raf = requestAnimationFrame(watch); }).catch(() => { times = null; timer = setTimeout(advance, 600); });   // refused: fall back to holds
    };
    const advance = () => {
      if (!playing) return;
      if (cur >= steps.length - 1) { if (R.loop) { busy = busy.then(() => go(0, { force: true })); timer = setTimeout(advance, 1000 * (steps[0].hold || R.hold || 2.6)); } else stop(); return; }
      busy = busy.then(() => go(cur + 1));
      busy.then(() => { timer = setTimeout(advance, 1000 * (steps[cur].hold || R.hold || 2.6)); });
    };
    const ui = timelineBar('replay', {
      steps: true, max: steps.length - 1, diff: true, ticks: steps.map((_, i) => i), full: R.fullscreen,
      onPlay: () => {
        if (playing) { stop(); return; }
        playing = true; ui.playing(true);
        if (hasShots) { ensureBars(); stage.classList.add('is-rolling'); }
        if (cur >= steps.length - 1) { busy = busy.then(() => go(0, { force: true })); if (audio) audio.currentTime = 0; }
        if (audio && times) busy.then(playVoice); else timer = setTimeout(advance, 600);
      },
      onKey: (d) => { const was = playing; stop(); busy = busy.then(() => go(cur + d)).then(() => { if (audio && times) { audio.currentTime = stepT(cur); if (was) { playing = true; ui.playing(true); playVoice(); } } }); },
      onScrub: (v, end) => { stop(); const n = Math.round(v); if (n !== cur) busy = busy.then(() => go(n, { instant: !end })); if (audio && times) busy.then(() => { audio.currentTime = stepT(cur); }); },
    });
    if (audio) {
      const stem = R.audio.split('/').pop().replace(/\.[a-z0-9]+$/i, '');
      audio.preload = 'metadata'; audio.src = R.audio;
      audio.addEventListener('ended', () => { stop(); });
      const tag = document.createElement('script');
      tag.src = R.audio.replace(/\.[a-z0-9]+$/i, '') + '.chapters.js';
      tag.onload = () => {
        meta = (window.LEARNED_AUDIO || {})[stem] || null;
        const segs = (meta && meta.segments) || [];
        const ts = steps.map((st, i) => { const id = st.seg || 'r' + (i + 1), sg = segs.find((x) => x.id === id); return sg ? sg.t : null; });
        times = ts.every((x) => x != null) ? ts : null;
        if (!times) ui.cap('<i>The narration for this replay is missing a step: it plays silently for now.</i>');
        if (meta) voiceDeck(ui.bar, audio, meta, (meta.cast || []).length > 1 ? 'Conversation' : 'Walkthrough');
      };
      tag.onerror = () => { ui.cap('<i>The narration is still being made: the replay plays silently for now.</i>'); };
      document.head.appendChild(tag);
      new IntersectionObserver((es) => { if (!es[0].isIntersecting && playing) stop(); }, { threshold: 0.05 }).observe(stage);
    }
    onLeave(() => { if (playing) stop(); });   // a page turn silences the voice
    const api = { steps, go: (n, o) => go(n, o), get cur() { return cur; }, get voiced() { return !!times; }, get times() { return times; }, label: R.label || 'Replay',
      shotEnd(i) { const sh = shots[i]; if (!sh) return null; if (shotAspect !== camera.aspect) chainShots(); return { pose: sh.p1, type: sh.s.type || 'move', subject: subjectOfShot(sh.s, sh.q) }; }, framing };
    showEl(ui.bar, false);
    return { kind: 'replay', label: api.label, api, get bar() { return ui.bar; },
      activate() { active = true; showEl(ui.bar, true); if (hasShots) gripCam(true); cur = -1; go(0, { force: true, instant: true }); },
      deactivate() { if (playing) stop(); camRun = null; active = false; showEl(ui.bar, false); if (hasShots) { gripCam(false); stage.classList.remove('is-rolling'); } } };
  }

  // ---- narrated walkthrough: the audio clock drives cues (camera, focus, glow, explode); scrub any time
  function makeNarration(N, idx) {
    if (!(N.cues || []).length) return null;
    const src = N.audio; let active = false;
    const stem = src ? src.split('/').pop().replace(/\.[a-z0-9]+$/i, '') : '';
    const audio = src ? new Audio() : null;
    let meta = null, cues = [], dur = 0, playing = false, last = -1, clockT = 0, clock0 = 0, raf = 0;
    // ---- cinematic shots (kit 2.7, kit.md#cinema): a cue with `shot` moves the camera as a pure function of the
    // narration's clock, so a scrub lands on the exact frame. Types: move (to a view or pose), push (in on a part),
    // orbit (round a part or point), rail (ride a path). `fov` on any shot changes the lens. A shot starts from where
    // the previous one ended (the first from Reset). The learner can take the camera at any time by turning the
    // model; "Follow the camera" (or play, or a scrub) hands it back with a short blend.
    const director = { shots: [], on: true, blend: null };
    const cine = { title: null, follow: null, shown: undefined };
    const chain = () => { let pose = poseOf('reset'); director.aspect = camera.aspect; director.shots.forEach((sh) => { sh.p0 = pose; sh.end = sh.start + (sh.s.dur || 2.5); sh.p1 = shotPose(sh, 1); pose = sh.p1; }); };
    const subjectOf = (sh) => subjectOfShot(sh.s, sh.q);   // what this shot is about
    function buildShots() {
      director.shots = cues.filter((q) => q.shot).map((q) => ({ q, s: q.shot, start: q.time }));
      chain();
      if ((director.shots.length || cues.some((q) => q.title)) && !cine.title) {
        ensureBars();
        cine.title = h('div', { class: 'l3d-cine-title', 'aria-hidden': 'true' });
        cine.follow = h('button', { type: 'button', class: 'l3d-cine-follow' }, `${ICON.focus}<span>Follow the camera</span>`);
        cine.follow.addEventListener('click', () => engage(true));
        if (active) stage.append(cine.title, cine.follow);
      }
      if (director.shots.length && active) gripCam(true);
    }
    const poseAt = (t) => {
      if (director.aspect !== camera.aspect && director.shots.length) chain();
      let sh = null; director.shots.forEach((x) => { if (x.start <= t) sh = x; });
      if (!sh) return director.shots.length ? director.shots[0].p0 : null;
      return t >= sh.end || reduced() ? sh.p1 : shotPose(sh, (t - sh.start) / (sh.end - sh.start));   // reduced motion: cuts, not moves
    };
    function engage(smooth) {
      if (!director.shots.length || director.on) return;
      if (smooth && !reduced()) director.blend = { from: { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov }, t0: performance.now() };
      director.on = true; gripCam(true); stage.classList.remove('is-own-camera');
    }
    function release() {
      if (!director.on || !director.shots.length) return;
      director.on = false; director.blend = null; gripCam(false); stage.classList.add('is-own-camera');
    }
    controls.addEventListener('start', () => { if (active) release(); });   // the learner turned the model: the camera is theirs until they follow again
    function shoot(t) {
      if (!director.on || !director.shots.length) return;
      let p = poseAt(t); if (!p) return;
      if (director.blend) {
        const u = Math.min(1, (performance.now() - director.blend.t0) / 800), f = director.blend.from;
        p = { pos: f.pos.clone().lerp(p.pos, ease(u)), target: f.target.clone().lerp(p.target, ease(u)), fov: p.fov };
        if (u >= 1) director.blend = null;
      }
      camera.position.copy(p.pos); controls.target.copy(p.target); tween = null;
      const f = lensFor(p.fov); if (Math.abs(camera.fov - f) > 1e-3) { camera.fov = f; camera.updateProjectionMatrix(); }
    }
    function titleCard(t) {   // a lower-third title for a cue with { title, kicker, hold }; the caption carries the words for screen readers
      if (!cine.title) return;
      let c = null; cues.forEach((q) => { if (q.title && q.time <= t && t < q.time + (q.hold || 3.4)) c = q; });
      if (c !== cine.shown) {
        cine.shown = c; cine.title.classList.toggle('is-in', !!c);
        if (c) cine.title.innerHTML = (c.kicker ? `<span>${esc(c.kicker)}</span>` : '') + `<b>${esc(c.title)}</b>`;
      }
      if (c) cine.title.classList.toggle('is-right', titleClash(t, false));
    }
    function titleClash(t, right) {   // would the title card (on the left, or the right) cover the label of the part the voice names?
      let f = null; cues.forEach((q) => { if (q.time <= t && q.focus != null) f = q.focus; });
      const lp = f && labelPt(f), el = cine.title; if (!lp || !el) return false;
      const pp = director.on && poseAt(t), cm = pp ? camAt(pp) : (camera.updateMatrixWorld(), camera);
      const sr = stage.getBoundingClientRect(), q = lp.project(cm), x = (q.x + 1) / 2 * sr.width, y = (1 - q.y) / 2 * sr.height;
      const w = el.offsetWidth, hh = el.offsetHeight, m = Math.min(36, Math.max(14, sr.width * 0.04)), bot = sr.height * 0.92 - 16;
      const L = right ? sr.width - m - w : m, pad = 70;   // the label's text spreads about this far round its point
      return x > L - pad && x < L + w + pad && y > bot - hh - 28 && y < bot + 12;
    }
    let smT = 0, sm0 = 0;   // a smooth clock between the audio element's coarse currentTime updates
    const clock = () => {
      const a = now(); if (!playing) return a;
      const est = smT + (performance.now() - sm0) / 1000;
      if (Math.abs(est - a) > 0.15) { smT = a; sm0 = performance.now(); return a; }
      return est;
    };
    always.push(() => { if (!active || !cues.length) return; const t = clock(); shoot(t); titleCard(t); });
    const segT = (id) => { const s = meta && (meta.segments || []).find((x) => x.id === id); return s ? s.t : null; };
    function timeCues() {
      cues = N.cues.map((c) => {
        const base = c.seg != null ? segT(c.seg) : 0;
        return Object.assign({}, c, { time: c.t != null ? c.t : base == null ? null : base + (c.at || 0) });
      }).filter((c) => c.time != null).sort((a, b) => a.time - b.time);
      dur = meta ? meta.duration : (cues.length ? cues[cues.length - 1].time + 5 : 10);
      buildShots();
    }
    const now = () => (audio && meta ? audio.currentTime : playing ? clockT + (performance.now() - clock0) / 1000 : clockT);
    const capAt = (t) => { let c = null; cues.forEach((q) => { if (q.time <= t && q.caption != null) c = q; }); return c ? esc(c.caption) : ''; };
    async function seek(t, instant) {      // rebuild the scene to exactly time t
      t = clamp(t, 0, dur);
      if (N.reset) await N.reset(k);
      cues.filter((q) => q.time <= t).forEach((q) => { applyCommon(q, true); if (q.do) q.do(k, { instant: true }); });
      last = t;
      if (audio && meta) audio.currentTime = t; else clockT = t;
      engage(false); director.blend = null; shoot(t); titleCard(t);
      if (ui) { ui.set(t, `${fmtT(t)} / ${fmtT(dur)}`); ui.cap(capAt(t)); }   // a seek before the timings load still moves the scene
    }
    function frame() {
      const t = now();
      cues.forEach((q) => { if (q.time > last && q.time <= t) { applyCommon(q, false); if (q.do) q.do(k, { instant: false }); } });
      last = t;
      ui.set(Math.min(t, dur), `${fmtT(Math.min(t, dur))} / ${fmtT(dur)}`); ui.cap(capAt(t));
      if (t >= dur) { pause(); return; }
      raf = playing ? requestAnimationFrame(frame) : 0;
    }
    function play() {
      if (now() >= dur) seek(0, true);
      playing = true; ui.playing(true); smT = now(); sm0 = performance.now();
      engage(true); stage.classList.add('is-rolling');
      if (audio && meta) audio.play().catch(() => { clockT = audio.currentTime; clock0 = performance.now(); });   // autoplay refused: run the silent clock
      else clock0 = performance.now();
      raf = requestAnimationFrame(frame);
    }
    function pause() { if (!audio || !meta) clockT = now(); playing = false; ui.playing(false); stage.classList.remove('is-rolling'); if (audio) audio.pause(); cancelAnimationFrame(raf); raf = 0; }
    let ui = null;
    const build = () => {
      timeCues();
      if (ui) ui.bar.remove();
      ui = timelineBar('narrate', {
        max: dur, ticks: cues.map((q) => q.time), full: N.fullscreen,
        onPlay: () => (playing ? pause() : play()),
        onKey: (d) => { const t = now(), next = d > 0 ? cues.find((q) => q.time > t + 0.05) : [...cues].reverse().find((q) => q.time < t - 0.6); seek(next ? next.time : d > 0 ? dur : 0, true); },
        onScrub: (v) => seek(v, true),
      });
      if (!meta && src) ui.cap('<i>The narration is still being made: the walkthrough runs silently for now.</i>');
      if (meta) voiceDeck(ui.bar, audio, meta, (meta.cast || []).length > 1 ? 'Conversation' : 'Walkthrough');
      showEl(ui.bar, active); chapterChips(ui.bar, idx);
      if (active) seek(0, true);
    };
    if (audio) {
      audio.preload = 'metadata'; audio.src = src;
      const tag = document.createElement('script');
      tag.src = src.replace(/\.[a-z0-9]+$/i, '') + '.chapters.js';
      tag.onload = () => { meta = (window.LEARNED_AUDIO || {})[stem] || null; build(); };
      tag.onerror = () => build();
      document.head.appendChild(tag);
    } else build();
    new IntersectionObserver((es) => { if (!es[0].isIntersecting && playing) pause(); }, { threshold: 0.05 }).observe(stage);
    onLeave(() => { if (playing) pause(); });
    const api = { get cues() { return cues; }, get shots() { return director.shots; }, get directing() { return director.on; }, get duration() { return dur; }, get timed() { return !!meta; }, seek: (t) => seek(t, true), play, pause, follow: () => engage(false), release,
      subject: subjectOf, framing: (t, pid) => framing(poseAt(t), pid), titleClash, label: N.label || 'Walkthrough' };
    return { kind: 'narrate', label: api.label, api, get bar() { return ui && ui.bar; },
      activate() { active = true; showEl(ui && ui.bar, true); if (cine.title) stage.append(cine.title, cine.follow); director.on = true; if (director.shots.length) gripCam(true); if (ui) seek(0, true); },
      deactivate() { if (playing) pause(); active = false; showEl(ui && ui.bar, false); [cine.title, cine.follow].forEach((e) => e && e.remove()); stage.classList.remove('is-own-camera'); gripCam(false); } };
  }

  // ---- build every voiced piece, then the chapter switch (kit 2.11: k.replay / k.narrate may be called with arrays)
  function chapterChips(bar, idx) {
    if (!bar) return;
    const old = bar.querySelector('.l3d-tl-chapters'); if (old) old.remove();
    if (pieces.length < 2) return;
    const row = h('div', { class: 'l3d-tl-chapters', role: 'group', 'aria-label': 'Voiced walkthroughs on this model' });
    pieces.forEach((pc, j) => { const b = h('button', { type: 'button', 'aria-pressed': j === idx ? 'true' : 'false' }, `<span>${j + 1}</span>${esc(pc.label)}`); b.addEventListener('click', () => { if (j !== idx) activatePiece(j, true); }); row.append(b); });
    bar.prepend(row);
  }
  let activeIdx = -1;
  function activatePiece(i, user) {
    if (!pieces[i]) return;
    pieces.forEach((pc, j) => { if (j !== i) pc.deactivate(); });
    if (user) { goView('reset', true); resize(); }
    activeIdx = i; pieces[i].activate();
  }
  voiced.forEach((v) => { const pc = v.kind === 'replay' ? makeReplay(v.spec, pieces.length) : makeNarration(v.spec, pieces.length); if (pc) pieces.push(pc); });
  pieces.forEach((pc, i) => chapterChips(pc.bar, i));
  if (pieces.length) activatePiece(0);
  if (S === 'riso' && pieces.length) console.warn(`learn3d: "${id}" puts a walkthrough on the riso style; walkthroughs never use riso (pedagogy3d.md#styles)`);
  const replays = pieces.filter((pc) => pc.kind === 'replay').map((pc) => pc.api), narrations = pieces.filter((pc) => pc.kind === 'narrate').map((pc) => pc.api);
  const replay = replays[0] || null, narration = narrations[0] || null;


  // ---- "find the part" questions: <div class="l3d-find" data-id data-answer>
  const finds = [...host.querySelectorAll('.l3d-find')];
  finds.forEach((f) => {
    const go = h('button', { type: 'button', class: 'l-btn is-small l3d-findgo' }, `${ICON.focus}<span>Answer: tap the part</span>`);
    go.addEventListener('click', () => {
      if (f.dataset.done) return;
      findActive = findActive === f ? null : f;
      finds.forEach((x) => x.classList.toggle('is-active', x === findActive));
      stage.classList.toggle('l3d-answering', !!findActive);
      go.querySelector('span').textContent = findActive ? 'Cancel' : 'Answer: tap the part';
      if (findActive) { stage.focus({ preventScroll: true }); stage.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }); }
    });
    const q = f.querySelector('.l-q'); (q || f).after(go);
    f.prepend(h('span', { class: 'l3d-kicker' }, 'Find it'));
    f.append(h('p', { class: 'l3d-result', 'aria-live': 'polite' }));
  });
  function answerFind(f, pid) {
    const right = pid === f.dataset.answer, p = parts[pid], a = parts[f.dataset.answer];
    findActive = null; stage.classList.remove('l3d-answering'); f.classList.remove('is-active');
    f.dataset.done = '1'; f.classList.add(right ? 'is-right' : 'is-wrong');
    const go = f.querySelector('.l3d-findgo'); go.disabled = true; go.querySelector('span').textContent = 'Answered';
    f.querySelector('.l3d-result').innerHTML = right ? `<strong>Right:</strong> ${p.name}.` : `<strong>Not quite.</strong> You tapped ${p ? p.name : pid}; the answer is <strong>${a ? a.name : f.dataset.answer}</strong>.`;
    f.classList.add('is-revealed');
    pick(f.dataset.answer, 'answer');
    const q = f.querySelector('.l-q');
    const L = Lr(); if (L && L.emit && f.dataset.id) L.emit('mcq', f.dataset.id, right ? 1 : 0, q ? q.textContent.trim() : '', p ? p.name : pid);
    emitEvt('answer', f.dataset.id, right);
  }

  // ---- "build it": drag every part back to its place. <div class="l3d-build" data-id>
  const build = host.querySelector('.l3d-build');
  let buildState = null;
  function scatter() {
    const ids = Object.keys(slots), box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3()).length() * 0.55;
    setExplode(0);
    ids.forEach((pid, i) => {
      const s = slots[pid], p = parts[pid]; s.placed = false;
      const a = (i / ids.length) * Math.PI * 2 + 0.4;
      const to = s.start || new THREE.Vector3(c.x + Math.cos(a) * R, c.y + Math.sin(i * 1.7) * R * 0.15, c.z + Math.sin(a) * R * 0.6);
      const from = p.obj.position.clone(), token = {};
      p.anim = token;   // grabbing the piece cancels this (a drag always wins over the animation)
      if (reduced()) p.obj.position.copy(to);
      else k.animate((t, e) => { if (p.anim === token) p.obj.position.lerpVectors(from, to, e); }, 0.6 + i * 0.05);
      p.obj.userData.l3dDrag = true;
    });
    buildState = { wrong: 0, placed: 0, total: ids.length, done: false };
    updBuild();
    build.classList.add('is-active'); build.classList.remove('is-revealed', 'is-right', 'is-wrong');
    build.querySelector('.l3d-result').textContent = '';
    goView('reset');
  }
  function updBuild() {
    if (!buildState) return;
    const pct = buildState.placed / buildState.total;
    build.querySelector('.l3d-buildstat').innerHTML = `<span class="l3d-meter"><span style="width:${(pct * 100).toFixed(0)}%"></span></span><span>${buildState.placed} of ${buildState.total} placed${buildState.wrong ? ` · ${buildState.wrong} wrong spot${buildState.wrong > 1 ? 's' : ''}` : ''}</span>`;
  }
  function dropPart(pid) {
    if (!buildState || buildState.done || !slots[pid] || slots[pid].placed) return;
    const p = parts[pid], wp = p.obj.position, s = slots[pid];
    if (wp.distanceTo(s.target) <= s.tol) {
      s.placed = true; p.obj.userData.l3dDrag = false; buildState.placed++;
      p.anim = null;
      p.obj.position.copy(s.target);
      flash(p, '--good');
    } else {
      const other = Object.entries(slots).find(([o, x]) => o !== pid && !x.placed && wp.distanceTo(x.target) <= x.tol);
      if (other) {
        buildState.wrong++; flash(p, '--bad');
        const st = s.start; if (st) p.obj.position.copy(st);
        stage.classList.remove('is-shake'); void stage.offsetWidth; stage.classList.add('is-shake');
      }
    }
    updBuild();
    if (buildState.placed === buildState.total) finishBuild(false);
  }
  function finishBuild(shown) {
    buildState.done = true;
    const score = shown ? 0 : buildState.wrong === 0 ? 1 : buildState.wrong <= 2 ? 0.5 : 0;
    build.classList.add('is-revealed', score === 1 ? 'is-right' : 'is-wrong');
    build.querySelector('.l3d-result').innerHTML = shown ? 'Here it is put together. Try it again later.' : score === 1 ? '<strong>Built, first try.</strong>' : `<strong>Built</strong>, with ${buildState.wrong} part${buildState.wrong > 1 ? 's' : ''} tried in the wrong spot first.`;
    Object.keys(slots).forEach((pid) => { slots[pid].placed = true; parts[pid].obj.position.copy(slots[pid].target); parts[pid].obj.userData.l3dDrag = false; });
    buildState.placed = buildState.total; updBuild();
    const q = build.querySelector('.l-q');
    const L = Lr(); if (L && L.emit && build.dataset.id && !buildState.logged) { buildState.logged = true; L.emit('match', build.dataset.id, score, q ? q.textContent.trim() : 'Build the model', `${buildState.wrong} wrong drops${shown ? ', used Show me' : ''}`); }
    emitEvt('built', score);
  }
  function flash(p, tok) {
    matsOf(p.obj).forEach((mt) => { const U = mt.userData.l3dRimU; if (U) { U.rimColor.value = cssColor(tok); U.rimStrength.value = 1.8; mt.userData.l3dFlash = performance.now(); } else if ('emissive' in mt) { mt.emissive = cssColor(tok); mt.emissiveIntensity = 0.6; } });
    setTimeout(() => { matsOf(p.obj).forEach((mt) => { const U = mt.userData.l3dRimU; if (U) U.rimColor.value = cssColor(mt.userData.l3dRim.token); }); paintMaterials(); }, 520);
  }
  if (build) {
    Object.keys(slots).forEach((pid) => { if (!parts[pid]) console.warn('learn3d: slot for unknown part ' + pid); else slots[pid].target = slots[pid].target || parts[pid].base.clone(); });
    const row = h('div', { class: 'l-row' });
    const start = h('button', { type: 'button', class: 'l-btn is-small l3d-buildgo' }, 'Take it apart');
    const show = h('button', { type: 'button', class: 'l-btn is-small is-ghost l3d-buildshow' }, 'Show me');
    start.addEventListener('click', () => { scatter(); start.textContent = 'Start again'; });
    show.addEventListener('click', () => { if (buildState && !buildState.done) finishBuild(true); });
    row.append(start, show);
    const q = build.querySelector('.l-q'); (q || build).after(row);
    build.prepend(h('span', { class: 'l3d-kicker' }, 'Build it'));
    build.append(h('div', { class: 'l3d-buildstat', 'aria-live': 'polite' }), h('p', { class: 'l3d-result', 'aria-live': 'polite' }));
    if (opts.startApart) { scatter(); start.textContent = 'Start again'; }
  }

  // ---- pointer: drag beats orbit, a short tap picks, double-tap focuses
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  ray.params.Line.threshold = 0.08; ray.params.Points.threshold = 0.08;
  let down = null, lastTap = { t: 0, pid: null };
  const toNdc = (e) => { scene.updateMatrixWorld(); camera.updateMatrixWorld(); const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); };
  const pickables = () => partList().map((p) => p.obj);
  // solid beats glass: a tap goes through a see-through shell to the solid part inside
  const hit = (list) => {
    const xs = ray.intersectObjects(list, true).filter((i) => i.object.visible);
    const solid = xs.find((i) => !(i.object.material && i.object.material.transparent && i.object.material.opacity < 0.3));
    return solid || xs[0] || null;
  };
  function dragTarget(obj) { while (obj) { if (obj.userData.l3dDrag) return obj; obj = obj.parent; } return null; }
  renderer.domElement.addEventListener('pointerdown', (e) => {
    hint.classList.add('is-gone');
    toNdc(e);
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    const cand = drags.map((d) => d.obj).concat(partList().filter((p) => p.obj.userData.l3dDrag).map((p) => p.obj));
    const x = cand.length ? hit(cand) : null;
    const obj = x && dragTarget(x.object);
    if (obj) {
      const d = drags.find((q) => q.obj === obj) || { obj, o: { plane: (slots[obj.userData.l3dPart] || {}).plane } };
      const n = new THREE.Vector3();
      const pl = d.o.plane || 'camera';
      if (pl === 'xz') n.set(0, 1, 0); else if (pl === 'xy') n.set(0, 0, 1); else if (pl === 'yz') n.set(1, 0, 0); else camera.getWorldDirection(n).negate();
      const wp = obj.getWorldPosition(new THREE.Vector3());
      const dp = new THREE.Plane().setFromNormalAndCoplanarPoint(n, wp);
      const at = ray.ray.intersectPlane(dp, new THREE.Vector3());
      dragging = { obj, d, plane: dp, offset: at ? wp.clone().sub(at) : new THREE.Vector3() };
      const grabbed = partOf(obj); if (grabbed) grabbed.anim = null;
      controls.enabled = false;
      try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      stage.classList.add('is-dragging');
      const pp = partOf(obj); if (pp) { hovered = pp.id; paintMaterials(); }
    }
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    toNdc(e);
    if (dragging) {
      const at = ray.ray.intersectPlane(dragging.plane, new THREE.Vector3());
      if (!at) return;
      const wp = at.add(dragging.offset), o = dragging.d.o;
      if (o.snap) {   // snap only within the drag plane: the height of a part dragged on 'xz' stays put
        const fixed = { xz: 'y', xy: 'z', yz: 'x' }[o.plane];
        ['x', 'y', 'z'].forEach((ax) => { if (ax !== fixed) wp[ax] = Math.round(wp[ax] / o.snap) * o.snap; });
      }
      if (o.min) wp.max(v3(o.min));
      if (o.max) wp.min(v3(o.max));
      const parent = dragging.obj.parent; dragging.obj.position.copy(parent ? parent.worldToLocal(wp.clone()) : wp);
      o.onMove && o.onMove(dragging.obj.position);
      return;
    }
    if (e.pointerType !== 'mouse' || down) return;
    const x = hit(pickables()), p = x && partOf(x.object), nh = p ? p.id : null;
    if (nh !== hovered) { hovered = nh; paintMaterials(); }
    renderer.domElement.style.cursor = x && dragTarget(x.object) ? 'grab' : p ? 'pointer' : '';
  });
  const up = (e) => {
    if (dragging) {
      const pid = dragging.obj.userData.l3dPart;
      dragging.d.o.onDrop && dragging.d.o.onDrop(dragging.obj.position);
      controls.enabled = true; dragging = null; stage.classList.remove('is-dragging');
      hovered = null;
      if (pid) dropPart(pid);
      paintMaterials();
      down = null;
      return;
    }
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 600) {
      toNdc(e);
      const x = hit(pickables()), p = x && partOf(x.object);
      const now = performance.now();
      if (p && !findActive && lastTap.pid === p.id && now - lastTap.t < 380) focusPart(p.id);   // double-tap: fly to it
      else if (p || !findActive) pick(p ? p.id : null, 'tap');
      lastTap = { t: now, pid: p ? p.id : null };
    }
    down = null;
  };
  renderer.domElement.addEventListener('pointerup', up);
  renderer.domElement.addEventListener('pointercancel', () => { down = null; if (dragging) { controls.enabled = true; dragging = null; stage.classList.remove('is-dragging'); } });
  renderer.domElement.addEventListener('pointerleave', () => { if (hovered && !dragging) { hovered = null; paintMaterials(); renderer.domElement.style.cursor = ''; } });
  controls.addEventListener('start', () => { hint.classList.add('is-gone'); stage.classList.add('is-moving'); });
  controls.addEventListener('end', () => stage.classList.remove('is-moving'));

  // ---- intro: parts settle into place, the camera eases in
  const introItems = (partList().length ? partList().map((p) => p.obj) : root.children.filter((o) => o.isMesh || o.isGroup)).slice(0, 40);
  let intro = null;
  function startIntro() {
    const automated = navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent);   // verify screenshots show the settled scene
    if (reduced() || automated || opts.intro === false || intro) return;
    const t0 = performance.now();
    const p1 = camera.position.clone(), dir = p1.clone().sub(controls.target);
    camera.position.copy(controls.target).addScaledVector(dir, 1.18);
    intro = { t0, p0: camera.position.clone(), p1, items: introItems.map((o, i) => ({ o, s: o.scale.clone(), delay: i * 55 })) };
    intro.items.forEach((it) => it.o.scale.multiplyScalar(0.001));
  }
  function runIntro(now) {
    if (!intro) return;
    const t = (now - intro.t0) / 1000;
    const cu = Math.min(1, t / 1.1);
    camera.position.lerpVectors(intro.p0, intro.p1, ease(cu));
    let done = cu >= 1;
    intro.items.forEach((it) => {
      const u = Math.min(1, Math.max(0, (now - intro.t0 - it.delay) / 650));
      if (u < 1) done = false;
      it.o.scale.copy(it.s).multiplyScalar(Math.max(0.001, easeOutBack(u)));
    });
    if (done) { intro.items.forEach((it) => it.o.scale.copy(it.s)); camera.position.copy(intro.p1); intro = null; }
  }

  // ---- size, loop, visibility
  function resize() {
    const w = stage.clientWidth, hh = stage.clientHeight;
    if (!w || !hh) return;
    renderer.setSize(w, hh, false); labelR.setSize(w, hh);
    if (composer) { composer.setPixelRatio(DPR); composer.setSize(w, hh); bloomComposer.setPixelRatio(1); bloomComposer.setSize(w / 2, hh / 2); }
    if (bloom) bloom.resolution.set(w / 2, hh / 2);
    if (risoPass) risoPass.uniforms.res.value.set(w * DPR, hh * DPR);
    camera.aspect = w / hh;
    const base = baseFov, ref = 1.6;
    camera.fov = camera.aspect >= ref ? base
      : Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base) / 2) * ref / camera.aspect)));
    // the dock covers the bottom of the stage: lift the picture so the model centres in the open area
    const lift = opts.space ? 0 : Math.round(Math.min(30, hh * 0.07));
    camera.setViewOffset(w, hh, 0, lift, w, hh);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  let last = performance.now(), t = 0, ta = 0, firstFrame = true;
  function loop(now) {
    // the rAF timestamp can predate the performance.now() taken when the stage became visible: never step backwards
    measure(now - last);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
    if (playing) { t += dt; ticks.forEach((fn) => { try { fn(dt, t, k); } catch (e) { console.warn('learn3d tick', e); } }); }
    always.forEach((fn) => { try { fn(dt); } catch (e) { console.warn('learn3d', e); } });
    if (!reduced()) { ta += dt; ambient.forEach((fn) => { try { fn(dt, ta, k); } catch (e) { console.warn('learn3d ambient', e); } }); }
    runIntro(now);
    if (tween) {
      const u = Math.min(1, (now - tween.start) / tween.dur), e = ease(u);
      camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (u >= 1) tween = null;
    }
    // hover lift + rim easing: everything eases, nothing snaps
    const kk = reduced() ? 1 : 1 - Math.pow(0.0008, dt);
    partList().forEach((p) => {
      const want = p.id === hovered && !dragging ? 1 : 0;
      p.lift += (want - p.lift) * kk;
      if (!intro && !(slots[p.id] && !slots[p.id].placed && dragging && dragging.obj === p.obj)) p.obj.scale.copy(p.scale0).multiplyScalar(1 + p.lift * 0.035);
      if (holoPts.length) p.obj.traverse((o) => { if (o.userData.l3dHoloBase) o.material.size = o.userData.l3dHoloBase * (1 + p.lift * 0.6 + (p.id === selected ? 0.7 : 0)); });
      matsOf(p.obj).forEach((mt) => { const U = mt.userData.l3dRimU; if (U && mt.userData.l3dRimTarget != null && !(mt.userData.l3dFlash && now - mt.userData.l3dFlash < 500)) U.rimStrength.value += (mt.userData.l3dRimTarget - U.rimStrength.value) * kk; });
    });
    controls.update();
    renderFrame();
    labelR.render(scene, camera);
    if (frames % 5 === 0) declutter();
    frames++;
    if (firstFrame) { firstFrame = false; loader.classList.add('is-gone'); stage.classList.add('is-ready'); }
  }
  // labels that collide on screen: keep the nearer one (and always the selected one), fade the rest
  const camPos = new THREE.Vector3(), wp = new THREE.Vector3();
  function declutter() {
    camera.getWorldPosition(camPos);
    const items = partList().filter((p) => p.label && !slots[p.id] && p.label.element.isConnected && p.label.element.style.display !== 'none')
      .map((p) => ({ p, el: p.label.element, d: p.label.getWorldPosition(wp).distanceTo(camPos) - (p.id === selected ? 1e6 : 0) }))
      .sort((a, b) => a.d - b.d);
    const kept = [];
    items.forEach((it) => {
      const r = it.el.querySelector('.l3d-label-text').getBoundingClientRect();
      const hitR = kept.some((k2) => r.left < k2.right - 2 && r.right > k2.left + 2 && r.top < k2.bottom - 1 && r.bottom > k2.top + 1);
      it.el.classList.toggle('is-hidden', hitR);
      if (!hitR) kept.push(r);
    });
  }
  const setRun = () => renderer.setAnimationLoop(visible && !document.hidden ? (n) => loop(n) : null);
  let introStarted = false;
  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting; last = performance.now(); qSkip = Math.max(qSkip, 10); setRun();
    if (visible && !introStarted) { introStarted = true; startIntro(); }
  }, { threshold: 0.15 }).observe(stage);
  document.addEventListener('visibilitychange', setRun);

  function retint() {
    if (S === 'riso') readInks();
    const rimTone = S === 'blueprint' ? 'line' : SC.tone;
    allMats().forEach((m) => {
      const u = m.userData || {};
      if (u.l3dTone) {   // styled: the lesson colour, moved into this style's band
        const b = u.l3dToken ? cssColor(u.l3dToken) : u.l3dBase ? new THREE.Color(u.l3dBase) : null;
        if (b) m.color = toneColor(b, u.l3dTone, u.l3dToneAmt);
        const e = u.l3dEmissiveToken ? cssColor(u.l3dEmissiveToken) : u.l3dBaseE ? new THREE.Color(u.l3dBaseE) : null;
        if (e && u.l3dGlow) m.emissive = toneColor(e, u.l3dTone === 'fill' ? 'line' : u.l3dTone);
      } else {
        if (u.l3dToken) m.color = cssColor(u.l3dToken);
        if (u.l3dEmissiveToken) m.emissive = cssColor(u.l3dEmissiveToken);
      }
      if (u.l3dRimU) u.l3dRimU.rimColor.value = rimTone ? toneColor(cssColor(u.l3dRim.token), rimTone) : cssColor(u.l3dRim.token);
    });
    hemi.groundColor = cssColor('--bg');
    const old = scene.background; scene.background = backdropTexture(!!opts.space, S); if (old && old.dispose) old.dispose();
    if (floor) {
      floor.material.uniforms.uColor.value = S === 'blueprint' ? toneColor(cssColor('--accent'), 'line') : S === 'holo' ? toneColor(cssColor('--accent'), 'holo') : cssColor('--ink-faint');
      floor.material.uniforms.uAlpha.value = SC.dark ? 0.38 : isDark() ? 0.42 : 0.26;
    }
    if (shadowCatch) shadowCatch.material.opacity = SC.shadow ? SC.shadow[isDark() ? 1 : 0] : isDark() ? 0.45 : 0.3;
    paintMaterials();
    emitEvt('theme');
  }
  retint();

  // ---- a self-check for verify: how much of the frame differs from the empty backdrop
  function coverage() {
    resize(); controls.update();
    const gl = renderer.getContext();
    const read = () => { renderer.render(scene, camera); const w = gl.drawingBufferWidth, hh = gl.drawingBufferHeight, px = new Uint8Array(w * hh * 4); gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const keep = [root.visible, floor && floor.visible, shadowCatch && shadowCatch.visible];
    root.visible = false; if (floor) floor.visible = false; if (shadowCatch) shadowCatch.visible = false;
    const empty = read();
    root.visible = keep[0]; if (floor) floor.visible = keep[1]; if (shadowCatch) shadowCatch.visible = keep[2];
    const full = read();
    let lit = 0, n = 0;
    for (let i = 0; i < full.length; i += 4 * 7) { n++; if (Math.abs(full[i] - empty[i]) + Math.abs(full[i + 1] - empty[i + 1]) + Math.abs(full[i + 2] - empty[i + 2]) > 30) lit++; }
    return +(lit / Math.max(1, n)).toFixed(3);
  }

  live[id] = {
    id, ready: true, kind: '3d', style: S, k, parts, views, slots, steps,
    retint, coverage, goView, goStep: (n) => goStep(n), pick, focus: focusPart, setExplode, setXray, setCut,
    answerFind, solveBuild() { if (!build) return null; if (!buildState || buildState.done) scatter(); Object.keys(slots).forEach((pid) => { parts[pid].obj.position.copy(slots[pid].target); dropPart(pid); }); return buildState; },
    scatter: () => build && scatter(),
    get state() { return { selected, explode: explodeT, xray, cut: cutOn, playing, frames, visible, step: stepN, build: buildState, sliders: sliders.map((s) => s.value), composer: !!composer, quality }; },
    stepDown,   // verify drives this to check every quality level still draws
    get replay() { return replay; }, get narration() { return narration; }, replays, narrations, pieces: pieces.map((pc) => ({ kind: pc.kind, label: pc.label, api: pc.api })), activate: activatePiece, get active() { return activeIdx; },
    get physics() { return physics3d; }, fields, get people() { let n = 0; root.traverse((o) => { if (o.userData.l3dPerson) n++; }); return n; },
    peopleOut() {   // kit 2.11.1: visible people whose feet or head fall outside the frame at the current camera
      camera.updateMatrixWorld(); let total = 0, out = 0; const f = new THREE.Vector3(), t = new THREE.Vector3();
      root.traverse((o) => { if (!o.userData.l3dPerson) return; for (let a = o; a; a = a.parent) if (!a.visible) return; total++;
        o.getWorldPosition(f); t.copy(f); t.y += o.userData.rig ? o.userData.rig.H : 1.7; f.project(camera); t.project(camera);
        if (Math.abs(f.x) > 1 || Math.abs(t.x) > 1 || Math.abs(f.y) > 1 || Math.abs(t.y) > 1 || f.z > 1) out++; });
      return { total, out }; },
    releaseCamera() { pieces.forEach((pc) => { if (pc.deactivate) pc.deactivate(); }); },
  };
  if (tourBox) goStep(1);
  host.dispatchEvent(new CustomEvent('l3d:ready', { detail: { id } }));
}

/* ---------- 2D views: kinetic diagrams (L3D.flow) and physics playgrounds (L3D.physics) ----------
   Same host markup as a 3D view ([data-l3d] with an optional .l3d-key and ol.l3d-steps), the same stage,
   info card and tour, and the same lesson palette through toneColor(). Use them when the idea is a flow
   or a force, not a shape: a 3D model of a pipeline is decoration. */
const VW = 640, VH = 400;
const SVGNS = 'http://www.w3.org/2000/svg';
const flowTone = () => (isDark() ? 'flowDark' : 'flowLight');
const toneHex = (spec, tone) => '#' + toneColor(cssColor(spec), tone).getHexString(THREE.SRGBColorSpace);
function register2d(id, opts, mountFn) {
  const host = document.querySelector(`[data-l3d="${CSS.escape(id)}"]`);
  if (!host) { console.warn('learn3d: no element with data-l3d="' + id + '"'); return; }
  hookTheme();
  const go = () => { if (!live[id]) mountFn(host).catch((e) => { console.error('learn3d: view "' + id + '" failed', e); host.prepend(h('p', { class: 'l-sim-note' }, 'This interactive failed to load. Tell Claude in your course session.')); }); };
  const L = Lr();
  if (L && L.whenVisible) L.whenVisible(host, go); else go();
}
function keyOf(host) {
  const km = {};
  host.querySelectorAll('.l3d-key [data-part]').forEach((dt) => {
    const dd = dt.nextElementSibling && dt.nextElementSibling.tagName === 'DD' ? dt.nextElementSibling : null;
    km[dt.dataset.part] = { name: dt.textContent.trim(), info: dd ? dd.innerHTML : '' };
  });
  return km;
}
function shell2d(host, opts, kind, hintText) {
  host.classList.add('l3d-on'); host.dataset.l3dStyle = kind;
  host.style.setProperty('--l3d-h', parseInt(host.dataset.height || opts.height || 380, 10) + 'px');
  const stage = h('div', { class: 'l3d-stage l3d-2d is-ready', tabindex: '0', role: 'application', 'aria-label': host.getAttribute('aria-label') || 'Interactive diagram' });
  const hint = h('div', { class: 'l3d-hint' }, `${ICON.cube}<span>${opts.hint || hintText}</span>`);
  const dock = h('div', { class: 'l3d-dock l3d-bar', role: 'toolbar', 'aria-label': 'Controls' });
  const info = h('div', { class: 'l3d-info', 'aria-live': 'polite' });
  stage.append(hint, dock);
  host.prepend(stage, info);
  return { stage, hint, dock, info };
}
function infoCard(info, p, onClose) {
  if (!p) { info.innerHTML = ''; info.classList.remove('is-on'); return; }
  info.innerHTML = `<div class="l3d-info-head"><span class="l3d-info-dot"></span><p class="l3d-info-name">${p.name}</p>`
    + `<button type="button" class="l3d-info-close" aria-label="Close">${ICON.close}</button></div>` + (p.info ? `<div class="l3d-info-text">${p.info}</div>` : '');
  info.querySelector('.l3d-info-close').addEventListener('click', onClose);
  info.classList.remove('is-on'); void info.offsetWidth; info.classList.add('is-on');
}
function tour2d(host, stage, onStep) {
  const ol = host.querySelector('ol.l3d-steps'), steps = ol ? [...ol.children] : [];
  let n = 0;
  if (!steps.length) return { steps, go: async () => {}, get n() { return 0; } };
  const box = h('div', { class: 'l3d-tour' });
  box.innerHTML = `<div class="l3d-tourhead"><p class="l3d-count"></p><div class="l3d-segs">${steps.map((_, i) => `<button type="button" class="l3d-seg" aria-label="Step ${i + 1}"></button>`).join('')}</div></div>`
    + `<div class="l3d-cap" aria-live="polite"></div>`
    + `<div class="l3d-tournav"><button type="button" class="l3d-round l3d-prev" aria-label="Back">${ICON.prev}</button><button type="button" class="l3d-round is-primary l3d-next" aria-label="Next">${ICON.next}<span>Next</span></button></div>`;
  async function go(k) {
    n = Math.max(1, Math.min(steps.length, k));
    const li = steps[n - 1], cap = box.querySelector('.l3d-cap');
    cap.classList.remove('is-in'); cap.innerHTML = li.innerHTML; void cap.offsetWidth; cap.classList.add('is-in');
    box.querySelector('.l3d-count').innerHTML = `Step <b>${n}</b> of ${steps.length}`;
    box.querySelectorAll('.l3d-seg').forEach((s, i) => { s.classList.toggle('is-done', i < n - 1); s.classList.toggle('is-now', i === n - 1); });
    box.querySelector('.l3d-prev').disabled = n === 1; box.querySelector('.l3d-next').disabled = n === steps.length;
    onStep(li.dataset, n);
  }
  box.querySelector('.l3d-prev').addEventListener('click', () => go(n - 1));
  box.querySelector('.l3d-next').addEventListener('click', () => go(n + 1));
  box.querySelectorAll('.l3d-seg').forEach((s, i) => s.addEventListener('click', () => go(i + 1)));
  stage.after(box);
  return { steps, go, get n() { return n; } };
}

/* L3D.flow(id, { nodes: [{ id, label, sub, x, y, color }], edges: [[from, to, { label, color }]] }, opts)
   x/y are 0–100 across the stage. Nodes drag (opts.drag !== false), tap for their .l3d-key card, and packets
   travel every edge (opts.packets !== false). Tour steps: <li data-focus="node"> or <li data-edge="a>b">. */
function flow(id, spec, opts) {
  opts = opts || {};
  register2d(id, opts, async (host) => {
    const { stage, hint, dock, info } = shell2d(host, opts, 'kinetic', 'Drag the boxes · tap one to learn more');
    const km = keyOf(host), nodes = (spec.nodes || []).map((n) => Object.assign({}, n)), byId = {};
    const home = (n) => { n.px = 70 + (n.x / 100) * (VW - 140); n.py = 44 + (n.y / 100) * (VH - 124); };   // the bottom 80px belong to the hint and dock
    nodes.forEach((n) => { byId[n.id] = n; home(n); });
    const parts = {};
    nodes.forEach((n) => { const k2 = km[n.id] || {}; parts[n.id] = { id: n.id, name: k2.name || n.label || n.id, info: k2.info || n.info || '' }; });
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${VW} ${VH}`); svg.setAttribute('class', 'l3d-flow'); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.innerHTML = `<defs><radialGradient id="${id}-bg" cx="50%" cy="38%" r="80%"><stop offset="0" class="l3d-flow-bg0"/><stop offset="1" class="l3d-flow-bg1"/></radialGradient>
      <filter id="${id}-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <pattern id="${id}-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" class="l3d-flow-dot"/></pattern></defs>
      <rect width="${VW}" height="${VH}" fill="url(#${id}-bg)"/><rect width="${VW}" height="${VH}" fill="url(#${id}-dots)"/><g class="e"></g><g class="pk"></g><g class="n"></g>`;
    stage.prepend(svg);
    const eG = svg.querySelector('.e'), pG = svg.querySelector('.pk'), nG = svg.querySelector('.n');
    const edges = (spec.edges || []).filter(([a, b]) => byId[a] && byId[b]).map(([a, b, o]) => {
      o = o || {};
      const track = document.createElementNS(SVGNS, 'path'); track.setAttribute('class', 'l3d-flow-track'); eG.appendChild(track);
      const path = document.createElementNS(SVGNS, 'path'); path.setAttribute('class', 'l3d-flow-edge'); eG.appendChild(path);
      const dot = document.createElementNS(SVGNS, 'circle'); dot.setAttribute('r', '4.5'); dot.setAttribute('class', 'l3d-flow-packet'); dot.setAttribute('filter', `url(#${id}-glow)`);
      if (opts.packets !== false) pG.appendChild(dot);
      let lab = null;
      if (o.label) { lab = document.createElementNS(SVGNS, 'text'); lab.setAttribute('class', 'l3d-flow-elabel'); lab.textContent = o.label; eG.appendChild(lab); }
      return { a, b, o, track, path, dot, lab, off: Math.random() };
    });
    const route = () => edges.forEach((e) => {
      const A = byId[e.a], B = byId[e.b], dx = B.px - A.px, dy = B.py - A.py, k = e.o.bend != null ? e.o.bend : 0.18;
      const cx = (A.px + B.px) / 2 - dy * k, cy = (A.py + B.py) / 2 + dx * k, d = `M${A.px},${A.py} Q${cx},${cy} ${B.px},${B.py}`;
      e.path.setAttribute('d', d); e.track.setAttribute('d', d);
      if (e.lab) { e.lab.setAttribute('x', (A.px + 2 * cx + B.px) / 4); e.lab.setAttribute('y', (A.py + 2 * cy + B.py) / 4 - 6); }
    });
    let selected = null, focusEdge = null;
    const paint = () => {
      nodes.forEach((n) => n.g.classList.toggle('is-on', n.id === selected));
      edges.forEach((e) => {
        const on = (selected && (e.a === selected || e.b === selected)) || (focusEdge && focusEdge === e.a + '>' + e.b);
        e.path.classList.toggle('is-on', !!on); e.path.classList.toggle('is-dim', !!(selected || focusEdge) && !on);
      });
    };
    function pick(pid, how) {
      selected = pid && parts[pid] ? pid : null; if (how !== 'tour') focusEdge = null;
      paint(); infoCard(info, selected && parts[selected], () => pick(null));
    }
    nodes.forEach((n) => {
      const g = document.createElementNS(SVGNS, 'g'); g.setAttribute('class', 'l3d-flow-node'); g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
      g.setAttribute('aria-label', parts[n.id].name);
      const w = Math.max(112, 40 + Math.max((n.label || '').length * 8.2, (n.sub || '').length * 6.6));
      g.innerHTML = `<rect x="${-w / 2}" y="-26" width="${w}" height="52" rx="16" class="l3d-flow-box"/><circle cx="${-w / 2 + 18}" cy="0" r="6" class="l3d-flow-led" filter="url(#${id}-glow)"/>`
        + `<text x="${-w / 2 + 32}" y="${n.sub ? -2 : 5}" class="l3d-flow-label">${n.label || n.id}</text>` + (n.sub ? `<text x="${-w / 2 + 32}" y="13" class="l3d-flow-sub">${n.sub}</text>` : '');
      nG.appendChild(g); n.g = g;
      const place = () => g.setAttribute('transform', `translate(${n.px},${n.py})`); place(); n.place = place;
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(selected === n.id ? null : n.id, 'key'); } });
      g.addEventListener('pointerdown', (ev) => {
        g.setPointerCapture(ev.pointerId); hint.classList.add('is-gone');
        const m = svg.getScreenCTM().inverse(), toSvg = (e) => { const q = svg.createSVGPoint(); q.x = e.clientX; q.y = e.clientY; return q.matrixTransform(m); };
        const s0 = toSvg(ev), n0 = { x: n.px, y: n.py }; let moved = 0;
        const move = (e) => {
          if (opts.drag === false) return;
          const q = toSvg(e); moved = Math.max(moved, Math.hypot(q.x - s0.x, q.y - s0.y));
          n.px = clamp(n0.x + q.x - s0.x, 60, VW - 60); n.py = clamp(n0.y + q.y - s0.y, 30, VH - 30); place(); route();
        };
        const up = () => { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); if (moved < 5) pick(selected === n.id ? null : n.id, 'tap'); };
        g.addEventListener('pointermove', move); g.addEventListener('pointerup', up);
      });
    });
    function retint() {
      const tone = flowTone(), acc = hueOf(cssColor('--accent')).h, dark = isDark();
      const hx = (s, l) => '#' + new THREE.Color().setHSL(acc, s, l, THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
      svg.style.setProperty('--fl-bg0', dark ? hx(0.42, 0.13) : cssHex('--surface'));
      svg.style.setProperty('--fl-bg1', dark ? hx(0.5, 0.045) : cssHex('--surface-2'));
      svg.classList.toggle('is-dark', dark);
      nodes.forEach((n) => n.g.style.setProperty('--fl-c', toneHex(n.color || '--accent', tone)));
      edges.forEach((e) => e.path.style.setProperty('--fl-c', toneHex(e.o.color || byId[e.a].color || '--accent', tone)));
    }
    route(); retint();
    const tour = tour2d(host, stage, (d) => {
      focusEdge = d.edge || null;
      if (d.focus !== undefined) pick(d.focus || null, 'tour'); else { selected = null; infoCard(info, null); paint(); }
    });
    // packets
    let frames = 0, visible = false, raf = 0;
    const tick = (ts) => {
      if (!reduced()) edges.forEach((e) => { const L = e.path.getTotalLength(), f = ((ts / (e.o.ms || 2200)) + e.off) % 1, q = e.path.getPointAtLength(f * L); e.dot.setAttribute('cx', q.x); e.dot.setAttribute('cy', q.y); });
      frames++; raf = visible ? requestAnimationFrame(tick) : 0;
    };
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible && !raf) raf = requestAnimationFrame(tick); }, { threshold: 0.1 }).observe(stage);
    const resetBtn = h('button', { type: 'button', class: 'l3d-btn l3d-reset', 'aria-label': 'Reset layout', title: 'Reset layout' }, ICON.reset);
    resetBtn.addEventListener('click', () => { nodes.forEach((n) => { home(n); n.place(); }); route(); pick(null); });
    dock.append(resetBtn);
    live[id] = {
      id, kind: 'flow', style: 'kinetic', ready: true, parts, views: {}, slots: {}, steps: tour.steps, retint,
      coverage() { const ok = nodes.filter((n) => { const b = n.g.getBBox(); return b.width > 0 && n.px > 0 && n.px < VW && n.py > 0 && n.py < VH; }).length; return nodes.length ? +(0.35 * ok / nodes.length).toFixed(3) : 0; },
      goView() {}, goStep: (n) => tour.go(n), pick, focus() {}, setExplode() {}, setXray() {}, solveBuild() { return null; },
      get state() { return { selected, frames, visible, step: tour.n, composer: false }; },
    };
    if (tour.steps.length) tour.go(1);
    host.dispatchEvent(new CustomEvent('l3d:ready', { detail: { id } }));
  });
}

/* L3D.physics(id, spec, opts): a 2D rigid-body playground (Matter.js, loaded on first use).
   spec: { gravity, zones: [{ id, label, x, y, w, h }], bodies: [{ label, color, x, y, w, h | r, static }],
           spawn: { items: [...], every, max }, meter: { zone, label, overflow: 'fade-oldest' | 'none' },
           onTick(api) → optional HTML for the status pill }. Coordinates are a 640×400 stage. */
let matterP = null;
function loadMatter() {
  if (window.Matter) return Promise.resolve(window.Matter);
  // the course's own copy first (works offline, and from file:// since it is a classic script), then the CDN
  const tryLoad = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = () => (window.Matter ? res(window.Matter) : rej(new Error('no Matter'))); s.onerror = () => rej(new Error('Matter.js did not load from ' + src)); document.head.appendChild(s); });
  if (!matterP) matterP = tryLoad('assets/vendor/matter.min.js').catch(() => tryLoad('https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js'));
  return matterP;
}
function physics(id, spec, opts) {
  opts = opts || {};
  register2d(id, opts, async (host) => {
    const { stage, hint, dock, info } = shell2d(host, opts, 'physics', 'Grab and throw');
    const status = h('div', { class: 'l3d-status' }); stage.append(status);
    let M;
    try { M = await loadMatter(); } catch (e) { stage.prepend(h('p', { class: 'l-sim-note' }, 'The physics engine could not load (are you offline?).')); live[id] = { id, kind: 'physics', style: 'physics', ready: true, parts: {}, views: {}, slots: {}, steps: [], coverage: () => 0, goView() {}, goStep() {}, pick() {}, setExplode() {}, solveBuild() { return null; }, retint() {}, state: { frames: 0, composer: false } }; return; }
    const { Engine, Bodies, Composite, Mouse, MouseConstraint, Body, Events } = M;
    const cv = h('canvas', { class: 'l3d-phys' }); stage.prepend(cv);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    const engine = Engine.create(); engine.gravity.y = spec.gravity != null ? spec.gravity : 1;
    const km = keyOf(host), parts = {};
    const zones = (spec.zones || []).map((z) => Object.assign({}, z));
    zones.forEach((z) => { const k2 = km[z.id] || {}; parts[z.id] = { id: z.id, name: k2.name || z.label || z.id, info: k2.info || z.info || '' }; });
    const statics = [Bodies.rectangle(VW / 2, VH + 20, VW * 2, 40, { isStatic: true }), Bodies.rectangle(-20, VH / 2, 40, VH * 3, { isStatic: true }), Bodies.rectangle(VW + 20, VH / 2, 40, VH * 3, { isStatic: true })];
    zones.forEach((z) => { const t = 10; statics.push(Bodies.rectangle(z.x - t / 2, z.y + z.h / 2, t, z.h, { isStatic: true }), Bodies.rectangle(z.x + z.w + t / 2, z.y + z.h / 2, t, z.h, { isStatic: true }), Bodies.rectangle(z.x + z.w / 2, z.y + z.h + t / 2, z.w + 2 * t, t, { isStatic: true })); });
    Composite.add(engine.world, statics);
    let blocks = [], spawned = 0, flash = 0;
    function add(it) {
      const o = { restitution: it.restitution != null ? it.restitution : 0.25, friction: 0.4, isStatic: !!it.static };
      const b = it.r ? Bodies.circle(it.x, it.y, it.r, o) : Bodies.rectangle(it.x, it.y, it.w || 80, it.h || 34, Object.assign(o, { chamfer: { radius: Math.min(8, (it.h || 34) / 3) } }));
      if (it.angle) Body.setAngle(b, it.angle);
      b.l3d = { label: it.label || '', color: it.color || '--accent', w: it.w || 80, h: it.h || 34, r: it.r || 0, alpha: 1 };
      blocks.push(b); Composite.add(engine.world, b); return b;
    }
    const reset = () => { blocks.forEach((b) => Composite.remove(engine.world, b)); blocks = []; spawned = 0; (spec.bodies || []).forEach(add); };
    reset();
    const mouse = Mouse.create(cv);
    ['mousewheel', 'DOMMouseScroll', 'wheel'].forEach((ev) => mouse.element.removeEventListener(ev, mouse.mousewheel));
    const mc = MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.2, render: { visible: false } } });
    Composite.add(engine.world, mc);
    Events.on(mc, 'startdrag', () => hint.classList.add('is-gone'));
    let downAt = null, selected = null;
    cv.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', (e) => {   // a tap (not a drag) inside a zone opens its card
      if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || mc.body) return;
      const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) * cv.width / r.width - OX) / SC2, y = ((e.clientY - r.top) * cv.height / r.height - OY) / SC2;
      const z = zones.find((q) => x > q.x && x < q.x + q.w && y > q.y - 30 && y < q.y + q.h); pick(z ? z.id : null, 'tap');
    });
    function pick(pid) { selected = pid && parts[pid] ? pid : null; infoCard(info, selected && parts[selected], () => pick(null)); }
    const area = (b) => (b.l3d.r ? Math.PI * b.l3d.r * b.l3d.r : b.l3d.w * b.l3d.h);
    const fillOf = (z) => blocks.reduce((a, b) => (b.position.x > z.x && b.position.x < z.x + z.w && b.position.y > z.y - 20 && b.l3d.alpha === 1 ? a + area(b) : a), 0) / (z.w * z.h * (z.capacity || 1));
    let playing = opts.play !== false, timer = 1e9;   // the first item arrives at once: no empty first look
    const pb = h('button', { type: 'button', class: 'l3d-btn l3d-play', 'aria-label': 'Pause', title: 'Pause' }, ICON.pause);
    const setPlay = (on) => { playing = on; pb.innerHTML = on ? ICON.pause : ICON.play; pb.setAttribute('aria-label', on ? 'Pause' : 'Play'); pb.title = on ? 'Pause' : 'Play'; };
    pb.addEventListener('click', () => setPlay(!playing));
    const rb = h('button', { type: 'button', class: 'l3d-btn l3d-reset', 'aria-label': 'Reset', title: 'Reset' }, ICON.reset);
    rb.addEventListener('click', () => { reset(); pick(null); });
    dock.append(rb, pb);
    let pal = {};
    function retint() {
      const tone = flowTone(), acc = hueOf(cssColor('--accent')).h, dark = isDark();
      const hx = (s, l) => '#' + new THREE.Color().setHSL(acc, s, l, THREE.SRGBColorSpace).getHexString(THREE.SRGBColorSpace);
      pal = { bg0: dark ? hx(0.4, 0.13) : cssHex('--surface'), bg1: dark ? hx(0.5, 0.05) : cssHex('--surface-2'), ink: dark ? '#eef1f6' : cssHex('--ink'),
        soft: dark ? 'rgba(255,255,255,.55)' : cssHex('--ink-soft'), zone: toneHex('--accent', tone), warn: toneHex('--bad', tone), tone };
    }
    retint();
    const colorCache = {};
    const blockColor = (spec2) => (colorCache[pal.tone + spec2] = colorCache[pal.tone + spec2] || toneHex(spec2, pal.tone));
    let frames = 0, visible = false, last = performance.now(), SC2 = 1, OX = 0, OY = 0;
    function draw(now) {
      const dt = Math.min(16.6, now - last); last = now;
      const W = Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1)), Hh = Math.round(cv.clientHeight * Math.min(2, window.devicePixelRatio || 1));
      if (W && (cv.width !== W || cv.height !== Hh)) { cv.width = W; cv.height = Hh; }
      if (!cv.width) return;
      const sc = Math.min(cv.width / VW, cv.height / VH), ox = (cv.width - VW * sc) / 2, oy = (cv.height - VH * sc) / 2;
      SC2 = sc; OX = ox; OY = oy;
      Mouse.setScale(mouse, { x: 1 / sc, y: 1 / sc });   // Matter hands us canvas pixels; the world is the 640×400 stage inside them
      Mouse.setOffset(mouse, { x: -ox / sc, y: -oy / sc });
      if (playing) {
        Engine.update(engine, dt);
        timer += dt;
        const sp = spec.spawn;
        if (sp && sp.items && sp.items.length && timer > (sp.every || 900) && blocks.length < (sp.max || 24)) {
          timer = 0; const it = Object.assign({}, sp.items[spawned++ % sp.items.length]);
          const zx = sp.x || [VW * 0.3, VW * 0.7]; it.x = zx[0] + Math.random() * (zx[1] - zx[0]); it.y = -40; add(it);
        }
      }
      const meter = spec.meter && zones.find((z) => z.id === spec.meter.zone);
      const fill = meter ? fillOf(meter) : 0;
      if (meter && fill > 1 && (spec.meter.overflow || 'fade-oldest') === 'fade-oldest') { const old = blocks.find((b) => b.l3d.alpha === 1 && !b.isStatic && b.position.y > meter.y - 20); if (old) { old.l3d.alpha = 0.99; flash = 1; } }
      blocks.forEach((b) => { if (b.l3d.alpha < 1) { b.l3d.alpha -= 0.04; if (b.l3d.alpha <= 0) Composite.remove(engine.world, b); } });
      blocks = blocks.filter((b) => b.l3d.alpha > 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const g = ctx.createLinearGradient(0, 0, 0, cv.height); g.addColorStop(0, pal.bg0); g.addColorStop(1, pal.bg1); ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(sc, 0, 0, sc, ox, oy);
      const font = getComputedStyle(host).getPropertyValue('--font-body') || 'Inter, sans-serif';
      zones.forEach((z) => {
        const f = fillOf(z), on = z.id === selected;
        ctx.fillStyle = pal.zone + (on ? '33' : '14'); ctx.fillRect(z.x, z.y, z.w, z.h);
        ctx.strokeStyle = on ? pal.zone : pal.soft; ctx.lineWidth = on ? 3 : 2.5; ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(z.x, z.y + z.h); ctx.lineTo(z.x + z.w, z.y + z.h); ctx.lineTo(z.x + z.w, z.y); ctx.stroke();
        ctx.fillStyle = pal.ink; ctx.font = `600 13px ${font}`; ctx.textAlign = 'left'; ctx.fillText(z.label || z.id, z.x, z.y - 10);
        if (meter === z && f > 0.95) { ctx.fillStyle = pal.warn; ctx.font = `600 12px ${font}`; ctx.textAlign = 'right'; ctx.fillText('full', z.x + z.w, z.y - 10); }
      });
      if (meter) {
        const mh = 300 * Math.min(fill, 1);
        ctx.fillStyle = pal.soft.length > 9 ? 'rgba(127,127,127,.18)' : pal.soft + '30'; ctx.fillRect(20, 50, 12, 300);
        ctx.fillStyle = fill > 0.95 ? pal.warn : pal.zone; ctx.fillRect(20, 350 - mh, 12, mh);
        ctx.fillStyle = pal.ink; ctx.font = `600 11px ${font}`; ctx.textAlign = 'left'; ctx.fillText(Math.round(Math.min(fill, 1.5) * 100) + '%', 38, 354 - mh);
        ctx.save(); ctx.translate(14, 350); ctx.rotate(-Math.PI / 2); ctx.fillStyle = pal.soft; ctx.font = `500 10px ${font}`; ctx.fillText(spec.meter.label || 'Full', 0, 0); ctx.restore();
      }
      blocks.forEach((b) => {
        ctx.save(); ctx.globalAlpha = Math.max(0, b.l3d.alpha); ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle);
        ctx.fillStyle = blockColor(b.l3d.color); ctx.beginPath();
        if (b.l3d.r) ctx.arc(0, 0, b.l3d.r, 0, Math.PI * 2); else ctx.roundRect(-b.l3d.w / 2, -b.l3d.h / 2, b.l3d.w, b.l3d.h, Math.min(8, b.l3d.h / 3));
        ctx.fill();
        if (b.l3d.label) { ctx.fillStyle = pal.tone === 'flowDark' ? 'rgba(8,10,18,.88)' : 'rgba(255,255,255,.95)'; ctx.font = `600 11px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.l3d.label, 0, 1); }
        ctx.restore();
      });
      flash *= 0.96;
      if (spec.onTick) { try { const html = spec.onTick({ engine, blocks, zones: zones.map((z) => ({ id: z.id, fill: fillOf(z) })), fill, add, flash }); if (html != null) { status.innerHTML = html; status.classList.add('is-on'); } } catch (e) { console.warn('learn3d physics onTick', e); } }
      frames++;
    }
    const loop = (now) => { draw(now); if (visible) requestAnimationFrame(loop); };
    new IntersectionObserver((es) => { const was = visible; visible = es[0].isIntersecting; last = performance.now(); if (visible && !was) requestAnimationFrame(loop); }, { threshold: 0.1 }).observe(stage);
    live[id] = {
      id, kind: 'physics', style: 'physics', ready: true, parts, views: {}, slots: {}, steps: [], retint: () => { retint(); for (const k2 in colorCache) delete colorCache[k2]; },
      coverage() {
        draw(performance.now());
        const w = cv.width, hh = cv.height; if (!w) return 0;
        const d = ctx.getImageData(0, 0, w, hh).data; let lit = 0, n = 0;   // each row against its own left edge: the background gradient never counts
        for (let i = 0; i < d.length; i += 4 * 9) { const r0 = Math.floor(i / 4 / w) * w * 4; n++; if (Math.abs(d[i] - d[r0]) + Math.abs(d[i + 1] - d[r0 + 1]) + Math.abs(d[i + 2] - d[r0 + 2]) > 40) lit++; }
        return +(lit / Math.max(1, n)).toFixed(3);
      },
      goView() {}, goStep() {}, pick, focus() {}, setExplode() {}, setXray() {}, solveBuild() { return null; },
      get state() { return { selected, frames, visible, bodies: blocks.length, composer: false }; },
    };
    host.dispatchEvent(new CustomEvent('l3d:ready', { detail: { id } }));
  });
}

/* ---------- charts (kit 2.6): L3D.chart(id, spec) ----------
   Flat SVG charts in the Studio palette: 'bars', 'lines' (with an optional moving average) and 'donut'.
   Markup: <figure class="l3d-chart" data-chart="id"><figcaption><b>Title</b> subtitle</figcaption></figure>.
   The kit adds the plot, a legend (2+ series), a hover tooltip, a readout and a "Show the numbers" table, which is
   also the accessible fallback. Data comes from spec, or from a <table> already in the figure (first column = x).
   Colours are CSS variables (--chart-1…4, falling back to the brand and accents), so a theme switch needs no redraw.
   One y-axis per chart: two measures of different size get two charts side by side (.l3d-charts).
   Charts grow in once, the first time they are seen (a frame loop); never in reduced motion or automated browsers. */
const charts = {};
const CHART_FALL = ['--brand', '--brand-2', '--accent-3', '--accent-4'];
const chartVar = (c, i) => {
  if (c && !c.startsWith('--')) return c;
  const tok = c || `--chart-${i + 1}`, m = /^--chart-(\d)$/.exec(tok);
  return m ? `var(${tok}, var(${CHART_FALL[(+m[1] - 1) % 4]}))` : `var(${tok})`;
};
const chartCalm = () => testing || navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent)
  || matchMedia('(prefers-reduced-motion: reduce)').matches || !!(Lr() && Lr().reducedMotion);
const fmtNum = (v) => (v == null || Number.isNaN(v) ? '–' : Math.abs(v) >= 10000 ? (v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'K' : (Math.round(v * 100) / 100).toLocaleString('en-US'));
function niceTicks(max, want = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / want, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p, out = [];
  for (let v = 0; v <= max + step * 0.999; v += step) out.push(+v.toFixed(10));
  return out;
}
function movingAverage(vals, w) {
  return vals.map((_, i) => { if (i < w - 1) return null; let s = 0; for (let j = i - w + 1; j <= i; j++) s += vals[j]; return s / w; });
}
function tableData(fig) {
  const t = fig.querySelector('table'); if (!t) return null;
  const head = [...t.querySelectorAll('thead th, tr:first-child th')].map((th) => th.textContent.trim());
  const rows = [...t.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim()));
  return { x: rows.map((r) => r[0]), series: head.slice(1).map((name, j) => ({ name, values: rows.map((r) => parseFloat(r[j + 1].replace(/[^\d.\-]/g, ''))) })), xLabel: head[0] };
}

function chartPatterns(on) {
  if (on) docEl.dataset.patterns = 'on'; else delete docEl.dataset.patterns;
  try { localStorage.setItem('l3d-patterns', on ? 'on' : 'off'); } catch (e) { /* private mode: this page only */ }
  document.querySelectorAll('.l3d-chart-pat').forEach((b) => b.setAttribute('aria-pressed', String(!!on)));
}
try { if (localStorage.getItem('l3d-patterns') === 'on') docEl.dataset.patterns = 'on'; } catch (e) { /* no storage */ }

function chart(id, spec = {}) {
  const fig = document.querySelector(`[data-chart="${CSS.escape(id)}"]`);
  if (!fig) { console.warn('learn3d: no element with data-chart="' + id + '"'); return null; }
  const type = spec.type || 'bars';
  const fromTable = !spec.series && tableData(fig);
  const x = (spec.x && spec.x.values) || (fromTable && fromTable.x) || [];
  let series = (spec.series || (fromTable && fromTable.series) || []).map((s, i) => ({ ...s, color: chartVar(s.color, i) }));
  if (spec.ma) {   // trailing moving average of one series, drawn as its own line
    const base = series[spec.ma.of || 0], w = spec.ma.window || 3;
    series.forEach((s) => { s.muted = s === base; });
    series.push({ name: spec.ma.name || `${w}-point average`, values: movingAverage(base.values, w), color: chartVar(spec.ma.color || '--chart-2', 1), ma: w });
  }
  const yFmt = spec.y && spec.y.format || fmtNum, xName = (spec.x && spec.x.label) || (fromTable && fromTable.xLabel) || '';
  fig.classList.add('l3d-chart', 'l3d-chart-' + type);
  const plot = h('div', { class: 'l3d-chart-plot' });
  const tip = h('div', { class: 'l3d-chart-tip', role: 'status', 'aria-live': 'polite' });
  const legend = h('div', { class: 'l3d-chart-legend' });
  const readout = spec.readout ? h('p', { class: 'l3d-chart-readout', 'aria-live': 'polite' }) : null;
  const cap = fig.querySelector('figcaption');
  const capText = cap ? (cap.children.length ? [...cap.children].map((e) => e.textContent.trim()).filter(Boolean).join('. ') : cap.textContent.trim()) : id;
  if (readout) (cap ? cap.after(readout) : fig.prepend(readout));
  if (series.length > 1 || type === 'donut') (readout || cap || plot).after(legend);
  fig.append(plot);
  plot.append(tip);
  // the table: the accessible fallback and the reader's way to check every number
  let det = fig.querySelector('details.l3d-chart-table');
  if (!fromTable) {
    det = h('details', { class: 'l3d-chart-table' });
    const rows = type === 'donut'
      ? series[0].values.map((v, i) => `<tr><th scope="row">${x[i]}</th><td>${yFmt(v)}</td></tr>`).join('')
      : x.map((xv, i) => `<tr><th scope="row">${xv}</th>${series.map((s) => `<td>${yFmt(s.values[i])}</td>`).join('')}</tr>`).join('');
    const headCells = type === 'donut' ? `<th scope="col">${spec.y && spec.y.label || series[0].name}</th>` : series.map((s) => `<th scope="col">${s.name}</th>`).join('');
    det.innerHTML = `<summary>Show the numbers</summary><table><caption>${capText}</caption><thead><tr><th scope="col">${xName}</th>${headCells}</tr></thead><tbody>${rows}</tbody></table>`;
    fig.append(det);
  } else {
    const t = fig.querySelector('table'); det = h('details', { class: 'l3d-chart-table' }); det.innerHTML = '<summary>Show the numbers</summary>'; t.before(det); det.append(t);
  }
  legend.innerHTML = (type === 'donut' ? x.map((xv, i) => ({ name: xv, color: chartVar(spec.colors && spec.colors[i], i) })) : series)
    .map((s, j) => `<span class="${s.muted ? 'is-muted' : ''}${s.ma ? ' is-ma' : ''}" data-s="${j}"><i style="--c:${s.color}"></i>${s.name}</span>`).join('');

  // "Patterns": a quiet text toggle beside the table; it applies to every chart on the page and is remembered
  const patBtn = h('button', { type: 'button', class: 'l3d-chart-pat', 'aria-pressed': String(docEl.dataset.patterns === 'on') }, 'Patterns');
  patBtn.addEventListener('click', () => chartPatterns(docEl.dataset.patterns !== 'on'));
  const tools = h('div', { class: 'l3d-chart-tools' }); det.before(tools); tools.append(det, patBtn);

  const st = { p: 0, hi: spec.highlight == null ? -1 : spec.highlight, drawn: false, shown: false };
  const H = parseInt(fig.dataset.height || spec.height || (type === 'donut' ? 240 : 260), 10);
  let svg, W = 0, els = {};

  function layout() {
    W = Math.max(240, plot.clientWidth || 480);
    svg && svg.remove();
    svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', spec.alt || capText + '. The numbers are in the table below.');
    plot.prepend(svg);
    // hatch patterns (opt-in, kit 2.6.1): identity without colour for colour-blind readers and print. 45° and 135° only,
    // tone-on-tone, denser for slots 3 and 4
    const slots = type === 'donut' ? x.length : series.length;
    svg.insertAdjacentHTML('afterbegin', '<defs>' + Array.from({ length: slots }, (_, j) => {
      const col = type === 'donut' ? chartVar(spec.colors && spec.colors[j], j) : series[j].color, gap = j < 2 ? 6 : 3.5, ang = j % 2 ? 135 : 45;
      return `<pattern id="l3dp-${id}-${j}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(${ang})">`
        + `<rect width="${gap}" height="${gap}" style="fill:${col}"/><line x1="0" y1="0" x2="0" y2="${gap}" style="stroke:color-mix(in srgb, ${col} 45%, var(--surface));stroke-width:${gap / 2.4}"/></pattern>`;
    }).join('') + '</defs>');
    els = type === 'donut' ? buildDonut() : buildXY();
    paint(st.p);
  }

  // ---- bars and lines share one frame: hairline grid, clean ticks, x labels thinned to fit
  function buildXY() {
    const all = series.flatMap((s) => s.values).filter((v) => v != null);
    const ticks = niceTicks(spec.y && spec.y.max || Math.max(...all, 0), H < 220 ? 3 : 4), yMax = ticks[ticks.length - 1];
    const tickW = Math.max(...ticks.map((t) => String(yFmt(t)).length)) * 6.6 + 10;
    const endLab = type === 'lines' && spec.endLabels !== false;
    const m = { l: tickW, r: endLab ? Math.min(110, W * 0.22) : 10, t: 12, b: 26 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b, n = x.length;
    const band = iw / Math.max(n, 1);
    const xAt = type === 'bars' ? (i) => m.l + band * (i + 0.5) : (i) => m.l + (n > 1 ? iw * i / (n - 1) : iw / 2);
    const yAt = (v) => m.t + ih * (1 - v / yMax);
    const g = (cls) => { const e = document.createElementNS(SVGNS, 'g'); if (cls) e.setAttribute('class', cls); svg.append(e); return e; };
    const grid = g('l3d-c-grid'), axis = g('l3d-c-axis'), marks = g('l3d-c-marks'), over = g('l3d-c-over');
    ticks.forEach((t) => {
      grid.insertAdjacentHTML('beforeend', `<line x1="${m.l}" x2="${W - m.r}" y1="${yAt(t)}" y2="${yAt(t)}"/>`);
      axis.insertAdjacentHTML('beforeend', `<text x="${m.l - 8}" y="${yAt(t) + 3.5}" text-anchor="end">${yFmt(t)}</text>`);
    });
    const every = Math.max(1, Math.ceil(n / Math.floor(iw / 34)));
    // thinned x labels; the last one always shows, and a thinned label too close to it gives way
    x.forEach((xv, i) => { if ((i % every === 0 && (i === n - 1 || n - 1 - i >= every * 0.75)) || i === n - 1) axis.insertAdjacentHTML('beforeend', `<text x="${xAt(i)}" y="${H - 8}" text-anchor="middle">${xv}</text>`); });
    const out = { m, iw, ih, xAt, yAt, band, marks: [], lines: [], dots: [], labels: [] };
    if (type === 'bars') {
      const k = series.length, bw = Math.min(24, (band - 2) / k * 0.72);
      series.forEach((s, j) => s.values.forEach((v, i) => {
        const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('fill', s.color); p.setAttribute('class', 'l3d-c-bar'); p.dataset.s = j; p.style.setProperty('--pat', `url(#l3dp-${id}-${j})`); marks.append(p);
        out.marks.push({ p, i, j, v, cx: xAt(i) + (j - (k - 1) / 2) * (bw + 2), bw });
      }));
    } else {
      series.forEach((s, j) => {
        const area = spec.area && !s.ma && !s.muted ? document.createElementNS(SVGNS, 'path') : null;
        if (area) { area.setAttribute('fill', s.color); area.setAttribute('class', 'l3d-c-area'); marks.append(area); }
        const p = document.createElementNS(SVGNS, 'path');
        p.setAttribute('class', 'l3d-c-line' + (s.muted ? ' is-muted' : '') + (s.ma ? ' is-ma' : ''));
        p.setAttribute('stroke', s.color); p.dataset.s = j; marks.append(p);
        const pts = s.values.map((v, i) => v == null ? null : [xAt(i), yAt(v)]);
        const d = pts.reduce((acc, q) => q ? acc + (acc && !acc.endsWith('|') ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1) : acc + '|', '').replace(/\|/g, '');
        p.setAttribute('d', d);
        const last = pts.map((q, i) => [q, i]).filter(([q]) => q).pop();
        const dot = document.createElementNS(SVGNS, 'circle'); dot.setAttribute('r', 4); dot.setAttribute('fill', s.color); dot.setAttribute('class', 'l3d-c-dot'); over.append(dot);
        out.lines.push({ p, area, s, pts, len: 0 }); out.dots.push({ dot, last });
        if (endLab && last && !s.muted) {
          const tx = document.createElementNS(SVGNS, 'text'); tx.setAttribute('class', 'l3d-c-end'); tx.setAttribute('x', last[0][0] + 9); tx.setAttribute('y', last[0][1] + 4);
          tx.textContent = yFmt(s.values[last[1]]); over.append(tx); out.labels.push(tx);
        }
      });
      // nudge end labels apart only when they would overlap; otherwise leave them on their lines
      out.labels.sort((a, b) => a.getAttribute('y') - b.getAttribute('y')).forEach((t, i, arr) => { if (i && t.getAttribute('y') - arr[i - 1].getAttribute('y') < 13) t.setAttribute('y', +arr[i - 1].getAttribute('y') + 13); });
      out.lines.forEach((L) => { L.len = L.p.getTotalLength(); });
      const cross = document.createElementNS(SVGNS, 'line'); cross.setAttribute('class', 'l3d-c-cross'); cross.setAttribute('y1', m.t); cross.setAttribute('y2', m.t + ih); over.prepend(cross); out.cross = cross;
    }
    // hover: the whole band is the hit target, bigger than any mark
    const hit = document.createElementNS(SVGNS, 'rect');
    hit.setAttribute('x', m.l); hit.setAttribute('y', m.t); hit.setAttribute('width', iw); hit.setAttribute('height', ih); hit.setAttribute('fill', 'transparent');
    svg.append(hit);
    const idxAt = (ev) => { const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width;
      return Math.max(0, Math.min(n - 1, type === 'bars' ? Math.floor((px - m.l) / band) : Math.round((px - m.l) / (iw / Math.max(n - 1, 1))))); };
    hit.addEventListener('pointermove', (ev) => showTip(idxAt(ev)));
    hit.addEventListener('pointerleave', () => { tip.classList.remove('is-on'); hover = -1; paint(st.p); });
    return out;
  }

  // ---- donut: one ring of arcs with a 2px surface gap; the total sits in the middle in the display serif
  function buildDonut() {
    const vals = series[0].values, tot = vals.reduce((a, b) => a + b, 0);
    const R = Math.min(H / 2 - 6, W / 2 - 6), r = R * 0.64, cx = W / 2, cy = H / 2, mid = (R + r) / 2, C = 2 * Math.PI * mid;
    const ring = document.createElementNS(SVGNS, 'g'); ring.setAttribute('transform', `rotate(-90 ${cx} ${cy})`); svg.append(ring);
    let acc = 0; const arcs = vals.map((v, i) => {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', cx); c.setAttribute('cy', cy); c.setAttribute('r', mid); c.setAttribute('fill', 'none');
      c.setAttribute('stroke', chartVar(spec.colors && spec.colors[i], i)); c.setAttribute('stroke-width', R - r); c.setAttribute('class', 'l3d-c-arc');
      c.dataset.s = i; c.style.setProperty('--pat', `url(#l3dp-${id}-${i})`);
      ring.append(c); const a = { c, i, v, start: acc / tot, frac: v / tot }; acc += v; return a;
    });
    svg.insertAdjacentHTML('beforeend', `<text class="l3d-c-total" x="${cx}" y="${cy + 6}" text-anchor="middle">${yFmt(tot)}</text>`
      + `<text class="l3d-c-totlab" x="${cx}" y="${cy + 26}" text-anchor="middle">${spec.totalLabel || 'total'}</text>`);
    svg.addEventListener('pointermove', (ev) => {
      const rr = svg.getBoundingClientRect(), px = (ev.clientX - rr.left) * W / rr.width - cx, py = (ev.clientY - rr.top) * H / rr.height - cy, d = Math.hypot(px, py);
      if (d < r - 4 || d > R + 4) { tip.classList.remove('is-on'); hover = -1; paint(st.p); return; }
      const f = ((Math.atan2(py, px) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI);
      const a = arcs.find((q) => f >= q.start && f < q.start + q.frac); if (a) showTip(a.i);
    });
    svg.addEventListener('pointerleave', () => { tip.classList.remove('is-on'); hover = -1; paint(st.p); });
    return { arcs, C, tot };
  }

  let hover = -1;
  function showTip(i) {
    hover = i; paint(st.p);
    if (type === 'donut') {
      const v = series[0].values[i], tot = els.tot;
      tip.innerHTML = `<b>${x[i]}</b><span><i style="--c:${chartVar(spec.colors && spec.colors[i], i)}"></i>${yFmt(v)} · ${Math.round(v / tot * 100)}%</span>`;
      tip.style.left = '50%'; tip.style.top = '8px';
    } else {
      tip.innerHTML = `<b>${xName ? xName + ' ' : ''}${x[i]}</b>` + series.map((s) => `<span><i style="--c:${s.color}"></i>${s.name}: <em>${yFmt(s.values[i])}</em></span>`).join('');
      const px = els.xAt(i) / W * 100; tip.style.left = `clamp(80px, ${px}%, calc(100% - 80px))`; tip.style.top = '0px';
    }
    tip.classList.add('is-on');
  }

  // paint(p): every mark at animation progress p (0…1); staggered left to right
  function paint(p) {
    const focus = hover >= 0 ? hover : st.hi;
    const ease = (q) => 1 - Math.pow(1 - Math.max(0, Math.min(1, q)), 3);
    if (type === 'donut') {
      els.arcs.forEach((a) => {
        const gap = 2, len = Math.max(0, a.frac * els.C - gap) * ease(p * 1.25 - a.start * 0.25);
        a.c.setAttribute('stroke-dasharray', `${len} ${els.C}`); a.c.setAttribute('stroke-dashoffset', -a.start * els.C);
        a.c.style.opacity = focus >= 0 && focus !== a.i ? .38 : 1;
      });
      return;
    }
    if (type === 'bars') {
      const n = x.length;
      els.marks.forEach((b) => {
        const q = ease(p * 1.6 - (b.i / Math.max(n, 1)) * 0.6), y0 = els.yAt(0), y1 = els.yAt(b.v * q), hgt = y0 - y1;
        const rr = Math.min(4, hgt, b.bw / 2), x0 = b.cx - b.bw / 2, x1 = b.cx + b.bw / 2;
        b.p.setAttribute('d', hgt <= 0.01 ? '' : `M${x0} ${y0}V${y1 + rr}Q${x0} ${y1} ${x0 + rr} ${y1}H${x1 - rr}Q${x1} ${y1} ${x1} ${y1 + rr}V${y0}Z`);
        b.p.style.opacity = focus >= 0 && focus !== b.i ? .38 : 1;
      });
    } else {
      els.lines.forEach((L) => {
        L.p.style.strokeDasharray = p >= 1 ? '' : `${L.len} ${L.len}`; L.p.style.strokeDashoffset = p >= 1 ? '' : L.len * (1 - ease(p));
        if (L.area) {
          const pts = L.pts.filter(Boolean);
          L.area.setAttribute('d', pts.length ? `M${pts[0][0]} ${els.yAt(0)}` + pts.map((q) => `L${q[0]} ${q[1]}`).join('') + `L${pts[pts.length - 1][0]} ${els.yAt(0)}Z` : '');
          L.area.style.opacity = ease(p * 1.4 - .4);
        }
      });
      els.dots.forEach((d, j) => {
        const L = els.lines[j], at = focus >= 0 && L.pts[focus] ? L.pts[focus] : d.last && d.last[0];
        if (!at) { d.dot.style.display = 'none'; return; }
        d.dot.style.display = ''; d.dot.setAttribute('cx', at[0]); d.dot.setAttribute('cy', at[1]);
        d.dot.style.opacity = ease(p * 3 - 2);
      });
      els.labels.forEach((t) => { t.style.opacity = focus >= 0 ? 0 : ease(p * 3 - 2); });
      if (els.cross) { els.cross.style.display = focus >= 0 ? '' : 'none'; if (focus >= 0) { els.cross.setAttribute('x1', els.xAt(focus)); els.cross.setAttribute('x2', els.xAt(focus)); } }
    }
    if (readout) readout.innerHTML = spec.readout(focus, { x, series, i: focus });
  }

  function animateIn() {
    if (st.shown) return; st.shown = true;
    if (chartCalm()) { st.p = 1; paint(1); return; }
    const dur = (type === 'lines' ? 1.6 : 1.25) * 1000, t0 = performance.now();   // a plain frame loop (GSAP removed in 2.11)
    const step = (now) => { st.p = Math.min(1, Math.max(0, (now - t0) / dur)); paint(st.p); if (st.p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // keyboard: the plot takes focus; arrows, Home and End step through the values (the tooltip is a live region), Esc clears
  plot.tabIndex = 0;
  plot.setAttribute('role', 'group');
  plot.setAttribute('aria-roledescription', 'chart');
  plot.setAttribute('aria-label', capText + '. Arrow keys step through the values. The numbers are also in the table below.');
  plot.addEventListener('keydown', (ev) => {
    const n = type === 'donut' ? x.length : x.length, cur = hover >= 0 ? hover : st.hi;
    let i = null;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') i = Math.min(n - 1, cur + 1);
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') i = Math.max(0, cur < 0 ? 0 : cur - 1);
    else if (ev.key === 'Home') i = 0;
    else if (ev.key === 'End') i = n - 1;
    else if (ev.key === 'Escape') { tip.classList.remove('is-on'); hover = -1; paint(st.p); return; }
    if (i == null) return;
    ev.preventDefault(); showTip(i);
  });
  plot.addEventListener('focus', () => { if (hover < 0) showTip(st.hi >= 0 ? st.hi : 0); });
  plot.addEventListener('blur', () => { tip.classList.remove('is-on'); hover = -1; paint(st.p); });

  layout();
  let rw = 0;
  new ResizeObserver(() => { const w = plot.clientWidth; if (Math.abs(w - rw) > 2) { rw = w; layout(); } }).observe(plot);
  const L = Lr();
  if (L && L.whenVisible) L.whenVisible(fig, animateIn);
  else new IntersectionObserver((es, io) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); animateIn(); } }, { threshold: .3 }).observe(fig);

  const api = {
    id, type, fig, x, series,
    highlight(i) { st.hi = i == null ? -1 : i; paint(st.p); },
    replay() { st.shown = false; st.p = 0; paint(0); animateIn(); },
    get state() { return { p: st.p, highlight: st.hi, hover, focusable: plot.tabIndex === 0, marks: type === 'donut' ? els.arcs.length : type === 'bars' ? els.marks.filter((b) => b.p.getAttribute('d')).length : els.lines.length, rows: fig.querySelectorAll('.l3d-chart-table tbody tr').length, width: W }; },
  };
  charts[id] = api;
  return api;
}

/* ---------- verify support: L3D.selfTest() walks every view and returns what it found ---------- */
async function selfTest() {
  testing = true;
  try { return await selfTestInner(); } finally { testing = false; }
}
async function selfTestInner() {
  const L = Lr(), out = { version: VERSION, views: {}, errors: [] };
  const screens = [...document.querySelectorAll('.l-screen')];
  const hosts = [...document.querySelectorAll('[data-l3d]')];
  for (const host of hosts) {
    const id = host.dataset.l3d, si = screens.findIndex((s) => s.contains(host));
    if (L && L.go && si >= 0) L.go(si);
    let v = null;
    for (let i = 0; i < 80 && !(v = live[id]); i++) await sleep(100);
    if (!v) { out.errors.push(`${id}: never mounted (no L3D.view("${id}") call, or its builder threw)`); continue; }
    if (v.nogl) { out.errors.push(`${id}: WebGL unavailable`); continue; }
    await sleep(250);
    const r = { screen: si + 1, kind: v.kind || '3d', style: v.style || 'studio', parts: Object.keys(v.parts).length, coverage: v.coverage(), views: {}, partsOk: 0, steps: v.steps.length, post: v.state.composer };
    if (v.kind && v.kind !== '3d' && host.querySelector('.l3d-find, .l3d-build')) out.errors.push(`${id}: .l3d-find and .l3d-build work in 3D views only; this is a ${v.kind} view`);
    if (r.coverage < 0.01) out.errors.push(`${id}: the canvas is (nearly) empty, ${r.coverage * 100}% covered`);
    if (v.releaseCamera) v.releaseCamera();   // kit 2.11.1: an active voiced piece holds the camera, so every view button measured the same frame
    for (const name of Object.keys(v.views)) {
      if (v.views[name].button === false) continue;
      v.goView(name, true); await sleep(30); r.views[name] = v.coverage();
      if (r.views[name] < 0.005) out.errors.push(`${id}: view "${name}" shows nothing`);
    }
    v.goView('reset', true);
    if (v.peopleOut) { await sleep(30); const po = v.peopleOut(); if (po.out) (out.warnings = out.warnings || []).push(`${id}: ${po.out} of ${po.total} people are outside the frame at the opening camera (kit.md#people)`); }
    for (const pid of Object.keys(v.parts)) {
      v.pick(pid, 'test');
      const name = host.querySelector('.l3d-info-name');
      if (name && name.textContent.trim()) r.partsOk++; else out.errors.push(`${id}: selecting part "${pid}" showed no info`);
      if (!v.parts[pid].info) out.errors.push(`${id}: part "${pid}" has no description (add a <dt data-part="${pid}">/<dd> to its .l3d-key)`);
    }
    v.pick(null);
    v.goView('reset', true);
    r.stepCoverage = [];
    for (let n = 1; n <= v.steps.length; n++) {
      await v.goStep(n); await sleep(30);
      const c = v.coverage(); r.stepCoverage.push(c);
      if (c < 0.005) out.errors.push(`${id}: tour step ${n} shows nothing`);
    }
    if (v.steps.length) await v.goStep(1);
    if (host.querySelector('.l3d-explode')) { v.setExplode(1); r.exploded = v.coverage(); v.setExplode(0); }
    const sl = [...host.querySelectorAll('.l3d-slider input')];
    r.sliders = sl.map((inp) => { const old = inp.value; inp.value = inp.min; inp.dispatchEvent(new Event('input')); const a = v.coverage(); inp.value = inp.max; inp.dispatchEvent(new Event('input')); const b = v.coverage(); inp.value = old; inp.dispatchEvent(new Event('input')); return [a, b]; });
    const finds = [...host.querySelectorAll('.l3d-find')];
    r.finds = finds.map((f) => { if (!v.parts[f.dataset.answer]) out.errors.push(`${id}: find "${f.dataset.id}" answers "${f.dataset.answer}", which is not a part`); if (!f.dataset.id) out.errors.push(`${id}: a .l3d-find has no data-id`); return f.dataset.answer; });
    // kit 2.11: every voiced piece on the view (replays and walkthroughs), each activated in turn
    const pcs = v.pieces || [];
    r.replays = []; r.narrates = []; r.voicedBeats = pcs.length;
    for (let pi = 0; pi < pcs.length; pi++) {
      const pc = pcs[pi], tag = pcs.length > 1 ? `${id} (${pc.label})` : id;
      if (v.activate) v.activate(pi);
      await sleep(30);
      if (pc.kind === 'replay') {
        const rp = pc.api, rr = { label: pc.label, steps: rp.steps.length, coverage: [], shots: 0 };
        for (let i = 0; i < rp.steps.length; i++) {
          const st = rp.steps[i];
          if (st.view && !v.views[st.view]) out.errors.push(`${tag}: replay step ${i + 1} goes to view "${st.view}", which is not defined`);
          [].concat(st.glow || [], st.focus ? [st.focus] : []).forEach((pid) => { if (!v.parts[pid]) out.errors.push(`${tag}: replay step ${i + 1} names part "${pid}", which is not a part`); });
          await rp.go(i, { instant: true, force: true }); await sleep(30);
          const cv = v.coverage(); rr.coverage.push(cv);
          if (cv < 0.005) out.errors.push(`${tag}: replay step ${i + 1} shows nothing`);
          const se = rp.shotEnd && rp.shotEnd(i);
          if (se) {
            rr.shots++;
            if (se.subject) { const fr = rp.framing(se.pose, se.subject); if (!fr.ok) out.errors.push(`${tag}: replay step ${i + 1}'s ${se.type} shot cuts off ${fr.out.join(' and ')} of "${se.subject}" at its end: pull the camera back or aim it (kit.md#framing)`); }
          }
        }
        await rp.go(0, { instant: true, force: true });
        rr.voiced = rp.voiced;
        r.replays.push(rr);
      } else {
        const nr = pc.api;
        for (let w = 0; w < 50 && !nr.duration; w++) await sleep(100);
        const cs = nr.cues, rn = { label: pc.label, cues: cs.length, timed: nr.timed, duration: nr.duration };
        if (!cs.length) out.errors.push(`${tag}: the walkthrough has no cue with a time (seg ids not found in the narration?)`);
        cs.forEach((q, i) => {
          if (q.view && !v.views[q.view]) out.errors.push(`${tag}: walkthrough cue ${i + 1} goes to view "${q.view}", which is not defined`);
          [].concat(q.glow || [], q.focus ? [q.focus] : []).forEach((pid) => { if (!v.parts[pid]) out.errors.push(`${tag}: walkthrough cue ${i + 1} names part "${pid}", which is not a part`); });
        });
        const shots = nr.shots || [];
        if (shots.length) {
          rn.shots = shots.length; rn.shotCoverage = [];
          for (let i = 0; i < shots.length; i++) {
            const sh = shots[i];
            for (const u of [0.5, 1]) {
              await nr.seek(sh.start + (sh.end - sh.start) * u); await sleep(30);
              const cv = v.coverage(); if (u === 1) rn.shotCoverage.push(cv);
              if (cv < 0.005) out.errors.push(`${tag}: cinematic shot ${i + 1} (${sh.s.type || 'move'}) shows nothing ${u === 1 ? 'at its end' : 'halfway'}`);
              const pid = nr.subject(sh), t = sh.start + (sh.end - sh.start) * u;
              if (pid && (u === 1 || sh.s.type === 'orbit' || sh.s.type === 'rail')) {   // a push or move lands on its frame; an orbit or rail holds it all the way
                const fr = nr.framing(t, pid);
                if (!fr.ok) out.errors.push(`${tag}: cinematic shot ${i + 1} (${sh.s.type || 'move'}) cuts off ${fr.out.join(' and ')} of "${pid}" ${u === 1 ? 'at its end' : 'halfway'}: pull the camera back or aim it (kit.md#framing)`);
                if (u === 1 && nr.titleClash(t, false) && nr.titleClash(t, true)) out.errors.push(`${tag}: cinematic shot ${i + 1}: the title card covers the label of "${pid}" on both sides (kit.md#framing)`);
              }
            }
            if (sh.end > nr.duration + 0.05) out.errors.push(`${tag}: cinematic shot ${i + 1} runs past the end of the narration`);
          }
        }
        await nr.seek(nr.duration); await sleep(30);
        if (v.coverage() < 0.005) out.errors.push(`${tag}: the walkthrough's end state shows nothing`);
        await nr.seek(0);
        r.narrates.push(rn);
      }
    }
    if (pcs.length > 1 && v.activate) v.activate(0);
    if (r.replays.length) { r.replay = r.replays[0].coverage; r.voiced = r.replays[0].voiced; }   // 2.10 report keys, kept for older tools
    if (r.narrates.length) r.narrate = r.narrates[0];
    if (v.style === 'riso' && pcs.length) out.errors.push(`${id}: a voiced walkthrough on the riso style; walkthroughs use another style (pedagogy3d.md#styles)`);
    r.people = v.people || 0;
    if (v.physics) {
      const bs = v.physics.bodies.filter((b) => b.type === 'dynamic'), before = bs.map((b) => b.mesh.position.clone());
      v.physics.step(1.5);
      const moved = bs.filter((b, i) => b.mesh.position.distanceTo(before[i]) > 0.01).length;
      r.physics = { bodies: v.physics.bodies.length, dynamic: bs.length, moved, coverage: v.coverage() };
      if (!v.physics.bodies.length) out.errors.push(`${id}: k.physics() has no bodies`);
      v.physics.reset(); v.physics.step(0.05);
    }
    if (v.fields && v.fields.length) {
      r.fields = v.fields.map((f) => ({ ok: f.ok, count: f.count }));
      v.fields.forEach((f, i) => { if (!f.ok) out.errors.push(`${id}: particle field ${i + 1} could not start on this GPU`); });
    }
    if (host.querySelector('.l3d-build')) { const st = v.solveBuild(); r.build = st && { placed: st.placed, total: st.total, done: st.done }; if (!st || !st.done) out.errors.push(`${id}: the build challenge could not be completed`); }
    r.frames = v.state.frames;
    out.views[id] = r;
  }
  const figs = [...document.querySelectorAll('[data-chart]')];
  if (figs.length) out.charts = {};
  for (const fig of figs) {
    const id = fig.dataset.chart, si = screens.findIndex((s) => s.contains(fig));
    if (L && L.go && si >= 0) L.go(si);
    await sleep(150);
    const c = charts[id];
    if (!c) { out.errors.push(`chart ${id}: never drawn (no L3D.chart("${id}") call, or it threw)`); continue; }
    const s = c.state, want = c.type === 'donut' ? c.series[0].values.length : c.x.length;
    out.charts[id] = { screen: si + 1, type: c.type, series: c.series.length, points: c.x.length, marks: s.marks, rows: s.rows };
    if (!s.marks) out.errors.push(`chart ${id}: draws no marks`);
    if (s.rows !== want) out.errors.push(`chart ${id}: its table has ${s.rows} rows for ${want} data points`);
    if (c.series.some((q) => q.values.length !== c.x.length && c.type !== 'donut')) out.errors.push(`chart ${id}: a series has a different length from x`);
  }
  if (!hosts.length && !figs.length) out.errors.push('no [data-l3d] views or [data-chart] charts on this page');
  if (L && L.go) L.go(0);
  out.ok = !out.errors.length;
  return out;
}


/* ---------------------------------------------------------------------------------------------
   Page layer v2.3 (wide screens, html.l3d-page only): a lesson map rail on the left and a quiet,
   topic-drawn backdrop in the side margins. Both are decoration for the empty gutters: they never
   cover the reading column, are hidden under 1280px, and the backdrop stands still for reduced
   motion. <meta name="learn3d-backdrop" content="rings|track|lattice|waves|none"> picks the motif
   (default rings). The 3D stages widen in CSS (learn3d.css "wide screens").
   --------------------------------------------------------------------------------------------- */
function pageLayer() {
  const html = document.documentElement, main = document.querySelector('main.l-lesson');
  if (!html.classList.contains('l3d-page') || !main || pageLayer.done) return;
  pageLayer.done = true;
  const screens = [...main.querySelectorAll(':scope > .l-screen')];
  const segs = [...document.querySelectorAll('.l-progress .l-seg')];
  const reducedM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const QS = '.l-mcq, .l-recall, .l-explain, .l-match, .l-order, .l3d-find, .l3d-build';

  // ---- the lesson map
  if (screens.length > 2) {
    const rail = document.createElement('nav');
    rail.className = 'l3d-rail'; rail.setAttribute('aria-label', 'Lesson map');
    const eyebrow = document.querySelector('.l-hero .l-eyebrow'), h1 = document.querySelector('.l-hero h1');
    rail.innerHTML = `<p class="l3d-rail-eyebrow"></p><p class="l3d-rail-title"></p><ol></ol><p class="l3d-rail-foot"></p>`;
    rail.querySelector('.l3d-rail-eyebrow').textContent = eyebrow ? eyebrow.textContent : 'Lesson';
    rail.querySelector('.l3d-rail-title').textContent = h1 ? h1.textContent : document.title;
    const ol = rail.querySelector('ol'), items = [];
    screens.forEach((s, i) => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.type = 'button';
      const has3d = !!s.querySelector('.l-3d'), qs = s.querySelectorAll(QS).length;
      b.innerHTML = `<span class="l3d-rail-n">${String(i + 1).padStart(2, '0')}</span><span class="l3d-rail-t"></span>`
        + (has3d ? '<span class="l3d-rail-tag" title="3D model">3D</span>' : '')
        + (qs ? `<span class="l3d-rail-q" title="${qs} question${qs > 1 ? 's' : ''}">${qs}</span>` : '');
      b.querySelector('.l3d-rail-t').textContent = s.getAttribute('data-title') || `Screen ${i + 1}`;
      b.addEventListener('click', () => { const L = Lr(); if (L && L.go) L.go(i); });
      li.appendChild(b); ol.appendChild(li); items.push(b);
    });
    const foot = rail.querySelector('.l3d-rail-foot');
    const n3d = screens.filter((s) => s.querySelector('.l-3d')).length;
    foot.textContent = `${screens.length} screens · ${n3d} with 3D`;
    document.body.appendChild(rail);
    const paint = () => {
      screens.forEach((s, i) => {
        const b = items[i], seg = segs[i], here = s.classList.contains('is-current');
        b.classList.toggle('is-current', here);
        b.setAttribute('aria-current', here ? 'step' : 'false');
        b.classList.toggle('is-done', !!seg && seg.classList.contains('is-done'));
        b.classList.toggle('has-open', !!seg && seg.classList.contains('has-open'));
      });
    };
    const mo = new MutationObserver(paint);
    screens.concat(segs).forEach((el) => mo.observe(el, { attributes: true, attributeFilter: ['class'] }));
    paint();
  }

  // ---- credits (kit 2.11): every lesson says what it is built with, and where its content comes from
  if (!document.querySelector('.l3d-credits')) {
    const fin = main.querySelector('.l-finish'), host = fin ? fin.closest('.l-screen') : screens[screens.length - 1];
    const prov = (document.querySelector('meta[name="learn3d-provenance"]') || {}).content;
    if (host) {
      const c = document.createElement('p'); c.className = 'l3d-credits';
      c.innerHTML = (prov ? '<span class="l3d-prov"></span> ' : '') + 'Built with open-source software: three.js, Rapier and matter-js (MIT, Apache-2.0); fonts under the SIL Open Font License; AI narration by Kokoro-82M (Apache-2.0). <a href="assets/vendor/THIRD-PARTY-NOTICES.md">Credits and licences</a>';
      if (prov) c.querySelector('.l3d-prov').textContent = prov;
      host.append(c);
    }
  }

  // ---- motion (kit 2.5; Web Animations API since 2.11, no library): screens slide in from the side you're going, titles
  // reveal through a mask word by word (the hero letter by letter), the hero logo draws itself, the big idea's <em> gets its
  // underline, buttons lean toward the pointer, cards tilt. Reduced motion (system or learned.js) turns all of it off.
  const automatedPage = navigator.webdriver || /HeadlessChrome/.test(navigator.userAgent);   // verify screenshots show the settled page, like the 3D intro
  if (automatedPage) html.classList.add('l3d-still');
  const calm = () => automatedPage || reducedM() || !!(Lr() && Lr().reducedMotion);
  try { CSS.registerProperty({ name: '--l3d-u', syntax: '<number>', inherits: true, initialValue: '1' }); } catch (e) { /* already registered, or unsupported: the underline simply shows */ }
  const EZ = { out: 'cubic-bezier(.16,1,.3,1)', inOut2: 'cubic-bezier(.45,0,.55,1)', inOut3: 'cubic-bezier(.65,0,.35,1)', out2: 'cubic-bezier(.33,1,.68,1)', back: 'cubic-bezier(.34,1.56,.64,1)' };
  // split an element's words (and letters) into masks, keeping inline elements such as <em> and <dfn>; unwrapped after the reveal
  function splitMask(el, chars) {
    const out = [];
    const walk = (node) => [...node.childNodes].forEach((c) => {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach((w) => {
          if (!w) return;
          if (/^\s+$/.test(w)) { frag.append(w); return; }
          const m = document.createElement('span'); m.className = 'l3d-mask';
          const inner = document.createElement('span'); inner.className = 'l3d-word';
          if (chars) [...w].forEach((ch) => { const sp = document.createElement('span'); sp.className = 'l3d-char'; sp.textContent = ch; inner.append(sp); out.push(sp); });
          else { inner.textContent = w; out.push(inner); }
          m.append(inner); frag.append(m);
        });
        c.replaceWith(frag);
      } else if (c.nodeType === 1 && !c.matches('svg, img, br, button')) walk(c);
    });
    walk(el);
    return { els: out, revert() { el.querySelectorAll('.l3d-mask').forEach((m) => m.replaceWith(document.createTextNode(m.textContent))); el.normalize(); } };
  }
  let running = [], splits = [];
  const settle = () => { running.splice(0).forEach((a) => { try { a.finish(); } catch (e) { /* gone */ } }); splits.splice(0).forEach((x) => x.revert()); };
  async function reveal(scr) {
    await document.fonts.ready;   // split only once the real fonts are in, or lines break at the wrong width
    settle();
    if (calm() || !Element.prototype.animate) return;
    const anim = (el, kf, o) => { const a = el.animate(kf, Object.assign({ fill: 'backwards' }, o)); running.push(a); return a; };
    const S = (x) => Math.round(x * 1000);
    let bigEnd = 0;
    const hero = scr.querySelector('.l-hero h1');
    if (hero) { const sp = splitMask(hero, true); splits.push(sp); sp.els.forEach((c, i) => anim(c, [{ transform: 'translateY(115%) rotate(5deg)' }, { transform: 'none' }], { duration: 1050, delay: S(0.15 + i * 0.026), easing: EZ.out })); }
    const big = scr.querySelector('.l-big-idea');
    if (big) {
      const sp = splitMask(big, false); splits.push(sp);
      sp.els.forEach((w, i) => anim(w, [{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: 1000, delay: S(0.08 + i * 0.018), easing: EZ.out }));
      bigEnd = 0.08 + sp.els.length * 0.018 + 1.0;
    }
    const head = !hero && scr.querySelector(':scope > h2, :scope > .l-pretest > h2, :scope > header h2');
    if (head && !head.closest('.l-big-idea')) { const sp = splitMask(head, false); splits.push(sp); sp.els.forEach((w, i) => anim(w, [{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 850, delay: S(0.05 + i * 0.035), easing: EZ.out })); }
    scr.querySelectorAll('.l-big-idea em').forEach((em) => anim(em, [{ '--l3d-u': 0 }, { '--l3d-u': 1 }], { duration: 900, delay: S(Math.max(0, bigEnd - 0.35)), easing: EZ.inOut2 }));
    const logo = scr.querySelector('.l-hero-logo');
    if (logo) {
      const draws = logo.querySelectorAll('[data-draw]');
      const grow = (c, at, d, ez) => { c.style.transformBox = 'fill-box'; c.style.transformOrigin = '50% 50%'; anim(c, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: S(d), delay: S(at), easing: ez }); };
      if (draws.length) {
        // kit 2.5.1: a filled mark reveals through <mask> paths marked data-draw, drawn one after another along their
        // centrelines. Real lengths, because Chrome ignores pathLength inside <mask>.
        const lens = [...draws].map((pth) => pth.getTotalLength() + 1), all = lens.reduce((x, y) => x + y, 0);
        let at = 0;
        draws.forEach((pth, i) => {
          const d = Math.max(0.4, 1.5 * lens[i] / all);
          pth.style.strokeDasharray = lens[i];
          anim(pth, [{ strokeDashoffset: lens[i] }, { strokeDashoffset: 0 }], { duration: S(d), delay: S(at), easing: i ? EZ.out2 : EZ.inOut3 }).finished.then(() => { pth.style.strokeDasharray = ''; }).catch(() => {});
          at += d * 0.88;
        });
        logo.querySelectorAll('circle').forEach((c) => grow(c, at * 0.95, 0.8, EZ.back));
      } else {
        logo.querySelectorAll('path').forEach((pth, i) => { pth.setAttribute('pathLength', '1'); pth.style.strokeDasharray = 1; anim(pth, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: S(i ? 0.35 : 1.05), delay: S(i ? 0.85 : 0), easing: i ? EZ.out2 : EZ.inOut3 }); });
        logo.querySelectorAll('circle').forEach((c) => grow(c, 0.5, 0.75, EZ.back));
      }
    }
    const rest = [...scr.querySelectorAll(':scope > .l-hero > .l-subtitle, :scope > .l-hero > .l-meta-row, :scope > p:not(.l-big-idea):not(.l-eyebrow)')].slice(0, 4);
    rest.forEach((el, i) => anim(el, [{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 800, delay: S(0.45 + i * 0.07), easing: EZ.out }));
    const mine = running.slice();
    Promise.all(mine.map((a) => a.finished)).then(() => { if (mine.every((a) => running.includes(a))) settle(); }).catch(() => {});
  }
  let lastIdx = screens.findIndex((x) => x.classList.contains('is-current'));
  new MutationObserver(() => {
    const idx = screens.findIndex((x) => x.classList.contains('is-current'));
    if (idx < 0 || idx === lastIdx) return;
    html.dataset.l3dDir = idx < lastIdx ? 'back' : 'fwd';
    lastIdx = idx; reveal(screens[idx]);
  }).observe(main, { subtree: true, attributes: true, attributeFilter: ['class'] });
  if (lastIdx >= 0) reveal(screens[lastIdx]);
  // pointer: magnetic nav buttons and tilting cards (mouse only)
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || calm()) return;
    const m = e.target.closest('.l-nav .l-btn, .l-hero .l-btn');
    document.querySelectorAll('.l3d-magnet').forEach((b) => { if (b !== m) { b.classList.remove('l3d-magnet'); b.style.removeProperty('--l3d-mx'); b.style.removeProperty('--l3d-my'); } });
    if (m && !m.disabled) { const r = m.getBoundingClientRect(); m.classList.add('l3d-magnet'); m.style.setProperty('--l3d-mx', ((e.clientX - r.left - r.width / 2) * .16).toFixed(1) + 'px'); m.style.setProperty('--l3d-my', ((e.clientY - r.top - r.height / 2) * .26).toFixed(1) + 'px'); }
    const c = e.target.closest('.l-hero, .l-link, .l-source');
    document.querySelectorAll('.l3d-tilting').forEach((x) => { if (x !== c) { x.classList.remove('l3d-tilting'); ['--l3d-rx', '--l3d-ry'].forEach((v) => x.style.removeProperty(v)); } });
    if (c) {
      const r = c.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height, k = c.classList.contains('l-hero') ? 2 : 5;
      c.classList.add('l3d-tilting');
      c.style.setProperty('--l3d-rx', ((.5 - py) * k).toFixed(2) + 'deg'); c.style.setProperty('--l3d-ry', ((px - .5) * k).toFixed(2) + 'deg');
      c.style.setProperty('--l3d-px', (px * 100).toFixed(1) + '%'); c.style.setProperty('--l3d-py', (py * 100).toFixed(1) + '%');
    }
  });

  // ---- the backdrop: drawn in 2D canvas, side gutters only (a CSS mask keeps the column clear)
  const motif = (document.querySelector('meta[name="learn3d-backdrop"]') || {}).content || 'rings';
  if (motif === 'none') return;
  const cv = document.createElement('canvas');
  cv.className = 'l3d-backdrop'; cv.setAttribute('aria-hidden', 'true'); cv.dataset.motif = motif;
  document.body.prepend(cv);
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, col = {}, raf = 0, last = 0, t0 = performance.now();
  const srgb = (tok) => cssColor(tok).getRGB({}, THREE.SRGBColorSpace);   // THREE.Color is linear inside
  const readCols = () => { col = { a: srgb('--accent'), b: srgb('--brand-2'), c: srgb('--accent-3'), ink: srgb('--ink') }; };
  const rgba = (c, a) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  // the two gutters: left of the column and right of it (the column is ~40rem; the rail sits far left)
  const gutters = () => { const colW = Math.min(W, 680), g = (W - colW) / 2, rail = document.querySelector('.l3d-rail'), rx = rail && rail.offsetWidth ? rail.getBoundingClientRect().right + 16 : 0; return [{ x0: rx, x1: g }, { x0: W - g, x1: W }]; };   // the left one starts right of the rail
  function dots(g, step, a) {
    ctx.fillStyle = rgba(col.ink, a);
    for (let x = g.x0 + step / 2; x < g.x1; x += step) for (let y = step / 2; y < H; y += step) { ctx.beginPath(); ctx.arc(x, y, 1, 0, 6.283); ctx.fill(); }
  }
  function ellipse(cx, cy, rx, ry, rot, stroke, w, dash) {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 6.283);
    ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.stroke(); ctx.restore();
  }
  function onEllipse(cx, cy, rx, ry, rot, u) { const x = Math.cos(u) * rx, y = Math.sin(u) * ry; return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]; }
  function blob(x, y, r, c, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4); g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, 6.283); ctx.fill(); ctx.fillStyle = rgba(c, Math.min(1, a * 2.2)); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); }
  const MOTIF = {
    rings(g, side, t) {   // nested orbits with packets riding them: a harness of loops
      const w = g.x1 - g.x0, cx = g.x0 + w * (side ? 0.62 : 0.42), cy = H * (side ? 0.68 : 0.36), R = Math.min(w * 0.62, H * 0.42);
      [1, 0.74, 0.5].forEach((k, i) => {
        const rot = (side ? -0.5 : 0.42) + i * 0.08;
        ellipse(cx, cy, R * k, R * k * 0.42, rot, rgba(i === 1 ? col.b : col.a, 0.16 + i * 0.03), 1.2, i === 2 ? [3, 7] : []);
        const [px, py] = onEllipse(cx, cy, R * k, R * k * 0.42, rot, t * (0.18 + i * 0.07) * (side ? -1 : 1) + i * 2);
        blob(px, py, 2.4, i === 1 ? col.b : col.a, 0.35);
      });
    },
    track(g, side, t) {   // a loop track with five stations and one packet going round; the other side a growing pile
      const w = g.x1 - g.x0;
      if (!side) {
        const cx = g.x0 + w * 0.48, cy = H * 0.42, rx = Math.min(w * 0.36, 240), ry = rx * 0.5, rot = -0.18;
        ellipse(cx, cy, rx, ry, rot, rgba(col.b, 0.22), 1.6);
        ellipse(cx, cy, rx + 10, ry + 10, rot, rgba(col.b, 0.08), 1, [2, 6]);
        [0.0, 1.26, 2.51, 3.77, 5.03].forEach((u, i) => { const [x, y] = onEllipse(cx, cy, rx, ry, rot, u); ctx.fillStyle = rgba(i === 0 ? col.a : col.ink, i === 0 ? 0.3 : 0.14); ctx.beginPath(); ctx.roundRect(x - 6, y - 6, 12, 12, 3); ctx.fill(); });
        const [px, py] = onEllipse(cx, cy, rx, ry, rot, t * 0.5); blob(px, py, 3, col.a, 0.45);
      } else {
        const x = g.x0 + w * 0.5 - 60, base = H * 0.86, n = 6 + Math.floor((t * 0.6) % 14);
        for (let i = 0; i < n; i++) { ctx.fillStyle = rgba(i === 0 ? col.a : i % 2 ? col.b : col.c, 0.12 + (i === n - 1 ? 0.12 : 0)); ctx.beginPath(); ctx.roundRect(x, base - i * 16, 120, 11, 4); ctx.fill(); }
      }
    },
    lattice(g, side, t) {   // nodes and links: a network
      const w = g.x1 - g.x0, n = 9;
      const pts = [...Array(n)].map((_, i) => [g.x0 + w * (0.15 + 0.7 * ((i * 0.618 + side * 0.3) % 1)), H * (0.12 + 0.76 * ((i * 0.382 + 0.1) % 1))]);
      ctx.strokeStyle = rgba(col.b, 0.14); ctx.lineWidth = 1;
      pts.forEach((p, i) => pts.slice(i + 1).forEach((q) => { if (Math.hypot(p[0] - q[0], p[1] - q[1]) < w * 0.45) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); } }));
      pts.forEach((p, i) => blob(p[0], p[1], 2.2, i % 3 ? col.a : col.b, 0.22 + 0.12 * Math.sin(t + i)));
    },
    waves(g, side, t) {   // layered waves: signals, flows
      for (let k = 0; k < 4; k++) {
        ctx.beginPath(); ctx.strokeStyle = rgba(k % 2 ? col.b : col.a, 0.15); ctx.lineWidth = 1.2;
        for (let x = g.x0; x <= g.x1; x += 6) { const y = H * (0.3 + k * 0.14 + side * 0.08) + Math.sin(x * 0.012 + t * 0.6 + k) * 18; x === g.x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.stroke();
      }
    },
  };
  const drawFn = MOTIF[motif] || MOTIF.rings;
  function draw(now) {
    raf = 0;
    if (W < 1100) { ctx.clearRect(0, 0, W, H); return; }
    const t = reducedM() ? 0 : (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);
    gutters().forEach((g, side) => { if (g.x1 - g.x0 < 120) return; ctx.save(); ctx.beginPath(); ctx.rect(g.x0, 0, g.x1 - g.x0, H); ctx.clip(); dots(g, 28, 0.06); drawFn(g, side, t); ctx.restore(); });   // each motif stays in its own margin
    if (!reducedM() && !document.hidden) loop();
  }
  function loop() { if (raf) return; raf = requestAnimationFrame((now) => { if (now - last < 1000 / 30) { raf = 0; return loop(); } last = now; draw(now); }); }
  readCols(); size(); draw(performance.now());
  addEventListener('resize', () => { size(); draw(performance.now()); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loop(); });
  new MutationObserver(() => { readCols(); draw(performance.now()); }).observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { readCols(); draw(performance.now()); });
}
if (document.documentElement.hasAttribute('data-learned-ready')) pageLayer();
else document.addEventListener('learned:ready', pageLayer, { once: true });

const L3D = { version: VERSION, THREE, view, flow, physics, chart, patterns: chartPatterns, get charts() { return charts; }, styles: Object.keys(STYLE), tone: toneColor, selfTest, color: cssColor, get views() { return live; } };
window.L3D = L3D;
export { L3D, THREE };
