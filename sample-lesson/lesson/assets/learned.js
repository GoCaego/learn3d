/* learned.js v1.6.0 — the runtime for /learned lessons.
   ------------------------------------------------------------------
   Load it in <head> WITHOUT defer:  <script src="assets/learned.js"></script>
   It applies the saved theme immediately, exposes window.Learned at once
   (so inline lesson scripts can call Learned.scene / Learned.whenVisible),
   and builds everything else on DOMContentLoaded.

   A lesson file holds content only. Widgets are plain HTML with classes:
     .l-screen[data-title]                 one idea per screen (paged)
     .l-pretest > .l-mcq                   pretest questions (kind "pretest")
     .l-mcq[data-id] > .l-q, button.l-opt[data-correct], .l-why
     .l-recall[data-id] > .l-q, .l-answer
     .l-explain[data-id] > .l-q, .l-model, ul.l-keypoints > li
     .l-match[data-id] > .l-q, ul > li > span + span        (left, right)
     .l-order[data-id] > .l-q, ol > li                       (correct order)
     .l-worked > ol > li  (li[data-id] = "your turn": .l-q + .l-answer)
     .l-scene[data-id] > svg.l-stage, ol.l-steps > li     (+ Learned.scene)
     .l-audio[data-src][data-key]
     .l-links > a.l-link[data-kind=video|tool][data-pick][data-long]
     .l-review[data-from="NNNN"] wraps items asked again from lesson NNNN
                                           (they reuse lesson NNNN's data-id; they
                                           feed review, never this lesson's score)
     .l-finish                             summary, Finish, Copy results
     dfn[title]                            tap-to-define popover
   A page with .l-lesson but no .l-screen (glossary, index) gets a small
   .l-pagebar: course name linking to index.html, and the theme toggle.

   WHY THE SHUFFLE IS HERE AND BALANCED
   A course once shipped two lessons with the correct answer first in
   every question; "always click the first" scored 13/13 and the retention
   data had to be thrown away. Hand-varying the key decays. So every MCQ
   on the page is reordered at load, and the correct option's position is
   dealt from a refilling bag per option-count, so every position is used
   once before any is used twice. Mark the right option with data-correct;
   the authored order is irrelevant. Opt out with data-no-shuffle, rarely.
   ------------------------------------------------------------------ */

(function (global) {
  'use strict';

  var VERSION = '1.6.0';
  var doc = document;
  var root = doc.documentElement;
  root.classList.add('l-js');

  /* ---------- theme, applied before first paint ---------- */
  var THEME_KEY = 'learned:theme';
  function readStore(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function writeStore(k, v) { try { if (v === null) global.localStorage.removeItem(k); else global.localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  var savedTheme = readStore(THEME_KEY);
  if (savedTheme === 'light' || savedTheme === 'dark') root.setAttribute('data-theme', savedTheme);

  var mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var reduced = !!mq.matches;

  /* ---------- tiny helpers ---------- */
  function $(s, el) { return (el || doc).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || doc).querySelectorAll(s)); }
  function text(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function meta(name) { var m = doc.querySelector('meta[name="' + name + '"]'); return m ? (m.getAttribute('content') || '') : ''; }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }
  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function el(tag, attrs, html) {
    var e = doc.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    });
    if (html) e.innerHTML = html;
    return e;
  }
  function btn(label, cls, attrs) {
    var b = el('button', Object.assign({ type: 'button', class: 'l-btn' + (cls ? ' ' + cls : '') }, attrs || {}));
    b.innerHTML = label;
    return b;
  }
  function token(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
  function mmss(s) { s = Math.max(0, s || 0); var m = Math.floor(s / 60); return m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
  function warn() { if (global.console) console.warn.apply(console, ['learned:'].concat([].slice.call(arguments))); }
  function isEvent(e) { return !!e && typeof e === 'object' && !Array.isArray(e); }
  function utf8Len(s) { try { return new global.TextEncoder().encode(s).length; } catch (e) { return s.length * 3; } }
  function byPosition(a, b) { return a === b ? 0 : (a.compareDocumentPosition(b) & 4 ? -1 : 1); }

  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
    auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/></svg>',
    all: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="3" width="12" height="14" rx="2"/><path d="M5 7v12a2 2 0 0 0 2 2h9"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 7.5v9a.8.8 0 0 0 1.2.7l7.2-4.5a.8.8 0 0 0 0-1.4L10.2 6.8A.8.8 0 0 0 9 7.5z"/></svg>',
    tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
    cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  /* ---------- identity ---------- */
  var COURSE = meta('learned-course') || root.getAttribute('data-course') || 'course';
  var COURSE_TITLE = meta('learned-course-title') || '';
  var LESSON = meta('learned-lesson') || root.getAttribute('data-lesson') || '0000';
  var PORT = meta('learned-port');

  /* =================================================================
     Progress client
     Write-ahead queue (memory + localStorage), flushed to the course
     server. text/plain bodies are "simple" CORS requests, so a page
     opened from file:// can post to 127.0.0.1 without a preflight.
     ================================================================= */
  var Progress = (function () {
    var QKEY = 'learned:queue:' + COURSE;
    // Browsers refuse a keepalive request whose body is over 64 KB before it is
    // even sent, so a big offline backlog goes up in chunks.
    var BATCH_EVENTS = 100, BATCH_BYTES = 48000, KEEPALIVE_MAX = 60000;
    var mem = [];
    try { mem = JSON.parse(readStore(QKEY) || '[]'); } catch (e) { mem = []; }
    if (!Array.isArray(mem)) mem = [];       // '{}' or '"abc"' would make every answer throw
    mem = mem.filter(isEvent);
    var st = { sent: 0, failed: 0, rejected: 0, state: 'idle', log: [] };
    var busy = null, again = false, pill = null, watchers = [];

    function endpoint(path) {
      var p = global.location.protocol;
      if ((p === 'http:' || p === 'https:') && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(global.location.hostname)) return '/__learned/' + path;
      if (PORT) return 'http://127.0.0.1:' + PORT + '/__learned/' + path;
      return null;
    }
    function persist() { writeStore(QKEY, JSON.stringify(mem.slice(-1000))); }
    function rejectedNote() {
      var n = st.rejected;
      return n ? n + (n > 1 ? ' answers were' : ' answer was') + ' refused by the course server and not saved: tell Claude.' : '';
    }
    function setState(s) {
      st.state = s;
      if (pill) {
        var labels = {
          idle: meta('learned-demo') ? ['Sample lesson', 'Your answers stay in this browser. Nothing is sent anywhere.'] : ['Not connected', 'Answers are kept in this browser. Use Copy results at the end, or start the course server.'],
          connected: ['Saving on', 'Connected to your course folder. Answers save as you go.'],
          saved: ['Saved', st.rejected ? 'Your other answers are saved to your course folder.' : 'Every answer so far is saved to your course folder.'],
          queued: ['Not saved yet', 'Course server not reachable. Answers are queued in this browser and will save next time; or use Copy results at the end.']
        }[s] || ['', ''];
        var title = labels[1] + (st.rejected ? ' ' + rejectedNote() : '');
        pill.setAttribute('data-state', s);
        pill.querySelector('.l-pill-label').textContent = labels[0];
        pill.title = title;
        pill.setAttribute('aria-label', labels[0] + '. ' + title);
      }
      watchers.forEach(function (fn) { try { fn(s); } catch (e) { warn(e); } });
    }
    function post(events) {
      var url = endpoint('event');
      if (!url || !global.fetch) return Promise.reject(new Error('no endpoint'));
      var body = JSON.stringify(events);
      return global.fetch(url, {
        method: 'POST', mode: 'cors', keepalive: utf8Len(body) < KEEPALIVE_MAX,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: body
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    }
    function nextBatch() {
      var out = [], bytes = 2;
      for (var i = 0; i < mem.length && out.length < BATCH_EVENTS; i++) {
        var b = utf8Len(JSON.stringify(mem[i])) + 1;
        if (out.length && bytes + b > BATCH_BYTES) break;
        out.push(mem[i]); bytes += b;
      }
      return out;
    }
    function flush() {
      if (busy) { again = true; return busy; }
      if (!mem.length) return Promise.resolve();
      var batch = nextBatch();
      busy = post(batch).then(function (res) {
        // The server answers 200 even when it refuses some events (bad lesson,
        // score, course). Retrying cannot fix them, so they leave the queue,
        // but they are counted and shown, never silently "saved".
        var bad = (res && Array.isArray(res.rejected)) ? res.rejected.length : 0;
        if (bad) { st.rejected += bad; warn(bad + ' event(s) refused by the course server', JSON.stringify(res.rejected)); }
        mem = mem.slice(batch.length); persist();
        st.sent += batch.length - bad;
        if (mem.length) again = true;                // drain a long backlog chunk by chunk
        setState(mem.length ? 'connected' : 'saved');
      }, function () {
        st.failed++; setState(endpoint('event') ? 'queued' : 'idle');
      }).then(function () {
        busy = null;
        if (again) { again = false; return flush(); }
      });
      return busy;
    }
    function send(evt) {
      st.log.push(evt);
      mem.push(evt); persist();
      return flush();
    }
    function ping() {
      var url = endpoint('ping');
      if (!url || !global.fetch) { setState('idle'); return; }
      global.fetch(url, { mode: 'cors' }).then(function (r) {
        if (r.ok) { setState('connected'); flush(); } else setState('queued');
      }, function () { setState(mem.length ? 'queued' : 'idle'); });
    }
    return {
      send: send, flush: flush, ping: ping,
      attach: function (p) { pill = p; setState(st.state); },
      onState: function (fn) { watchers.push(fn); },
      rejectedNote: rejectedNote,
      state: function () { return { sent: st.sent, failed: st.failed, rejected: st.rejected, queued: mem.length, state: st.state, endpoint: endpoint('event') }; },
      log: function () { return st.log.slice(); }
    };
  })();

  /* ---------- this lesson's answers, kept across page loads ----------
     Widgets start fresh on every load (a retake is allowed), but the finish
     tally and Copy results read this log, so a reload never loses an earlier
     first attempt, and answers given offline over two sittings all reach
     Claude. Only per-viewer convenience: the course folder is the record. */
  var LOGKEY = 'learned:log:' + COURSE + ':' + LESSON;
  var LOG_MAX = 500;
  var lessonLog = [];
  try { lessonLog = JSON.parse(readStore(LOGKEY) || '[]'); } catch (e) { lessonLog = []; }
  if (!Array.isArray(lessonLog)) lessonLog = [];
  lessonLog = lessonLog.filter(function (e) { return isEvent(e) && e.course === COURSE && typeof e.item === 'string' && typeof e.kind === 'string'; });
  var earlierVisits = lessonLog.length;
  function firstKey(e) { return e.kind === 'pretest' ? 'pre:' + e.item : (e.kind === 'complete' ? 'done:' + e.ts : e.lesson + ':' + e.item); }
  function keepLog(evt) {
    lessonLog.push(evt);
    if (lessonLog.length > LOG_MAX) {               // drop the oldest repeats first: first attempts are what count
      var seen = {}, drop = lessonLog.length - LOG_MAX;
      lessonLog = lessonLog.filter(function (e) {
        var k = firstKey(e), first = !seen[k]; seen[k] = true;
        if (!first && drop > 0) { drop--; return false; }
        return true;
      }).slice(-LOG_MAX);
    }
    writeStore(LOGKEY, JSON.stringify(lessonLog));
  }

  /* ---------- results, for the finish screen and Copy results ---------- */
  var results = {};      // lesson:item -> first event (non-pretest), earlier visits included
  var pre = {};          // item -> first pretest event
  var listeners = [];
  function record(evt) {
    if (evt.kind === 'pretest') { if (!pre[evt.item]) pre[evt.item] = evt; }
    else if (evt.kind !== 'complete') { var key = evt.lesson + ':' + evt.item; if (!results[key]) results[key] = evt; }
  }
  lessonLog.forEach(record);
  function emit(kind, item, score, prompt, response, lessonOverride) {
    var evt = {
      course: COURSE,
      lesson: lessonOverride || LESSON,
      item: item,
      kind: kind,
      score: score,
      response: String(response == null ? '' : response).slice(0, 4000),
      prompt: String(prompt || '').slice(0, 600),
      ts: new Date().toISOString()
    };
    var concept = conceptFor(item, evt.lesson);
    if (concept) evt.concept = concept;
    record(evt);
    keepLog(evt);
    Progress.send(evt);
    listeners.forEach(function (fn) { try { fn(evt); } catch (e) { warn(e); } });
    return evt;
  }

  /* ---------- item ids ---------- */
  var seenIds = {};
  var autoN = 0;
  var uidN = 0;          // DOM ids for aria-labelledby (separate from autoN: auto data-ids stay stable)
  function itemId(w, kind) {
    var id = w.getAttribute('data-id');
    if (!id) {
      id = 'auto-' + kind + '-' + (++autoN);
      w.setAttribute('data-id', id);
      warn('widget without data-id; `L check --fix` assigns stable ids', w);
    }
    var scope = lessonFor(w) + ':';
    if (seenIds[scope + id]) {
      // A pasted id would merge two questions into one result and hide the
      // second answer. L check reports it; until then keep both apart.
      var k = 2; while (seenIds[scope + id + '~' + k]) k++;
      warn('duplicate data-id "' + id + '"; recorded as "' + id + '~' + k + '"', w);
      id = id + '~' + k;
      w.setAttribute('data-id', id);
    }
    seenIds[scope + id] = true;
    return id;
  }
  function reviewHost(w) { return w.closest('[data-from]'); }
  /* ---------- concepts (1.3): data-concept="Stop reason" (or "A; B") on a question or an ancestor names the idea it tests ---------- */
  function conceptOfEl(w) { var c = w && w.closest('[data-concept]'); return c ? (c.getAttribute('data-concept') || '').trim() : ''; }
  function conceptFor(item, lesson) {
    var hits = []; try { hits = $$('[data-id="' + (global.CSS && CSS.escape ? CSS.escape(item) : item) + '"]'); } catch (e) { /* odd id */ }
    var w = hits.filter(function (x) { return lessonFor(x) === lesson; })[0] || hits[0];
    return conceptOfEl(w).slice(0, 120);
  }
  function conceptList(s) { return String(s || '').split(';').map(function (x) { return x.trim(); }).filter(Boolean); }
  /* active time: seconds the page was visible, from opening to Finish */
  var activeMs = 0, visibleSince = doc.visibilityState === 'visible' ? Date.now() : 0;
  doc.addEventListener('visibilitychange', function () {
    if (doc.visibilityState === 'visible') visibleSince = Date.now();
    else if (visibleSince) { activeMs += Date.now() - visibleSince; visibleSince = 0; }
  });
  function activeSeconds() { return Math.round((activeMs + (visibleSince ? Date.now() - visibleSince : 0)) / 1000); }
  function lessonFor(w) {
    var r = reviewHost(w); if (!r) return LESSON;
    var f = (r.getAttribute('data-from') || '').trim();
    return /^\d{1,3}$/.test(f) ? ('000' + f).slice(-4) : f;    // data-from="1" means lesson 0001
  }
  function kindFor(w, base) {
    if (w.closest('.l-pretest')) return 'pretest';
    if (reviewHost(w)) return 'review';
    return base;
  }
  function promptOf(w) { return text($('.l-q', w)) || text(w).slice(0, 200); }
  function tagReview(w) {
    var r = reviewHost(w);
    if (!r || $('.l-tag', w)) return;
    var n = parseInt(r.getAttribute('data-from'), 10);
    w.insertBefore(el('span', { class: 'l-tag', text: 'Review · Lesson ' + (isNaN(n) ? r.getAttribute('data-from') : String(n).padStart(2, '0')) }), w.firstChild);
  }

  /* ---------- whenVisible ---------- */
  var visQueue = [];
  var booted = false;
  var main = null;
  function isShown(e) {
    var s = e.closest('.l-screen');
    if (!s || !main || !main.classList.contains('l-paged') || main.classList.contains('l-all')) return true;
    return s.classList.contains('is-current');
  }
  function checkVisible() {
    visQueue.forEach(function (it) {
      if (!it.done && isShown(it.el)) {
        it.done = true;
        try { it.fn(it.el); } catch (e) { if (global.console) console.error('learned: whenVisible callback failed', e); }
      }
    });
  }
  function whenVisible(target, fn) {
    var e = typeof target === 'string' ? $(target) : target;
    if (!e) { warn('whenVisible: no element', target); return; }
    visQueue.push({ el: e, fn: fn, done: false });
    if (booted) global.requestAnimationFrame(checkVisible);
  }

  /* ---------- speech recognition (spoken answers) ---------- */
  var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
  function addMic(ta) {
    if (!SR || !global.isSecureContext) return;
    var b = el('button', { type: 'button', class: 'l-iconbtn l-mic', 'aria-label': 'Answer by speaking', title: 'Answer by speaking' }, ICON.mic);
    ta.parentNode.appendChild(b);
    var rec = null;
    b.addEventListener('click', function () {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = root.lang || 'en-US';
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = function (ev) {
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) ta.value = (ta.value ? ta.value.replace(/\s*$/, ' ') : '') + ev.results[i][0].transcript.trim();
        }
        ta.dispatchEvent(new Event('input'));
      };
      rec.onend = function () { rec = null; b.classList.remove('is-live'); };
      rec.onerror = function () { rec = null; b.classList.remove('is-live'); };
      try { rec.start(); b.classList.add('is-live'); } catch (e) { rec = null; }
    });
  }
  function inputBox(w, placeholder) {
    var ta = $('textarea', w);
    var row = el('div', { class: 'l-input-row' });
    if (!ta) ta = el('textarea', { class: 'l-input', rows: '3', placeholder: placeholder });
    else ta.classList.add('l-input');
    // Named by its question, not by the placeholder (which disappears as you type).
    if (!ta.hasAttribute('aria-label') && !ta.hasAttribute('aria-labelledby')) ta.setAttribute('aria-label', text($('.l-q', w)).slice(0, 300) || placeholder);
    var anchor = $('.l-answer, .l-model, .l-keypoints', w);
    if (ta.parentNode) ta.parentNode.removeChild(ta);
    row.appendChild(ta);
    if (anchor) anchor.parentNode.insertBefore(row, anchor); else w.appendChild(row);
    addMic(ta);
    return ta;
  }
  function rateRow(onRate, label) {
    var box = el('div', { class: 'l-rate' });
    box.appendChild(el('p', { class: 'l-rate-label', text: label || 'How did you do?' }));
    var row = el('div', { class: 'l-row' });
    [['Got it', 1], ['Partly', 0.5], ['Missed it', 0]].forEach(function (r) {
      var b = btn(r[0], 'is-ghost is-small');
      b.addEventListener('click', function () {
        if (row.getAttribute('data-rated')) return;
        row.setAttribute('data-rated', '1');
        // The chosen button stays enabled (inert) so keyboard focus stays on it.
        $$('button', row).forEach(function (x) { if (x !== b) x.disabled = true; });
        b.setAttribute('aria-pressed', 'true');
        onRate(r[1]);
      });
      row.appendChild(b);
    });
    box.appendChild(row);
    return box;
  }
  /* Feedback goes into a live region that exists, empty, from the start
     (a region inserted already filled is often not announced). */
  function liveSlot() { return el('div', { class: 'l-live', role: 'status', 'aria-live': 'polite' }); }
  function verdict(kind, ok, partial, slot) {
    var cls = ok ? 'is-good' : (partial ? 'is-neutral' : 'is-bad');
    var msg;
    if (kind === 'pretest') msg = ok ? 'Good guess.' : 'Now you know what to look for.';
    else msg = ok ? 'Correct.' : (partial ? 'Partly there.' : 'Not quite: the right answer is highlighted.');
    slot = slot || liveSlot();
    slot.className = 'l-verdict ' + (kind === 'pretest' ? 'is-neutral' : cls);
    slot.innerHTML = (ok ? ICON.check : '') + '<span>' + msg + '</span>';
    return slot;
  }
  /* Answering by keyboard disables or removes the focused control; move
     focus to the feedback instead of letting it fall to <body>. */
  function focusIn(w, target) {
    var a = doc.activeElement;
    if (!target || (a && a !== doc.body && a !== target && !w.contains(a))) return;  // focus already moved on
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    try { target.focus(); } catch (e) { /* detached */ }
  }
  function markBroken(w, why) {
    w.classList.add('is-broken');
    if (why) warn(why, w);
    if (!$('.l-broken-note', w)) w.appendChild(el('p', { class: 'l-broken-note', text: 'This question is broken: tell Claude.' }));
  }

  /* =================================================================
     Widgets
     ================================================================= */

  /* ---------- MCQ (+ pretest, + review) with balanced shuffle ---------- */
  var shuffleLog = [];
  function prepareOptions(q) {
    var opts = $$('.l-opt', q);
    if (!opts.length) return opts;
    var wrap = opts[0].parentNode;
    if (!wrap.classList.contains('l-opts')) {
      wrap = el('div', { class: 'l-opts' });
      opts[0].parentNode.insertBefore(wrap, opts[0]);
      opts.forEach(function (o) { wrap.appendChild(o); });
    } else {
      opts.forEach(function (o) { if (o.parentNode !== wrap) wrap.appendChild(o); });
    }
    return opts;
  }
  function balancedShuffle(questions) {
    var bags = {};
    questions.forEach(function (q) {
      var opts = prepareOptions(q);
      var k = opts.length;
      var correct = opts.filter(function (o) { return o.hasAttribute('data-correct'); });
      if (correct.length !== 1) {               // initMCQ disables it: a broken question produces no evidence
        q.classList.add('is-broken');           // (not in shuffleLog: verify.mjs skips .is-broken too)
        warn('MCQ needs exactly one data-correct option, found ' + correct.length, q);
        return;
      }
      if (k < 2 || q.hasAttribute('data-no-shuffle')) { shuffleLog.push({ id: q.getAttribute('data-id'), k: k, pos: opts.indexOf(correct[0]), shuffled: false }); return; }
      if (!bags[k] || !bags[k].length) bags[k] = shuffled(range(k));
      var slot = bags[k].shift();
      var others = shuffled(opts.filter(function (o) { return o !== correct[0]; }));
      others.splice(slot, 0, correct[0]);
      var wrap = correct[0].parentNode;
      others.forEach(function (o) { wrap.appendChild(o); });
      shuffleLog.push({ id: q.getAttribute('data-id'), k: k, pos: slot, shuffled: true });
    });
  }
  function initMCQ(q) {
    var kind = kindFor(q, 'mcq');
    var id = itemId(q, 'mcq');
    tagReview(q);
    var opts = $$('.l-opt', q);
    var why = $('.l-why', q);
    if (why) why.hidden = true;
    opts.forEach(function (o, i) {
      o.type = 'button';
      // One text box after the key: in a flex row every bare text run and
      // inline element (code, em, maths) would become its own column.
      if (!$('.l-opt-text', o)) {
        var t = el('span', { class: 'l-opt-text' });
        Array.prototype.slice.call(o.childNodes).forEach(function (n) { if (!(n.classList && n.classList.contains('l-key'))) t.appendChild(n); });
        o.appendChild(t);
      }
      if (!$('.l-key', o)) o.insertBefore(el('span', { class: 'l-key', 'aria-hidden': 'true', text: 'ABCDEFGH'.charAt(i) }), o.firstChild);
    });
    if (q.classList.contains('is-broken')) {
      opts.forEach(function (o) { o.disabled = true; });
      markBroken(q);
      return;
    }
    var slot = liveSlot();
    if (why) why.parentNode.insertBefore(slot, why); else q.appendChild(slot);
    opts.forEach(function (o) {
      o.addEventListener('click', function () {
        if (q.getAttribute('data-done')) return;
        q.setAttribute('data-done', '1');
        var right = o.hasAttribute('data-correct');
        opts.forEach(function (x) {
          x.disabled = true;
          if (x.hasAttribute('data-correct')) x.classList.add('is-correct');
          else if (x !== o) x.classList.add('is-dim');
        });
        if (!right) o.classList.add('is-wrong');
        q.classList.add(right ? 'is-right' : 'is-missed');
        verdict(kind, right, false, slot);
        if (why) why.hidden = false;
        focusIn(q, slot);
        var chosen = o.cloneNode(true); var key = $('.l-key', chosen); if (key) key.remove();
        emit(kind, id, right ? 1 : 0, promptOf(q), text(chosen), lessonFor(q));
      });
    });
  }

  /* ---------- free recall with self-rating ---------- */
  function initRecall(w) {
    var kind = kindFor(w, 'recall');
    var id = itemId(w, 'recall');
    tagReview(w);
    var ans = $('.l-answer', w);
    if (!ans) { markBroken(w, '.l-recall needs an .l-answer'); return; }
    ans.hidden = true;
    if (!$('.l-answer-label', ans)) ans.insertBefore(el('span', { class: 'l-answer-label', text: 'Model answer' }), ans.firstChild);
    var ta = inputBox(w, 'Answer from memory first, even a guess. (Or tap the mic.)');
    var row = el('div', { class: 'l-row' });
    var show = btn('Show answer', 'is-soft');
    row.appendChild(show);
    ans.parentNode.insertBefore(row, ans);
    var nudged = false;
    show.addEventListener('click', function () {
      if (!ta.value.trim() && !nudged) {
        nudged = true;
        row.appendChild(el('p', { class: 'l-nudge', text: 'Try first: retrieving, even badly, is what makes it stick. Tap again to reveal.' }));
        ta.focus();
        return;
      }
      var n = $('.l-nudge', row); if (n) n.remove();
      show.remove();
      ans.hidden = false;
      ans.parentNode.insertBefore(rateRow(function (score) {
        emit(kind, id, score, promptOf(w), ta.value.trim(), lessonFor(w));
        ta.readOnly = true;
      }, 'Compare with your answer. How did you do?'), ans.nextSibling);
      focusIn(w, ans);
    });
  }

  /* ---------- self-explanation ---------- */
  function initExplain(w) {
    var id = itemId(w, 'explain');
    tagReview(w);
    var model = $('.l-model', w);
    var kps = $('.l-keypoints', w);
    if (model) { model.hidden = true; if (!$('.l-answer-label', model)) model.insertBefore(el('span', { class: 'l-answer-label', text: 'An expert explanation' }), model.firstChild); }
    if (kps) kps.hidden = true;
    var ta = inputBox(w, 'Explain it in your own words, as if to a friend. Typing or speaking both work.');
    var row = el('div', { class: 'l-row' });
    var submit = btn('Compare with an expert', '');
    row.appendChild(submit);
    ta.parentNode.parentNode.insertBefore(row, ta.parentNode.nextSibling);
    var nudged = false;
    submit.addEventListener('click', function () {
      if (ta.value.trim().length < 12 && !nudged) {
        nudged = true;
        row.appendChild(el('p', { class: 'l-nudge', text: 'A sentence or two first: explaining is the exercise. Tap again to skip.' }));
        return;
      }
      ta.readOnly = true;
      row.remove();
      if (model) model.hidden = false;
      var done = function (score) {
        // Kind stays "explain" inside .l-review (Claude reads it; it is never
        // scored), but it belongs to the source lesson like the other items.
        emit('explain', id, score, promptOf(w), ta.value.trim(), lessonFor(w));
        var note = el('p', { class: 'l-explain-note', role: 'status', text: 'Saved. Claude reads your explanation and gives you feedback at the start of next session, or now if you say "check my explanation".' });
        w.appendChild(note);
        focusIn(w, note);
      };
      if (kps) {
        kps.hidden = false;
        var items = $$('li', kps);
        items.forEach(function (li, i) {
          if ($('input', li)) return;
          var lab = el('label');
          var cb = el('input', { type: 'checkbox', 'aria-label': text(li).slice(0, 200) || 'Key point ' + (i + 1) });
          lab.appendChild(cb);
          var span = el('span'); span.innerHTML = li.innerHTML; lab.appendChild(span);
          li.innerHTML = ''; li.appendChild(lab);
        });
        kps.parentNode.insertBefore(el('p', { class: 'l-rate-label', text: 'Tick what your explanation covered:' }), kps);
        var fin = btn('Done', 'is-small');
        var finRow = el('div', { class: 'l-row' }); finRow.appendChild(fin);
        kps.parentNode.insertBefore(finRow, kps.nextSibling);
        fin.addEventListener('click', function () {
          var ticked = $$('input', kps).filter(function (c) { return c.checked; }).length;
          var frac = items.length ? ticked / items.length : 0;
          $$('input', kps).forEach(function (c) { c.disabled = true; });
          finRow.remove();
          done(frac >= 0.8 ? 1 : (frac >= 0.4 ? 0.5 : 0));
        });
      } else {
        var rr = rateRow(done, 'How close was yours?');
        if (model) model.parentNode.insertBefore(rr, model.nextSibling); else w.appendChild(rr);
      }
      focusIn(w, model || kps);
    });
  }

  /* ---------- match pairs ---------- */
  function initMatch(w) {
    var kind = kindFor(w, 'match');
    var id = itemId(w, 'match');
    tagReview(w);
    var list = $('ul, ol', w);
    if (!list) { markBroken(w, '.l-match needs a list of pairs'); return; }
    var pairs = $$('li', list).map(function (li, i) {
      var parts = li.children.length >= 2 ? [li.children[0], li.children[1]] : null;
      if (!parts) { warn('.l-match li needs two children (left, right)', li); return null; }
      return { i: i, l: parts[0].innerHTML, r: parts[1].innerHTML };
    }).filter(Boolean);
    if (pairs.length < 2) { markBroken(w, '.l-match needs at least two pairs'); return; }
    list.hidden = true;
    var board = el('div', { class: 'l-match-board' });
    var colL = el('div', { class: 'l-match-col' }), colR = el('div', { class: 'l-match-col' });
    // 3+ pairs never start in the authored (solved) layout. With 2 pairs that
    // rule would always cross them and give the answer away, so 2 stay a fair
    // coin flip (L check warns about 2-pair matches).
    var solved = function (arr) { return arr.every(function (p, k) { return p.i === pairs[k].i; }); };
    var rights = shuffled(pairs);
    if (pairs.length >= 3) {
      for (var tries = 0; solved(rights) && tries < 10; tries++) rights = shuffled(pairs);
      if (solved(rights)) rights.push(rights.shift());
    }
    pairs.forEach(function (p) { var b = el('button', { type: 'button', class: 'l-chip', 'data-pair': p.i, 'data-side': 'l', 'aria-pressed': 'false' }, p.l); colL.appendChild(b); });
    rights.forEach(function (p) { var b = el('button', { type: 'button', class: 'l-chip', 'data-pair': p.i, 'data-side': 'r', 'aria-pressed': 'false' }, p.r); colR.appendChild(b); });
    board.appendChild(colL); board.appendChild(colR);
    list.parentNode.insertBefore(board, list.nextSibling);
    var status = el('p', { class: 'l-match-status', role: 'status', 'aria-live': 'polite', text: 'Tap a card on the left, then its partner on the right.' });
    board.parentNode.insertBefore(status, board.nextSibling);
    var why = $('.l-why', w); if (why) why.hidden = true;
    var sel = null, misses = 0, matched = 0;
    var select = function (c, on) { c.classList.toggle('is-selected', on); c.setAttribute('aria-pressed', String(on)); };
    $$('.l-chip', board).forEach(function (c) {
      c.addEventListener('click', function () {
        if (c.classList.contains('is-matched')) return;
        if (!sel || sel.getAttribute('data-side') === c.getAttribute('data-side')) {
          if (sel) select(sel, false);
          sel = c; select(c, true);
          return;
        }
        var a = sel, b = c; sel = null; select(a, false);
        if (a.getAttribute('data-pair') === b.getAttribute('data-pair')) {
          [a, b].forEach(function (x) { x.classList.add('is-matched'); x.disabled = true; });
          matched++;
          if (matched === pairs.length) {
            var score = misses === 0 ? 1 : (misses <= Math.ceil(pairs.length / 2) ? 0.5 : 0);
            status.textContent = 'All matched' + (misses ? ' (' + misses + ' miss' + (misses > 1 ? 'es' : '') + ')' : ', first time') + '.';
            if (why) why.hidden = false;
            focusIn(w, status);
            emit(kind, id, score, promptOf(w), 'misses=' + misses, lessonFor(w));
          } else {
            status.textContent = 'A pair. ' + matched + ' of ' + pairs.length + ' matched.';
            focusIn(w, $('.l-chip:not(.is-matched)', colL));     // keyboard flow: on to the next card
          }
        } else {
          misses++;
          status.textContent = 'Not a pair (' + misses + ' miss' + (misses > 1 ? 'es' : '') + ' so far). Try again.';
          [a, b].forEach(function (x) { x.classList.add('is-miss'); setTimeout(function () { x.classList.remove('is-miss'); }, 600); });
        }
      });
    });
  }

  /* ---------- put in order ---------- */
  function initOrder(w) {
    var kind = kindFor(w, 'order');
    var id = itemId(w, 'order');
    tagReview(w);
    var src = $('ol, ul', w);
    if (!src) { markBroken(w, '.l-order needs a list'); return; }
    var items = $$('li', src).map(function (li, i) { return { i: i, html: li.innerHTML }; });
    if (items.length < 2) { markBroken(w, '.l-order needs at least two items'); return; }
    src.hidden = true;
    // Same rule as match: 3+ items never start solved; 2 items are a fair coin flip.
    var solved = function (arr) { return arr.every(function (it, k) { return it.i === k; }); };
    var order = shuffled(items);
    if (items.length >= 3) {
      for (var tries = 0; solved(order) && tries < 10; tries++) order = shuffled(items);
      if (solved(order)) order.push(order.shift());
    }
    var list = el('ol', { class: 'l-order-list' });
    var uid = 'l-ord-' + (++uidN);
    function render() {
      list.innerHTML = '';
      order.forEach(function (it, k) {
        var li = el('li', { 'data-i': it.i });
        var tid = uid + '-' + k;
        li.appendChild(el('span', { class: 'l-order-text', id: tid }, it.html));
        var mv = el('span', { class: 'l-order-moves' });
        // aria-label stays "Move up" (verify.mjs selects on it); aria-labelledby
        // adds the item, so the name is "Move up Hydrogen", not eight bare "Move up".
        var up = el('button', { type: 'button', class: 'l-iconbtn', 'data-move': 'up', id: tid + '-up', 'aria-label': 'Move up', 'aria-labelledby': tid + '-up ' + tid }, ICON.up);
        var dn = el('button', { type: 'button', class: 'l-iconbtn', 'data-move': 'down', id: tid + '-dn', 'aria-label': 'Move down', 'aria-labelledby': tid + '-dn ' + tid }, ICON.down);
        up.disabled = k === 0 || locked; dn.disabled = k === order.length - 1 || locked;
        up.addEventListener('click', function () { move(k, -1); });
        dn.addEventListener('click', function () { move(k, 1); });
        mv.appendChild(up); mv.appendChild(dn); li.appendChild(mv);
        list.appendChild(li);
      });
    }
    var locked = false;
    function move(k, d) {
      var j = k + d; if (j < 0 || j >= order.length || locked) return;
      var t = order[k]; order[k] = order[j]; order[j] = t; render();
      var li = list.children[j];
      var b = li && li.querySelector(d < 0 ? '[data-move="up"]' : '[data-move="down"]');
      if (b && b.disabled) b = li.querySelector(d < 0 ? '[data-move="down"]' : '[data-move="up"]');  // reached an end
      if (b && !b.disabled) b.focus();
    }
    render();
    src.parentNode.insertBefore(list, src.nextSibling);
    var row = el('div', { class: 'l-row' });
    var check = btn('Check order', '');
    row.appendChild(check);
    list.parentNode.insertBefore(row, list.nextSibling);
    var slot = liveSlot();
    row.parentNode.insertBefore(slot, row.nextSibling);
    var why = $('.l-why', w); if (why) why.hidden = true;
    check.addEventListener('click', function () {
      locked = true; render();
      var right = 0;
      $$('li', list).forEach(function (li, k) {
        var ok = parseInt(li.getAttribute('data-i'), 10) === k;
        if (ok) right++;
        li.classList.add(ok ? 'is-correct' : 'is-wrong');
      });
      var score = right === items.length ? 1 : (right * 2 >= items.length ? 0.5 : 0);
      row.remove();
      var v = verdict(kind, score === 1, score === 0.5, slot);
      if (score < 1) {
        var key = el('div', { class: 'l-why l-order-key' });
        key.innerHTML = '<strong>Correct order:</strong><ol>' + items.map(function (it) { return '<li>' + it.html + '</li>'; }).join('') + '</ol>';
        v.parentNode.insertBefore(key, v.nextSibling);
      }
      if (why) why.hidden = false;
      focusIn(w, v);
      emit(kind, id, score, promptOf(w), order.map(function (it) { return text(el('span', null, it.html)); }).join(' → '), lessonFor(w));
    });
  }

  /* ---------- worked example → faded practice ---------- */
  var turnSteps = [];    // every "your turn" step on the page (scored like a recall)
  function initWorked(w) {
    // Steps are the top-level list's own items only: a list inside a step's
    // answer is content, not more steps.
    var ol = $('ol', w);
    var steps = ol ? Array.prototype.filter.call(ol.children, function (c) { return c.tagName === 'LI'; }) : [];
    if (!steps.length) return;
    steps.forEach(function (s) {                    // ids claimed in page order, not when revealed
      if (!s.getAttribute('data-id')) return;
      itemId(s, 'step'); turnSteps.push(s);
      if (!$('.l-answer', s)) markBroken(s, '"your turn" step needs an .l-answer');
    });
    var row = el('div', { class: 'l-row' });
    var nextBtn = btn('Next step', 'is-soft');
    row.appendChild(nextBtn);
    w.appendChild(row);
    var shown = 0;
    function showUpTo(n) {
      steps.forEach(function (s, i) {
        s.hidden = i > n;
        if (i <= n && s.getAttribute('data-id') && !s.getAttribute('data-ready')) turn(s);
      });
      shown = n;
      updateBtn();
    }
    function updateBtn() {
      var waiting = steps.slice(0, shown + 1).some(function (s) { return s.getAttribute('data-id') && !s.getAttribute('data-rated'); });
      if (shown >= steps.length - 1) { row.hidden = true; return; }
      row.hidden = false;
      nextBtn.disabled = !!waiting;
      nextBtn.textContent = waiting ? 'Your turn first' : 'Next step (' + (shown + 2) + ' of ' + steps.length + ')';
    }
    function turn(li) {
      li.setAttribute('data-ready', '1');
      li.classList.add('is-turn');
      var id = li.getAttribute('data-id');
      var ans = $('.l-answer', li);
      if (!ans) { li.setAttribute('data-rated', '1'); return; }     // marked broken at init
      ans.hidden = true;
      if (!$('.l-turn-label', li)) li.insertBefore(el('span', { class: 'l-turn-label', text: 'Your turn' }), li.firstChild);
      var ta = inputBox(li, 'Work this step out yourself first.');
      var r = el('div', { class: 'l-row' });
      var show = btn('Show this step', 'is-soft is-small');
      r.appendChild(show);
      ans.parentNode.insertBefore(r, ans);
      show.addEventListener('click', function () {
        r.remove(); ans.hidden = false;
        ans.parentNode.insertBefore(rateRow(function (score) {
          li.setAttribute('data-rated', '1');
          ta.readOnly = true;
          emit(kindFor(li, 'recall'), id, score, text($('.l-q', li)) || text(li).slice(0, 200), ta.value.trim(), lessonFor(li));
          updateBtn();
        }, 'Did you get this step?'), ans.nextSibling);
        focusIn(w, ans);
      });
    }
    nextBtn.addEventListener('click', function () { if (!nextBtn.disabled) { showUpTo(shown + 1); focusIn(w, steps[shown]); } });
    showUpTo(0);
    w._showAll = function () { showUpTo(steps.length - 1); };
  }

  /* ---------- a small step-through timeline (1.6.0): GSAP's timeline calls, no library ----------
     Scene builders keep the familiar calls: tl.to / from / fromTo / set (targets: an element, a NodeList, an array
     or a selector), vars: duration (0.5), ease ('power1.out', 'power2.inOut', 'sine.out', 'expo.out', 'back.out(1.7)',
     'none'…), stagger, delay, transformOrigin, attr: {…}, and CSS properties (x, y, scale, scaleX, scaleY, rotation,
     opacity, numbers with units, colours). Positions: a number, a label, '<', '>', '+=n', '-=n', '<0.3', '>-0.2',
     'label+=n'. tl.addLabel(name, pos). The state is a pure function of time, so the scrubber and Back land on exact
     frames. GSAP itself is never loaded (its licence is not open source). */
  var EASES = (function () {
    function pw(n) { return { 'in': function (t) { return Math.pow(t, n); }, out: function (t) { return 1 - Math.pow(1 - t, n); },
      inOut: function (t) { return t < 0.5 ? Math.pow(2 * t, n) / 2 : 1 - Math.pow(2 - 2 * t, n) / 2; } }; }
    var E = { power1: pw(2), power2: pw(3), power3: pw(4), power4: pw(5), quad: pw(2), cubic: pw(3), quart: pw(4), quint: pw(5) };
    E.sine = { 'in': function (t) { return 1 - Math.cos(t * Math.PI / 2); }, out: function (t) { return Math.sin(t * Math.PI / 2); }, inOut: function (t) { return (1 - Math.cos(Math.PI * t)) / 2; } };
    E.expo = { 'in': function (t) { return t <= 0 ? 0 : Math.pow(2, 10 * t - 10); }, out: function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
      inOut: function (t) { return t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2; } };
    E.circ = { 'in': function (t) { return 1 - Math.sqrt(1 - t * t); }, out: function (t) { return Math.sqrt(1 - (t - 1) * (t - 1)); },
      inOut: function (t) { return t < 0.5 ? (1 - Math.sqrt(1 - 4 * t * t)) / 2 : (Math.sqrt(1 - Math.pow(-2 * t + 2, 2)) + 1) / 2; } };
    return E;
  })();
  function easeFn(name) {
    if (typeof name === 'function') return name;
    var m = /^(\w+?)(?:\.(in|out|inOut))?(?:\((-?[\d.]+)\))?$/.exec(String(name || 'power1.out'));
    if (!m || m[1] === 'none' || m[1] === 'linear') return function (t) { return t; };
    if (m[1] === 'back') {
      var c = m[3] ? +m[3] : 1.70158, dir = m[2] || 'out';
      if (dir === 'in') return function (t) { return (c + 1) * t * t * t - c * t * t; };
      if (dir === 'out') return function (t) { var u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
      return function (t) { var c2 = c * 1.525; return t < 0.5 ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2 : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2; };
    }
    var fam = EASES[m[1]];
    return fam ? fam[m[2] || 'out'] : EASES.power1.out;
  }
  var colorCtx = null;
  function parseVal(v) {
    if (typeof v === 'number') return { n: v, u: '' };
    var s = String(v).trim(), m = /^(-?[\d.]+(?:e-?\d+)?)([a-z%]*)$/i.exec(s);
    if (m) return { n: parseFloat(m[1]), u: m[2] };
    if (/^(#|rgb|hsl)|^[a-z]+$/i.test(s)) {
      colorCtx = colorCtx || document.createElement('canvas').getContext('2d');
      colorCtx.fillStyle = '#010203'; colorCtx.fillStyle = s; var f = colorCtx.fillStyle;
      if (f !== '#010203' || /^#010203$/i.test(s)) {
        if (f.charAt(0) === '#') return { c: [parseInt(f.slice(1, 3), 16), parseInt(f.slice(3, 5), 16), parseInt(f.slice(5, 7), 16), 1] };
        var p = f.match(/[\d.]+/g); if (p) return { c: [+p[0], +p[1], +p[2], p[3] != null ? +p[3] : 1] };
      }
    }
    return { s: s };
  }
  function mixVal(a, b, e) {
    if (a.c && b.c) { var o = a.c.map(function (x, i) { return x + (b.c[i] - x) * e; }); return 'rgba(' + Math.round(o[0]) + ',' + Math.round(o[1]) + ',' + Math.round(o[2]) + ',' + (+o[3].toFixed(3)) + ')'; }
    if (a.n != null && b.n != null) return { n: a.n + (b.n - a.n) * e, u: b.u || a.u };
    return e < 1 ? (a.s != null ? a.s : a) : (b.s != null ? b.s : b);
  }
  var TFK = { x: 'x', y: 'y', rotation: 'rotation', rotate: 'rotation', scale: 'scale', scaleX: 'scaleX', scaleY: 'scaleY' };
  var NOT_PROPS = { duration: 1, ease: 1, stagger: 1, delay: 1, transformOrigin: 1, attr: 1, onComplete: 1, onStart: 1, onUpdate: 1, immediateRender: 1, overwrite: 1, clearProps: 1, repeat: 1, yoyo: 1 };
  var UNITLESS = { opacity: 1, zIndex: 1, fontWeight: 1, lineHeight: 1, flexGrow: 1, flexShrink: 1, fillOpacity: 1, strokeOpacity: 1 };
  function makeTimeline() {
    var tweens = [], labels = {}, lastStart = 0, lastEnd = 0, time = 0, raf = 0, playing = false, target = null, cbs = {}, keys = [], keyMap = new Map();
    var isSvg = function (el) { return typeof SVGElement !== 'undefined' && el instanceof SVGElement; };
    function targets(t) {
      if (!t) return [];
      if (typeof t === 'string') return Array.prototype.slice.call(document.querySelectorAll(t));
      if (t.length != null && !t.nodeType) return Array.prototype.slice.call(t).filter(Boolean);
      return [t];
    }
    function keyOf(el, k) {
      var m = keyMap.get(el); if (!m) { m = {}; keyMap.set(el, m); }
      if (!m[k]) { m[k] = { el: el, k: k, list: [], init: readNow(el, k) }; keys.push(m[k]); }
      return m[k];
    }
    function tf(el) { return el.__ltf || (el.__ltf = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, origin: null }); }
    function readNow(el, k) {
      if (k.indexOf('attr:') === 0) return parseVal(el.getAttribute(k.slice(5)) || 0);
      if (TFK[k]) { var t = tf(el); return { n: k === 'scale' ? t.scaleX : t[TFK[k]], u: '' }; }
      var cs = getComputedStyle(el), v = el.style[k] || cs[k];
      return parseVal(v === '' || v == null ? 0 : v);
    }
    function valueAt(K, T, upto) {   // the value of key K at time T from its tweens (only those added before `upto`)
      var list = upto == null ? K.list : K.list.slice(0, upto), best = null;
      list.forEach(function (tw) { if (tw.start <= T + 1e-9 && (!best || tw.start >= best.start)) best = tw; });
      if (!best) { var first = null; list.forEach(function (tw) { if (!first || tw.start < first.start) first = tw; }); return first && first.isFrom ? first.from : K.init; }
      var p = best.dur > 0 ? Math.min(1, Math.max(0, (T - best.start) / best.dur)) : 1;
      return mixVal(best.from, best.to, best.ease(p));
    }
    function fmt(k, v) { if (typeof v === 'string') return v; if (v.n == null) return v.s; return v.n + (v.u || (UNITLESS[k] || k.indexOf('attr:') === 0 ? '' : 'px')); }
    function render(T) {
      var dirty = [];
      keys.forEach(function (K) {
        var v = valueAt(K, T), el = K.el, k = K.k;
        if (k.indexOf('attr:') === 0) { el.setAttribute(k.slice(5), typeof v === 'string' ? v : v.n != null ? v.n + (v.u || '') : v.s); return; }
        if (TFK[k]) {
          var t = tf(el), n = typeof v === 'string' ? parseFloat(v) : v.n;
          if (k === 'scale') { t.scaleX = n; t.scaleY = n; } else t[TFK[k]] = n;
          if (dirty.indexOf(el) < 0) dirty.push(el); return;
        }
        el.style[k] = fmt(k, v);
      });
      dirty.forEach(function (el) {
        var t = tf(el);
        if (isSvg(el)) { el.style.transformBox = 'fill-box'; el.style.transformOrigin = t.origin || '0 0'; }
        else if (t.origin) el.style.transformOrigin = t.origin;
        el.style.transform = 'translate(' + t.x + 'px,' + t.y + 'px) rotate(' + t.rotation + 'deg) scale(' + t.scaleX + ',' + t.scaleY + ')';
      });
    }
    function duration() { var d = 0; tweens.forEach(function (tw) { d = Math.max(d, tw.start + tw.dur); }); Object.keys(labels).forEach(function (l) { d = Math.max(d, labels[l]); }); return d; }
    function where(pos) {
      var D = duration();
      if (pos == null) return D;
      if (typeof pos === 'number') return pos;
      var s = String(pos), m;
      if ((m = /^([<>])(-?[\d.]+)?$/.exec(s))) return (m[1] === '<' ? lastStart : lastEnd) + (m[2] ? +m[2] : 0);
      if ((m = /^([+-])=([\d.]+)$/.exec(s))) return D + (m[1] === '+' ? 1 : -1) * +m[2];
      if ((m = /^([\w-]+)(?:([+-])=([\d.]+))?$/.exec(s)) && labels[m[1]] != null) return labels[m[1]] + (m[2] ? (m[2] === '+' ? 1 : -1) * +m[3] : 0);
      return D;
    }
    function add(kind, tg, fromVars, toVars, pos) {
      var els = targets(tg), vars = toVars || fromVars || {}, at = Math.max(0, where(pos)) + (+vars.delay || 0);
      var dur = kind === 'set' ? 0 : (vars.duration != null ? +vars.duration : 0.5), ez = easeFn(vars.ease);
      var stag = vars.stagger && typeof vars.stagger === 'object' ? +vars.stagger.each || 0 : +vars.stagger || 0;
      var props = {}; Object.keys(vars).forEach(function (k) { if (!NOT_PROPS[k]) props[k] = vars[k]; });
      if (vars.attr) Object.keys(vars.attr).forEach(function (a) { props['attr:' + a] = vars.attr[a]; });
      if (kind === 'from' || kind === 'fromTo') { var fv = kind === 'from' ? toVars || fromVars : fromVars; if (fv.attr) Object.keys(fv.attr).forEach(function (a) { if (!('attr:' + a in props)) props['attr:' + a] = null; }); }
      var first = Infinity, last = at;
      els.forEach(function (el, i) {
        var st = at + i * stag;
        if (vars.transformOrigin) tf(el).origin = vars.transformOrigin;
        Object.keys(props).forEach(function (k) {
          var K = keyOf(el, k), before = valueAt(K, st), tw = { start: st, dur: dur, ease: ez, isFrom: kind === 'from' || kind === 'fromTo' };
          var get = function (o) { return k.indexOf('attr:') === 0 ? (o.attr || {})[k.slice(5)] : o[k]; };
          if (kind === 'from') { tw.from = parseVal(get(fromVars)); tw.to = before; }
          else if (kind === 'fromTo') { tw.from = parseVal(get(fromVars) != null ? get(fromVars) : (before.n != null ? before.n + before.u : before.s)); tw.to = parseVal(get(toVars)); }
          else { tw.from = before; tw.to = parseVal(get(vars)); }
          if (tw.from.n != null && tw.to.n != null && !tw.to.u && tw.from.u) tw.to.u = tw.from.u;
          K.list.push(tw); tweens.push(tw);
        });
        first = Math.min(first, st); last = Math.max(last, st + dur);
      });
      lastStart = first === Infinity ? at : first; lastEnd = last;
      return api;
    }
    function tick(now) {
      if (!playing) return;
      var dt = Math.min(0.1, (now - (tick.prev || now)) / 1000); tick.prev = now;
      var D = duration(), stopAt = target != null ? target : D;
      time = Math.min(stopAt, time + dt);
      render(time); if (cbs.onUpdate) cbs.onUpdate();
      if (time >= stopAt - 1e-6) { playing = false; raf = 0; var done = target == null; target = null; if (done && cbs.onComplete) cbs.onComplete(); return; }
      raf = requestAnimationFrame(tick);
    }
    function start() { if (playing) return; playing = true; tick.prev = 0; raf = requestAnimationFrame(tick); }
    var api = {
      to: function (t, v, pos) { return add('to', t, null, v, pos); },
      from: function (t, v, pos) { return add('from', t, v, null, pos); },
      fromTo: function (t, f, v, pos) { return add('fromTo', t, f, v, pos); },
      set: function (t, v, pos) { return add('set', t, null, v, pos); },
      addLabel: function (name, pos) { labels[name] = where(pos); return api; },
      labels: labels,
      duration: function () { return duration(); },
      time: function (t) { if (t == null) return time; time = Math.max(0, Math.min(duration(), t)); render(time); if (cbs.onUpdate) cbs.onUpdate(); return api; },
      progress: function (p) { var D = duration() || 1; if (p == null) return time / D; return api.time(p * D); },
      seek: function (t) { return api.time(typeof t === 'string' ? where(t) : t); },
      pause: function (t) { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; target = null; if (t != null) api.seek(t); return api; },
      play: function (t) { if (t != null) api.seek(t); target = null; if (time >= duration()) return api; start(); return api; },
      resume: function () { return api.play(); },
      tweenTo: function (t) { target = typeof t === 'string' ? where(t) : t; if (target <= time) { api.time(target); target = null; return api; } start(); return api; },
      paused: function () { return !playing; },
      isActive: function () { return playing; },
      eventCallback: function (name, fn) { cbs[name] = fn; return api; },
      kill: function () { api.pause(); tweens = []; keys = []; return api; },
    };
    return api;
  }

  /* ---------- step-through scene (built-in timeline or CSS states) ---------- */
  var sceneBuilders = {};
  var sceneInits = {};
  function scene(id, builder) {
    sceneBuilders[id] = builder;
    if (sceneInits[id]) warn('Learned.scene("' + id + '") registered after the scene was built; register it before DOMContentLoaded');
  }
  function initScene(w) {
    var id = w.getAttribute('data-id') || ('scene-' + (++autoN));
    sceneInits[id] = true;
    var stepsEl = $('.l-steps', w);
    var steps = stepsEl ? $$('li', stepsEl) : [];
    var n = Math.max(steps.length, 1);
    var bar = el('div', { class: 'l-scene-bar' });
    var prev = el('button', { type: 'button', class: 'l-iconbtn', 'aria-label': 'Previous step' }, ICON.prev);
    var play = el('button', { type: 'button', class: 'l-playbtn', 'aria-label': 'Play' }, ICON.play);
    var next = el('button', { type: 'button', class: 'l-iconbtn', 'aria-label': 'Next step' }, ICON.next);
    var scrub = el('input', { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Scrub the animation' });
    var count = el('span', { class: 'l-scene-count', text: '1 / ' + n });
    var live = el('p', { class: 'l-scene-live', 'aria-live': 'polite' });
    [prev, play, next, scrub, count].forEach(function (x) { bar.appendChild(x); });
    var anchor = $('.l-stage', w) || w.firstElementChild;
    while (anchor && anchor.parentNode !== w) anchor = anchor.parentNode;
    var stepsTop = stepsEl; while (stepsTop && stepsTop.parentNode !== w) stepsTop = stepsTop.parentNode;
    if (anchor && anchor !== stepsTop) w.insertBefore(bar, anchor.nextSibling); else w.insertBefore(bar, stepsTop || null);
    w.appendChild(live);

    var builder = sceneBuilders[id];
    var cur = 0, playing = false, timer = null, tl = null, times = [];

    function paint(i) {
      cur = i;
      steps.forEach(function (s, k) { s.classList.toggle('is-on', k === i); s.classList.toggle('is-past', k < i); });
      for (var k = 1; k <= n; k++) w.classList.toggle('is-step-' + k, k === i + 1);
      count.textContent = (i + 1) + ' / ' + n;
      if (steps[i]) live.textContent = text(steps[i]);
      prev.disabled = i === 0;
      next.disabled = i === n - 1;
    }
    function setPlaying(p) {
      playing = p;
      play.innerHTML = p ? ICON.pause : ICON.play;
      play.setAttribute('aria-label', p ? 'Pause' : 'Play');
    }

    if (builder) {
      /* Label sK marks the moment the stage shows state K (add it AFTER the
         tweens that lead there; s1 is usually 0). Caption K is highlighted
         while the playhead moves toward sK. */
      tl = makeTimeline();
      try { builder(tl, w); } catch (e) { if (global.console) console.error('learned: scene builder "' + id + '" failed', e); }
      var dur = tl.duration() || 1;
      var missing = 0;
      times = range(n).map(function (k) {
        var t = tl.labels['s' + (k + 1)];
        if (typeof t !== 'number') { missing++; return n > 1 ? (dur * k) / (n - 1) : 0; }
        return t;
      });
      if (missing) warn('scene "' + id + '": ' + missing + ' of ' + n + ' step labels (s1..s' + n + ') missing; spacing them evenly');
      var stepAt = function (t) { for (var k = 0; k < n; k++) if (times[k] >= t - 1e-3) return k; return n - 1; };
      tl.eventCallback('onUpdate', function () {
        scrub.value = String(Math.round(tl.progress() * 1000));
        var i = stepAt(tl.time()); if (i !== cur) paint(i);
      });
      tl.eventCallback('onComplete', function () { setPlaying(false); });
      var stopTimer = function () { if (timer) { clearInterval(timer); timer = null; } };
      var goStep = function (i, animate) {
        i = Math.max(0, Math.min(n - 1, i));
        if (animate && !reduced && i > cur) tl.tweenTo(times[i]);
        else tl.pause(times[i]);
        paint(i);
        scrub.value = String(Math.round(tl.progress() * 1000));
      };
      prev.addEventListener('click', function () { stopTimer(); tl.pause(); setPlaying(false); goStep(cur - 1, false); });
      next.addEventListener('click', function () { stopTimer(); tl.pause(); setPlaying(false); goStep(cur + 1, true); });
      play.addEventListener('click', function () {
        if (playing) { tl.pause(); stopTimer(); setPlaying(false); return; }
        if (tl.progress() >= 1 || cur >= n - 1) { tl.pause(0); paint(0); }
        setPlaying(true);
        if (reduced) {
          timer = setInterval(function () {
            if (cur >= n - 1) { stopTimer(); setPlaying(false); return; }
            goStep(cur + 1, false);
          }, 2600);
        } else tl.play();
      });
      scrub.addEventListener('input', function () { stopTimer(); tl.pause(); setPlaying(false); tl.progress(scrub.value / 1000); });
      steps.forEach(function (s, k) { s.addEventListener('click', function () { stopTimer(); tl.pause(); setPlaying(false); goStep(k, false); }); });
      tl.pause(0);
      paint(0);
      w._timeline = tl;
      w._go = function (k) { goStep(k, false); };
    } else {
      scrub.max = String(n - 1); scrub.step = '1';
      var goCss = function (i) { i = Math.max(0, Math.min(n - 1, i)); scrub.value = String(i); paint(i); };
      prev.addEventListener('click', function () { goCss(cur - 1); });
      next.addEventListener('click', function () { goCss(cur + 1); });
      scrub.addEventListener('input', function () { goCss(parseInt(scrub.value, 10)); });
      play.addEventListener('click', function () {
        if (playing) { clearInterval(timer); timer = null; setPlaying(false); return; }
        if (cur >= n - 1) goCss(0);
        setPlaying(true);
        timer = setInterval(function () {
          if (cur >= n - 1) { clearInterval(timer); timer = null; setPlaying(false); return; }
          goCss(cur + 1);
        }, reduced ? 2600 : 2000);
      });
      steps.forEach(function (s, k) { s.addEventListener('click', function () { goCss(k); }); });
      goCss(0);
      w._go = goCss;
    }
  }

  /* ---------- audio player with chapters ---------- */
  function initAudio(w) {
    var src = w.getAttribute('data-src');
    var key = w.getAttribute('data-key') || (src || '').split('/').pop().replace(/\.[a-z0-9]+$/i, '');
    var title = w.getAttribute('data-title') || 'Listen to this lesson';
    w.innerHTML = '';
    var head = el('div', { class: 'l-audio-head' });
    var play = el('button', { type: 'button', class: 'l-playbtn', 'aria-label': 'Play audio', disabled: 'disabled' }, ICON.play);
    var info = el('div');
    info.appendChild(el('div', { class: 'l-audio-title', text: title }));
    var metaEl = el('div', { class: 'l-audio-meta', text: 'Checking for audio…' });
    info.appendChild(metaEl);
    head.appendChild(play); head.appendChild(info);
    w.appendChild(head);
    if (!src) { metaEl.textContent = 'No audio for this lesson.'; return; }

    if ((global.LEARNED_AUDIO || {})[key]) { build(global.LEARNED_AUDIO[key]); return; }  // inlined (publish)
    var chaptersUrl = src.replace(/\.[a-z0-9]+$/i, '') + '.chapters.js';
    var s = doc.createElement('script');
    s.src = chaptersUrl;
    s.onerror = function () {
      metaEl.textContent = 'Audio is still being made. Reload in a few minutes.';
      w.classList.add('is-pending');
    };
    s.onload = function () {
      var data = (global.LEARNED_AUDIO || {})[key];
      if (!data) { metaEl.textContent = 'Audio data missing for "' + key + '".'; return; }
      build(data);
    };
    doc.head.appendChild(s);

    function build(data) {
      var chapters = data.chapters || [];
      var audio = el('audio', { preload: 'metadata' });
      audio.src = src;
      w.appendChild(audio);
      play.disabled = false;
      var castN = (data.cast || []).length;
      metaEl.textContent = mmss(data.duration) + ' · ' + chapters.length + ' chapters' + (castN > 1 ? ' · ' + castN + ' voices' : '');
      w.appendChild(voiceStage(audio, data));
      var track = el('div', { class: 'l-audio-track' });
      var t0 = el('span', { class: 'l-audio-time', text: '0:00' });
      var bar = el('input', { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Seek' });
      var t1 = el('span', { class: 'l-audio-time', text: mmss(data.duration) });
      var speeds = [1, 1.25, 1.5, 0.85], si = 0;
      var spd = el('button', { type: 'button', class: 'l-speed', 'aria-label': 'Playback speed', text: '1×' });
      [t0, bar, t1, spd].forEach(function (x) { track.appendChild(x); });
      w.appendChild(track);
      var list = el('ul', { class: 'l-chapters' });
      chapters.forEach(function (c) {
        var li = el('li');
        var b = el('button', { type: 'button' }, '<span class="t">' + mmss(c.t) + '</span><span></span>');
        b.lastChild.textContent = c.label;
        b.addEventListener('click', function () { audio.currentTime = c.t; audio.play(); });
        li.appendChild(b); list.appendChild(li);
      });
      if (chapters.length) w.appendChild(list);
      var POS = 'learned:audio:' + COURSE + ':' + key;
      audio.addEventListener('loadedmetadata', function () {
        var p = parseFloat(readStore(POS) || '0');
        if (p > 5 && p < audio.duration - 5) audio.currentTime = p;
      });
      audio.addEventListener('error', function () { metaEl.textContent = 'Audio failed to load.'; play.disabled = true; });
      play.addEventListener('click', function () { if (audio.paused) audio.play(); else audio.pause(); });
      audio.addEventListener('play', function () { play.innerHTML = ICON.pause; play.setAttribute('aria-label', 'Pause audio'); });
      audio.addEventListener('pause', function () { play.innerHTML = ICON.play; play.setAttribute('aria-label', 'Play audio'); writeStore(POS, String(audio.currentTime)); });
      spd.addEventListener('click', function () { si = (si + 1) % speeds.length; audio.playbackRate = speeds[si]; spd.textContent = speeds[si] + '×'; });
      bar.addEventListener('input', function () { if (audio.duration) audio.currentTime = (bar.value / 1000) * audio.duration; });
      var items = $$('li', list);
      audio.addEventListener('timeupdate', function () {
        var d = audio.duration || data.duration || 1;
        bar.value = String(Math.round((audio.currentTime / d) * 1000));
        t0.textContent = mmss(audio.currentTime);
        var i = -1; chapters.forEach(function (c, k) { if (audio.currentTime >= c.t) i = k; });
        items.forEach(function (li, k) { li.classList.toggle('is-playing', k === i); });
      });
    }
  }

  /* ---------- voice stage (1.4): live waves for narration, one colour per voice ----------
     Learned.voice(audio, data) → element. `data` is the narration's chapters.js record: audio.py 1.2 writes
     data.env (loudness + tone per speaker, 25 fps), data.cast and data.lines, so the waves follow each voice's
     highs and lows and the speaking host lights up, offline and on file:// pages. Older audio without env gets
     a gentle synthetic wave while playing. Drawn on a canvas; the card is always dark, like a recording deck. */
  /* Every voice draws the same silk ribbon (1.5.2) in its own colour, each with its own lilt: the second voice
     folds a little wider and flows the other way, so the two hosts read as one family yet never as one blur.
     ribbon  a silk band that swells with loudness; brighter tone = tighter folds (the default for every voice)
     pulse   a recorder's bar trace: the real level of the last ~3 s scrolling left, newest at the right
     beads   a string of glowing beads that bounce on the level
     A cast member can pick another with "wave". Every style reads the same level (0-1) and tone (0-1). */
  var WAVE_ORDER = ['ribbon'];
  var WAVES = {
    ribbon: function (ctx, ln, s, f) {
      var alt = ln.k % 2, dir = alt ? -1 : 1, off = ln.k * 1.9;     // each voice's lilt: wider folds, flowing the other way
      var a = ln.h * 0.44 * (0.06 + 0.94 * Math.min(1, s.l * 1.25)), freq = (1.1 + s.t * 3.2) * (alt ? 0.8 : 1), w = ln.w, d = ln.dpr;
      var top = [], bot = [], ph = f.phase * dir + off;
      for (var px = 0; px <= w; px += 3 * d) {
        var u = px / w, taper = Math.pow(Math.sin(Math.PI * u), alt ? 1.05 : 1.3);
        var y1 = Math.sin(u * freq * Math.PI * 2 + ph) * 0.8 + 0.2 * Math.sin(u * (alt ? 9 : 13) + ph * 2.1);
        var y2 = Math.sin(u * freq * Math.PI * 2 + ph * 0.7 + 1.2) * 0.8 + 0.2 * Math.sin(u * (alt ? 8 : 11) - ph * 1.6);
        top.push([px, ln.mid - a * taper * (0.55 + 0.45 * y1)]); bot.push([px, ln.mid + a * taper * (0.55 + 0.45 * y2)]);
      }
      var gr = ctx.createLinearGradient(0, ln.mid - a, 0, ln.mid + a);
      gr.addColorStop(0, ln.col); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, ln.col);
      ctx.beginPath(); top.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      for (var i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath(); ctx.globalAlpha = 0.18 + 0.5 * Math.min(1, s.l * 1.6); ctx.fillStyle = gr;
      ctx.shadowColor = ln.col; ctx.shadowBlur = (8 + 16 * s.l) * d; ctx.fill();
      [top, bot].forEach(function (edge) {
        ctx.beginPath(); edge.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
        ctx.globalAlpha = 0.5 + 0.5 * Math.min(1, s.l * 2); ctx.strokeStyle = ln.col; ctx.lineWidth = 1.4 * d; ctx.stroke();
      });
      ctx.globalAlpha = 0.35; ctx.shadowBlur = 0; ctx.fillStyle = ln.col; ctx.fillRect(0, ln.mid - 0.5 * d, w, d);
    },
    pulse: function (ctx, ln, s, f) {
      var d = ln.dpr, bw = 4 * d, gap = 3 * d, nb = Math.max(8, Math.floor(ln.w / (bw + gap))), step = 3 / nb;
      ctx.shadowColor = ln.col;
      for (var b = 0; b < nb; b++) {
        var back = (nb - 1 - b) * step, v = back === 0 ? s : f.hist(back);
        if (f.t - back < 0) v = { l: 0, t: 0.4 };
        var hgt = Math.max(1.5 * d, ln.h * 0.84 * Math.min(1, v.l * 1.2)), x = b * (bw + gap) + gap / 2;
        var age = b / (nb - 1);                                         // older bars fade to the left
        ctx.globalAlpha = 0.18 + 0.82 * Math.pow(age, 1.6);
        ctx.fillStyle = v.t > 0.62 ? 'rgba(255,255,255,0.92)' : ln.col;  // brighter tone shows as a white-hot bar
        ctx.shadowBlur = b === nb - 1 ? 14 * d : 0;
        var r = Math.min(bw / 2, hgt / 2), y = ln.mid - hgt / 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, bw, hgt, r); else ctx.rect(x, y, bw, hgt);
        ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = f.playing ? 0.9 : 0.4; ctx.fillStyle = ln.col;
      ctx.fillRect(ln.w - 1.5 * d, ln.top + 4 * d, 1.5 * d, ln.h - 8 * d);   // the record head
    },
    beads: function (ctx, ln, s, f) {
      var d = ln.dpr, nb = 28, a = ln.h * 0.4 * Math.min(1, s.l * 1.3), freq = 1 + s.t * 2.5;
      ctx.fillStyle = ln.col; ctx.shadowColor = ln.col;
      for (var i = 0; i < nb; i++) {
        var u = (i + 0.5) / nb, taper = Math.sin(Math.PI * u);
        var y = ln.mid + a * taper * Math.sin(u * freq * Math.PI * 2 + f.phase * 1.3);
        ctx.globalAlpha = 0.35 + 0.65 * taper * Math.min(1, s.l * 2 + 0.2);
        ctx.shadowBlur = 8 * d * s.l;
        ctx.beginPath(); ctx.arc(u * ln.w, y, (1.6 + 2.4 * taper * s.l) * d, 0, Math.PI * 2); ctx.fill();
      }
    },
  };
  var ENV_ABC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  function voiceStage(audio, data, o) {
    o = o || {};
    data = data || {};
    var cast = (data.cast && data.cast.length) ? data.cast : [{ id: 'A', name: o.name || 'Narrator' }];
    var env = data.env || null, fps = (env && env.fps) || 25, lines = data.lines || [];
    var dec = {};
    cast.forEach(function (c) {
      var w = env && env.who && env.who[c.id];
      dec[c.id] = w ? { lvl: w.lvl, tone: w.tone } : null;
    });
    var at = function (str, i) { if (!str || i < 0 || i >= str.length) return 0; var v = ENV_ABC.indexOf(str.charAt(i)); return v < 0 ? 0 : v / 63; };
    var wrap = el('div', { class: 'l-voice' + (cast.length > 1 ? ' is-duo' : ''), 'data-voices': String(cast.length) });
    var top = el('div', { class: 'l-voice-top' });
    var castEl = el('div', { class: 'l-voice-cast' });
    var chips = {};
    cast.forEach(function (c, i) {
      var ch = el('span', { class: 'l-voice-chip', 'data-who': c.id, 'data-n': String(i + 1) });
      ch.appendChild(el('i', { 'aria-hidden': 'true' }));
      ch.appendChild(el('span', { text: c.name || c.id }));
      castEl.appendChild(ch); chips[c.id] = ch;
    });
    var live = el('span', { class: 'l-voice-live', text: o.label || (cast.length > 1 ? 'Conversation' : 'Narration') });
    top.appendChild(castEl); top.appendChild(live);
    var cv = el('canvas', { class: 'l-voice-canvas', 'aria-hidden': 'true' });
    wrap.appendChild(top); wrap.appendChild(cv);
    var ctx = cv.getContext('2d');
    var cols = cast.map(function (c, i) { return token('--voice-' + (i + 1)) || ['#7fe6ff', '#c2a8ff', '#7dffc4', '#ffb37f'][i % 4]; });
    var sm = cast.map(function () { return { l: 0, t: 0.4 }; });
    var styles = cast.map(function (c, i) { return c.wave || WAVE_ORDER[i % WAVE_ORDER.length]; });
    wrap.setAttribute('data-waves', styles.join(' '));
    var phase = 0, last = 0, raf = 0;
    function size() {
      var r = cv.getBoundingClientRect(), dpr = Math.min(global.devicePixelRatio || 1, 2);
      var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      return { w: w, h: h, dpr: dpr };
    }
    function levels(t, playing) {
      var i = Math.floor(t * fps);
      return cast.map(function (c, k) {
        var d = dec[c.id];
        if (d) return { l: at(d.lvl, i), t: at(d.tone, i) };
        if (!playing) return { l: 0, t: 0.4 };
        var speaking = !lines.length || lines.some(function (x) { return x.who === c.id && t >= x.t && t <= x.t + x.d; });
        return speaking ? { l: 0.35 + 0.3 * Math.abs(Math.sin(t * 7.3 + k) * Math.sin(t * 3.1)), t: 0.45 } : { l: 0, t: 0.4 };
      });
    }
    function draw(now) {
      var playing = audio && !audio.paused && !audio.ended;
      var t = audio ? (audio.currentTime || 0) : 0;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016; last = now;
      if (playing && !reduced) phase += dt * 2.4;
      var L = levels(t, playing);
      var g = size(), w = g.w, h = g.h;
      ctx.clearRect(0, 0, w, h);
      var active = null, best = 0.06, n = cast.length, laneH = h / n;
      cast.forEach(function (c, k) {
        var tgt = L[k], s = sm[k];
        if (playing) { s.l += (tgt.l - s.l) * (tgt.l > s.l ? 0.45 : 0.12); s.t += (tgt.t - s.t) * 0.15; }   // fast attack, slow release
        else { s.l = tgt.l; s.t = tgt.t; }                       // paused or scrubbed: show that moment exactly
        if (s.l > best) { best = s.l; active = c.id; }
        var lane = { top: k * laneH, h: laneH, mid: k * laneH + laneH / 2, w: w, dpr: g.dpr, col: cols[k], k: k };
        var draw1 = WAVES[styles[k]] || WAVES.ribbon;
        ctx.save(); ctx.beginPath(); ctx.rect(0, lane.top, w, lane.h); ctx.clip();
        draw1(ctx, lane, s, { t: t, phase: phase, playing: playing, hist: function (dtBack) { return levels(Math.max(0, t - dtBack), true)[k]; } });
        ctx.restore();
      });
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      Object.keys(chips).forEach(function (id) { chips[id].classList.toggle('is-speaking', id === active && playing); });
      wrap.classList.toggle('is-live', !!playing);
      if (playing) raf = global.requestAnimationFrame(draw); else raf = 0;
    }
    function kick() { if (!raf) raf = global.requestAnimationFrame(draw); }
    if (audio) {
      ['play', 'playing', 'seeked', 'timeupdate'].forEach(function (ev) { audio.addEventListener(ev, kick); });
      ['pause', 'ended'].forEach(function (ev) { audio.addEventListener(ev, function () { global.requestAnimationFrame(draw); }); });
    }
    if (global.ResizeObserver) new ResizeObserver(function () { draw(performance.now()); }).observe(cv);
    setTimeout(function () { draw(performance.now()); }, 0);
    wrap._draw = draw; wrap._audio = audio;   // for probes
    return wrap;
  }

  /* ---------- video + outside-tool link cards ---------- */
  function initLinks(box) {
    var rank = 0;
    $$('.l-link', box).forEach(function (a) {
      var kind = a.getAttribute('data-kind') || 'video';
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
      if ($('.l-link-icon', a)) return;
      var icon = el('span', { class: 'l-link-icon', 'aria-hidden': 'true' }, kind === 'tool' ? ICON.tool : ICON.video);
      if (kind === 'video') icon.appendChild(el('span', { class: 'l-link-rank', text: String(++rank) }));
      a.insertBefore(icon, a.firstChild);
      if (a.hasAttribute('data-pick')) a.appendChild(el('span', { class: 'l-link-badge', text: 'Start here' }));
      else if (a.hasAttribute('data-long')) a.appendChild(el('span', { class: 'l-link-badge is-long', text: 'Long' }));
    });
  }

  /* ---------- hands-on checklist (local only) ---------- */
  function initDo(list) {
    var key = 'learned:do:' + COURSE + ':' + LESSON + ':' + (list.getAttribute('data-id') || 'do');
    var saved = {};
    try { saved = JSON.parse(readStore(key) || '{}') || {}; } catch (e) { saved = {}; }
    $$('li', list).forEach(function (li, i) {
      if ($('input', li)) return;
      var cb = el('input', { type: 'checkbox', 'aria-label': text(li).slice(0, 200) || 'Step ' + (i + 1) + ' done' });
      var body = el('div'); while (li.firstChild) body.appendChild(li.firstChild);
      li.appendChild(cb); li.appendChild(body);
      if (saved[i]) { cb.checked = true; li.classList.add('is-done'); }
      cb.addEventListener('change', function () { saved[i] = cb.checked; li.classList.toggle('is-done', cb.checked); writeStore(key, JSON.stringify(saved)); });
    });
  }

  /* ---------- glossary popovers ---------- */
  function initDfn(d) {
    var def = d.getAttribute('title');
    if (!def) return;
    d.removeAttribute('title');
    d.setAttribute('tabindex', '0');
    d.setAttribute('role', 'button');
    d.setAttribute('aria-label', text(d) + ': ' + def);
    var pop = null;
    function close() { if (pop) { pop.remove(); pop = null; } }
    d.addEventListener('click', function (e) {
      e.stopPropagation();
      if (pop) { close(); return; }
      $$('.l-pop').forEach(function (p) { p.remove(); });
      pop = el('span', { class: 'l-pop', role: 'tooltip', text: def });
      d.appendChild(pop);
      var r = pop.getBoundingClientRect();
      if (r.right > global.innerWidth - 8) pop.style.left = Math.min(0, global.innerWidth - 8 - r.right) + 'px';
    });
    d.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.click(); } if (e.key === 'Escape') close(); });
    doc.addEventListener('click', close);
  }

  /* ---------- glossary page filter ---------- */
  function initGlossFilter(input) {
    var terms = $$('.l-term');
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      terms.forEach(function (t) { t.hidden = q && text(t).toLowerCase().indexOf(q) < 0; });
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; input.dispatchEvent(new Event('input')); } });
  }

  /* =================================================================
     Finish screen: pretest vs now, what to revisit, Finish, Copy
     ================================================================= */
  /* What counts (learned.py recap/status/index use the same rule):
     - "Now" is this lesson's own scored items (mcq, recall, match, order and
       "your turn" steps), first attempt per item, out of how many the page
       has, answered or not. Pretest, explanations and broken items are out.
     - Items inside .l-review are reviews of the source lesson: they never
       count in "Now" and get their own "review" line. */
  function answerable(scope) {
    return $$('.l-mcq, .l-recall, .l-explain, .l-match, .l-order', scope)
      .concat(turnSteps.filter(function (s) { return !scope || scope.contains(s); }))
      .filter(function (x) { return !x.classList.contains('is-broken') && !x.closest('.l-finish'); })
      .sort(byPosition);
  }
  function resultFor(x) {
    var id = x.getAttribute('data-id');
    return x.closest('.l-pretest') ? pre[id] : results[lessonFor(x) + ':' + id];
  }
  function scoredItems(review) {
    return answerable().filter(function (x) {
      return !x.closest('.l-pretest') && !x.classList.contains('l-explain') && !!reviewHost(x) === review;
    });
  }
  function initFinish(w) {
    var stats = el('div', { class: 'l-stats' });
    var revLine = el('p', { class: 'l-small l-review-score' });
    var revisit = el('div', { class: 'l-revisit' });
    var ideas = el('div', { class: 'l-ideas' });
    var reco = el('div', { class: 'l-reco', role: 'note' }); reco.hidden = true;
    var row = el('div', { class: 'l-row' });
    var finish = btn('Finish lesson', '');
    var copy = btn('Copy results for Claude', 'is-ghost');
    row.appendChild(finish); row.appendChild(copy);
    var note = el('p', { class: 'l-finish-note' });
    var copyBox = el('details', { class: 'l-copybox' });
    copyBox.innerHTML = '<summary>Show results text</summary>';
    var ta = el('textarea', { readonly: 'readonly', 'aria-label': 'Results text to paste to Claude' });
    copyBox.appendChild(ta);
    w.appendChild(stats); w.appendChild(revLine); w.appendChild(ideas); w.appendChild(revisit); w.appendChild(reco); w.appendChild(row); w.appendChild(note); w.appendChild(copyBox);
    var completed = false;

    function sum(items) {
      var t = { n: 0, s: 0, of: items.length };
      items.forEach(function (x) { var e = resultFor(x); if (e) { t.n++; t.s += Number(e.score) || 0; } });
      return t;
    }
    function tally() {
      return {
        pre: sum($$('.l-pretest .l-mcq').filter(function (x) { return !x.classList.contains('is-broken'); })),
        fin: sum(scoredItems(false)),
        rev: sum(scoredItems(true))
      };
    }
    function missedItems() {
      return scoredItems(false).concat(scoredItems(true)).sort(byPosition)
        .map(resultFor).filter(function (e) { return e && e.score < 1; });
    }
    function finished() { return completed || lessonLog.some(function (e) { return e.kind === 'complete'; }); }
    /* by idea (1.3): first attempt per question, this lesson's scored items, 3D finds/builds and reviews; pretests and
       explanations are out. landed >= 80% from 2+ answers · landing 50-79% or 1 answer · weak < 50% (learned.py, same rule) */
    function conceptRows() {
      var m = {}, order = [];
      scoredItems(false).concat(scoredItems(true)).concat($$('.l3d-find, .l3d-build').filter(function (x) { return !x.closest('.l-finish'); }))
        .forEach(function (x) {
          var e = results[lessonFor(x) + ':' + x.getAttribute('data-id')];
          if (!e) return;
          conceptList(e.concept || conceptOfEl(x)).forEach(function (c) {
            if (!m[c]) { m[c] = { name: c, right: 0, n: 0 }; order.push(c); }
            m[c].right += Number(e.score) || 0; m[c].n++;
          });
        });
      return order.map(function (c) {
        var r = m[c], pct = r.right / r.n;
        r.status = pct < 0.5 ? 'weak' : (pct >= 0.8 && r.n >= 2 ? 'landed' : 'landing');
        return r;
      }).sort(function (a, b) { return a.right / a.n - b.right / b.n; });
    }
    function renderIdeas() {
      var rows = conceptRows();
      ideas.innerHTML = '';
      ideas.hidden = !rows.length;
      if (!rows.length) { reco.hidden = true; return; }
      ideas.appendChild(el('h3', { text: 'By idea' }));
      rows.forEach(function (r) {
        var line = el('div', { class: 'l-idea is-' + r.status });
        line.appendChild(el('span', { class: 'l-idea-name', text: r.name }));
        var bar = el('span', { class: 'l-idea-bar', 'aria-hidden': 'true' }); bar.appendChild(el('i')); bar.firstChild.style.width = Math.max(4, Math.round(r.right / r.n * 100)) + '%';
        line.appendChild(bar);
        line.appendChild(el('span', { class: 'l-idea-tag', text: fmt(r.right) + '/' + r.n + ' · ' + r.status }));
        ideas.appendChild(line);
      });
      var weak = rows.filter(function (r) { return r.status === 'weak'; });
      reco.hidden = !(finished() && weak.length);
      reco.innerHTML = '';
      if (!reco.hidden) {
        var names = weak.map(function (r) { return r.name; });
        reco.appendChild(el('p', { class: 'l-reco-title', text: 'Recommended: a five-minute reinforcement on ' + (names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0]) }));
        reco.appendChild(el('p', { text: 'One new example and three questions on just ' + (names.length > 1 ? 'these ideas' : 'this idea') + '. Say “reinforce” at the start of your next session. It is optional: the next lesson is open either way.' }));
      }
    }
    function fmt(s) { var r = Math.round(s * 2) / 2; return r === 0.5 ? '½' : String(r).replace('.5', '½'); }
    function render() {
      renderIdeas();
      var t = tally();
      stats.innerHTML = '';
      if (t.pre.of) {                                 // no pretest on the page: no meaningless 0/0
        stats.appendChild(el('div', { class: 'l-stat' }, '<span>Before</span><b>' + fmt(t.pre.s) + '/' + t.pre.of + '</b><small>pretest</small>'));
        stats.appendChild(el('div', { class: 'l-stats-arrow', 'aria-hidden': 'true' }, ICON.next));
      }
      stats.style.gridTemplateColumns = t.pre.of ? '' : '1fr';
      stats.appendChild(el('div', { class: 'l-stat is-now' }, '<span>Now</span><b>' + fmt(t.fin.s) + '/' + t.fin.of + '</b><small>' + t.fin.n + ' of ' + t.fin.of + ' answered</small>'));
      revLine.hidden = !t.rev.of;
      revLine.textContent = t.rev.of ? 'Review of earlier lessons: ' + fmt(t.rev.s) + '/' + t.rev.of + (t.rev.n < t.rev.of ? ' (' + t.rev.n + ' of ' + t.rev.of + ' answered)' : '') + '. It feeds your review schedule, not this score.' : '';
      var missed = missedItems();
      var open = answerable().filter(function (x) { return !x.closest('.l-pretest') && !resultFor(x); });
      revisit.innerHTML = '';
      if (missed.length) {
        revisit.appendChild(el('h3', { text: 'Worth another look' }));
        var ul = el('ul');
        missed.forEach(function (e) { var li = el('li'); li.textContent = e.prompt; ul.appendChild(li); });
        revisit.appendChild(ul);
      }
      if (open.length) {
        var p = el('p', { class: 'l-small' });
        var a2 = el('a', { href: '#', text: open.length + ' question' + (open.length > 1 ? 's' : '') + ' still unanswered, go to the first' });
        a2.addEventListener('click', function (ev) { ev.preventDefault(); var s = open[0].closest('.l-screen'); if (s) goTo(screens.indexOf(s)); open[0].scrollIntoView({ block: 'center' }); });
        p.appendChild(a2); revisit.appendChild(p);
      }
      // Re-rendered on every save-state change too, so it always agrees with the pill.
      var ps = Progress.state();
      var msg = completed
        ? 'Lesson finished. ' + (ps.state === 'saved' && !ps.rejected ? 'Everything is saved to your course folder.' : 'Copy your results for Claude to be safe.')
        : (ps.state === 'saved' || ps.state === 'connected' ? 'Your answers are saving to your course folder as you go.' : 'Answers are not reaching your course folder right now. Use Copy results and paste them to Claude.');
      if (meta('learned-demo')) msg = (completed ? 'Lesson finished. ' : '') + 'This is a sample, so your answers stay in this browser.';
      if (ps.rejected) msg += ' ' + Progress.rejectedNote();
      if (earlierVisits) msg += ' This includes answers from earlier visits: your first try at each question is the one that counts.';
      note.textContent = msg;
      ta.value = resultsText();
    }
    function resultsText() {
      var t = tally();
      var head = [];
      if (t.pre.of) head.push('pretest ' + fmt(t.pre.s) + '/' + t.pre.of);
      head.push('check ' + fmt(t.fin.s) + '/' + t.fin.of);
      if (t.rev.of) head.push('review ' + fmt(t.rev.s) + '/' + t.rev.of);
      head.push('finished: ' + (finished() ? 'yes' : 'no'));
      var lines = [
        'LEARNED RESULTS v1',
        'course: ' + COURSE + ' · lesson: ' + LESSON + ' · ' + doc.title,
        head.join(' · ')
      ];
      missedItems().forEach(function (e) {
        lines.push('missed: ' + (e.lesson !== LESSON ? e.lesson + ':' : '') + e.item + ' — ' + e.prompt + (e.response ? ' (answered: ' + e.response + ')' : ''));
      });
      if (earlierVisits) lines.push('includes answers from earlier visits (first attempt per item counts)');
      lines.push('--- events (paste everything to Claude) ---');
      lessonLog.forEach(function (e) { lines.push(JSON.stringify(e)); });
      return lines.join('\n');
    }
    finish.addEventListener('click', function () {
      if (completed) return;
      completed = true;
      var t = tally();
      emit('complete', 'lesson', 1, doc.title, JSON.stringify({ pretest: t.pre.s + '/' + t.pre.of, check: t.fin.s + '/' + t.fin.of, review: t.rev.s + '/' + t.rev.of, answered: t.fin.n, seconds: activeSeconds(),
        concepts: conceptRows().map(function (r) { return { name: r.name, right: r.right, n: r.n, status: r.status }; }) }));
      finish.disabled = true; finish.classList.add('is-done'); finish.innerHTML = ICON.check + '<span>Finished</span>';
      var banner = el('div', { class: 'l-done-banner', role: 'status' }, ICON.check + '<span>Nice work. Next session starts with a quick review of this.</span>');
      w.appendChild(banner);
      render();
      focusIn(w, banner);
    });
    copy.addEventListener('click', function () {
      var txt = resultsText();
      var ok = function () { copy.innerHTML = ICON.check + ' Copied'; setTimeout(function () { copy.textContent = 'Copy results for Claude'; }, 2200); };
      var fallback = function () { copyBox.open = true; ta.value = txt; ta.focus(); ta.select(); try { if (doc.execCommand('copy')) ok(); } catch (e) { /* manual */ } };
      if (global.navigator.clipboard && global.isSecureContext) global.navigator.clipboard.writeText(txt).then(ok, fallback); else fallback();
    });
    listeners.push(render);
    Progress.onState(render);
    render();
  }

  /* =================================================================
     Pager: top bar, progress segments, one screen at a time
     ================================================================= */
  var screens = [];
  var segs = [];
  var nav = null, backBtn = null, nextBtn = null, countEl = null, allBtn = null;
  var POSKEY = 'learned:pos:' + COURSE + ':' + LESSON;

  /* ---------- theme toggle: system → light → dark ---------- */
  var themeBtns = [], themeHooks = [];
  function themeIcon() { var t = root.getAttribute('data-theme'); return t === 'dark' ? ICON.moon : (t === 'light' ? ICON.sun : ICON.auto); }
  function nextTheme(t) { return !t ? 'light' : (t === 'light' ? 'dark' : null); }
  function themeName(t) { return t === 'dark' ? 'dark' : (t === 'light' ? 'light' : 'system'); }
  function paintThemeButtons() {
    var t = root.getAttribute('data-theme');
    themeBtns.forEach(function (b) {
      b.innerHTML = themeIcon();
      b.setAttribute('aria-label', 'Theme: ' + themeName(t) + '. Switch to ' + themeName(nextTheme(t)));
    });
  }
  function themeChanged() { themeHooks.forEach(function (fn) { try { fn(); } catch (e) { warn(e); } }); }
  function themeButton() {
    var b = el('button', { type: 'button', class: 'l-iconbtn', title: 'Theme' });
    b.addEventListener('click', function () {
      var nextT = nextTheme(root.getAttribute('data-theme'));
      if (nextT) root.setAttribute('data-theme', nextT); else root.removeAttribute('data-theme');
      writeStore(THEME_KEY, nextT);
      paintThemeButtons();
      themeChanged();
    });
    themeBtns.push(b);
    paintThemeButtons();
    return b;
  }
  function brandLogo() {
    // Prefer the inline logo (inherits theme colours); an <img> cannot.
    var inline = $('svg[data-learned-logo]');
    var logo;
    if (inline) { logo = inline.cloneNode(true); logo.removeAttribute('class'); logo.setAttribute('aria-hidden', 'true'); }
    else { logo = el('img', { src: 'assets/logo.svg', alt: '', width: '28', height: '28' }); logo.addEventListener('error', function () { logo.remove(); }); }
    return logo;
  }
  function courseName() { return COURSE_TITLE || COURSE.replace(/-/g, ' '); }
  function buildTopbar() {
    var bar = el('header', { class: 'l-topbar' });
    var row = el('div', { class: 'l-topbar-row' });
    var brand = el('div', { class: 'l-brand' });
    brand.appendChild(brandLogo());
    var bt = el('div', { class: 'l-brand-text' });
    bt.appendChild(el('span', { class: 'l-brand-course', text: courseName() }));
    var h1 = $('h1');
    bt.appendChild(el('span', { class: 'l-brand-lesson', text: h1 ? text(h1) : doc.title }));
    brand.appendChild(bt);
    row.appendChild(brand);
    var tools = el('div', { class: 'l-tools-row' });
    var pill = el('button', { type: 'button', class: 'l-pill', 'data-state': 'idle' }, '<span class="l-pill-label"></span>');
    pill.addEventListener('click', function () { Progress.ping(); });
    Progress.attach(pill);
    allBtn = el('button', { type: 'button', class: 'l-iconbtn', 'aria-label': 'Show all screens on one page', 'aria-pressed': 'false', title: 'View all' }, ICON.all);
    allBtn.addEventListener('click', function () { viewAll(!main.classList.contains('l-all')); });
    tools.appendChild(pill); tools.appendChild(themeButton()); tools.appendChild(allBtn);
    row.appendChild(tools);
    bar.appendChild(row);
    var prog = el('div', { class: 'l-progress', role: 'navigation', 'aria-label': 'Lesson progress' });
    screens.forEach(function (s, i) {
      var label = (i + 1) + '. ' + (s.getAttribute('data-title') || 'Screen ' + (i + 1));
      var b = el('button', { type: 'button', class: 'l-seg', 'aria-label': label, title: s.getAttribute('data-title') || '' });
      b._label = label;
      b.addEventListener('click', function () { goTo(i); });
      segs.push(b); prog.appendChild(b);
    });
    bar.appendChild(prog);
    doc.body.insertBefore(bar, doc.body.firstChild);
  }
  /* Glossary, index and other one-page course pages: a way back to the
     course index, the course name, and the same theme toggle. */
  function buildPagebar() {
    if ($('.l-pagebar, .l-topbar')) return;
    var bar = el('header', { class: 'l-topbar l-pagebar' });
    var row = el('div', { class: 'l-topbar-row' });
    var here = LESSON === 'index' || /(^|\/)index\.html$/.test(global.location.pathname);
    var brand = el('a', { class: 'l-brand', href: 'index.html', 'aria-current': here ? 'page' : null });
    brand.appendChild(brandLogo());
    var bt = el('span', { class: 'l-brand-text' });
    bt.appendChild(el('span', { class: 'l-brand-course', text: courseName() }));
    bt.appendChild(el('span', { class: 'l-brand-lesson', text: 'All lessons' }));
    brand.appendChild(bt);
    row.appendChild(brand);
    var tools = el('div', { class: 'l-tools-row' });
    tools.appendChild(themeButton());
    row.appendChild(tools);
    bar.appendChild(row);
    doc.body.insertBefore(bar, doc.body.firstChild);
  }
  function buildNav() {
    nav = el('nav', { class: 'l-nav', 'aria-label': 'Screens' });
    var row = el('div', { class: 'l-nav-row' });
    // Names match the visible labels (voice control users say what they see).
    backBtn = btn(ICON.prev + '<span>Back</span>', 'is-ghost', { 'aria-label': 'Back' });
    countEl = el('div', { class: 'l-nav-count', 'aria-live': 'polite' });
    nextBtn = btn('<span class="l-next-label">Next<span class="l-next-title"></span></span>' + ICON.next, 'l-next');
    backBtn.addEventListener('click', function () { goTo(cur - 1); });
    nextBtn.addEventListener('click', function () { goTo(cur + 1); });
    row.appendChild(backBtn); row.appendChild(countEl); row.appendChild(nextBtn);
    nav.appendChild(row);
    main.parentNode.insertBefore(nav, main.nextSibling);
  }
  var cur = 0;
  var visited = {};
  function openItems(s) {
    return answerable(s).filter(function (x) { return !resultFor(x); }).length;
  }
  function paintSegs() {
    segs.forEach(function (b, i) {
      var open = !!visited[i] && i !== cur && openItems(screens[i]) > 0;
      b.classList.toggle('is-current', i === cur);
      b.classList.toggle('is-done', !!visited[i] && i !== cur);
      b.classList.toggle('has-open', open);
      b.setAttribute('aria-label', b._label + (open ? ', has unanswered questions' : ''));   // not by the dot's colour alone
      b.setAttribute('aria-current', i === cur ? 'step' : 'false');
    });
  }
  function goTo(i, opts) {
    if (!screens.length) return;
    i = Math.max(0, Math.min(screens.length - 1, i));
    if (i !== cur) {                                 // turning the page stops any voice still talking (1.5)
      $$('audio').forEach(function (a) { if (!a.paused) a.pause(); });
      try { doc.dispatchEvent(new CustomEvent('learned:screen', { detail: { from: cur, to: i } })); } catch (e) {}
    }
    cur = i; visited[i] = true;
    var all = main.classList.contains('l-all');
    screens.forEach(function (s, k) { s.classList.toggle('is-current', k === i); s.setAttribute('aria-hidden', k === i || all ? 'false' : 'true'); });
    paintSegs();
    var t = screens[i].getAttribute('data-title') || '';
    countEl.innerHTML = '<b></b>' + (i + 1) + ' / ' + screens.length;
    countEl.firstChild.textContent = t;
    backBtn.disabled = i === 0;
    // On the last screen Next keeps its place (invisible), so the counter does not jump.
    var last = i === screens.length - 1;
    nextBtn.disabled = last;
    nextBtn.style.visibility = last ? 'hidden' : '';
    var nt = screens[i + 1] ? (screens[i + 1].getAttribute('data-title') || '') : '';
    var ntEl = $('.l-next-title', nextBtn); if (ntEl) ntEl.textContent = nt ? ': ' + nt : '';
    writeStore(POSKEY, String(i));
    if (!(opts && opts.initial)) {
      if (global.history && global.history.replaceState) global.history.replaceState(null, '', '#s' + (i + 1));
      if (all) {                                      // every screen is on the page: scroll to this one, below the sticky bar
        var bar = $('.l-topbar');
        var y = screens[i].getBoundingClientRect().top + global.pageYOffset - (bar ? bar.getBoundingClientRect().height : 0) - 8;
        global.scrollTo(0, Math.max(0, y));
      } else global.scrollTo(0, 0);
      var h = $('h1, h2', screens[i]);
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    }
    global.requestAnimationFrame(checkVisible);
    fitMathSoon();
  }
  function viewAll(on) {
    if (!main) return;
    main.classList.toggle('l-all', !!on);
    if (nav) nav.hidden = !!on;
    if (allBtn) allBtn.setAttribute('aria-pressed', String(!!on));
    screens.forEach(function (s) { s.setAttribute('aria-hidden', 'false'); });
    $$('.l-worked').forEach(function (w) { if (on && w._showAll) w._showAll(); });
    global.requestAnimationFrame(checkVisible);
    fitMathSoon();
  }
  function initPager() {
    main = $('.l-lesson');
    if (!main) return;
    screens = $$('.l-screen', main);
    if (!screens.length) { buildPagebar(); return; }
    main.classList.add('l-paged');
    buildTopbar();
    buildNav();
    var start = 0;
    var m = /^#s(\d+)$/.exec(global.location.hash || '');
    if (m) start = parseInt(m[1], 10) - 1;
    else { var p = parseInt(readStore(POSKEY) || '0', 10); if (!isNaN(p)) start = p; }
    goTo(start, { initial: true });
    doc.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.metaKey || e.ctrlKey || e.altKey || main.classList.contains('l-all')) return;
      if (e.key === 'ArrowRight') goTo(cur + 1);
      if (e.key === 'ArrowLeft') goTo(cur - 1);
    });
    global.addEventListener('hashchange', function () { var mm = /^#s(\d+)$/.exec(global.location.hash || ''); if (mm) goTo(parseInt(mm[1], 10) - 1, { initial: true }); });
    listeners.push(paintSegs);
  }

  /* ---------- display maths: fit the box, or show that it scrolls ----------
     A long KaTeX line in a narrow box (a worked-example step on a phone) used to
     scroll silently: Mac and phone browsers hide the scrollbar, so half an
     equation simply vanished. Each .katex-display is shrunk to fit, down to
     MATH_FLOOR; past that it keeps scrolling but gets an edge fade, a "swipe"
     hint and keyboard focus. Authors should still split long chains with
     \begin{aligned} (tools.md). Re-run whenever layout can change. */
  var MATH_FLOOR = 0.75;
  var mathQueued = false;
  function fitOne(d) {
    if (!d.clientWidth) return;                       // hidden: fitted when it is shown
    var wrap = d.parentNode;
    if (!wrap.classList || !wrap.classList.contains('l-math-wrap')) {
      wrap = el('span', { class: 'l-math-wrap' });
      d.parentNode.insertBefore(wrap, d);
      wrap.appendChild(d);
      wrap.appendChild(el('span', { class: 'l-math-hint', 'aria-hidden': 'true', text: 'Swipe sideways to see the whole line →' }));
      d.addEventListener('scroll', function () {
        wrap.classList.toggle('is-end', d.scrollLeft + d.clientWidth >= d.scrollWidth - 2);
      }, { passive: true });
    }
    d.style.fontSize = '';
    for (var pass = 0; pass < 2 && d.scrollWidth - d.clientWidth > 1; pass++) {
      var cur = parseFloat(d.style.fontSize) || 1;
      var next = Math.max(MATH_FLOOR, Math.floor(cur * ((d.clientWidth - 2) / d.scrollWidth) * 100) / 100);
      if (next >= cur) break;
      d.style.fontSize = next + 'em';
    }
    var still = d.scrollWidth - d.clientWidth > 1;
    wrap.classList.toggle('is-scroll', still);
    wrap.classList.toggle('is-end', !still || d.scrollLeft + d.clientWidth >= d.scrollWidth - 2);
    if (still) { d.setAttribute('tabindex', '0'); d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Equation, scrolls sideways'); }
    else { d.removeAttribute('tabindex'); d.removeAttribute('role'); d.removeAttribute('aria-label'); }
  }
  function fitMath() { mathQueued = false; $$('.katex-display').forEach(safe('maths fit', fitOne)); }
  function fitMathSoon() { if (mathQueued) return; mathQueued = true; global.requestAnimationFrame(fitMath); }

  /* ---------- optional tools the lesson loaded ---------- */
  function initTools() {
    if (global.renderMathInElement) {
      try {
        global.renderMathInElement(doc.body, {
          delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }],
          throwOnError: false
        });
      } catch (e) { warn('KaTeX auto-render failed', e); }
      if ($('.katex-display')) {
        fitMathSoon();
        if (doc.fonts) {                                 // KaTeX fonts change widths when they arrive
          doc.fonts.ready.then(fitMathSoon);
          if (doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', fitMathSoon);
        }
        var resizeT = null;
        global.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(fitMathSoon, 120); });
        if (global.MutationObserver) {                   // revealed steps, answers and screens
          new MutationObserver(fitMathSoon).observe(doc.body, { attributes: true, attributeFilter: ['hidden'], subtree: true });
        }
      }
    }
    var diagrams = $$('.mermaid');
    if (diagrams.length && global.mermaid) {
      var mermaidConfig = function () {
        return {
          startOnLoad: false, theme: 'base', securityLevel: 'strict',
          // Plain hex tokens only: Mermaid cannot parse color-mix() (it threw, once).
          // Read at draw time, so a diagram always matches the theme it is drawn in.
          themeVariables: {
            darkMode: /dark/.test(getComputedStyle(root).colorScheme || ''),
            primaryColor: token('--surface-2'), primaryTextColor: token('--ink'), primaryBorderColor: token('--accent'),
            lineColor: token('--ink-soft'), secondaryColor: token('--surface'), tertiaryColor: token('--surface'),
            edgeLabelBackground: token('--surface'),
            fontFamily: token('--font-body'), fontSize: '15px'
          }
        };
      };
      // Mermaid replaces each diagram's source with an SVG; keep the source so
      // a theme change (toggle or system) can redraw it in the new colours.
      diagrams.forEach(function (d) { if (!d.hasAttribute('data-mermaid-src')) d.setAttribute('data-mermaid-src', d.innerHTML); });
      global.mermaid.initialize(mermaidConfig());      // now, before window load: startOnLoad would draw hidden screens
      var chain = Promise.resolve();                   // one draw at a time: initialize() is global
      var draw = function (node) {
        chain = chain.then(function () {
          global.mermaid.initialize(mermaidConfig());
          node.removeAttribute('data-processed');
          node.innerHTML = node.getAttribute('data-mermaid-src');
          return global.mermaid.run({ nodes: [node] });
        }).catch(function (e) { if (global.console) console.error('learned: mermaid failed', e); });
      };
      var queue = function (d) {                       // drawn when its screen is shown
        if (d._lq) return;
        d._lq = true;
        whenVisible(d, function (node) { node._lq = false; draw(node); });
      };
      diagrams.forEach(queue);
      themeHooks.push(function () { diagrams.forEach(queue); });
      var scheme = global.matchMedia ? global.matchMedia('(prefers-color-scheme: dark)') : null;
      var onScheme = function () { if (!root.getAttribute('data-theme')) themeChanged(); };
      if (scheme && scheme.addEventListener) scheme.addEventListener('change', onScheme);
      else if (scheme && scheme.addListener) scheme.addListener(onScheme);
    }
  }

  /* =================================================================
     Boot
     ================================================================= */
  /* One failing widget or tool must never take the lesson down with it. */
  function safe(label, fn) {
    return function () {
      try { return fn.apply(this, arguments); }
      catch (e) { if (global.console) console.error('learned: ' + label + ' failed', e); }
    };
  }
  function each(sel, label, fn) { $$(sel).forEach(safe(label, fn)); }

  function boot() {
    // A page layer (the /learn3d kit) may restyle the chrome icons: window.LEARNED_ICONS = { prev: '<svg…>', … }
    if (global.LEARNED_ICONS) Object.keys(ICON).forEach(function (k) { if (global.LEARNED_ICONS[k]) ICON[k] = global.LEARNED_ICONS[k]; });
    var all = $$('.l-mcq');
    safe('shuffle', balancedShuffle)(all);
    all.forEach(safe('mcq', initMCQ));
    $$('.l-pretest').forEach(function (p) {
      if ($('.l-pretest-note', p)) return;
      var note = el('p', { class: 'l-pretest-note', text: 'Guess if you are not sure. Wrong guesses now make the lesson stick better; they do not count against you.' });
      var h = p.firstElementChild && /^H[1-4]$/.test(p.firstElementChild.tagName) ? p.firstElementChild : null;
      p.insertBefore(note, h ? h.nextSibling : p.firstChild);
    });
    each('.l-recall', 'recall', initRecall);
    each('.l-explain', 'explain', initExplain);
    each('.l-match', 'match', initMatch);
    each('.l-order', 'order', initOrder);
    each('.l-worked', 'worked example', initWorked);
    each('.l-scene', 'scene', function (s) { whenVisible(s, initScene); });
    each('.l-audio', 'audio', initAudio);
    each('.l-links', 'links', initLinks);
    each('.l-do', 'hands-on list', initDo);
    each('dfn[title]', 'glossary popover', initDfn);
    each('.l-gloss-filter', 'glossary filter', initGlossFilter);
    safe('pager', initPager)();
    each('.l-finish', 'finish', initFinish);
    safe('tools', initTools)();
    booted = true;
    checkVisible();
    Progress.ping();
    root.setAttribute('data-learned-ready', VERSION);
    try { doc.dispatchEvent(new CustomEvent('learned:ready')); } catch (e) { /* old browser */ }
  }

  global.Learned = {
    version: VERSION,
    scene: scene,
    timeline: makeTimeline,
    whenVisible: whenVisible,
    token: token,
    get reducedMotion() { return reduced; },
    voice: function (audio, data, o) { return voiceStage(audio, data, o); },
    go: function (i) { goTo(i); },
    next: function () { goTo(cur + 1); },
    prev: function () { goTo(cur - 1); },
    viewAll: viewAll,
    emit: emit,
    debug: function () {
      return {
        version: VERSION, course: COURSE, lesson: LESSON, screens: screens.length, current: cur,
        progress: Progress.state(), events: Progress.log(), shuffle: shuffleLog.slice(),
        items: $$('[data-id]').map(function (x) { return { id: x.getAttribute('data-id'), cls: x.className.split(' ')[0] }; })
      };
    }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
