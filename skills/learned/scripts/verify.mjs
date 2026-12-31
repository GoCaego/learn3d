#!/usr/bin/env node
/* verify.mjs — open a /learned page in real headless Chrome and check it.
   ------------------------------------------------------------------
   Driven by `learned.py verify` (which serves the course and isolates the
   events), but usable alone:

     node verify.mjs --url http://127.0.0.1:8731/Lessons/attachments/0001-x.html \
                     --out /tmp/shots [--play] [--reloads 4] [--timeout 120]
                     [--probe '<js>' [--probe-only]] [--quick]

   What it does, in Chrome itself (not by reading source):
     - loads the page at desktop size, waits for learned.js to boot and fonts
     - records console errors, uncaught exceptions, failed requests, HTTP >= 400
     - reloads N times and checks the MCQ answer shuffle is balanced each load
       and that the correct option really sits where learned.js says it does
     - --play: walks every screen like a learner, answers every widget
       (right and wrong), steps every scene, presses Finish, and screenshots
       each screen after interacting
     - phone (390x844 @2x): screenshots each screen, flags horizontal overflow
       and Mermaid text shrunk below 11px
     - dark mode (every screen, full-page) and reduced motion checks
     --probe-only: one desktop load, the probe, one screenshot; nothing else.
     --quick: the lesson was built in quick mode, so an .l-audio card is an error.
   Full-page shots (desktop, dark) un-fix the top bar and bottom nav while
   capturing, so they sit at the page's top and bottom instead of over the content.
   Writes PNGs + report.json to --out and prints the report as JSON. With --play,
   the full Copy-results text after Finish goes to <out>/copy-results.txt
   (report.play.copyResults).
   Exit code: 0 clean, 1 problems found, 2 could not run.
   Node >= 22 (global WebSocket). No npm packages.
   ------------------------------------------------------------------ */

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : dflt; };
const URL_ = opt('url');
const OUT = path.resolve(opt('out', path.join(tmpdir(), 'learned-verify')));
const PLAY = !!opt('play', false);
const RELOADS = parseInt(opt('reloads', '4'), 10);
const TIMEOUT = parseInt(opt('timeout', '150'), 10);
const PROBE = opt('probe', null);
const PROFILE = opt('profile', null);  // reuse a Chrome profile (keeps localStorage, e.g. the offline queue) across runs  // JS (async function body) run after the walk; its return lands in report.probe
const PROBE_ONLY = !!opt('probe-only', false);  // skip reloads, walk, dark, phone and reduced motion
const QUICK = !!opt('quick', false);
const LITE = !!opt('lite', false);  // drafts: desktop walk + probe only (no dark, phone, reduced motion); the full run is still required to ship  // quick-mode lesson: no audio card allowed
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';  // learned.py sets CHROME to the browser it found
if (!URL_) { console.error('usage: node verify.mjs --url <url> [--out dir] [--play] [--reloads N] [--probe js [--probe-only]] [--quick]'); process.exit(2); }
if (PROBE_ONLY && typeof PROBE !== 'string') { console.error('verify.mjs: --probe-only needs --probe "<js>"'); process.exit(2); }
if (typeof WebSocket === 'undefined') { console.error('verify.mjs needs Node >= 22 (global WebSocket)'); process.exit(2); }
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { url: URL_, ok: false, ready: null, errors: [], warnings: [], network: [], screens: 0,
  shuffle: { loads: [], histogram: {}, balanced: true, positionsMatch: true }, play: null,
  overflow: [], scrollers: [], reduced: null, probe: null, shots: [] };

let chrome = null, profile = null;
function cleanup() {
  try { chrome && chrome.kill('SIGKILL'); } catch { /* gone */ }
  try { if (profile && !PROFILE) rmSync(profile, { recursive: true, force: true }); } catch { /* fine */ }
}
const killer = setTimeout(() => { report.errors.push('verify timed out after ' + TIMEOUT + 's'); finish(2); }, TIMEOUT * 1000);
function finish(code) {
  clearTimeout(killer);
  writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  cleanup();
  process.exit(code);
}

async function launch() {
  if (PROFILE) mkdirSync(path.resolve(PROFILE), { recursive: true });
  profile = PROFILE ? path.resolve(PROFILE) : mkdtempSync(path.join(tmpdir(), 'learned-chrome-'));
  // No --disable-gpu: software WebGL (SwiftShader) keeps Three.js testable headless.
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--use-angle=swiftshader',   // mock keychain: never wait on a macOS keychain prompt '--enable-unsafe-swiftshader',
    '--hide-scrollbars', '--mute-audio',
    '--disable-extensions', '--autoplay-policy=no-user-gesture-required', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] });
  return await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('Chrome did not start in 20s')), 20000);
    chrome.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(t); resolve(m[1]); }
    });
    chrome.on('exit', (c) => { clearTimeout(t); reject(new Error('Chrome exited early with ' + c)); });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.n = 0; this.pending = new Map(); this.handlers = [];
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        msg.error ? p.rej(new Error(msg.error.message)) : p.res(msg.result);
      } else if (msg.method) this.handlers.forEach((h) => h(msg));
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.n; const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  on(fn) { this.handlers.push(fn); }
}

/* ---------------- in-page helpers (installed on every load) ---------------- */
const PAGE_HELPERS = String.raw`
window.__lv = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  shuffle() {
    const out = [];
    document.querySelectorAll('.l-mcq').forEach((q) => {
      if (q.classList.contains('is-broken')) return;  // learned.js skips these too (reported on their own)
      const opts = [...q.querySelectorAll('.l-opt')];
      out.push({ id: q.dataset.id, k: opts.length, pos: opts.findIndex((o) => o.hasAttribute('data-correct')),
        noShuffle: q.hasAttribute('data-no-shuffle') });
    });
    const dbg = window.Learned ? Learned.debug().shuffle : [];
    return { dom: out, claimed: dbg };
  },
  overflow() {
    const w = document.documentElement.clientWidth, bad = [];
    if (document.documentElement.scrollWidth <= w + 1) return bad;
    const over = (el) => { const r = el.getBoundingClientRect(); return r.width && r.right > w + 1; };
    document.querySelectorAll('body *').forEach((el) => {
      if (!over(el) || getComputedStyle(el).position === 'fixed') return;
      // Inside a box that scrolls or clips sideways (pre, table, KaTeX), or inside fixed chrome: it cannot widen the page.
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.position === 'fixed' || /(auto|scroll|hidden|clip)/.test(cs.overflowX)) return;
      }
      // Name only the outermost culprit, not every descendant that sticks out with it.
      const p = el.parentElement;
      if (p && p !== document.body && over(p)) return;
      const cls = (el.className && el.className.baseVal === undefined ? el.className : '') || '';
      bad.push(el.tagName.toLowerCase() + (cls ? '.' + String(cls).trim().split(/\s+/).join('.') : '') + ' right=' + Math.round(el.getBoundingClientRect().right));
    });
    return bad.slice(0, 8);
  },
  scrollers() {
    // Elements that hide content behind their own horizontal scroll (KaTeX, code, tables).
    // Page-level overflow cannot see these, and Mac/phone browsers hide the scrollbar.
    const out = [];
    document.querySelectorAll('.l-lesson *').forEach((el) => {
      const cs = getComputedStyle(el);
      if (!/(auto|scroll)/.test(cs.overflowX) || !el.clientWidth) return;
      const over = el.scrollWidth - el.clientWidth;
      if (over <= 2) return;
      const scr = el.closest('.l-screen');
      const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).join('.');
      out.push({ el: el.tagName.toLowerCase() + (cls ? '.' + cls : ''), screen: scr ? scr.dataset.title : '', over,
        client: el.clientWidth, scroll: el.scrollWidth, cue: !!el.closest('.l-math-wrap.is-scroll'),
        math: el.classList.contains('katex-display') });
    });
    return out;
  },
  async mermaidText(i) {
    // Mermaid scales the whole SVG down to the card, text included: report the smallest label size as drawn.
    const s = document.querySelectorAll('.l-screen')[i], out = [];
    const ds = s ? [...s.querySelectorAll('.mermaid')] : [];
    for (let k = 0; k < 40 && ds.some((d) => !d.querySelector('svg')); k++) await this.sleep(100);  // renders when first shown
    ds.forEach((d, n) => {
      const svg = d.querySelector('svg'), vb = svg && svg.viewBox && svg.viewBox.baseVal;
      const w = svg ? svg.getBoundingClientRect().width : 0;
      if (!vb || !vb.width || !w) return;
      const scale = w / vb.width;
      let min = Infinity;
      svg.querySelectorAll('text, foreignObject span, foreignObject div').forEach((t) => {
        if (!t.textContent.trim()) return;
        const px = parseFloat(getComputedStyle(t).fontSize) * scale;
        if (px < min) min = px;
      });
      if (min < Infinity) out.push({ n: n + 1, px: +min.toFixed(1), scale: +scale.toFixed(2) });
    });
    return out;
  },
  revealAll() {
    Learned.viewAll(true);
    document.querySelectorAll('.l-worked').forEach((w) => w._showAll && w._showAll());
    document.querySelectorAll('.l-answer,.l-model,.l-why').forEach((e) => { e.hidden = false; });
    return true;
  },
  async play(i) {
    const s = document.querySelectorAll('.l-screen')[i];
    if (!s) return { screen: i, missing: true };
    const log = [];
    const btnText = (root, re) => [...root.querySelectorAll('button')].find((b) => re.test(b.textContent.trim()));
    const sleep = this.sleep;
    let n = 0;
    for (const q of s.querySelectorAll('.l-mcq')) {
      const opts = [...q.querySelectorAll('.l-opt')];
      const right = opts.find((o) => o.hasAttribute('data-correct'));
      // No single data-correct: learned.js marks it .is-broken and verify reports it from the load check.
      if (!right || q.classList.contains('is-broken')) { log.push({ w: 'mcq', id: q.dataset.id, broken: true }); continue; }
      const wrong = opts.find((o) => !o.hasAttribute('data-correct')) || right;
      const pick = (n++ % 3 === 1) ? wrong : right;
      pick.click(); await sleep(30);
      log.push({ w: 'mcq', id: q.dataset.id, wanted: pick === right, got: q.classList.contains('is-right'), why: !q.querySelector('.l-why') || !!q.querySelector('.l-why:not([hidden])') });
    }
    for (const r of s.querySelectorAll('.l-recall')) {
      const ta = r.querySelector('textarea'); if (ta) ta.value = 'my answer from memory';
      const show = btnText(r, /^Show answer/); if (show) show.click(); await sleep(30);
      const got = btnText(r, /^Got it/); if (got) got.click();
      log.push({ w: 'recall', id: r.dataset.id, revealed: !!r.querySelector('.l-answer:not([hidden])'), rated: !!got });
    }
    for (const x of s.querySelectorAll('.l-explain')) {
      const ta = x.querySelector('textarea'); if (ta) ta.value = 'The gas is pushed backwards, so it pushes the rocket forwards; total momentum stays the same.';
      const go = btnText(x, /^Compare/); if (go) go.click(); await sleep(30);
      const boxes = [...x.querySelectorAll('.l-keypoints input')]; boxes.slice(0, Math.ceil(boxes.length / 2)).forEach((c) => c.click());
      const done = btnText(x, /^Done/) || btnText(x, /^Partly/); if (done) done.click();
      log.push({ w: 'explain', id: x.dataset.id, model: !!x.querySelector('.l-model:not([hidden])'), done: !!done });
    }
    for (const m of s.querySelectorAll('.l-match')) {
      const L = [...m.querySelectorAll('.l-chip[data-side="l"]')], R = [...m.querySelectorAll('.l-chip[data-side="r"]')];
      if (L.length > 1) { L[0].click(); R.find((r) => r.dataset.pair !== L[0].dataset.pair).click(); await sleep(30); }
      for (const l of L) { l.click(); R.find((r) => r.dataset.pair === l.dataset.pair).click(); await sleep(30); }
      log.push({ w: 'match', id: m.dataset.id, matched: m.querySelectorAll('.l-chip.is-matched').length, of: L.length + R.length, status: (m.querySelector('.l-match-status') || {}).textContent });
    }
    for (const o of s.querySelectorAll('.l-order')) {
      const list = () => [...o.querySelectorAll('.l-order-list li')];
      const start = list().map((li) => li.dataset.i).join(',');
      for (let k = 0; k < list().length; k++) {
        let j = list().findIndex((li) => +li.dataset.i === k);
        while (j > k) { list()[j].querySelector('[aria-label="Move up"]').click(); j--; }
      }
      const check = btnText(o, /^Check order/); if (check) check.click(); await sleep(30);
      log.push({ w: 'order', id: o.dataset.id, start, allCorrect: list().every((li) => li.classList.contains('is-correct')) });
    }
    for (const w of s.querySelectorAll('.l-worked')) {
      let guard = 0, turns = 0;
      while (guard++ < 30) {
        for (const li of w.querySelectorAll('li.is-turn:not([data-rated])')) {
          const ta = li.querySelector('textarea'); if (ta) ta.value = 'my working';
          const sh = btnText(li, /^Show this step/); if (sh) sh.click(); await sleep(20);
          const got = btnText(li, /^Got it/); if (got) { got.click(); turns++; }
        }
        const next = btnText(w, /^Next step/);
        if (!next || next.disabled || next.closest('[hidden]')) break;
        next.click(); await sleep(30);
      }
      // Steps are the li children of the first ol directly inside .l-worked, as learned.js counts them:
      // a list inside a step's answer is content, not more steps.
      const ol = [...w.children].find((c) => c.tagName === 'OL');
      const steps = ol ? [...ol.children].filter((c) => c.tagName === 'LI') : [];
      log.push({ w: 'worked', steps: steps.length, visible: steps.filter((li) => !li.hidden).length, turns });
    }
    for (const sc of s.querySelectorAll('.l-scene')) {
      const next = sc.querySelector('[aria-label="Next step"]'), play = sc.querySelector('.l-playbtn');
      if (!next) { log.push({ w: 'scene', id: sc.dataset.id, built: false }); continue; }
      const counts = [sc.querySelector('.l-scene-count').textContent];
      let g = 0; while (!next.disabled && g++ < 20) { next.click(); await sleep(450); counts.push(sc.querySelector('.l-scene-count').textContent); }
      const tl = sc._timeline;
      sc.querySelector('[aria-label="Previous step"]').click(); await sleep(50);
      const t0 = tl ? tl.time() : 0;
      play.click(); await sleep(150);
      const playing = tl ? tl.time() > t0 : play.getAttribute('aria-label') === 'Pause';
      play.click(); await sleep(50);
      const scrub = sc.querySelector('input[type="range"]'); scrub.value = '500'; scrub.dispatchEvent(new Event('input'));
      const scrubbedTo = tl ? +tl.progress().toFixed(2) : scrub.value;
      // Leave the scene on its last step, a real state, for the screenshot: stop any step tween still running first.
      if (tl && window.gsap) gsap.killTweensOf(tl);
      if (sc._go) { sc._go(Math.max(sc.querySelectorAll('.l-steps li').length, 1) - 1); await sleep(50); }
      log.push({ w: 'scene', id: sc.dataset.id, built: true, gsap: !!tl, counts, playedWhenPressed: playing, scrubbedTo, shownAt: sc.querySelector('.l-scene-count').textContent });
    }
    for (const a of s.querySelectorAll('.l-audio')) {
      log.push({ w: 'audio', state: (a.querySelector('.l-audio-meta') || {}).textContent, player: !!a.querySelector('audio'), chapters: a.querySelectorAll('.l-chapters li').length });
    }
    for (const box of s.querySelectorAll('.l-links')) {
      const links = [...box.querySelectorAll('.l-link')];
      log.push({ w: 'links', videos: links.filter((l) => (l.dataset.kind || 'video') === 'video').length, tools: links.filter((l) => l.dataset.kind === 'tool').length, picks: links.filter((l) => l.hasAttribute('data-pick')).length });
    }
    for (const f of s.querySelectorAll('.l-finish')) {
      const fin = btnText(f, /^Finish lesson/); if (fin) fin.click(); await sleep(600);
      log.push({ w: 'finish', stats: [...f.querySelectorAll('.l-stat b')].map((b) => b.textContent), banner: !!f.querySelector('.l-done-banner'), copyText: (f.querySelector('textarea') || {}).value ? f.querySelector('textarea').value.split('\n').slice(0, 3) : null });
    }
    return { screen: i, title: s.dataset.title, log };
  }
};
true;`;

async function main() {
  let wsUrl;
  try { wsUrl = await launch(); } catch (e) { report.errors.push(String(e.message || e)); return finish(2); }
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  const cdp = new CDP(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);

  const reqUrls = new Map();
  let loadResolve = null;
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    const p = msg.params || {};
    switch (msg.method) {
      case 'Runtime.consoleAPICalled': {
        const t = (p.args || []).map((a) => a.value !== undefined ? (typeof a.value === 'string' ? a.value : JSON.stringify(a.value)) : (a.description || a.type)).join(' ');
        if (p.type === 'error' || p.type === 'assert') report.errors.push('console.error: ' + t);
        else if (p.type === 'warning') report.warnings.push('console.warn: ' + t);
        break;
      }
      case 'Runtime.exceptionThrown': {
        const d = p.exceptionDetails || {};
        report.errors.push('uncaught: ' + ((d.exception && d.exception.description) || d.text) + (d.url ? ' @ ' + d.url + ':' + d.lineNumber : ''));
        break;
      }
      case 'Log.entryAdded':
        if (p.entry && p.entry.level === 'error' && !/Failed to load resource/.test(p.entry.text)) report.errors.push('log: ' + p.entry.text + (p.entry.url ? ' @ ' + p.entry.url : ''));
        break;
      case 'Network.requestWillBeSent': reqUrls.set(p.requestId, p.request.url); break;
      case 'Network.loadingFailed': {
        const u = reqUrls.get(p.requestId) || '?';
        if (p.canceled) break;
        const note = { url: u, error: p.errorText };
        if (/\.chapters\.js$/.test(u)) { note.expected = 'audio not built yet'; report.warnings.push('audio pending: ' + u); }
        else report.errors.push('request failed: ' + u + ' (' + p.errorText + ')');
        report.network.push(note);
        break;
      }
      case 'Network.responseReceived':
        if (p.response.status >= 400) {
          const u = p.response.url;
          if (/\/favicon\.ico$/.test(u)) break;  // the browser asks on its own; not the lesson's doing
          if (/\.chapters\.js$/.test(u)) { report.warnings.push('audio pending: ' + u); }
          else report.errors.push('HTTP ' + p.response.status + ': ' + u);
          report.network.push({ url: u, status: p.response.status });
        }
        break;
      case 'Page.loadEventFired': if (loadResolve) loadResolve(); break;
    }
  });
  await S('Page.enable'); await S('Runtime.enable'); await S('Log.enable'); await S('Network.enable');
  await S('Network.setCacheDisabled', { cacheDisabled: true });

  const ev = async (expression) => {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('page eval failed: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
    return r.result.value;
  };
  const viewport = (w, h, scale, mobile) => S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile });
  const media = (features) => S('Emulation.setEmulatedMedia', { features });
  let navN = 0;
  const load = async (url) => {
    // Always a real navigation: a URL that differs only by #hash is a
    // same-document jump (no reload, no load event), which would silently
    // keep the old page state.
    const u = new URL(url);
    u.searchParams.set('_lv', String(++navN));
    const loaded = new Promise((r) => { loadResolve = r; });
    await S('Page.navigate', { url: u.toString() });
    await Promise.race([loaded, sleep(20000)]);
    let ready = false;
    for (let k = 0; k < 50 && !ready; k++) { ready = await ev('!!document.documentElement.getAttribute("data-learned-ready")'); if (!ready) await sleep(100); }
    await ev('document.fonts ? document.fonts.ready.then(() => true) : true');
    await sleep(350);
    await ev(PAGE_HELPERS);
    return ready;
  };
  let shotN = 0;
  const shot = async (name, full) => {
    let params = { format: 'png' };
    if (full) {
      // A fixed/sticky bar would be painted where the viewport is, over the middle of a tall capture:
      // put both bars back in the flow (page top and bottom) for this shot only.
      await ev(`(() => { const s = document.createElement('style'); s.id = '__lv-unfix'; s.textContent = '.l-topbar, .l-nav { position: static !important; }'; document.head.appendChild(s); return true; })()`);
      const m = await S('Page.getLayoutMetrics');
      const cs = m.cssContentSize || m.contentSize;
      params = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 9000), scale: 1 } };
    }
    let data;
    try { ({ data } = await S('Page.captureScreenshot', params)); }
    finally { if (full) await ev(`(() => { document.querySelectorAll('#__lv-unfix').forEach((s) => s.remove()); return true; })()`); }
    const file = path.join(OUT, String(++shotN).padStart(2, '0') + '-' + name + '.png');
    writeFileSync(file, Buffer.from(data, 'base64'));
    report.shots.push(file);
    return file;
  };

  /* ---- 1. desktop load (light) + shuffle across reloads ---- */
  await viewport(1280, 900, 1, false);
  await media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }]);
  report.ready = await load(URL_);
  if (!report.ready) report.errors.push('learned.js never set data-learned-ready (did it load? is the path right?)');
  report.screens = await ev('document.querySelectorAll(".l-screen").length');
  const isLesson = report.screens > 0;
  // Page anatomy, checked once: broken MCQs, a missing Finish screen, an audio card in a quick lesson.
  const anat = await ev(`({ finish: document.querySelectorAll('.l-finish').length, audio: document.querySelectorAll('.l-audio').length,
    broken: [...document.querySelectorAll('.l-mcq.is-broken')].map((q) => ({ id: q.dataset.id || '?', correct: q.querySelectorAll('.l-opt[data-correct]').length, opts: q.querySelectorAll('.l-opt').length })) })`);
  anat.broken.forEach((b) => report.errors.push(`MCQ ${b.id} is broken: ${b.correct} of its ${b.opts} options carry data-correct (it needs exactly one)`));
  if (isLesson && !anat.finish) report.warnings.push('lesson has no .l-finish: the learner cannot finish, copy results or trigger the recap');
  if (QUICK && anat.audio) report.errors.push('quick mode: the page still has an .l-audio card (a quick lesson has no audio)');

  const runProbe = async () => {
    try {
      const count = 'window.Learned ? Learned.debug().events.length : 0';
      const before = await ev(count);
      report.probe = await ev('(async () => {' + PROBE + '\n})()');
      // Events the probe causes reach the same server as the walk's: count them so learned.py compares like with like.
      for (let k = 0; k < 30 && await ev('window.Learned ? Learned.debug().progress.queued > 0 : false'); k++) await sleep(100);
      report.probeEvents = Math.max(0, (await ev(count)) - before);
      if (report.play && report.play.events != null) report.play.eventsTotal = report.play.events + report.probeEvents;
      await shot('probe', true);
    } catch (e) { report.errors.push('probe failed: ' + e.message); }
  };
  if (PROBE_ONLY) {  // iterate on one widget fast: this load, the probe, one screenshot
    await runProbe();
    report.ok = report.errors.length === 0;
    return finish(report.ok ? 0 : 1);
  }

  for (let r = 0; r < Math.max(1, RELOADS); r++) {
    if (r > 0) await load(URL_);
    const sh = await ev('__lv.shuffle()');
    const counts = {};
    sh.dom.forEach((q, idx) => {
      if (q.noShuffle) return;
      const c = sh.claimed[idx];
      if (c && c.pos !== q.pos) report.shuffle.positionsMatch = false;
      counts[q.k] = counts[q.k] || Array(q.k).fill(0);
      if (q.pos >= 0) counts[q.k][q.pos]++;
      report.shuffle.histogram[q.k] = report.shuffle.histogram[q.k] || Array(q.k).fill(0);
      if (q.pos >= 0) report.shuffle.histogram[q.k][q.pos]++;
    });
    const balanced = Object.values(counts).every((arr) => Math.max(...arr) - Math.min(...arr) <= 1);
    if (!balanced) report.shuffle.balanced = false;
    report.shuffle.loads.push({ positions: sh.dom.map((q) => q.pos), balanced });
  }
  if (!report.shuffle.balanced) report.errors.push('answer positions not balanced on at least one load');
  if (!report.shuffle.positionsMatch) report.errors.push('DOM position of the correct option differs from what learned.js recorded');

  /* ---- 2. desktop walk (play or look) ---- */
  if (isLesson) {
    if (PLAY && !PROFILE) await ev('localStorage.clear(); true');
    await load(URL_.replace(/#.*$/, '') + '#s1');
    report.play = { screens: [] };
    for (let i = 0; i < report.screens; i++) {
      await ev(`Learned.go(${i}); true`);
      await sleep(PLAY ? 250 : 450);
      if (PLAY) report.play.screens.push(await ev(`__lv.play(${i})`));
      await sleep(250);
      await shot('desktop-s' + (i + 1), true);
    }
    if (PLAY) {
      await sleep(1200);
      const dbg = await ev('Learned.debug()');
      const kinds = {};
      dbg.events.forEach((e) => { kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
      report.play.events = dbg.events.length;
      report.play.eventsTotal = dbg.events.length;  // the probe adds its own events to this
      report.play.kinds = kinds;
      report.play.progress = dbg.progress;
      report.play.items = dbg.items.length;
      const pill = await ev('(document.querySelector(".l-pill")||{}).getAttribute ? document.querySelector(".l-pill").getAttribute("data-state") : null');
      report.play.pill = pill;
      // The whole Copy-results text as the finish screen holds it now (what "Copy results for Claude" copies), for testing ingest.
      const copyText = await ev(`(() => { const t = document.querySelector('.l-finish textarea'); return t ? t.value : null; })()`);
      if (copyText) { report.play.copyResults = path.join(OUT, 'copy-results.txt'); writeFileSync(report.play.copyResults, copyText); }
      if (!dbg.events.length) report.errors.push('play: no events were emitted');
      if (dbg.progress.queued > 0) report.warnings.push('play: ' + dbg.progress.queued + ' events still queued (server not reachable?)');
      const fails = [];
      report.play.screens.forEach((sc) => (sc.log || []).forEach((l) => {
        if (l.w === 'mcq' && !l.broken && (l.wanted !== l.got || !l.why)) fails.push(`mcq ${l.id}: wanted ${l.wanted} got ${l.got} why ${l.why}`);
        if (l.w === 'recall' && !(l.revealed && l.rated)) fails.push(`recall ${l.id} not completed`);
        if (l.w === 'explain' && !(l.model && l.done)) fails.push(`explain ${l.id} not completed`);
        if (l.w === 'match' && l.matched !== l.of) fails.push(`match ${l.id}: ${l.matched}/${l.of}`);
        if (l.w === 'order' && !l.allCorrect) fails.push(`order ${l.id} not all correct after sorting`);
        if (l.w === 'worked' && l.visible !== l.steps) fails.push(`worked: ${l.visible}/${l.steps} steps reachable`);
        if (l.w === 'scene' && (!l.built || l.counts.length < 2)) fails.push(`scene ${l.id} did not step`);
        if (l.w === 'finish' && !l.banner) fails.push('finish: no completion banner');
      }));
      report.play.failures = fails;
      fails.forEach((f) => report.errors.push('play: ' + f));
    }
    // A chapters file that loaded without this page's key, or an .m4a that will not load, leaves a dead player.
    const cards = await ev(`[...document.querySelectorAll('.l-audio')].map((a) => ({ key: a.getAttribute('data-key') || '', state: ((a.querySelector('.l-audio-meta') || {}).textContent || '').trim() }))`);
    cards.forEach((a) => {
      if (/^Audio data missing/.test(a.state)) report.errors.push(`audio card "${a.key}": ${a.state} Its .chapters.js loaded but registers a different key than data-key.`);
      else if (/^Audio failed to load/.test(a.state)) report.errors.push(`audio card "${a.key}": ${a.state} (the .m4a is missing or unplayable)`);
    });
  } else {
    await shot('desktop', true);
  }

  /* ---- 2a. desktop: hidden-content scrollers with everything revealed ---- */
  const scrollCheck = async (where) => {
    await ev('__lv.revealAll()');
    await sleep(500);
    const list = await ev('__lv.scrollers()');
    report.scrollers = (report.scrollers || []).concat(list.map((x) => Object.assign({ where }, x)));
    list.forEach((x) => {
      const msg = `${where}: ${x.el} on "${x.screen}" hides ${x.over}px (${x.scroll} in ${x.client})`;
      if (x.math && !x.cue) report.errors.push(msg + ' with no visible cue: split it with \\begin{aligned} or let learned.js fit it');
      else report.warnings.push(msg + (x.cue ? ' (scroll cue shown)' : ''));
    });
  };
  if (isLesson) { await scrollCheck('desktop'); await load(URL_.replace(/#.*$/, '') + '#s1'); }

  /* ---- 2b. lesson-specific probe (e.g. click a simulation's buttons) ---- */
  if (PROBE && typeof PROBE === 'string') await runProbe();

  if (!LITE) {
  /* ---- 3. dark mode: every screen, full-page like the desktop shots (scenes, diagrams and sims below the fold must work in dark too) ---- */
  await media([{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await load(URL_.replace(/#.*$/, '') + (isLesson ? '#s1' : ''));
  if (isLesson) {
    for (let i = 0; i < report.screens; i++) { await ev(`Learned.go(${i}); true`); await sleep(450); await shot('dark-s' + (i + 1), true); }
  } else await shot('dark-s1', true);

  /* ---- 4. phone ---- */
  await media([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await viewport(390, 844, 2, true);
  await load(URL_.replace(/#.*$/, '') + (isLesson ? '#s1' : ''));
  const n = isLesson ? report.screens : 1;
  for (let i = 0; i < n; i++) {
    if (isLesson) { await ev(`Learned.go(${i}); true`); await sleep(450); }
    const bad = await ev('__lv.overflow()');
    if (bad.length) { report.overflow.push({ screen: i + 1, elements: bad }); report.errors.push(`phone: horizontal overflow on screen ${i + 1}: ${bad[0]}`); }
    if (isLesson) {
      (await ev(`__lv.mermaidText(${i})`)).forEach((m) => {
        if (m.px < 11) report.warnings.push(`phone: Mermaid diagram ${m.n} on screen ${i + 1} draws its text at ${m.px}px (scaled to ${Math.round(m.scale * 100)}%): use flowchart TD or fewer nodes per row`);
      });
    }
    await shot('phone-s' + (i + 1), false);
  }
  if (isLesson) {  // hidden content (worked steps, answers) can overflow too: check everything at once
    await ev('__lv.revealAll()');
    await sleep(500);
    const allBad = await ev('__lv.overflow()');
    if (allBad.length) { report.overflow.push({ screen: 'all', elements: allBad }); report.errors.push('phone: horizontal overflow with everything revealed: ' + allBad[0]); }
    await scrollCheck('phone');
    // Look at revealed maths on the phone, not just measure it: one shot per screen that has display maths.
    const mathScreens = await ev('[...document.querySelectorAll(".l-screen")].map((s, i) => s.querySelector(".katex-display") ? i : -1).filter(i => i >= 0).slice(0, 4)');
    for (const i of mathScreens) {
      await ev(`(() => { const s = document.querySelectorAll('.l-screen')[${i}]; const ds = [...s.querySelectorAll('.katex-display')]; const w = ds.sort((a, b) => b.scrollWidth - a.scrollWidth)[0]; w.scrollIntoView({ block: 'center' }); return true; })()`);
      await sleep(300);
      await shot('phone-maths-s' + (i + 1), false);
    }
  }

  /* ---- 5. reduced motion ---- */
  if (isLesson) {
    await viewport(1280, 900, 1, false);
    await media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await load(URL_.replace(/#.*$/, '') + '#s1');
    report.reduced = await ev(`(async () => {
      const out = { flag: Learned.reducedMotion, scenes: [] };
      const screens = [...document.querySelectorAll('.l-screen')];
      for (const sc of document.querySelectorAll('.l-scene')) {
        Learned.go(screens.indexOf(sc.closest('.l-screen'))); await __lv.sleep(300);
        const next = sc.querySelector('[aria-label="Next step"]'); if (!next) continue;
        next.click(); await __lv.sleep(60);
        out.scenes.push({ id: sc.dataset.id, tweening: sc._timeline ? sc._timeline.isActive() : false, count: sc.querySelector('.l-scene-count').textContent });
      }
      return out;
    })()`);
    if (!report.reduced.flag) report.errors.push('reduced motion: Learned.reducedMotion was false under emulation');
    report.reduced.scenes.forEach((s) => { if (s.tweening) report.errors.push('reduced motion: scene ' + s.id + ' tweened instead of jumping'); });
  }
  }   // end !LITE


  report.ok = report.errors.length === 0;
  finish(report.ok ? 0 : 1);
}

main().catch((e) => { report.errors.push('verify crashed: ' + (e.stack || e.message || e)); finish(2); });
