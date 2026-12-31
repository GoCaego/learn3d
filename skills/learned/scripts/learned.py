#!/usr/bin/env python3
"""learned.py — the /learned course tool. Python 3.9+, standard library only.

    L = python3 ~/.claude/skills/learned/scripts/learned.py

Every subcommand takes -c/--course (a course folder or a registered slug).
Without it: the course containing the cwd, else the most recently used one.

    new       scaffold a course folder or vault and register it
    homes     list Obsidian vaults (read-only) for the interview
    list      registered courses
    status    one-screen position report (use at session start)
    serve     static server + progress API on 127.0.0.1 (--detach/--stop/--status)
    lesson    create lesson NN from the templates (html, note, audio segments; --quick: no audio)
    module    create Guide - Module N.md from the template
    record    create the next learning-records/NNNN-slug.md
    videos    search YouTube for a query; print only the results oEmbed confirms
    review    due review items (1/3/7/16/35-day ladder), interleaved
    log       append one event by hand (chat reviews, corrections)
    ingest    read "Copy results for Claude" text and append its events
    recap     pretest vs final, mistakes, explanations, gap hints (--write)
    check     self-heal: files, frontmatter, links, ids, assets, theme, events (--fix, --online)
    home      rebuild START HERE, the index table, the glossary page, the Canvas map
    verify    render a lesson in headless Chrome and click through it (isolated events)
    publish   inline a lesson into one HTML file for a claude.ai artifact
    cover     render media/cover.png (audio cover art) from the logo
"""
from __future__ import annotations

import argparse
import base64
import contextlib
import datetime as dt
import difflib
import fcntl
import hashlib
import html
import html.parser
import io
import json
import mimetypes
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
COMPONENTS = SKILL / "components"
TEMPLATES = SKILL / "templates"
REGISTRY = Path(os.environ.get("LEARNED_REGISTRY", str(Path.home() / ".claude" / "learned" / "registry.json")))
OBSIDIAN_JSON = Path.home() / "Library" / "Application Support" / "obsidian" / "obsidian.json"
def _find_chrome() -> str:
    """CHROME env, else the first Chrome-family browser found (Mac, then Linux names on PATH)."""
    if os.environ.get("CHROME"):
        return os.environ["CHROME"]
    for app in ("Google Chrome", "Chromium", "Google Chrome Canary", "Microsoft Edge", "Brave Browser"):
        for base in ("/Applications", str(Path.home() / "Applications")):
            p = Path(base) / f"{app}.app" / "Contents" / "MacOS" / app
            if p.exists():
                return str(p)
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"):
        if shutil.which(name):
            return shutil.which(name)
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


CHROME = _find_chrome()
os.environ.setdefault("CHROME", CHROME)   # verify.mjs reads the same browser

KINDS = ("pretest", "mcq", "recall", "explain", "match", "order", "review", "complete")
SCORES = (0, 0.5, 1)
INTERVALS = [1, 3, 7, 16, 35]
PORT_RANGE = range(8710, 8900)
WIDGETS = {"l-mcq": "q", "l-recall": "r", "l-explain": "ex", "l-match": "m", "l-order": "o", "l-scene": "scene"}
NOTE_SECTIONS = ["Listen", "Watch", "The one idea", "Hands-on", "Primary source", "See also", "Recap"]
RECAP_PLACEHOLDER = "_Filled after the lesson is taken"
INDEX_START, INDEX_END = "<!-- learned:index:start -->", "<!-- learned:index:end -->"

REQUIRED_FILES = [
    "README.md", "START HERE.md", "MISSION.md", "NOTES.md", "GAPS.md", "RESOURCES.md",
    "Guide - Table of Contents.md", "Lessons/Lessons - Index.md", "Lessons/Reference 01 - Glossary.md",
    "Lessons/Guide - Corrections.md", "Lessons/attachments/assets/learned.css",
    "Lessons/attachments/assets/learned.js", "Lessons/attachments/assets/theme.css",
    "Lessons/attachments/assets/logo.svg", "Lessons/attachments/brand.html",
    "tools/lesson-audio/README.md", "tools/lesson-audio/audio.py", "tools/Start Server.command",
    ".learned/course.json", ".learned/events.jsonl",
]
REQUIRED_DIRS = ["Lessons/attachments/media", "learning-records", "_archive", "tools/lesson-audio/segments"]
PURPOSES = ["curiosity", "school", "certification", "work", "other"]
PURPOSE_LABEL = {"curiosity": "curiosity", "school": "school or college", "certification": "a certification",
                 "work": "work training or a career step", "other": "the learner's own reason"}
# file -> template it is recreated from (check --fix never overwrites)
TEMPLATE_FOR = {
    "README.md": "README.md", "MISSION.md": "MISSION.md", "NOTES.md": "NOTES.md", "GAPS.md": "GAPS.md",
    "RESOURCES.md": "RESOURCES.md", "Guide - Table of Contents.md": "Guide - Table of Contents.md",
    "Lessons/Lessons - Index.md": "Lessons - Index.md", "Lessons/Reference 01 - Glossary.md": "Reference 01 - Glossary.md",
    "Lessons/Guide - Corrections.md": "Guide - Corrections.md", "Lessons/attachments/brand.html": "brand.html",
    "tools/lesson-audio/README.md": "lesson-audio-README.md", "Lessons/attachments/assets/logo.svg": "logo.svg",
}


# ----------------------------------------------------------------- utilities
def today() -> str:
    return dt.date.today().isoformat()


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def die(msg: str, code: int = 1):
    print(f"learned: {msg}", file=sys.stderr)
    sys.exit(code)


def slugify(s: str, fallback: str = "course") -> str:
    """ASCII slug of at most 60 chars. Accents are transliterated (NFKD); a title with no Latin letters
    gets '<fallback>-<hash>' and a cut-down long one ends in a hash, so different titles keep different slugs."""
    h = hashlib.sha1(s.encode("utf-8", "surrogatepass")).hexdigest()[:6]
    t = "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch))
    t = re.sub(r"-{2,}", "-", re.sub(r"[^a-zA-Z0-9]+", "-", t.lower()).strip("-"))
    if not t:
        return f"{fallback}-{h}"
    return t if len(t) <= 60 else t[:53].rstrip("-") + "-" + h


def safe_name(s: str, limit: int = 120, wiki: bool = False) -> str:
    """A file or folder name made from a title: no / \\ : * ? \" < > | or control characters (plus # ^ [ ]
    when Obsidian links to it), at most `limit` UTF-8 bytes."""
    s = re.sub(r"\s*:\s*", " - ", s)
    s = re.sub(r"\s*[/\\|]+\s*", "-", s)
    s = re.sub(r'[\x00-\x1f\x7f*?"<>' + (r"#^\[\]" if wiki else "") + "]+", "", s)
    s = re.sub(r"\s+", " ", s).strip(" .")
    b = s.encode("utf-8")
    if len(b) > limit:
        s = b[:limit].decode("utf-8", "ignore").rstrip(" .-")
    return s or "untitled"


def lesson_int(x):
    """Lesson number from '7', '07', '0007' or 'L07'; None unless it is a whole number 1-9999."""
    m = re.fullmatch(r"\s*[Ll]?(\d{1,4})\s*", str(x))
    n = int(m.group(1)) if m else 0
    return n if 1 <= n <= 9999 else None


def nn4(x) -> str:
    n = lesson_int(x)
    if n is None:
        die(f"not a lesson number: {x} (lessons are whole numbers 1-9999)")
    return f"{n:04d}"


DEFAULT_CAST = [{"id": "A", "name": "Jenny", "voice": "af_heart"}, {"id": "B", "name": "Kyle", "voice": "am_michael"}]


def nn2(x) -> str:
    return f"{int(nn4(x)):02d}"


def read(p: Path) -> str:
    return p.read_text(encoding="utf-8")


def write(p: Path, text: str):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


def _fill(text: str, values: dict) -> str:
    for k, v in values.items():
        text = text.replace("{{" + k + "}}", str(v))
    return text


def yaml_plain_ok(v: str) -> bool:
    """True when v reads back as the same string as a plain (unquoted) YAML scalar."""
    return not (re.search(r"[\x00-\x1f\x7f]|: | #", v) or v.endswith(":") or (v and v[0] in "!&*[]{}|>'\"%@`#,?:-"))


def yaml_str(v: str) -> str:
    return v if yaml_plain_ok(v) else json.dumps(v, ensure_ascii=False)


def yaml_line_bad(line: str) -> bool:
    """A `key: value` frontmatter line that YAML (so Obsidian) cannot read back as written."""
    m = re.match(r"^[A-Za-z0-9_-]+:[ \t]*(.*?)\s*$", line)
    v = m.group(1) if m else ""
    if not v or re.fullmatch(r"[|>][-+0-9]*", v):
        return False  # empty, or a block scalar header
    if v[0] in "[{":
        return not v.endswith("]" if v[0] == "[" else "}")
    if v[0] in "\"'":
        q = re.match(r'"(?:[^"\\]|\\.)*"' if v[0] == '"' else r"'(?:[^']|'')*'", v)
        return not (q and re.fullmatch(r"(\s+#.*)?", v[q.end():]))
    # ': ' or a trailing ':' breaks the line; ' #' silently cuts the value; these first characters are reserved
    return bool(re.search(r": | #", v) or v.endswith(":") or re.match(r"[@`%!,]|[-?](\s|$)", v))


def _fill_yaml_line(line: str, values: dict) -> str:
    m = re.match(r"^([A-Za-z0-9_-]+:[ \t]*)(.*)$", line)
    if not m or "{{" not in line or m.group(2).startswith("["):
        return _fill(line, values)  # lists only take numbers and slugs
    key, val = m.groups()
    if len(val) >= 2 and val[0] == val[-1] == '"':
        return key + '"' + _fill(val[1:-1], {k: json.dumps(str(v), ensure_ascii=False)[1:-1] for k, v in values.items()}) + '"'
    return key + yaml_str(_fill(val, values))


def fill(text: str, values: dict, kind: str = "") -> str:
    """Fill {{KEY}}s. kind 'html' HTML-escapes every value; kind 'md' keeps frontmatter valid YAML (values are
    escaped inside "quoted" ones, a plain value that would not parse gets quoted) and leaves the body as is."""
    if kind == "html":
        return _fill(text, {k: html.escape(str(v)) for k, v in values.items()})
    end = text.find("\n---", 4) if kind == "md" and text.startswith("---\n") else -1
    if end < 0:
        return _fill(text, values)
    return "---\n" + "\n".join(_fill_yaml_line(l, values) for l in text[4:end].split("\n")) + _fill(text[end:], values)


def fill_template(name: str, values: dict) -> str:
    return fill(read(TEMPLATES / name), values, {".html": "html", ".md": "md"}.get(Path(name).suffix, ""))


def parse_ts(ts: str):
    try:
        return dt.datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except Exception:
        return None


def local_day(ts: str) -> dt.date:
    t = parse_ts(ts)
    return t.astimezone().date() if t else dt.date.today()


def frontmatter(text: str):
    """Return (dict, body_start_index). A tiny YAML subset: key: value, [a, b] lists."""
    if not text.startswith("---\n"):
        return {}, 0
    end = text.find("\n---", 4)
    if end < 0:
        return {}, 0
    data = {}
    for line in text[4:end].splitlines():
        m = re.match(r"^([A-Za-z0-9_-]+):\s*(.*?)\s*$", line)
        if not m:
            continue
        k, v = m.group(1), m.group(2)
        if v.startswith('"'):
            try:
                data[k] = json.JSONDecoder().raw_decode(v)[0]  # a JSON string is a valid YAML double-quoted one
                continue
            except ValueError:
                pass
        if v.startswith("'"):
            q = re.match(r"'((?:[^']|'')*)'", v)
            if q:
                data[k] = q.group(1).replace("''", "'")
                continue
        v = re.sub(r"(^|\s+)#.*$", "", v)  # a comment needs a space before '#'
        if v.startswith("[") and v.endswith("]"):
            data[k] = [x.strip().strip("\"'") for x in v[1:-1].split(",") if x.strip()]
        else:
            data[k] = v.strip("\"'")
    nl = text.find("\n", end + 1)
    return data, (nl + 1 if nl >= 0 else len(text))


def set_frontmatter_keys(text: str, updates: dict) -> str:
    fm, start = frontmatter(text)
    if not start:
        lines = ["---"] + [f"{k}: {v}" for k, v in updates.items()] + ["---", ""]
        return "\n".join(lines) + text
    head = text[4:text.find("\n---", 4)].splitlines()
    done = set()
    for i, line in enumerate(head):
        m = re.match(r"^([A-Za-z0-9_-]+):", line)
        if m and m.group(1) in updates:
            head[i] = f"{m.group(1)}: {updates[m.group(1)]}"
            done.add(m.group(1))
    for k, v in updates.items():
        if k not in done:
            head.append(f"{k}: {v}")
    return "---\n" + "\n".join(head) + "\n---\n" + text[start:]


# ----------------------------------------------------------------- registry
_registry_warned = set()


def load_registry() -> dict:
    """The registry. Missing means empty; an unreadable one is moved aside to registry.json.corrupt-<time>
    with a warning, so a later save never silently drops the courses it held."""
    try:
        reg = json.loads(read(REGISTRY))
        if not isinstance(reg, dict) or not isinstance(reg.get("courses"), list):
            raise ValueError('not a {"courses": [...]} object')
    except FileNotFoundError:
        return {"version": 1, "courses": []}
    except ValueError as e:
        bak = REGISTRY.with_name(f"{REGISTRY.name}.corrupt-{dt.datetime.now().strftime('%Y%m%d-%H%M%S')}")
        while bak.exists():
            bak = bak.with_name(bak.name + "x")
        os.replace(REGISTRY, bak)
        print(f"learned: warning: {REGISTRY} was unreadable ({str(e)[:80]}); moved it to {bak.name} and started a new one."
              " Re-register a course with `check --fix -c <folder>`.", file=sys.stderr)
        return {"version": 1, "courses": []}
    courses = [c for c in reg["courses"] if isinstance(c, dict) and isinstance(c.get("slug"), str) and isinstance(c.get("path"), str)]
    if len(courses) != len(reg["courses"]) and "entries" not in _registry_warned:
        _registry_warned.add("entries")
        print(f"learned: warning: ignoring {len(reg['courses']) - len(courses)} registry entries without a slug and path", file=sys.stderr)
    reg["courses"] = courses
    return reg


def save_registry(reg: dict):
    REGISTRY.parent.mkdir(parents=True, exist_ok=True)
    tmp = REGISTRY.with_name(f".{REGISTRY.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(reg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, REGISTRY)  # atomic: an interrupted save never leaves half a registry


def register(course: dict, root: Path):
    reg = load_registry()
    reg["courses"] = [c for c in reg["courses"] if c.get("slug") != course["slug"] and Path(c.get("path", "")) != root]
    reg["courses"].append({"slug": course["slug"], "title": course["title"], "topic": course.get("topic", ""),
                           "path": str(root), "mode": course.get("mode"), "port": course.get("port"),
                           "created": course.get("created"), "last_used": now_iso()})
    save_registry(reg)


def touch_registry(root: Path):
    reg = load_registry()
    hit = False
    for c in reg["courses"]:
        if Path(c.get("path", "")) == root:
            c["last_used"] = now_iso()
            hit = True
    if hit:
        save_registry(reg)


def _no_course_json(d: Path):
    die(f"{d} is a course folder but .learned/course.json is missing, so learned.py will not guess another course. "
        "Restore course.json (Time Machine or another copy), or pass -c <course> to work on a different one.")


def find_course(arg) -> Path:
    if arg:
        p = Path(arg).expanduser()
        if (p / ".learned" / "course.json").exists():
            return p.resolve()
        if (p / ".learned").is_dir():
            _no_course_json(p.resolve())
        for c in load_registry()["courses"]:
            if c.get("slug") == arg or str(c.get("title", "")).lower() == str(arg).lower():
                return Path(c["path"])
        die(f"no course at '{arg}' and no registered course with that slug (see `list`)")
    here = Path.cwd().resolve()
    registered = {Path(c["path"]) for c in load_registry()["courses"]}
    for d in [here] + list(here.parents):
        if (d / ".learned" / "course.json").exists():
            return d
        if (d / ".learned").is_dir() or d in registered:
            _no_course_json(d)  # inside a damaged course: never silently act on another one
    courses = [c for c in load_registry()["courses"] if (Path(c["path"]) / ".learned" / "course.json").exists()]
    if not courses:
        die("no course found: run `new` first, or pass -c <folder>")
    courses.sort(key=lambda c: c.get("last_used", ""), reverse=True)
    return Path(courses[0]["path"])


def load_course(root: Path) -> dict:
    p = root / ".learned" / "course.json"
    try:
        course = json.loads(read(p))
    except Exception as e:
        die(f"cannot read {p}: {e}")
    if not isinstance(course, dict):
        die(f"{p} is not a JSON object")
    missing = [k for k in ("slug", "title", "port") if k not in course]
    if missing:
        die(f"{p} is missing {', '.join(missing)}; add them (port: a free number in 8710-8899) or restore the file")
    if not isinstance(course["port"], int):
        die(f"{p}: port must be a number, not {course['port']!r}")
    return course


def save_course(root: Path, course: dict):
    write(root / ".learned" / "course.json", json.dumps(course, indent=2, ensure_ascii=False) + "\n")


# ----------------------------------------------------------------- events
def _clean(s: str) -> str:
    """Lone surrogates (a JS slice through an emoji) become U+FFFD, so every event can be written as UTF-8."""
    return re.sub("[\ud800-\udfff]", "\ufffd", s)


def validate_event(e, course_slug=None):
    """Return (clean_event, None) or (None, reason)."""
    if not isinstance(e, dict):
        return None, "not an object"
    out = {}
    for k in ("course", "lesson", "item", "kind"):
        v = e.get(k)
        if not isinstance(v, str) or not v.strip():
            return None, f"missing {k}"
        out[k] = _clean(v.strip())[:120]
    if out["kind"] not in KINDS:
        return None, f"bad kind {out['kind']}"
    if not re.fullmatch(r"\d{4}", out["lesson"]):
        return None, f"bad lesson {out['lesson']}"
    try:
        score = float(e.get("score"))
    except (TypeError, ValueError):
        return None, "missing score"
    if score not in SCORES:
        return None, f"bad score {e.get('score')}"
    out["score"] = int(score) if score in (0, 1) else 0.5
    out["response"] = _clean(str(e.get("response") or ""))[:4000]
    out["prompt"] = _clean(str(e.get("prompt") or ""))[:600]
    ts = _clean(str(e.get("ts") or now_iso()))
    if not parse_ts(ts):
        return None, "bad ts"
    out["ts"] = ts
    concept = _clean(str(e.get("concept") or "")).strip()[:120]
    if concept:
        out["concept"] = concept   # data-concept of the question (learned.js 1.3); older events have none
    if course_slug and out["course"] != course_slug:
        return None, f"event for course {out['course']}, not {course_slug}"
    return out, None


def event_key(e: dict) -> str:
    return json.dumps([e["lesson"], e["item"], e["kind"], e["ts"], e["score"], e["response"]], ensure_ascii=False)


def explain_ack_key(e: dict) -> str:
    """Short stable id of one event, stored in course.json explain_acked by `status --ack`."""
    return hashlib.sha1(event_key(e).encode("utf-8")).hexdigest()[:16]


def _event_lines(data: bytes) -> list:
    """[(line_no, raw_bytes, event or None, why)] for each non-blank line. Only '\\n' ends a record:
    U+2028, U+2029 and U+0085 are ordinary characters inside an event (so never str.splitlines())."""
    out = []
    for i, raw in enumerate(data.split(b"\n"), 1):
        if not raw.strip():
            continue
        try:
            e, why = validate_event(json.loads(raw.decode("utf-8")))
        except Exception as ex:
            e, why = None, f"json: {ex}"
        out.append((i, raw, e, why))
    return out


def read_events(root: Path, path: Path = None):
    path = path or root / ".learned" / "events.jsonl"
    good, bad = [], []
    if not path.exists():
        return good, bad
    for i, raw, e, why in _event_lines(path.read_bytes()):
        (good.append(e) if e else bad.append((i, raw.decode("utf-8", "replace"), why)))
    good.sort(key=lambda e: e["ts"])
    return good, bad


_append_lock = threading.Lock()


@contextlib.contextmanager
def events_lock(path: Path):
    """Exclusive lock on <events dir>/events.lock, taken by every process that appends to or rewrites events.jsonl."""
    with _append_lock:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path.with_name("events.lock"), "a") as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(lf, fcntl.LOCK_UN)


def _file_sig(path: Path):
    try:
        st = path.stat()
        return st.st_mtime_ns, st.st_size
    except FileNotFoundError:
        return None


def append_events(path: Path, events: list, cache: dict = None) -> tuple:
    """Append validated events, skipping exact duplicates. Returns (added, dupes).
    cache ({"known", "sig"}) keeps the server's dedupe set; it is re-read whenever the file changed on disk."""
    with events_lock(path):
        sig = _file_sig(path)
        if cache is not None and cache.get("known") is not None and cache.get("sig") == sig:
            known = cache["known"]
        else:
            known = {event_key(e) for _, _, e, _ in (_event_lines(path.read_bytes()) if sig else []) if e}
        lines, new, dupes = [], set(), 0
        for e in events:
            k = event_key(e)
            if k in known or k in new:
                dupes += 1
                continue
            new.add(k)
            lines.append(json.dumps(e, ensure_ascii=False) + "\n")
        if lines:
            with open(path, "ab") as f:
                if sig and sig[1]:
                    with open(path, "rb") as r:
                        r.seek(-1, os.SEEK_END)
                        if r.read(1) != b"\n":
                            lines.insert(0, "\n")  # a hand edit left no newline: never glue two events together
                f.write("".join(lines).encode("utf-8"))
        known |= new  # only after the write succeeded
        if cache is not None:
            cache["known"], cache["sig"] = known, _file_sig(path)
        return len(new), dupes


def drop_bad_event_lines(path: Path, rejected: Path) -> int:
    """Move unreadable lines to `rejected`, under the events lock. Good lines stay byte-for-byte and in order,
    including any appended after the caller last read the file. Returns how many lines moved."""
    with events_lock(path):
        if not path.exists():
            return 0
        lines = _event_lines(path.read_bytes())
        bad = [(i, raw, why) for i, raw, e, why in lines if not e]
        if not bad:
            return 0
        with open(rejected, "a", encoding="utf-8") as f:
            for i, raw, why in bad:
                f.write(json.dumps({"line": i, "reason": why, "raw": raw.decode("utf-8", "replace")}, ensure_ascii=False) + "\n")
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_bytes(b"".join(raw + b"\n" for _, raw, e, _ in lines if e))
        os.replace(tmp, path)
        return len(bad)


# ----------------------------------------------------------------- lessons
def lesson_notes(root: Path) -> list:
    out = []
    for p in (root / "Lessons").glob("Lesson * - *.md"):
        m = re.match(r"Lesson (\d+) - (.+)\.md$", p.name)
        if not m or lesson_int(m.group(1)) is None:
            continue
        fm, _ = frontmatter(read(p))
        nn = nn4(m.group(1))
        rendered = fm.get("rendered") or ""
        html_path = (root / "Lessons" / rendered) if rendered else None
        if not html_path or not html_path.exists():
            hits = sorted((root / "Lessons" / "attachments").glob(f"{nn}-*.html"))
            html_path = hits[0] if hits else html_path
        out.append({"nn": nn, "title": m.group(2), "note": p, "fm": fm, "html": html_path})
    return sorted(out, key=lambda n: (n["nn"], n["note"].name))  # numeric: nn is zero-padded to 4 digits


def lesson_html_files(root: Path) -> list:
    return sorted((root / "Lessons" / "attachments").glob("[0-9][0-9][0-9][0-9]-*.html"))


def syllabus_lessons(course: dict) -> list:
    """Planned lessons. A lesson's module number comes from its own `module` key, else the module object's `n`,
    else the module's position in the list (both documented shapes work)."""
    out = []
    for i, m in enumerate((course.get("syllabus") or {}).get("modules", []), 1):
        own = lesson_int(m.get("n")) or i
        for l in m.get("lessons", []):
            mod = lesson_int(l.get("module")) or own
            out.append(dict(l, module=mod, module_title=m.get("title", "") if mod == own else ""))
    return out


def complete_events(events) -> dict:
    out = {}
    for e in events:
        if e["kind"] == "complete" and e["lesson"] not in out:
            out[e["lesson"]] = e
    return out


SCORED_KINDS = ("mcq", "recall", "match", "order")  # "your turn" worked steps log as recall
_page_cache = {}


def review_from(v: str) -> str:
    """data-from="1" means lesson 0001, as in learned.js."""
    v = (v or "").strip()
    return v.zfill(4) if re.fullmatch(r"\d{1,3}", v) else v


def review_host(n):
    """The element whose data-from makes n a review item: n itself or its nearest ancestor (w.closest('[data-from]'))."""
    if "data-from" in n["attrs"]:
        return n
    return next((p for p in reversed(n["parents"]) if "data-from" in p["attrs"]), None)


def worked_steps(scan) -> list:
    """"Your turn" steps: li[data-id] that are direct children of the first ol directly inside an .l-worked."""
    out = []
    for w in scan.nodes:
        if "l-worked" in w["cls"]:
            ol = next((x for x in scan.nodes if x["tag"] == "ol" and x["parents"] and x["parents"][-1] is w), None)
            out += [x for x in scan.nodes if ol and x["tag"] == "li" and x["parents"] and x["parents"][-1] is ol
                    and "data-id" in x["attrs"]]
    return out


def broken_why(kind: str, n, scan) -> str:
    """Why learned.js marks this widget broken (it shows "This question is broken" and leaves it out of every
    count), or "". kind is a widget class or "step" (a your-turn step)."""
    def inside(x, box=n):
        return any(p is box for p in x["parents"])
    if kind == "l-mcq":
        return "" if n["correct"] == 1 else f"{n['correct']} data-correct options (needs exactly 1)"
    if kind in ("l-recall", "step"):
        return "" if any("l-answer" in x["cls"] and inside(x) for x in scan.nodes) else "no .l-answer"
    if kind in ("l-match", "l-order"):  # learned.js: every li of the widget's first list (a pair has 2 children)
        lst = next((x for x in scan.nodes if x["tag"] in ("ul", "ol") and inside(x)), None)
        lis = [x for x in scan.nodes if lst and x["tag"] == "li" and inside(x, lst)]
        if kind == "l-match":
            lis = [li for li in lis if sum(1 for x in scan.nodes if x["parents"] and x["parents"][-1] is li) >= 2]
        what = "pairs" if kind == "l-match" else "items"
        return "" if len(lis) >= 2 else f"{len(lis)} {what} (needs at least 2)"
    return ""


INIT_ORDER = ("l-mcq", "l-recall", "l-explain", "l-match", "l-order")  # learned.js claims ids in this order, then steps


def page_items(html_path) -> dict:
    """What a lesson page asks, counted as learned.js's finish screen counts it (D1): pretest MCQs, the lesson's
    own scored items (mcq, recall, match, order, "your turn" steps; explanations apart) and the interleaved review
    items inside or on [data-from] as (source lesson, id). Broken widgets, widgets without a data-id and anything
    inside .l-finish are left out; "ids" is every id the page claims in its own scope. None when there is no page."""
    try:
        st = Path(html_path).stat() if html_path else None
    except OSError:
        st = None
    if not st:
        return None
    key = (str(html_path), st.st_mtime_ns, st.st_size)
    if key in _page_cache:
        return _page_cache[key]
    scan = scan_html(read(Path(html_path)))
    cands = [(cls, n) for cls in INIT_ORDER for n in scan.nodes if cls in n["cls"]] + [("step", n) for n in worked_steps(scan)]
    out = {"pre": [], "fin": [], "explain": [], "rev": [], "ids": set(), "concepts": {}}
    seen, named = set(), []
    for kind, n in cands:  # a repeated id is kept apart as id~2, in learned.js's init order
        base = (n["attrs"].get("data-id") or "").strip()
        if not base:
            continue  # learned.js gives it an auto id; it is not counted here (check reports it)
        host = review_host(n)
        scope = review_from(host["attrs"]["data-from"]) if host else ""
        wid, k = base, 2
        while (scope, wid) in seen:
            wid, k = f"{base}~{k}", k + 1
        seen.add((scope, wid))
        named.append((kind, n, host, scope, wid))
    for kind, n, host, scope, wid in sorted(named, key=lambda x: x[1]["start"]):
        if not host:
            out["ids"].add(wid)
        c = node_concept(n)
        if c:
            out["concepts"][(scope, wid)] = c
        if any("l-finish" in p["cls"] for p in n["parents"]) or broken_why(kind, n, scan):
            continue
        if any("l-pretest" in p["cls"] for p in n["parents"]):
            if kind == "l-mcq":
                out["pre"].append(wid)
        elif kind == "l-explain":
            out["explain"].append((scope, wid))
        elif host:
            out["rev"].append((scope, wid))
        else:
            out["fin"].append(wid)
    for n in scan.nodes:   # 3D finds and builds (learn3d) log through Learned.emit with their data-id
        if ("l3d-find" in n["cls"] or "l3d-build" in n["cls"]) and n["attrs"].get("data-id") and node_concept(n):
            out["concepts"].setdefault(("", n["attrs"]["data-id"].strip()), node_concept(n))
    _page_cache[key] = out
    return out


def node_concept(n) -> str:
    """data-concept on the question or its nearest ancestor ("A; B" names two)."""
    for x in [n] + list(reversed(n.get("parents") or [])):
        v = (x["attrs"].get("data-concept") or "").strip()
        if v:
            return v[:120]
    return ""


def concept_names(v) -> list:
    return [x.strip() for x in str(v or "").split(";") if x.strip()]


MASTERY_KINDS = SCORED_KINDS + ("review",)


def concept_mastery(root: Path, events, only_lesson: str = None) -> dict:
    """Mastery per concept: the first attempt at each question (a partial is ½) in every lesson that tests it, plus every later
    review answer (spaced retrieval), pretests and explanations out. A question's concept comes from its event (learned.js 1.3)
    or else from the pages' data-concept. landed: >= 80% from 2+ answers · landing: 50-79% or 1 answer · weak: < 50%.
    only_lesson limits the answers to that lesson's page (its own items and the reviews on it)."""
    cmap = {}
    for hp in lesson_html_files(root):
        page = page_items(hp)
        if not page:
            continue
        own = hp.name[:4]
        for (scope, wid), c in page["concepts"].items():
            cmap.setdefault((scope or own, wid), c)
    rev_here = set()
    if only_lesson:
        hp = next(iter(sorted((root / "Lessons" / "attachments").glob(f"{only_lesson}-*.html"))), None)
        page = page_items(hp) or {}
        rev_here = {(a, b) for a, b in page.get("rev", [])}
    first, out = set(), {}
    for e in events:
        if e["kind"] not in MASTERY_KINDS:
            continue
        key = (e["lesson"], e["item"])
        if only_lesson:   # this lesson's own questions, and the reviews its page asks
            if e["kind"] == "review" and key not in rev_here:
                continue
            if e["kind"] != "review" and e["lesson"] != only_lesson:
                continue
        if e["kind"] != "review":
            if key in first:
                continue
            first.add(key)
        for c in concept_names(e.get("concept") or cmap.get(key, "")):
            r = out.setdefault(c, {"right": 0.0, "n": 0, "items": []})
            r["right"] += e["score"]
            r["n"] += 1
            tag = e["item"] if only_lesson and e["lesson"] == only_lesson else f"{e['lesson']}:{e['item']}" if e["kind"] == "review" or not only_lesson else e["item"]
            if tag not in r["items"]:
                r["items"].append(tag)
    for c, r in out.items():
        pct = r["right"] / r["n"]
        r["mastery"] = round(pct, 2)
        r["status"] = "weak" if pct < 0.5 else ("landed" if pct >= 0.8 and r["n"] >= 2 else "landing")
        r["evidence"] = f"{fmt_score(r['right'])}/{r['n']} answers ({', '.join(r['items'][:6])})"
    return out


def lesson_scores(events, nn: str, html_path=None) -> dict:
    """First attempt per item, the rule learned.js's finish screen uses: "check" is this lesson's own mcq,
    recall, match and order items (review answers from a later lesson never count), out of the scored items
    on the page, answered or not. Without the page the denominators fall back to the items answered."""
    first = {"pretest": {}, "fin": {}}
    for e in events:
        if e["lesson"] != nn:
            continue
        group = "pretest" if e["kind"] == "pretest" else "fin" if e["kind"] in SCORED_KINDS else e["kind"]
        if group in first:
            first[group].setdefault(e["item"], e)
    page = page_items(html_path)
    if page:
        pre = [first["pretest"][i] for i in page["pre"] if i in first["pretest"]]
        fin = [first["fin"][i] for i in page["fin"] if i in first["fin"]]
        pre_of, fin_of = len(page["pre"]), len(page["fin"])
        unanswered = [i for i in page["fin"] if i not in first["fin"]]
    else:
        pre, fin = list(first["pretest"].values()), list(first["fin"].values())
        pre_of, fin_of, unanswered = len(pre), len(fin), []
    return {"pre": pre, "fin": fin, "pre_s": sum(e["score"] for e in pre), "fin_s": sum(e["score"] for e in fin),
            "pre_of": pre_of, "fin_of": fin_of, "unanswered": unanswered, "page": page}


def fmt_score(s: float) -> str:
    """1 → '1', 1.5 → '1½', 0.5 → '½' (scores are sums of 0, ½ and 1)."""
    whole, half = int(s), abs(s - int(s)) >= 0.25
    return ("" if half and whole == 0 else str(whole)) + ("½" if half else "")


def audio_info(root: Path, html_path: Path):
    if not html_path:
        return None
    stem = html_path.stem
    js = root / "Lessons" / "attachments" / "media" / f"{stem}.chapters.js"
    if not js.exists():
        return None
    m = re.search(r"=\s*(\{.*\})\s*;?\s*$", read(js), re.S)
    try:
        data = json.loads(m.group(1)) if m else {}
    except Exception:
        data = {}
    d = data.get("duration") or 0
    return {"duration": d, "mmss": f"{int(d // 60)}:{int(d % 60):02d}", "chapters": len(data.get("chapters", []))}


# ----------------------------------------------------------------- gaps
def gap_counts(root: Path) -> dict:
    p = root / "GAPS.md"
    counts = {"🔴": 0, "🟠": 0, "🔵": 0, "✅": 0}
    if not p.exists():
        return counts
    text = read(p)
    m = re.search(r"^## Open\s*$(.*?)(^## |\Z)", text, re.S | re.M)
    block = m.group(1) if m else ""
    for line in block.splitlines():
        if not line.startswith("|") or re.match(r"^\|\s*[-#]", line):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        status = cells[-1] if cells else ""
        for k in counts:
            if k in status:
                counts[k] += 1
                break
    return counts


# ----------------------------------------------------------------- reviews
def compute_reviews(events, on: dt.date = None, intervals=None) -> dict:
    on = on or dt.date.today()
    intervals = intervals or INTERVALS
    items = {}
    for e in events:
        if e["kind"] in ("pretest", "complete", "explain"):
            continue
        key = f"{e['lesson']}:{e['item']}"
        day = local_day(e["ts"])
        it = items.get(key)
        if it is None:
            it = items[key] = {"lesson": e["lesson"], "item": e["item"], "kind": e["kind"], "prompt": e["prompt"],
                               "box": 0, "last_day": None, "due": None, "misses": 0, "history": []}
            if e["kind"] == "review":
                it["kind"] = "recall"
        if e["prompt"]:
            it["prompt"] = e["prompt"]
        it["history"].append([e["ts"], e["score"]])
        if e["score"] == 0:
            it["misses"] += 1
        if it["last_day"] == day.isoformat():
            # one step up per item per day, but a later miss that day is real forgetting: back to the first interval
            if e["score"] == 0 and it["box"]:
                it["box"] = 0
                it["due"] = (day + dt.timedelta(days=intervals[0])).isoformat()
            continue
        if it["last_day"] is None:
            it["box"] = 0
        elif e["score"] == 1:
            it["box"] = min(it["box"] + 1, len(intervals) - 1)
        elif e["score"] == 0:
            it["box"] = 0
        it["last_day"] = day.isoformat()
        it["due"] = (day + dt.timedelta(days=intervals[it["box"]])).isoformat()
    for it in items.values():
        it["last_score"] = it["history"][-1][1]
        it["is_due"] = it["due"] <= on.isoformat()
        it["struggling"] = it["misses"] >= 2 or it["last_score"] == 0
    return {"generated": now_iso(), "on": on.isoformat(), "intervals": intervals, "items": items}


def interleave(due: list) -> list:
    """Struggling items first, then the rest; each group takes one item per lesson in turn."""
    out = []
    for group in ([i for i in due if i.get("struggling")], [i for i in due if not i.get("struggling")]):
        by = {}
        for it in sorted(group, key=lambda i: (i["due"], i["lesson"], i["item"])):
            by.setdefault(it["lesson"], []).append(it)
        while any(by.values()):
            for l in sorted(by):
                if by[l]:
                    out.append(by[l].pop(0))
    return out


def write_reviews(root: Path, events=None) -> dict:
    if events is None:
        events, _ = read_events(root)
    course = load_course(root)
    data = compute_reviews(events, intervals=course.get("review_intervals") or INTERVALS)
    write(root / ".learned" / "reviews.json", json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    return data


# ----------------------------------------------------------------- HTML scanning
class _Scan(html.parser.HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.text = text
        self.lines = [0]
        for m in re.finditer("\n", text):
            self.lines.append(m.end())
        self.stack, self.nodes, self.links = [], [], []

    def _pos(self):
        line, col = self.getpos()
        return self.lines[line - 1] + col

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        node = {"tag": tag, "attrs": a, "attr_list": attrs, "cls": set((a.get("class") or "").split()), "start": self._pos(),
                "raw": self.get_starttag_text() or "", "parents": [n for n in self.stack], "children_opts": 0,
                "correct": 0}
        self.nodes.append(node)
        for k in ("href", "src"):
            if a.get(k):
                self.links.append((k, a[k], node))
        if "l-opt" in node["cls"]:
            for p in reversed(self.stack):
                if "l-mcq" in p["cls"]:
                    p["children_opts"] += 1
                    if "data-correct" in a:
                        p["correct"] += 1
                    break
        if tag not in self.VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID and self.stack and self.stack[-1]["tag"] == tag:
            self.stack.pop()

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i]["tag"] == tag:
                pos = self._pos()
                for n in self.stack[i + 1:]:
                    n["end"] = pos  # closed implicitly by this end tag
                self.stack[i]["end"] = self.text.find(">", pos) + 1 or len(self.text)
                del self.stack[i:]
                break


def scan_html(text: str) -> _Scan:
    s = _Scan(text)
    s.feed(text)
    s.close()
    return s


def remove_elements(text: str, cls: str, comment_word: str = "") -> tuple:
    """Remove every element with class `cls`, plus an HTML comment right before it that mentions
    `comment_word`. Returns (text, count)."""
    cut = []
    for n in scan_html(text).nodes:
        if cls in n["cls"] and n.get("end") and not any(cls in p["cls"] for p in n["parents"]):
            a = n["start"]
            m = re.search(r"<!--(?:(?!-->).)*-->\s*$", text[:a], re.S)
            if m and comment_word and comment_word.lower() in m.group(0).lower():
                a = m.start()
            cut.append((a, n["end"]))
    for a, b in sorted(cut, reverse=True):
        ls, le = text.rfind("\n", 0, a) + 1, text.find("\n", b)
        le = len(text) if le < 0 else le
        if not text[ls:a].strip() and not text[b:le].strip():
            a, b = ls, min(le + 1, len(text))  # it had its own lines: drop them whole
        text = text[:a] + text[b:]
    return text, len(cut)


def widget_nodes(scan: _Scan) -> list:
    out = []
    for n in scan.nodes:
        kinds = [k for k in WIDGETS if k in n["cls"]]
        if kinds:
            out.append((kinds[0], n))
    return out


# ----------------------------------------------------------------- logo sync
def logo_parts(root: Path):
    p = root / "Lessons" / "attachments" / "assets" / "logo.svg"
    if not p.exists():
        return None
    svg = read(p).strip()
    m = re.match(r"<svg\b([^>]*)>(.*)</svg>\s*$", svg, re.S)
    if not m:
        return None
    attrs = re.sub(r'\s(class|width|height|data-learned-logo|aria-hidden|role|aria-label)="[^"]*"', "", " " + m.group(1)).strip()
    return attrs, m.group(2).strip()


LOGO_RE = re.compile(r"<svg\b([^>]*\bdata-learned-logo\b[^>]*)>(.*?)</svg>", re.S)


def sync_logo_text(text: str, parts) -> str:
    if not parts:
        return text
    attrs, inner = parts

    def rep(m):
        keep = " ".join(re.findall(r'\b(?:class|role|aria-label|aria-hidden)="[^"]*"', m.group(1)))
        return f"<svg {keep} data-learned-logo {attrs}>{inner}</svg>".replace("  ", " ")
    return LOGO_RE.sub(rep, text)


ICON_RE = re.compile(r'(<link rel="icon" href=")assets/logo\.svg(")')


def sync_icon_text(text: str, root: Path) -> str:
    """A course may draw its tab icon separately (assets/favicon.svg, an optical size for 16-32 px); point pages at it."""
    if not (root / "Lessons" / "attachments" / "assets" / "favicon.svg").exists():
        return text
    return ICON_RE.sub(r"\1assets/favicon.svg\2", text)


def sync_logos(root: Path) -> int:
    parts = logo_parts(root)
    changed = 0
    for p in (root / "Lessons" / "attachments").glob("*.html"):
        t = read(p)
        n = sync_icon_text(sync_logo_text(t, parts), root)
        if n != t:
            write(p, n)
            changed += 1
    return changed


# ----------------------------------------------------------------- theme contrast
def _hex_rgb(h: str):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _lum(rgb):
    def ch(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: str, b: str) -> float:
    la, lb = _lum(_hex_rgb(a)), _lum(_hex_rgb(b))
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def is_hex(v: str) -> bool:
    return bool(re.fullmatch(r"#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})", v or ""))


def _mix(a: str, b: str, p: float) -> str:
    """CSS color-mix(in srgb, a p, b) for two opaque #hex colours."""
    ra, rb = _hex_rgb(a), _hex_rgb(b)
    return "#" + "".join(f"{round((x * p + y * (1 - p)) * 255):02x}" for x, y in zip(ra, rb))


def theme_blocks(css: str) -> dict:
    def tokens(block: str):  # every custom property, value as written (whitespace collapsed)
        return {k: re.sub(r"\s+", " ", v) for k, v in re.findall(r"(--[\w-]+)\s*:\s*([^;{}]+?)\s*(?:;|$)", block, re.M)}

    def body_after(idx):
        depth, i = 0, css.index("{", idx)
        start = i + 1
        while i < len(css):
            if css[i] == "{":
                depth += 1
            elif css[i] == "}":
                depth -= 1
                if depth == 0:
                    return css[start:i]
            i += 1
        return ""
    out = {}
    m = re.search(r"(?m)^:root\s*\{", css)
    if m:
        out["light"] = tokens(body_after(m.start()))
    m = re.search(r":root:not\(\[data-theme=\"light\"\]\)\s*\{", css)
    if m:
        out["dark-media"] = tokens(body_after(m.start()))
    m = re.search(r":root\[data-theme=\"dark\"\]\s*\{", css)
    if m:
        out["dark-attr"] = tokens(body_after(m.start()))
    return out


def accent_mixes(components_css: str = "") -> tuple:
    """(soft, text) shares of the accent in learned.css's --accent-soft (mixed with --surface) and --accent-text
    (mixed with --ink); text is 1.0 when learned.css colours accent text with the plain accent."""
    css = components_css or (read(COMPONENTS / "learned.css") if (COMPONENTS / "learned.css").exists() else "")
    soft = re.search(r"--accent-soft:\s*color-mix\(in srgb,\s*var\(--accent\)\s*([\d.]+)%,\s*var\(--surface\)\)", css)
    text = re.search(r"--accent-text:\s*color-mix\(in srgb,\s*var\(--accent\)\s*([\d.]+)%,\s*var\(--ink\)\)", css)
    return (float(soft.group(1)) / 100 if soft else 0.12), (float(text.group(1)) / 100 if text else 1.0)


def theme_problems(css: str, components_css: str = "") -> list:
    probs = []
    b = theme_blocks(css)
    if "light" not in b:
        return ["theme.css: no :root block"]
    soft_p, text_p = accent_mixes(components_css)
    accents = [f"--accent-{i}" for i in range(1, 7)]
    colours = ["--bg", "--surface", "--surface-2", "--ink", "--ink-soft", "--ink-faint", "--brand", "--on-brand", "--on-accent"] + accents

    def cmp(block):
        return {k: v.lower() for k, v in (block or {}).items() if k in colours or is_hex(v)}
    if cmp(b.get("dark-media")) != cmp(b.get("dark-attr")):
        probs.append("theme.css: the two dark blocks differ (prefers-color-scheme vs [data-theme=dark])")
    for mode in ("light", "dark-media"):
        label = "light" if mode == "light" else "dark"
        t = dict(b["light"])
        if mode != "light":
            t.update(b.get(mode) or {})
        bad = [k for k in colours if k in t and not is_hex(t[k])]
        for k in bad:
            probs.append(f"theme.css ({label}): {k} is “{t[k]}”, not a #hex colour; L check reads only #rgb or #rrggbb values, so write it as hex")
        # ink-faint labels small text (scene steps, link meta, audio times), so it needs the 4.5:1 text tier
        need = [("--ink", "--bg", 7), ("--ink-soft", "--bg", 4.5), ("--ink-faint", "--bg", 4.5), ("--ink-faint", "--surface", 4.5),
                ("--ink-faint", "--surface-2", 4.5), ("--on-brand", "--brand", 4.5), ("--ink", "--surface", 7)]
        need += [(a, "--bg", 3) for a in accents]
        need += [("--on-accent", a, 4.5) for a in accents]
        for a, c, minimum in need:
            if a in bad or c in bad:
                continue
            if a in t and c in t:
                r = contrast(t[a], t[c])
                if r < minimum:
                    probs.append(f"theme.css ({label}): {a} on {c} is {r:.2f}:1, needs {minimum}:1")
            else:
                probs.append(f"theme.css ({label}): missing {a if a not in t else c}")
        # accent-coloured small text (buttons, labels, step numbers) sits on bg, surface and the accent's soft tint
        for a in accents:
            if a in bad or any(k in bad or k not in t for k in ("--bg", "--surface", "--ink")) or a not in t:
                continue
            text = _mix(t[a], t["--ink"], text_p)
            soft = _mix(t[a], t["--surface"], soft_p)
            for name, ground in (("--accent-soft", soft), ("--bg", t["--bg"]), ("--surface", t["--surface"])):
                r = contrast(text, ground)
                if r < 4.5:
                    probs.append(f"theme.css ({label}): {a} as small text ({text}) on {name} ({ground}) is {r:.2f}:1, needs 4.5:1")
    return probs


# ================================================================= commands
def cmd_homes(args):
    try:
        data = json.loads(read(OBSIDIAN_JSON))
    except Exception:
        print("No Obsidian vaults found (obsidian.json missing). Offer: Desktop folder, or a new vault.")
        return
    vaults = []
    for vid, v in (data.get("vaults") or {}).items():
        p = Path(v.get("path", ""))
        vaults.append({"name": p.name, "path": str(p), "exists": p.exists(), "open": bool(v.get("open")),
                       "last_opened": dt.datetime.fromtimestamp(v.get("ts", 0) / 1000).strftime("%Y-%m-%d") if v.get("ts") else ""})
    vaults.sort(key=lambda v: v["last_opened"], reverse=True)
    if args.json:
        print(json.dumps(vaults, indent=2))
        return
    for v in vaults:
        print(f"{v['name']:<28} {v['last_opened']:<11} {'open ' if v['open'] else '     '}{'' if v['exists'] else '(missing) '}{v['path']}")


def cmd_list(args):
    reg = load_registry()
    if not reg["courses"]:
        print("No registered courses.")
        return
    for c in sorted(reg["courses"], key=lambda c: c.get("last_used", ""), reverse=True):
        ok = (Path(c["path"]) / ".learned" / "course.json").exists()
        print(f"{c['slug']:<26} “{c.get('title') or '?'}” — topic: {c.get('topic') or '?'}  [{c.get('mode') or ''}]"
              f"  port {c.get('port')}  last {str(c.get('last_used', ''))[:10]}  {c['path']}{'' if ok else '  (MISSING)'}")


def free_port(reg: dict) -> int:
    used = {c.get("port") for c in reg["courses"]}
    for p in PORT_RANGE:
        if p in used:
            continue
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    die("no free port in 8710–8899")


def cmd_new(args):
    title = re.sub(r"[\x00-\x1f\x7f]+", " ", args.title).strip() or die("--title is empty")
    slug = args.slug or slugify(title)
    vault = None
    if args.home == "existing":
        if not args.vault:
            die("--home existing needs --vault <vault folder>")
        vault = Path(args.vault).expanduser().resolve()
        if not (vault / ".obsidian").is_dir():
            die(f"{vault} is not an Obsidian vault (it has no .obsidian/ folder); pass the folder Obsidian opens, or use --home vault")
    if args.path:
        root = Path(args.path).expanduser()
    elif args.home == "existing":
        root = vault / safe_name(title)
    else:
        root = Path.home() / "Desktop" / safe_name(title)
    root = root.resolve()
    if vault and vault not in root.parents:
        die(f"{root} is outside the vault {vault}; Obsidian and Course Map.canvas only see notes inside it. Drop --path or point it inside the vault")
    if root.exists() and not root.is_dir():
        die(f"{root} is a file, not a folder; choose another --path")
    if root.exists() and any(p.name != ".DS_Store" for p in root.iterdir()):
        die(f"{root} already exists and is not empty; choose another name or --path")
    reg = load_registry()
    if any(c["slug"] == slug and Path(c["path"]) != root and (Path(c["path"]) / ".learned").exists() for c in reg["courses"]):
        die(f"slug '{slug}' is already registered for another course; pass --slug")
    other = next((c for c in reg["courses"] if args.port and c.get("port") == args.port and Path(c["path"]) != root
                  and (Path(c["path"]) / ".learned").exists()), None)
    if other:
        die(f"port {args.port} is already used by the course '{other['slug']}' ({other['path']}); pick another or leave --port out")
    port = args.port or free_port(reg)
    d = today()
    vals = {"COURSE_TITLE": title, "COURSE_SLUG": slug, "TOPIC": args.topic, "DATE": d, "LEARNER": args.learner,
            "WHY": args.why or "FILL: the real-world goal, from the interview.", "LEVEL": args.level or "FILL",
            "SIZE": {"short": "short course (3–4 lessons)", "full": "full course", "single": "one lesson"}[args.size],
            "MISSION_TITLE": args.mission or f"FILL: concrete outcome for {args.topic}", "MODE": args.home,
            "PATH": str(root), "PORT": port}
    for sub in REQUIRED_DIRS + ["Lessons/attachments/assets", ".learned", "tools/lesson-audio/cache"]:
        (root / sub).mkdir(parents=True, exist_ok=True)
    for dest, tpl in TEMPLATE_FOR.items():
        write(root / dest, fill_template(tpl, vals))
    for f in ("learned.css", "learned.js", "theme.css"):
        shutil.copy2(COMPONENTS / f, root / "Lessons/attachments/assets" / f)
    # the learner's own material (interview round two) and one note per concept (vault organisation, dossier.md#concepts)
    (root / "Concepts").mkdir(exist_ok=True)
    write(root / "materials" / "README.md", fill_template("materials-README.md", vals))
    if args.purpose != "curiosity":
        write(root / "COVERAGE.md", fill_template("COVERAGE.md", {**vals, "PURPOSE": PURPOSE_LABEL[args.purpose],
              "CREDENTIAL": args.credential or "FILL: the certification, class or standard", "EXAM_DATE": args.exam_date or "not set",
              "TARGET": args.target or "FILL: the learner's goal"}))
    shutil.copy2(SKILL / "scripts" / "audio.py", root / "tools/lesson-audio/audio.py")
    srv = root / "tools" / "Start Server.command"
    write(srv, read(TEMPLATES / "Start Server.command"))
    srv.chmod(0o755)
    if args.home == "vault":
        ob = root / ".obsidian"
        (ob / "snippets").mkdir(parents=True, exist_ok=True)
        shutil.copy2(TEMPLATES / "obsidian" / "learned-theme.css", ob / "snippets" / "learned-theme.css")
        shutil.copy2(TEMPLATES / "obsidian" / "appearance.json", ob / "appearance.json")
        shutil.copy2(TEMPLATES / "obsidian" / "app.json", ob / "app.json")
        shutil.copy2(TEMPLATES / "obsidian" / "graph.json", ob / "graph.json")   # colour groups by note type
    if args.home in ("vault", "existing"):
        if args.home == "existing":
            (root / "tools" / "obsidian").mkdir(parents=True, exist_ok=True)
            shutil.copy2(TEMPLATES / "obsidian" / "learned-theme.css", root / "tools" / "obsidian" / "learned-theme.css")
            shutil.copy2(TEMPLATES / "obsidian" / "graph.json", root / "tools" / "obsidian" / "graph-colours.json")
        if args.home == "vault":
            for f in ("Markdown-Cheat-Sheet.md", "Plugins To Install.md"):
                write(root / f, fill_template(f"obsidian/{f}", vals))
    course = {"version": 1, "slug": slug, "title": title, "topic": args.topic, "learner": args.learner,
              "mode": args.home, "vault": str(Path(args.vault).expanduser().resolve()) if args.vault else None,
              "port": port, "created": d, "size": args.size, "why": args.why or "", "level": args.level or "",
              "purpose": args.purpose, "credential": args.credential or "", "exam_date": args.exam_date or "", "target": args.target or "",
              "voice": "af_heart", "review_intervals": INTERVALS, "explain_acked": [],
              "syllabus": {"modules": []}, "prerequisites": []}
    save_course(root, course)
    (root / ".learned" / "events.jsonl").touch()
    if not args.no_register:
        register(course, root)
    sync_logos(root)
    build_home(root)
    write_reviews(root, [])
    obsidian = None
    if args.home == "vault":
        obsidian = "Open Obsidian → Open folder as vault → " + str(root)
    elif args.home == "existing":
        obsidian = (f"After the brand step, tell the learner: copy {root / 'tools' / 'obsidian' / 'learned-theme.css'} into "
                    f"{vault / '.obsidian' / 'snippets'}/, then in Obsidian: Settings → Appearance → CSS snippets → turn on learned-theme. "
                    f"Graph colours by note type are in tools/obsidian/graph-colours.json; ask before merging them into the vault's .obsidian/graph.json")
    print(json.dumps({"created": str(root), "slug": slug, "mode": args.home, "port": port,
                      "registered": not args.no_register,
                      "purpose": args.purpose, "coverage": args.purpose != "curiosity",
                      "next": ["fill MISSION.md", "research → Guide - Table of Contents.md, RESOURCES.md, course.json syllabus"
                               + ("; read materials/; fill COVERAGE.md and show it before Lesson 01" if args.purpose != "curiosity" else ""),
                               "brand → assets/theme.css, assets/logo.svg, brand.html, then `verify brand`"],
                      "obsidian": obsidian}, indent=2, ensure_ascii=False))


def server_alive(port: int, slug: str = None) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/__learned/ping", timeout=1.5) as r:
            data = json.loads(r.read().decode())
            return bool(data.get("ok")) and (slug is None or data.get("course") == slug)
    except Exception:
        return False


def _is_learned_server(pid: int) -> bool:
    """True when pid is alive and its command line is `learned.py serve`, so a reused pid is never killed."""
    try:
        r = subprocess.run(["ps", "-p", str(pid), "-o", "command="], capture_output=True, text=True, timeout=5)
    except Exception:
        return False
    return "learned.py serve" in r.stdout


def server_record(root: Path):
    """(pid, port) of this course's server from .learned/server.json (written by the server after it binds),
    or from a legacy server.pid; None when there is none. Stale records are removed."""
    learned = root / ".learned"
    try:
        rec = json.loads(read(learned / "server.json"))
        pid, port = int(rec["pid"]), int(rec["port"])
    except FileNotFoundError:
        pid, port = None, None
    except Exception:
        (learned / "server.json").unlink(missing_ok=True)
        pid, port = None, None
    if pid is None:
        try:
            pid = int(read(learned / "server.pid").strip())
        except Exception:
            return None
    if not _is_learned_server(pid):
        for f in ("server.json", "server.pid"):
            (learned / f).unlink(missing_ok=True)
        return None
    return pid, port


def cmd_status(args):
    root = find_course(args.course)
    course = load_course(root)
    touch_registry(root)
    events, bad = read_events(root)
    notes = lesson_notes(root)
    done = complete_events(events)
    syl = syllabus_lessons(course)
    total = max(len(syl), len(notes))
    gaps = gap_counts(root)
    reviews = compute_reviews(events, intervals=course.get("review_intervals") or INTERVALS)
    due = [i for i in reviews["items"].values() if i["is_due"]]
    rec = server_record(root)
    sport = (rec and rec[1]) or course["port"]
    alive = server_alive(sport, course["slug"])
    print(f"{course['title']}  ({course['slug']})  [{course.get('mode')}]  {root}")
    print(f"Server: {'running at http://127.0.0.1:%d' % sport if alive else 'not running → serve --detach'}")
    finished = [n for n in notes if n["nn"] in done]
    line = f"Lessons: {len(done)}/{total or '?'} finished"
    if finished:
        last = finished[-1]
        sc = lesson_scores(events, last["nn"], last["html"])
        line += (f" · last: L{nn2(last['nn'])} {last['title']} ({local_day(done[last['nn']]['ts'])})"
                 f" pretest {fmt_score(sc['pre_s'])}/{sc['pre_of']} → check {fmt_score(sc['fin_s'])}/{sc['fin_of']}")
    print(line)
    built = {n["nn"] for n in notes}
    nxt = next((n for n in notes if n["nn"] not in done), None)
    if nxt:
        print(f"Next: L{nn2(nxt['nn'])} {nxt['title']} (built, not finished)")
    else:
        plan = next((l for l in syl if nn4(l["nn"]) not in built), None)
        print(f"Next: L{nn2(plan['nn'])} {plan['title']} (to build)" if plan
              else "Next: no syllabus yet — research and map come next (interview.md), then L lesson 01" if not syl and not notes
              else "Next: nothing planned — extend the syllabus or wrap up")
    print(f"Gaps open: {gaps['🔴'] + gaps['🟠'] + gaps['🔵']} (🔴{gaps['🔴']} 🟠{gaps['🟠']} 🔵{gaps['🔵']})"
          f" · Reviews due: {len(due)} · Struggling items: {sum(1 for i in reviews['items'].values() if i['struggling'])}")
    states = {n["nn"]: recap_state(read(n["note"]), True) for n in finished}
    unrecapped = [n for n in finished if states[n["nn"]] == "owed"]
    if unrecapped:
        print("Recap owed: " + ", ".join(f"L{nn2(n['nn'])}" for n in unrecapped) + " → recap NN --write")
    unnoted = [n for n in finished if states[n["nn"]] == "teacher"]
    if unnoted:
        print("Teacher's note owed: " + ", ".join(f"L{nn2(n['nn'])}" for n in unnoted) + " → replace the FILL under ## Recap in the lesson note")
    explains = [e for e in events if e["kind"] == "explain"]
    acked = course.get("explain_acked")
    if isinstance(acked, list):  # acknowledged by event, so a late-arriving answer with an old timestamp still shows
        fresh = [e for e in explains if explain_ack_key(e) not in set(acked)]
    else:  # a course from before acked keys: its old answer-time watermark, until the next --ack
        fresh = [e for e in explains if e["ts"] > (course.get("explain_ack") or "")]
    if fresh:
        rx = review_explain_pages(root, events)  # a review explanation shows in the recap of the page that asked it
        where = sorted({rx.get(explain_ack_key(e)) or e["lesson"] for e in fresh})
        print(f"Explanations awaiting your feedback: {len(fresh)} → {', '.join(f'recap {nn2(n)}' for n in where)}"
              f" show{'s' if len(where) == 1 else ''} them; then status --ack")
    if bad:
        print(f"⚠ {len(bad)} unreadable event lines → check --fix")
    if args.ack:
        course["explain_acked"] = sorted(set(acked if isinstance(acked, list) else []) | {explain_ack_key(e) for e in explains})
        course.pop("explain_ack", None)
        save_course(root, course)
        print(f"Marked {len(fresh)} explanation(s) as reviewed.")


# ----------------------------------------------------------------- server
_home_lock = threading.Lock()


def _rebuild_home_quietly(root: Path):
    """After a lesson is finished: write its results (recap, note, concepts, gaps: finish_lesson), then rebuild START HERE,
    the index table, index.json and index.html, off the request thread."""
    with _home_lock:
        try:
            events, _ = read_events(root)
            for n in lesson_notes(root):
                if n["nn"] in complete_events(events) and not n["fm"].get("finished"):
                    finish_lesson(root, n["nn"])
            build_home(root)
        except BaseException as e:  # never take the server down; the next check --fix rebuilds anyway
            print(f"{now_iso()} home rebuild failed: {e!r}", file=sys.stderr, flush=True)


class _Server(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError, socket.timeout)):
            return  # the page went away mid-response (navigation, closed tab): nothing to report
        super().handle_error(request, client_address)


class LearnedHandler(SimpleHTTPRequestHandler):
    course_root: Path = None
    course_slug: str = ""
    events_path: Path = None
    port: int = 0
    cache: dict = None
    rebuild_home: bool = False
    log_file = None
    timeout = 10  # a request body that never arrives must not hold a thread forever

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(self.course_root), **kw)

    def log_message(self, fmt, *args):
        if self.log_file:
            try:
                with open(self.log_file, "a") as f:
                    f.write("%s %s\n" % (now_iso(), fmt % args))
            except Exception:
                pass

    def _origins(self):
        # "null" stays allowed because lessons opened as file:// pages send it. Accepted risk: any sandboxed or
        # file:// page sends null too, so it can read the ping and post events; events are still validated and must
        # name this course, and no course file is ever served cross-origin.
        return ("null", f"http://127.0.0.1:{self.port}", f"http://localhost:{self.port}")

    def _origin_ok(self):
        o = self.headers.get("Origin")
        return o is None or o in self._origins()

    def _host_ok(self):
        # A DNS-rebinding page reaches 127.0.0.1 under its own host name; only answer our own names.
        h = (self.headers.get("Host") or "").lower()
        return not h or h in (f"127.0.0.1:{self.port}", f"localhost:{self.port}")

    def _path_blocked(self) -> bool:
        """True for anything inside .learned/ or outside the course root, however the path is spelled
        (%-escapes, /./, .., letter case on a case-insensitive disk, symlinks)."""
        raw = urllib.parse.unquote(urllib.parse.urlparse(self.path).path)
        if ".." in raw or ".learned" in [p.casefold() for p in raw.split("/")]:
            return True
        real = os.path.realpath(self.translate_path(self.path)).casefold()
        root = os.path.realpath(str(self.course_root)).casefold()
        learned = os.path.join(root, ".learned")
        inside = real == root or real.startswith(root + os.sep)
        return not inside or real == learned or real.startswith(learned + os.sep)

    def _cors(self):
        o = self.headers.get("Origin")
        if o and o in self._origins():  # never reflect another site's origin
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        try:
            self.send_response(code)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True

    def end_headers(self):
        if self.command in ("GET", "HEAD") and not self.path.startswith("/__learned/"):
            self.send_header("Cache-Control", "no-store")  # edits show on reload; never verify a stale copy
            if "Accept-Ranges" not in str(getattr(self, "_headers_buffer", b"")):
                self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def do_OPTIONS(self):
        if not self._host_ok():
            return self._json(403, {"ok": False, "error": "host not allowed"})
        self.send_response(HTTPStatus.NO_CONTENT)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if not self._host_ok():
            return self._json(403, {"ok": False, "error": "host not allowed"})
        path = urllib.parse.urlparse(self.path).path
        if path == "/__learned/ping":
            return self._json(200, {"ok": True, "course": self.course_slug, "version": 1, "pid": os.getpid()})
        if self._path_blocked():
            return self._json(403, {"ok": False, "error": "forbidden"})
        rng = self.headers.get("Range")
        if rng:
            return self._range(rng)
        return super().do_GET()

    def _range(self, rng):
        # Byte ranges: Chrome cannot seek audio (chapter jumps, resume) without them.
        fpath = self.translate_path(self.path)
        if not os.path.isfile(fpath):
            return super().do_GET()
        size = os.path.getsize(fpath)
        m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
        if not m or (not m.group(1) and not m.group(2)):
            return super().do_GET()
        if m.group(1):
            start = int(m.group(1))
            end = min(int(m.group(2)) if m.group(2) else size - 1, size - 1)
        else:
            start, end = max(0, size - int(m.group(2))), size - 1
        if start > end or start >= size:
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(HTTPStatus.PARTIAL_CONTENT)
        self.send_header("Content-Type", self.guess_type(fpath))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        with open(fpath, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(65536, left))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    return
                left -= len(chunk)

    def do_HEAD(self):
        if not self._host_ok():
            return self._json(403, {"ok": False, "error": "host not allowed"})
        if self._path_blocked():
            return self._json(403, {"ok": False, "error": "forbidden"})
        return super().do_HEAD()

    def do_POST(self):
        if not self._host_ok():
            return self._json(403, {"ok": False, "error": "host not allowed"})
        path = urllib.parse.urlparse(self.path).path
        if path not in ("/__learned/event", "/__learned/events"):
            return self._json(404, {"ok": False, "error": "unknown endpoint"})
        if not self._origin_ok():
            return self._json(403, {"ok": False, "error": "origin not allowed"})
        try:
            n = int(self.headers.get("Content-Length", ""))
        except ValueError:
            n = -1
        if n < 0:
            return self._json(400, {"ok": False, "error": "missing or bad Content-Length"})
        if n == 0:
            return self._json(400, {"ok": False, "error": "empty"})
        if n > 512 * 1024:
            return self._json(413, {"ok": False, "error": "too large (512 KB per request)"})
        try:
            data = json.loads(self.rfile.read(n).decode("utf-8"))
        except socket.timeout:
            return self._json(408, {"ok": False, "error": "request body timed out"})
        except Exception:
            return self._json(400, {"ok": False, "error": "body must be JSON (sent as text/plain)"})
        items = data if isinstance(data, list) else [data]
        good, rejected = [], []
        for i, e in enumerate(items):
            if i >= 2000:
                rejected.append({"index": i, "reason": "batch cap (2000 events per request)"})
                continue
            clean, why = validate_event(e, self.course_slug)
            (good.append(clean) if clean else rejected.append({"index": i, "reason": why}))
        added, dupes = append_events(self.events_path, good, self.cache)
        if added and self.rebuild_home and any(e["kind"] == "complete" for e in good):
            threading.Thread(target=_rebuild_home_quietly, args=(self.course_root,)).start()
        return self._json(200, {"ok": True, "accepted": added, "duplicates": dupes, "rejected": rejected})


def make_server(root: Path, port: int, events_path: Path = None, log_file: Path = None):
    course = load_course(root)
    main_events = root / ".learned" / "events.jsonl"
    events_path = events_path or main_events
    handler = type("H", (LearnedHandler,), {"course_root": root, "course_slug": course["slug"], "events_path": events_path,
                                             "cache": {"known": None, "sig": None}, "log_file": log_file,
                                             "rebuild_home": events_path == main_events})
    srv = _Server(("127.0.0.1", port), handler)
    handler.port = srv.server_address[1]
    return srv


def cmd_serve(args):
    root = find_course(args.course)
    course = load_course(root)
    rec = server_record(root)
    port = args.port or (rec and rec[1]) or course["port"]
    url = f"http://127.0.0.1:{port}/"
    if args.stop:
        if not rec:
            print(f"no server running for {course['title']}"
                  + (f" (something answers on {url}; stop it from its own window)" if server_alive(port, course["slug"]) else ""))
            return
        try:
            os.kill(rec[0], signal.SIGTERM)
        except ProcessLookupError:
            pass
        for _ in range(30):
            if not _is_learned_server(rec[0]):
                break
            time.sleep(0.1)
        for f in ("server.json", "server.pid"):
            (root / ".learned" / f).unlink(missing_ok=True)
        print(f"stopped server pid {rec[0]}")
        return
    if args.status:
        alive = server_alive(port, course["slug"])
        print(f"{'running' if alive else 'not running'} {url}" + (f" (pid {rec[0]})" if alive and rec else ""))
        return
    if server_alive(port, course["slug"]):
        print(f"already running: {url}")
        if args.open:
            subprocess.run(["open", url + (args.open if isinstance(args.open, str) else "Lessons/attachments/index.html")])
        return
    if args.detach:
        log = root / ".learned" / "server.log"
        cmd = [sys.executable, str(Path(__file__).resolve()), "serve", "-c", str(root), "--port", str(port)]
        with open(log, "a") as lf:
            proc = subprocess.Popen(cmd, stdout=lf, stderr=lf, stdin=subprocess.DEVNULL, start_new_session=True)
        for _ in range(40):
            if server_alive(port, course["slug"]):
                rec = server_record(root)  # the process that bound the port wrote it
                print(f"serving {root.name} at {url} (pid {rec[0] if rec else proc.pid}, log .learned/server.log)")
                touch_registry(root)
                return
            if proc.poll() is not None and not server_alive(port, course["slug"]):
                break  # it exited (port busy, bad course): the log says why
            time.sleep(0.15)
        if proc.poll() is None:
            proc.terminate()
        die(f"server did not come up on port {port}; see {log}")
    try:
        srv = make_server(root, port, log_file=root / ".learned" / "server.log")
    except OSError as e:
        die(f"port {port} is busy ({e}); pass --port or stop the other process")
    recf = root / ".learned" / "server.json"
    write(recf, json.dumps({"pid": os.getpid(), "port": port, "started": now_iso()}) + "\n")
    (root / ".learned" / "server.pid").unlink(missing_ok=True)
    for s in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(s, lambda *a: sys.exit(0))  # so the finally below removes server.json
    print(f"serving {root.name} at {url}  (Ctrl-C to stop)", flush=True)
    if args.open:
        target = args.open if isinstance(args.open, str) else "Lessons/attachments/index.html"
        threading.Timer(0.4, lambda: subprocess.run(["open", url + urllib.parse.quote(target)])).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        try:
            if json.loads(read(recf)).get("pid") == os.getpid():
                recf.unlink()
        except Exception:
            pass


# ----------------------------------------------------------------- lesson
def cmd_lesson(args):
    root = find_course(args.course)
    course = load_course(root)
    nn = nn4(args.nn)
    syl = {nn4(l["nn"]): l for l in syllabus_lessons(course)}
    plan = syl.get(nn, {})
    title = re.sub(r"[\x00-\x1f\x7f]+", " ", args.title or plan.get("title") or "").strip() or die("--title needed (lesson not in the syllabus)")
    slug = args.slug or plan.get("slug") or slugify(title, "lesson")
    module = args.module or plan.get("module") or 1
    accent = args.accent or ((int(nn) - 1) % 6) + 1
    html_p = root / "Lessons" / "attachments" / f"{nn}-{slug}.html"
    # the real title stays in the frontmatter and syllabus; the file name drops / : and other unsafe characters
    note_p = root / "Lessons" / f"Lesson {nn2(nn)} - {safe_name(title, 120 - len(f'Lesson {nn2(nn)} - .md'), wiki=True)}.md"
    seg_p = root / "tools" / "lesson-audio" / "segments" / f"{nn}-{slug}.json"
    for p in (html_p, note_p):
        if p.exists():
            die(f"{p} already exists; edit it instead")
    notes = {n["nn"]: n for n in lesson_notes(root)}
    prev_n = notes.get(f"{int(nn) - 1:04d}")
    nxt = syl.get(f"{int(nn) + 1:04d}")
    pn = []
    if prev_n:
        pn.append(f"Previous: [[{prev_n['note'].stem}]].")
    if nxt:
        pn.append(f"Next: Lesson {nn2(nn4(nxt['nn']))} — {nxt['title']}.")
    vals = {"ACCENT": accent, "NN": nn2(nn), "TITLE": html.escape(title), "COURSE_SLUG": course["slug"],
            "COURSE_TITLE": html.escape(course["title"]), "LESSON": nn, "PORT": course["port"], "SLUG": slug,
            "MODULE": module, "DATE": today(), "PREV_NEXT": " ".join(pn)}
    page = sync_logo_text(fill(read(TEMPLATES / "lesson.html"), vals), logo_parts(root))
    note = fill(read(TEMPLATES / "Lesson.md"), dict(vals, TITLE=title, COURSE_TITLE=course["title"]), "md")
    if args.quick:  # quick mode has no audio: no card that promises it, no narration file
        page, _ = remove_elements(page, "l-audio", "audio")
        note = set_frontmatter_keys(note, {"mode": "quick", "audio": '"n/a — quick mode"'})
        note = re.sub(r"(^## Listen[ \t]*\n).*?(?=^## )", r"\1\nn/a — quick mode\n\n", note, count=1, flags=re.S | re.M)
    write(html_p, page)
    write(note_p, note)
    if not args.quick and not seg_p.exists():
        # Two hosts by default (audio.py 1.2): a young adult American woman and man, in conversation.
        cast = course.get("cast") or DEFAULT_CAST
        write(seg_p, json.dumps({"title": f"Lesson {nn2(nn)} — {title}", "artist": course["title"], "voice": cast[0]["voice"],
                                 "speed": 1.0, "cast": cast, "out": f"Lessons/attachments/media/{nn}-{slug}.m4a",
                                 "segments": [{"id": "01-open", "chapter": "Why this matters", "pause": 1.0,
                                               "lines": [{"who": cast[0]["id"], "text": "FILL"}, {"who": cast[1]["id"], "text": "FILL"}]}]},
                                indent=2, ensure_ascii=False) + "\n")
    mods = course.setdefault("syllabus", {}).setdefault("modules", [])
    if nn not in syl:
        mod = next((m for m in mods if m.get("n") == int(module)), None)
        if not mod:
            mod = {"n": int(module), "title": "", "lessons": []}
            mods.append(mod)
            mods.sort(key=lambda m: int(m.get("n") or 0))
        mod["lessons"].append({"nn": nn2(nn), "title": title, "slug": slug, "idea": ""})
        mod["lessons"].sort(key=lambda l: lesson_int(l.get("nn")) or 0)
        save_course(root, course)
    print(json.dumps({"html": str(html_p), "note": str(note_p), "segments": None if args.quick else str(seg_p), "accent": accent,
                      "mode": "quick" if args.quick else "full", "module": int(module),
                      "url": f"http://127.0.0.1:{course['port']}/Lessons/attachments/{urllib.parse.quote(html_p.name)}"},
                     indent=2, ensure_ascii=False))


# ----------------------------------------------------------------- review / log / ingest
def cmd_review(args):
    root = find_course(args.course)
    events, _ = read_events(root)
    course = load_course(root)
    try:
        on = dt.date.fromisoformat(args.date) if args.date else dt.date.today()
    except ValueError:
        die(f"--date must be a real date as YYYY-MM-DD, not {args.date}")
    data = compute_reviews(events, on=on, intervals=course.get("review_intervals") or INTERVALS)
    write(root / ".learned" / "reviews.json", json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    all_due = interleave([i for i in data["items"].values() if i["is_due"]])  # struggling items first
    due = all_due[: max(0, args.limit)]
    upcoming = sorted((i for i in data["items"].values() if not i["is_due"]), key=lambda i: i["due"])
    if args.json:
        print(json.dumps({"on": data["on"], "due_total": len(all_due), "due": due, "next_due": upcoming[0]["due"] if upcoming else None,
                          "struggling": [i for i in data["items"].values() if i["struggling"]]}, indent=2, ensure_ascii=False))
        return
    if not all_due:
        print(f"No reviews due on {data['on']}." + (f" Next: {upcoming[0]['due']} ({len([u for u in upcoming if u['due'] == upcoming[0]['due']])} items)." if upcoming else ""))
        return
    shown = f" (showing {len(due)}, --limit to see more)" if len(due) < len(all_due) else ""
    print(f"{len(all_due)} due on {data['on']}{shown}, struggling first, interleaved. Ask each as recall; log with:\n"
          f"  log --lesson NNNN --item ID --kind review --score 0|0.5|1 --response \"...\"\n")
    for i, it in enumerate(due, 1):
        late = (on - dt.date.fromisoformat(it["due"])).days
        flag = " ⚠ struggling" if it["struggling"] else ""
        print(f"{i}. [{it['lesson']}:{it['item']}] {it['prompt']}\n   last {fmt_score(it['last_score'])} · step {it['box'] + 1}/{len(data['intervals'])}"
              f"{' · %dd overdue' % late if late > 0 else ''}{flag}")


def cmd_log(args):
    root = find_course(args.course)
    course = load_course(root)
    events, _ = read_events(root)
    lesson = nn4(args.lesson)
    prompt = args.prompt
    if not prompt:
        prev = [e for e in events if e["lesson"] == lesson and e["item"] == args.item and e["prompt"]]
        prompt = prev[-1]["prompt"] if prev else ""
    e, why = validate_event({"course": course["slug"], "lesson": lesson, "item": args.item, "kind": args.kind,
                             "score": args.score, "response": args.response or "", "prompt": prompt, "ts": now_iso()})
    if not e:
        die(why)
    added, _ = append_events(root / ".learned" / "events.jsonl", [e])
    data = write_reviews(root)
    it = data["items"].get(f"{lesson}:{args.item}")
    print(f"logged {args.kind} {lesson}:{args.item} = {args.score:g}" + (f" → next due {it['due']}" if it else ""))


def cmd_ingest(args):
    root = find_course(args.course)
    course = load_course(root)
    if args.file in (None, "-"):
        text = sys.stdin.read()
    else:
        fp = Path(args.file).expanduser()
        if not fp.is_file():
            die(f"{fp} is not a file" if fp.exists() else f"no such file {fp}")
        try:
            text = read(fp)
        except UnicodeDecodeError:
            die(f"{fp} is not UTF-8 text; paste the Copy results text itself, or save it as plain text")
    objs, broken = json_objects_in(text)
    found, rejected = [], []
    for o in objs:
        if not any(k in o for k in ("kind", "item", "lesson", "course")):
            continue  # some other JSON in the paste, not an event
        e, why = validate_event(o, course["slug"])
        (found.append(e) if e else rejected.append(why))
    rejected += ["unreadable JSON (cut off or re-wrapped)"] * broken
    why = f" ({len(rejected)} rejected: {'; '.join(rejected[:3])})" if rejected else ""
    if not found:
        if "LEARNED RESULTS" in text:
            die("found the LEARNED RESULTS header but no events" + why + ". Paste the whole Copy results text, including every "
                "{…} line below '--- events'; nothing was saved")
        die("no events found in the text" + why + ". Expected the lesson's 'Copy results for Claude' text "
            "(LEARNED RESULTS v1 … --- events … one {…} per event); nothing was saved")
    added, dupes = append_events(root / ".learned" / "events.jsonl", found)
    write_reviews(root)
    print(f"ingested {added} new events ({dupes} already saved, {len(rejected)} rejected{': ' + '; '.join(rejected[:3]) if rejected else ''})")
    if re.search(r"finished: yes", text) and not any(e["kind"] == "complete" for e in found):
        print("warning: the header says finished: yes but no complete event came through; ask for the full Copy results text", file=sys.stderr)


def json_objects_in(text: str) -> tuple:
    """(objects, broken) for pasted text: every JSON object, arrays flattened, chat quote marks ('> ') removed,
    an object re-wrapped across lines joined back. broken counts lines that start an object and never parse."""
    text = "\n".join(re.sub(r"^[ \t]*(?:>[ \t]?)+", "", l) for l in text.split("\n"))  # never splitlines(): U+2028 stays
    dec, objs, broken, i = json.JSONDecoder(), [], 0, 0
    start = re.compile(r"\{|\[\s*\{")
    while True:
        m = start.search(text, i)
        if not m:
            break
        at, val = m.start(), None
        try:
            val, end = dec.raw_decode(text, at)
        except ValueError:
            # a hard wrap inserted newlines (inside strings too): drop them and try again
            seg = text[at:at + 200000]
            try:
                val, flat_end = dec.raw_decode(seg.replace("\n", ""))
                end, kept = at, 0
                while kept < flat_end:  # map the end back onto the original text
                    kept += seg[end - at] != "\n"
                    end += 1
            except ValueError:
                if not text[text.rfind("\n", 0, at) + 1:at].strip():
                    broken += 1
                i = at + 1
                continue
        objs += [v for v in (val if isinstance(val, list) else [val]) if isinstance(v, dict)]
        i = end
    return objs, broken


# ----------------------------------------------------------------- recap
RECAP_RE = re.compile(r"^## Recap[ \t]*\n(.*?)(?=^## |\Z)", re.S | re.M)
TEACHER_FILL = "_Teacher's note:_ FILL — what landed, what didn't, why (2–4 lines)."


def recap_state(note_text: str, finished: bool) -> str:
    """'owed' (finished, recap missing, placeholder or written before the finish), 'teacher' (written, teacher's
    note still FILL), 'ok', or 'none' (not finished, nothing written)."""
    m = RECAP_RE.search(note_text)
    block = m.group(1) if m else ""
    if RECAP_PLACEHOLDER in block or not block.strip():
        return "owed" if finished else "none"
    if finished and block.lstrip().startswith("**not finished yet**"):
        return "owed"
    return "teacher" if re.search(r"_Teacher's note:_\s*FILL", block) else "ok"


def gap_keys(root: Path) -> tuple:
    """(open, closed) sets of 'NNNN:item' evidence keys named in GAPS.md's Open and Closed tables."""
    p = root / "GAPS.md"
    text = read(p) if p.exists() else ""
    out = []
    for name in ("Open", "Closed"):
        m = re.search(rf"^## {name}\s*$(.*?)(?=^## |\Z)", text, re.S | re.M)
        keys = set()
        for line in (m.group(1) if m else "").split("\n"):
            if line.startswith("|") and not (name == "Open" and "✅" in line):
                keys |= {f"{a}:{b}" for a, b in re.findall(r"\b(\d{4}):([\w~-]+)", line)}
        out.append(keys)
    return out[0], out[1] - out[0]


def page_window(events, nn: str, done=None):
    """(start, end) of lesson nn's page session (D2): its first own event to its complete event, or to the
    last event logged while it is unfinished. None when nothing of the lesson's own was answered yet."""
    own = [e for e in events if e["lesson"] == nn]  # events are sorted by ts
    if not own:
        return None
    return own[0]["ts"], done["ts"] if done else events[-1]["ts"]


def lesson_pages(root: Path) -> dict:
    """{nn: page} for every lesson that has a page (the note's rendered page first)."""
    out = {n["nn"]: n["html"] for n in lesson_notes(root) if n["html"] and n["html"].exists()}
    for p in lesson_html_files(root):
        out.setdefault(p.name[:4], p)
    return out


def review_explain_pages(root: Path, events) -> dict:
    """{explain_ack_key(e): nn} for explanations given as interleaved review items: the .l-explain sits inside
    page nn's [data-from] scope, so learned.js logs it under the source lesson, and its time lies in page nn's
    window. Every other explanation belongs to its own lesson's recap."""
    done, wins, out = complete_events(events), [], {}
    for nn, hp in lesson_pages(root).items():
        asked = {(a, b) for a, b in (page_items(hp) or {}).get("explain", []) if a}
        w = page_window(events, nn, done.get(nn)) if asked else None
        if w:
            wins.append((w[0], nn, w[1], asked))
    for e in events:
        if e["kind"] == "explain":
            hits = [(t0, nn) for t0, nn, t1, asked in wins
                    if nn != e["lesson"] and (e["lesson"], e["item"]) in asked and t0 <= e["ts"] <= t1]
            if hits:
                out[explain_ack_key(e)] = max(hits)[1]  # the page opened most recently before it
    return out


def review_answers(events, nn: str, page, done) -> list:
    """[(key, first event or None)] for the interleaved review items asked on lesson nn's page: the first
    review answer to each inside the page's window (page_window). Without the page, every review answer
    to another lesson in that window."""
    w = page_window(events, nn, done)
    if not w:
        return [(f"{a}:{b}", None) for a, b in (page or {}).get("rev", [])]
    first = {}
    for e in events:
        if e["kind"] == "review" and e["lesson"] != nn and w[0] <= e["ts"] <= w[1]:
            first.setdefault(f"{e['lesson']}:{e['item']}", e)  # a chat review before the page opened is not the page's
    if page is None:
        return list(first.items())
    return [(f"{a}:{b}", first.get(f"{a}:{b}")) for a, b in page["rev"]]


def recap_text(root: Path, nn: str, events) -> str:
    note = next((n for n in lesson_notes(root) if n["nn"] == nn), None)
    hp = note["html"] if note else next(iter(sorted((root / "Lessons" / "attachments").glob(f"{nn}-*.html"))), None)
    sc = lesson_scores(events, nn, hp)
    done = complete_events(events).get(nn)
    lines = []
    when = f"finished {local_day(done['ts'])}" if done else "not finished yet"
    lines.append(f"**{when}** · pretest **{fmt_score(sc['pre_s'])}/{sc['pre_of']}** → check **{fmt_score(sc['fin_s'])}/{sc['fin_of']}**")
    if sc["pre_of"] and sc["fin_of"]:
        a, b = sc["pre_s"] / sc["pre_of"], sc["fin_s"] / sc["fin_of"]
        lines[-1] += f" ({round(a * 100)}% → {round(b * 100)}%)"
    mins = finish_minutes(done)
    if mins:
        lines[-1] += f" · {mins} min"
    rows = concept_mastery(root, events, only_lesson=nn)
    if rows:
        lines.append("")
        lines.append("**By concept:** " + " · ".join(f"{c} {fmt_score(r['right'])}/{r['n']} ({r['status']})"
                                                     for c, r in sorted(rows.items(), key=lambda kv: kv[1]["right"] / kv[1]["n"])))
    if sc["unanswered"]:
        lines.append("")
        lines.append(f"**Unanswered** ({len(sc['unanswered'])} of {sc['fin_of']}, scored 0): " + ", ".join(f"`{i}`" for i in sc["unanswered"]))
    missed = [e for e in sc["fin"] if e["score"] < 1]
    lines.append("")
    lines.append("**Mistakes and partials**" if missed else "**Mistakes and partials:** none on first attempt.")
    for e in missed:
        lines.append(f"- `{e['item']}` ({e['kind']}, {fmt_score(e['score'])}) — {e['prompt']}" + (f" — answered: “{e['response'][:200]}”" if e["response"] else ""))
    pre_miss = [e for e in sc["pre"] if e["score"] < 1]
    if pre_miss:
        lines.append("")
        lines.append("**Pretest misses** (expected; check they were fixed by the end): " + ", ".join(f"`{e['item']}`" for e in pre_miss))
    # every explanation shows in exactly one recap, so "Explanations awaiting your feedback" always points to it
    rx = review_explain_pages(root, events)
    own_ex = [e for e in events if e["kind"] == "explain" and e["lesson"] == nn and explain_ack_key(e) not in rx]
    if own_ex:
        lines.append("")
        lines.append("**Self-explanations**")
        seen_ex = set()
        for e in own_ex:
            again = f" (again, {local_day(e['ts'])})" if e["item"] in seen_ex else ""
            seen_ex.add(e["item"])
            lines.append(f"- `{e['item']}`{again} self-rated {fmt_score(e['score'])}: “{e['response'][:400]}”")
    rev = review_answers(events, nn, sc["page"], done)
    rev_ex = [e for e in events if e["kind"] == "explain" and rx.get(explain_ack_key(e)) == nn]
    rev_ex_open = [f"{a}:{b}" for a, b in (sc["page"] or {}).get("explain", []) if a
                   and not any(e["lesson"] == a and e["item"] == b for e in rev_ex)]
    if rev or rev_ex or rev_ex_open:
        got = [e for _, e in rev if e]
        lines.append("")
        lines.append(f"**Interleaved review** {fmt_score(sum(e['score'] for e in got))}/{len(rev)} (reviews of earlier lessons: they feed "
                     "the review schedule, not this check): " + ", ".join(f"`{k}` {fmt_score(e['score']) if e else 'unanswered'}" for k, e in rev)
                     if rev else "**Interleaved review** (explanations of earlier lessons; feedback only, not scored)")
        for e in rev_ex:
            lines.append(f"- explanation `{e['lesson']}:{e['item']}` self-rated {fmt_score(e['score'])}: “{e['response'][:400]}”")
        for k in rev_ex_open:
            lines.append(f"- explanation `{k}` unanswered")
    lines.append("")
    open_keys, closed_keys = gap_keys(root)
    hints = []

    def miss_hint(key, prompt, where=""):
        if key in open_keys:
            return
        hints.append(f"`{key}` missed again{where}: reopen its closed gap?" if key in closed_keys
                     else f"open a gap for `{key}` ({where.strip() + ': ' if where else ''}{prompt[:80]})")
    for e in missed:
        if e["score"] == 0:
            miss_hint(f"{nn}:{e['item']}", e["prompt"])
    for key, e in rev:
        if e and e["score"] == 0:
            miss_hint(key, e["prompt"], " as an interleaved review here")
    # an open gap moves on its LATEST answer, from any lesson page or chat review
    latest = {}
    for e in events:
        if e["kind"] not in ("pretest", "complete", "explain"):
            latest[f"{e['lesson']}:{e['item']}"] = e
    mine = {f"{nn}:{i}" for i in (sc["page"]["fin"] if sc["page"] else [e["item"] for e in sc["fin"]])} | {k for k, _ in rev}
    for key in sorted(open_keys & mine):
        le = latest.get(key)
        if le and le["score"] == 1:
            hints.append(f"`{key}` latest answer correct ({local_day(le['ts'])}): evidence toward closing its gap")
        elif le:
            hints.append(f"`{key}` still {'partly ' if le['score'] else ''}missed on its latest answer ({local_day(le['ts'])}): its gap stays open")
    lines.append("**Gaps:** " + ("; ".join(hints) if hints else "none suggested by the data."))
    lines.append("")
    lines.append(TEACHER_FILL)
    return "\n".join(lines)


def finish_minutes(done) -> int:
    """Active minutes the learner spent on the page, from the complete event (learned.js 1.3 sends seconds)."""
    try:
        sec = json.loads(done["response"]).get("seconds") if done else None
    except (ValueError, TypeError, AttributeError):
        sec = None
    return max(1, round(sec / 60)) if isinstance(sec, (int, float)) and sec > 0 else 0


AUTO_GAP = "(auto)"


def sync_auto_gaps(root: Path, nn: str, weak: list, mastery: dict) -> list:
    """GAPS.md: one "(auto)" row per weak concept (never twice), and an auto row whose concept has since landed is marked
    with that evidence (closing it stays the teacher's call, on evidence: dossier.md#gaps)."""
    p = root / "GAPS.md"
    if not p.exists():
        return []
    t = read(p)
    m = re.search(r"^## Open\s*$(.*?)(?=^## |\Z)", t, re.S | re.M)
    if not m:
        return []
    block, changed = m.group(1), []
    lines = block.split("\n")
    nums = [int(x) for x in re.findall(r"^\|\s*(\d+)\s*\|", t, re.M)]
    for i, line in enumerate(lines):   # an earlier auto row whose concept has landed since
        cm = re.search(r"^\|\s*\d+\s*\|\s*(?:\[\[)?([^\]|]+?)(?:\]\])? has not landed[^|]*" + re.escape(AUTO_GAP), line)
        if cm and "🔴" in line and mastery.get(cm.group(1), {}).get("status") == "landed":
            r = mastery[cm.group(1)]
            cells = line.rstrip().rstrip("|").split("|")
            cells[-1] = f" 🔵 landed {today()}: {r['evidence']}; close it if it holds "
            lines[i] = "|".join(cells) + "|"
            changed.append(f"gap for {cm.group(1)} marked landed")
    last = max((i for i, l in enumerate(lines) if l.startswith("|")), default=None)
    for c in weak:
        if any((f"[[{c}]]" in l or f"| {c} has not landed" in l) and AUTO_GAP in l and "🔴" in l for l in lines):
            continue
        n = max(nums, default=0) + 1
        nums.append(n)
        r = mastery[c]
        row = f"| {n} | {concept_ref(root, c)} has not landed: {r['evidence']} {AUTO_GAP} | L{nn2(nn)} finish | — | 🔴 open · reinforcement recommended |"
        if last is None:
            lines[1:1] = ["", "| # | Gap | From | Blocks | Status |", "|---|---|---|---|---|", row]
            last = 4
        else:
            lines.insert(last + 1, row)
            last += 1
        changed.append(f"gap {n} opened for {c}")
    if changed:
        write(p, t[:m.start(1)] + "\n".join(lines) + t[m.end(1):])
    return changed


def finish_lesson(root: Path, nn: str) -> list:
    """Everything a finished lesson writes, at once (Phase E): the recap (keeping a teacher's note), the note's status, score,
    time, weak concepts and finish date, concept mastery, auto gap rows. build_home then refreshes START HERE and index.json.
    Safe to run again: it rewrites the same values."""
    events, _ = read_events(root)
    done = complete_events(events).get(nn)
    note = next((n for n in lesson_notes(root) if n["nn"] == nn), None)
    if not done or not note:
        return []
    sync_concepts(root, load_course(root))   # concept notes first, so gap rows and START HERE can link them
    with contextlib.redirect_stdout(io.StringIO()):
        cmd_recap(argparse.Namespace(course=str(root), nn=nn, write=True, force=True))
    sc = lesson_scores(events, nn, note["html"])
    rows = concept_mastery(root, events, only_lesson=nn)
    mastery = concept_mastery(root, events)
    weak = [c for c, r in rows.items() if mastery.get(c, r)["status"] == "weak"]
    upd = {"status": "complete", "score": json.dumps(f"{fmt_score(sc['fin_s'])}/{sc['fin_of']}"), "finished": local_day(done["ts"])}
    mins = finish_minutes(done)
    if mins:
        upd["time"] = json.dumps(f"{mins} min")
    upd["weak"] = "[" + ", ".join(json.dumps(f"[[{c}]]", ensure_ascii=False) for c in weak) + "]"
    t = read(note["note"])
    write(note["note"], set_frontmatter_keys(t, upd))
    return [f"L{nn2(nn)} results written"] + sync_auto_gaps(root, nn, weak, mastery)


def cmd_finish(args):
    root = find_course(args.course)
    out = finish_lesson(root, nn4(args.nn))
    if not out:
        die(f"Lesson {nn2(nn4(args.nn))} has no complete event or no note yet")
    out += build_home(root)
    print("finish: " + ", ".join(out))


REINFORCE_BASE = 9000   # reinforcement pages log as lessons 9001, 9002 …: outside the syllabus numbering


def reinforce_screens(concept: str, i: int) -> str:
    """One concept's screens: a new example, two recall questions, one explain-it, all tagged with it."""
    c = html.escape(concept, quote=True)
    return f"""
  <section class="l-screen" data-title="{c}">
    <h2>{c}, from a new angle</h2>
    <p>FILL: one NEW example of {c} (not the lesson's), from the learner's world (NOTES.md), sourced like any lesson text.</p>
    <div class="l-recall" data-id="c{i}r1" data-concept="{c}">
      <p class="l-q">FILL: a recall question on {c}, worded differently from the lesson's</p>
      <div class="l-answer"><p>FILL: model answer</p></div>
    </div>
    <div class="l-recall" data-id="c{i}r2" data-concept="{c}">
      <p class="l-q">FILL: a second recall question, applying {c} to the new example</p>
      <div class="l-answer"><p>FILL: model answer</p></div>
    </div>
    <div class="l-explain" data-id="c{i}ex" data-concept="{c}">
      <p class="l-q">FILL: "In your own words, …" about {c}</p>
      <div class="l-model"><p>FILL: expert explanation, 2–3 sentences.</p></div>
      <ul class="l-keypoints"><li>FILL: key point</li><li>FILL: key point</li></ul>
    </div>
  </section>
"""


def cmd_reinforce(args):
    """Scaffold a reinforcement for weak concepts: Lessons/Reinforcement RR - <concepts>.md and attachments/rRR-<slug>.html."""
    root = find_course(args.course)
    course = load_course(root)
    concepts = [c for x in args.concept for c in concept_names(x)] or die('name the concept(s): --concept "Stop reason"')
    have = [int(m.group(1)) for p in (root / "Lessons").glob("Reinforcement * - *.md") if (m := re.match(r"Reinforcement (\d+) - ", p.name))]
    rr = max(have, default=0) + 1
    title = " and ".join(concepts) if len(concepts) < 3 else ", ".join(concepts[:-1]) + " and " + concepts[-1]
    slug = slugify(title, "reinforce")[:60]
    lesson = f"{REINFORCE_BASE + rr:04d}"
    html_p = root / "Lessons" / "attachments" / f"r{rr:02d}-{slug}.html"
    note_p = root / "Lessons" / f"Reinforcement {rr:02d} - {safe_name(title, 80, wiki=True)}.md"
    page = fill_template("reinforce.html", {"ACCENT": ((rr + 2) % 6) + 1, "RR": f"{rr:02d}", "TITLE": title,
                                            "COURSE_SLUG": course["slug"], "COURSE_TITLE": course["title"], "LESSON": lesson,
                                            "PORT": course["port"], "MINUTES": 5 * len(concepts)})
    page = page.replace("<!-- SCREENS -->", "".join(reinforce_screens(c, i) for i, c in enumerate(concepts, 1)))
    write(html_p, sync_icon_text(sync_logo_text(page, logo_parts(root)), root))
    links = "[" + ", ".join(json.dumps(f"[[{c}]]", ensure_ascii=False) for c in concepts) + "]"
    write(note_p, "\n".join(["---", "type: Reinforcement", f"title: {yaml_str(f'Reinforcement {rr:02d} — {title}')}",
                             f"description: {yaml_str('A five-minute look at ' + title + ' from a new angle, recommended after a finish showed it had not landed.')}",
                             "tags: [reinforcement]", f"created: {today()}", f"updated: {today()}", f"lesson: \"{lesson}\"", f"concepts: {links}",
                             f"rendered: attachments/{html_p.name}", "status: built", "---", "",
                             f"# Reinforcement {rr:02d} — {title}", "",
                             f"> **[Open it](http://127.0.0.1:{course['port']}/Lessons/attachments/{html_p.name})** (saves progress) · "
                             f"[offline copy](attachments/{html_p.name})", "",
                             "Recommended, never required: the next lesson is open either way. Its answers feed the same concept mastery.",
                             "", "## Why", "", "FILL: which questions missed this idea, from the finish data (the concept note's evidence).", ""]))
    print(json.dumps({"page": str(html_p), "note": str(note_p), "lesson": lesson,
                      "url": f"http://127.0.0.1:{course['port']}/Lessons/attachments/{html_p.name}",
                      "next": "replace every FILL (a new example per concept, sourced; two recalls and an explain-it), then verify the page"},
                     indent=2, ensure_ascii=False))


def cmd_recap(args):
    root = find_course(args.course)
    nn = nn4(args.nn)
    events, _ = read_events(root)
    note = next((n for n in lesson_notes(root) if n["nn"] == nn), None)
    if not note and not any(e["lesson"] == nn for e in events) and not list((root / "Lessons" / "attachments").glob(f"{nn}-*.html")):
        die(f"no lesson {nn2(nn)} in this course: no lesson note, page or answers (see `status`)")
    text = recap_text(root, nn, events)
    if not args.write:
        print(text)
        return
    if not note:
        die(f"no lesson note for {nn}")
    done = complete_events(events).get(nn)
    if not done and not args.force:
        die(f"Lesson {nn2(nn)} is not finished (no complete event yet), so its recap would be empty; it is written "
            "after the learner presses Finish (pass --force to write it now anyway)")
    body = read(note["note"])
    m = RECAP_RE.search(body)
    block = "## Recap\n\n" + text + "\n"
    kept = False
    if m:
        old = m.group(1)
        if recap_state(body, bool(done)) not in ("owed", "none") and not args.force:
            print(f"Recap for L{nn2(nn)} is already written (check --fix writes it once the lesson is finished). "
                  f"Add your teacher's note under it; `recap {nn2(nn)} --write --force` regenerates the numbers and keeps the note.")
            return
        tm = re.search(r"_Teacher's note:_.*", old, re.S)
        note_text = tm.group(0).strip() if tm else ""
        if note_text and not re.match(r"_Teacher's note:_\s*FILL", note_text):  # hand-written judgement survives a refresh
            block = block.replace(TEACHER_FILL, note_text)
            kept = True
        body = body[:m.start()] + block + ("\n" if m.end() < len(body) else "") + body[m.end():]
    else:
        body = body.rstrip() + "\n\n" + block
    upd = {"updated": today()}
    if done:
        upd["status"] = "complete"
    write(note["note"], set_frontmatter_keys(body, upd))
    print(f"recap written to {note['note'].name}" + (" (your teacher's note kept)" if kept else ""))


# ----------------------------------------------------------------- home
def render_glossary(root: Path, course: dict) -> str:
    note = root / "Lessons" / "Reference 01 - Glossary.md"
    text = read(note) if note.exists() else ""
    _, start = frontmatter(text)
    body = text[start:]
    groups, cur = [], None
    # line by line: a "## Group" heading ends the block above it, so a term may follow it directly
    blocks, blk = [], []
    for line in body.split("\n"):
        if re.match(r"^##\s+\S", line.strip()):
            blocks += ["\n".join(blk), line.strip()]
            blk = []
        elif not line.strip():
            blocks.append("\n".join(blk))
            blk = []
        else:
            blk.append(line)
    blocks.append("\n".join(blk))
    for b in blocks:
        b = b.strip()
        h = re.match(r"^##\s+(.+)$", b)
        if h:
            cur = {"name": h.group(1).strip(), "terms": []}
            groups.append(cur)
            continue
        m = re.match(r"^\*\*(.+?)\*\*\s*(\(([^)]*)\))?\s*:\s*\n?(.*)$", b, re.S)
        if m:
            if cur is None:
                cur = {"name": "Terms", "terms": []}
                groups.append(cur)
            rest = m.group(4).strip()
            avoid = ""
            am = re.search(r"^_Avoid_\s*:\s*(.+)$", rest, re.M)
            if am:
                avoid = am.group(1).strip()
                rest = rest[:am.start()].strip()
            cur["terms"].append({"term": m.group(1), "tag": m.group(3) or "", "def": rest, "avoid": avoid})
    n = sum(len(g["terms"]) for g in groups)

    def md_inline(s):
        s = html.escape(s)
        s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
        s = re.sub(r"_(.+?)_", r"<em>\1</em>", s)
        return re.sub(r"`(.+?)`", r"<code>\1</code>", s)
    parts = []
    for g in groups:
        if not g["terms"]:
            continue
        parts.append(f"<h2>{html.escape(g['name'])}</h2>\n<dl>")
        for t in g["terms"]:
            parts.append(f'<div class="l-term"><dt>{md_inline(t["term"])}' + (f"<small>{html.escape(t['tag'])}</small>" if t["tag"] else "")
                         + f"</dt><dd>{md_inline(t['def'])}" + (f'<div class="l-avoid">Avoid: {md_inline(t["avoid"])}</div>' if t["avoid"] else "")
                         + "</dd></div>")
        parts.append("</dl>")
    empty = "" if n else '<p class="l-small">No terms yet. Terms are added once they have landed.</p>'
    return f"""<!doctype html>
<html lang="en" data-accent="1">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(course['title'])} · Glossary</title>
<meta name="learned-course" content="{course['slug']}"><meta name="learned-lesson" content="glossary">
<link rel="icon" href="assets/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/theme.css"><link rel="stylesheet" href="assets/learned.css">
<script src="assets/learned.js"></script>
</head>
<body>
<!-- Generated by learned.py home from Reference 01 - Glossary.md. Edit the note, not this file. -->
<main class="l-lesson l-page">
<header class="l-hero"><svg class="l-hero-logo" data-learned-logo aria-hidden="true"></svg>
<p class="l-eyebrow">{html.escape(course['title'])} · Reference 01</p><h1>Glossary</h1>
<p class="l-subtitle">{n} term{'s' if n != 1 else ''} that have landed. Type to filter; searches definitions too.</p></header>
<input class="l-gloss-filter" type="search" placeholder="Filter terms…" aria-label="Filter terms">
{empty}
{chr(10).join(parts)}
</main>
</body>
</html>
"""


def course_index_html(root: Path, course: dict, events) -> str:
    """Lessons/attachments/index.html — the branded landing page the server opens."""
    notes = lesson_notes(root)
    done = complete_events(events)
    built = {n["nn"] for n in notes}
    reviews = compute_reviews(events, intervals=course.get("review_intervals") or INTERVALS)
    due = sum(1 for i in reviews["items"].values() if i["is_due"])
    total = max(len(syllabus_lessons(course)), len(notes))
    cards = []
    for n in notes:
        h = n["html"]
        if not h or not h.exists():
            continue
        sc = lesson_scores(events, n["nn"], h)
        meta = f"✓ finished {local_day(done[n['nn']]['ts'])} · {fmt_score(sc['pre_s'])}/{sc['pre_of']} → {fmt_score(sc['fin_s'])}/{sc['fin_of']}" if n["nn"] in done else "ready to take"
        a = audio_info(root, h)
        if a:
            meta += f" · 🎧 {a['mmss']}"
        cards.append(f'<a class="l-link" data-kind="tool"{" data-pick" if n["nn"] not in done and not any("data-pick" in c for c in cards) else ""} href="{urllib.parse.quote(h.name)}">'
                     f'<span class="l-link-title">Lesson {nn2(n["nn"])} — {html.escape(n["title"])}</span>'
                     f'<span class="l-link-meta">{html.escape(meta)}</span>'
                     f'<span class="l-link-why">{html.escape(n["fm"].get("description", ""))}</span></a>')
    for l in syllabus_lessons(course):
        if nn4(l["nn"]) not in built:
            cards.append(f'<div class="l-card"><strong>Lesson {nn2(l["nn"])} — {html.escape(l["title"])}</strong><br><span class="l-small">planned · built in a coming session</span></div>')
    return f"""<!doctype html>
<html lang="en" data-accent="1">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(course['title'])}</title>
<meta name="learned-course" content="{course['slug']}"><meta name="learned-lesson" content="index">
<link rel="icon" href="assets/logo.svg" type="image/svg+xml">
<link rel="stylesheet" href="assets/theme.css"><link rel="stylesheet" href="assets/learned.css">
<script src="assets/learned.js"></script>
</head>
<body>
<!-- Generated by learned.py home. Rebuilt every session; edits are overwritten. -->
<main class="l-lesson l-page">
<header class="l-hero"><svg class="l-hero-logo" data-learned-logo aria-hidden="true"></svg>
<p class="l-eyebrow">{html.escape(course.get('topic', ''))}</p><h1>{html.escape(course['title'])}</h1>
<p class="l-subtitle">{f"{len(done)} of {total} lessons finished" if total else "No syllabus yet: research and map come next"} · {due} review{'s' if due != 1 else ''} due today</p></header>
<div class="l-links">
{chr(10).join(cards) if cards else '<p class="l-small">No lessons yet.</p>'}
</div>
<div class="l-links"><a class="l-link" data-kind="tool" href="ref-01-glossary.html"><span class="l-link-title">Glossary</span><span class="l-link-meta">Reference 01</span><span class="l-link-why">Every term that has landed so far.</span></a></div>
<div class="l-callout is-tip"><span class="l-callout-title">Next session</span><p>Open Claude Code and type <code>/learned</code>. It starts with a quick review, then the next lesson.</p></div>
</main>
</body>
</html>
"""


def build_canvas(root: Path, course: dict, notes, done) -> dict:
    vault_root = root if course.get("mode") == "vault" else (Path(course["vault"]) if course.get("vault") else root)
    rel = os.path.relpath(root, vault_root)
    prefix = "" if rel == "." else rel + "/"
    nodes, edges = [], []
    built = {n["nn"]: n for n in notes}
    syl = syllabus_lessons(course)
    if not syl:
        syl = [{"nn": nn2(n["nn"]), "title": n["title"], "module": n["fm"].get("module", 1), "module_title": ""} for n in notes]
    mods = {}
    for l in syl:
        mods.setdefault(l.get("module") or 1, {"title": l.get("module_title", ""), "lessons": []})["lessons"].append(l)
    next_nn = next((nn4(l["nn"]) for l in syl if nn4(l["nn"]) not in done), None)
    x, prev_id = 0, None
    nodes.append({"id": "title", "type": "text", "x": 0, "y": -200, "width": 520, "height": 110,
                  "text": f"# {course['title']}\nCourse map — rebuilt by `learned.py home`. Green = finished, purple = next."})
    for mi, (mn, m) in enumerate(sorted(mods.items(), key=lambda kv: int(kv[0]))):
        lessons = m["lessons"]
        width = 300
        height = 60 + len(lessons) * 130
        nodes.append({"id": f"m{mn}", "type": "group", "x": x - 20, "y": -40, "width": width + 40, "height": height,
                      "label": f"Module {mn}" + (f" — {m['title']}" if m["title"] else "")})
        for li, l in enumerate(lessons):
            nn = nn4(l["nn"])
            nid = f"l{nn}"
            node = {"id": nid, "x": x, "y": 10 + li * 130, "width": width, "height": 100}
            if nn in built:
                node.update({"type": "file", "file": prefix + "Lessons/" + built[nn]["note"].name})
            else:
                node.update({"type": "text", "text": f"**L{nn2(nn)} {l['title']}**\n_planned_"})
            if nn in done:
                node["color"] = "4"
            elif nn == next_nn:
                node["color"] = "6"
            nodes.append(node)
            if prev_id:
                edges.append({"id": f"e{prev_id}-{nid}", "fromNode": prev_id, "fromSide": "bottom" if li else "right",
                              "toNode": nid, "toSide": "top" if li else "left"})
            prev_id = nid
        x += width + 120
    return {"nodes": nodes, "edges": edges}


def coverage_row(root: Path) -> str:
    """START HERE row for COVERAGE.md (courses with a purpose beyond curiosity)."""
    p = root / "COVERAGE.md"
    if not p.exists():
        return ""
    fm, _ = frontmatter(read(p))
    pct = str(fm.get("coverage") or "").strip()
    return "\n| Coverage | " + (f"**{pct}** of " if pct and "FILL" not in pct else "") + f"{fm.get('credential') or 'the outline'} — see [[COVERAGE]] |"


def concept_ref(root: Path, c: str) -> str:
    """[[Concept]] when its note exists (so the link resolves in folder and vault), else the plain name."""
    return f"[[{c}]]" if concept_path(root, c).exists() else c


def reinforce_row(root: Path, events) -> str:
    """START HERE: weak concepts get a recommended (never required) five-minute reinforcement."""
    weak = [c for c, r in concept_mastery(root, events).items() if r["status"] == "weak"]
    return ("\n| Recommended first | a five-minute reinforcement on " + ", ".join(concept_ref(root, c) for c in weak)
            + ': say "reinforce" (optional: the next lesson is open either way) |') if weak else ""


def concepts_row(root: Path) -> str:
    n = len(list((root / "Concepts").glob("*.md"))) if (root / "Concepts").is_dir() else 0
    return f"\n| `Concepts/` | {n} concept note{'s' if n != 1 else ''}, one per idea, linked to the lessons that teach it |" if n else ""


def start_here_text(root: Path, course: dict, events) -> str:
    notes = lesson_notes(root)
    done = complete_events(events)
    syl = syllabus_lessons(course)
    total = max(len(syl), len(notes))
    gaps = gap_counts(root)
    reviews = compute_reviews(events, intervals=course.get("review_intervals") or INTERVALS)
    due = sum(1 for i in reviews["items"].values() if i["is_due"])
    port = course["port"]
    finished = [n for n in notes if n["nn"] in done]
    last = "nothing yet"
    if finished:
        n = finished[-1]
        sc = lesson_scores(events, n["nn"], n["html"])
        last = (f"[[{n['note'].stem}]] — {local_day(done[n['nn']]['ts'])} — pretest {fmt_score(sc['pre_s'])}/{sc['pre_of']}"
                f" → check {fmt_score(sc['fin_s'])}/{sc['fin_of']}")
    built = {n["nn"] for n in notes}
    nxt_note = next((n for n in notes if n["nn"] not in done), None)
    if nxt_note:
        nxt = f"[[{nxt_note['note'].stem}]] — built, ready to take"
    else:
        plan = next((l for l in syl if nn4(l["nn"]) not in built), None)
        nxt = (f"Lesson {nn2(plan['nn'])} — {plan['title']} (built in your next session)" if plan
               else "no syllabus yet — research and map come next" if not syl and not notes else "the syllabus is complete")
    rows = []
    for n in notes:
        status = f"✅ {local_day(done[n['nn']]['ts'])}" if n["nn"] in done else "📖 ready"
        link = f"[open](http://127.0.0.1:{port}/Lessons/attachments/{urllib.parse.quote(n['html'].name)})" if n["html"] and n["html"].exists() else "—"
        rows.append(f"| {nn2(n['nn'])} | [[{n['note'].stem}\\|{n['title']}]] | {status} | {link} |")
    for l in syl:
        if nn4(l["nn"]) not in built:
            rows.append(f"| {nn2(l['nn'])} | {l['title']} | planned | — |")
    open_gaps = gaps["🔴"] + gaps["🟠"] + gaps["🔵"]
    return f"""---
type: Index
title: "START HERE"
description: {yaml_str(f"Where you are in {course['title']} and how to start a session. Rebuilt from the course state by learned.py home — do not edit by hand.")}
tags: [start-here, index, generated]
created: {course.get('created', today())}
updated: {today()}
generated: true
---

# START HERE — {course['title']}

> Rebuilt {today()} from the course's own records, so it can't go stale.
> Edits here are overwritten; put notes in [[NOTES]].

## Where you are

| | |
|---|---|
| Lessons finished | **{len(done)} of {total or '—'}** |
| Last finished | {last} |
| Next up | {nxt} |
| Open gaps | {open_gaps} — see [[GAPS]] |
| Reviews due today | {due} |{coverage_row(root)}{reinforce_row(root, events)}

## Start a session

Open Claude Code and type **`/learned`** (or just say "next lesson"). Every
session starts the same way, without you asking: a self-check of this folder,
your due reviews, open gaps first, then the next lesson.

**Opening lessons:** use the links below while Claude is running, or
double-click `tools/Start Server.command` first. That is what saves your
answers here. Opening the `.html` file directly still works offline; use **Copy
results for Claude** on the last screen and paste it into the chat.

## Lessons

| # | Lesson | Status | Interactive |
|---|---|---|---|
{chr(10).join(rows) if rows else '| — | no lessons yet | | |'}

## What lives where

| | |
|---|---|
| [[MISSION]] | why you're learning this |{concepts_row(root)}
| [[NOTES]] | how you like to be taught, examples from your world |
| [[GAPS]] | what hasn't landed yet |
| [[RESOURCES]] | every source and video, checked before use |
| [[Lessons - Index]] | all lessons, with audio and videos |
| [[Guide - Table of Contents]] | the research the course is built from |
| `Lessons/attachments/` | the interactive lessons, audio and brand |
| `learning-records/` | decisions that changed the course |
| `.learned/` | your answers and review schedule (hidden) |
"""


def index_table(root: Path, course: dict, events) -> str:
    notes = lesson_notes(root)
    done = complete_events(events)
    built = {n["nn"] for n in notes}
    port = course["port"]
    rows = ["| # | Lesson | Status | Open | Audio | Videos | Pretest → check |", "|---|---|---|---|---|---|---|"]
    for n in notes:
        fm = n["fm"]
        status = f"✅ {local_day(done[n['nn']]['ts'])}" if n["nn"] in done else "📖 ready"
        if fm.get("mode") == "quick":
            status += " · quick"
        h = n["html"]
        open_ = (f"[served](http://127.0.0.1:{port}/Lessons/attachments/{urllib.parse.quote(h.name)}) · [file](attachments/{urllib.parse.quote(h.name)})"
                 if h and h.exists() else "—")
        a = audio_info(root, h)
        audio = f"🎧 {a['mmss']}" if a else (fm.get("audio") if str(fm.get("audio", "")).startswith("n/a") else "—")
        vids = fm.get("videos") or "—"
        sc = lesson_scores(events, n["nn"], h)
        score = f"{fmt_score(sc['pre_s'])}/{sc['pre_of']} → {fmt_score(sc['fin_s'])}/{sc['fin_of']}" if (sc["pre"] or sc["fin"]) else "—"
        rows.append(f"| {nn2(n['nn'])} | [[{n['note'].stem}\\|{n['title']}]] | {status} | {open_} | {audio} | {vids} | {score} |")
    for l in syllabus_lessons(course):
        if nn4(l["nn"]) not in built:
            rows.append(f"| {nn2(l['nn'])} | {l['title']} | planned | — | — | — | — |")
    return "\n".join(rows) + f"\n\n_Table rebuilt {today()} by `learned.py home`._"


# ----------------------------------------------------------------- concepts and the machine index (dossier.md#concepts)
WIKI_NAME = re.compile(r"^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$")


def link_names(v) -> list:
    """Names from a front-matter list of wiki-links (["[[Agent loop]]", …]) or plain names."""
    out = []
    for x in (v if isinstance(v, list) else ([v] if v else [])):
        x = str(x).strip()
        m = WIKI_NAME.match(x)
        name = (m.group(1) if m else x).strip()
        if name:
            out.append(name)
    return out


def concept_path(root: Path, name: str) -> Path:
    return root / "Concepts" / (re.sub(r'[\\/:*?"<>|#^\[\]]', "-", name).strip() + ".md")


def sync_concepts(root: Path, course: dict) -> list:
    """One note per concept named in a lesson note's `concepts:`. Creates missing notes and keeps their `taught-in`
    current; never touches what the teacher wrote in them."""
    taught = {}
    for n in lesson_notes(root):
        page = page_items(n["html"]) if n["html"] else None
        tagged = [c for (scope, _), v in (page or {}).get("concepts", {}).items() if not scope for c in concept_names(v)]
        for c in link_names(n["fm"].get("concepts")) + tagged:   # the note's list, and anything its questions are tagged with
            if n["note"].stem not in taught.setdefault(c, []):
                taught[c].append(n["note"].stem)
    events, _ = read_events(root)
    mastery = concept_mastery(root, events)
    changed = []
    for name, lessons in sorted(taught.items()):
        p = concept_path(root, name)
        links = "[" + ", ".join(json.dumps(f"[[{x}]]", ensure_ascii=False) for x in lessons) + "]"
        m = mastery.get(name)
        upd = {"mastery": m["mastery"], "evidence": yaml_str(m["evidence"]), "status": m["status"]} if m else {}
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            t = fill_template("Concept.md", {"NAME": name, "COURSE_TITLE": course.get("title", ""), "TAUGHT_IN": "[]", "DATE": today()})
            write(p, set_frontmatter_keys(t, {"taught-in": links, **upd, **({"updated": today()} if upd else {})}))   # raw list: fill() would quote it
            changed.append(str(p.relative_to(root)))
        else:
            t = read(p)
            fm, _ = frontmatter(t)
            new = {}
            if link_names(fm.get("taught-in")) != lessons:
                new["taught-in"] = links
            if upd and (str(fm.get("mastery")) != str(m["mastery"]) or fm.get("status") != m["status"] or fm.get("evidence") != m["evidence"]):
                new.update(upd)
                new["updated"] = today()
            if new:
                write(p, set_frontmatter_keys(t, new))
                changed.append(str(p.relative_to(root)))
    return changed


def open_gaps(root: Path) -> list:
    """Gap numbers in GAPS.md's Open table (rows before the Closed heading)."""
    t = read(root / "GAPS.md") if (root / "GAPS.md").exists() else ""
    t = t.split("## Closed")[0]
    return [int(m.group(1)) for m in re.finditer(r"^\|\s*(\d+)\s*\|", t, re.M)]


def vault_index(root: Path, course: dict) -> dict:
    """.learned/index.json: every lesson, concept and tracker with what an agent needs to find it without searching."""
    notes = []
    for n in lesson_notes(root):
        fm = n["fm"]
        notes.append({"path": str(n["note"].relative_to(root)), "type": "Lesson", "lesson": n["nn"], "title": fm.get("title") or n["title"],
                      "module": fm.get("module", ""), "status": fm.get("status", ""), "score": fm.get("score", ""),
                      "concepts": link_names(fm.get("concepts")), "gaps": fm.get("gaps") or [],
                      "time": fm.get("time", ""), "weak": link_names(fm.get("weak")), "finished": fm.get("finished", ""),
                      "rendered": ("Lessons/" + fm["rendered"]) if fm.get("rendered") else ""})
    for p in sorted((root / "Concepts").glob("*.md")) if (root / "Concepts").is_dir() else []:
        fm, _ = frontmatter(read(p))
        notes.append({"path": str(p.relative_to(root)), "type": "Concept", "title": fm.get("title") or p.stem,
                      "taught_in": link_names(fm.get("taught-in")), "mastery": fm.get("mastery", ""), "status": fm.get("status", "")})
    for f, kind in (("MISSION.md", "Mission"), ("GAPS.md", "Tracker"), ("COVERAGE.md", "Coverage"), ("NOTES.md", "Notes"),
                    ("RESOURCES.md", "Resources"), ("Lessons/Reference 01 - Glossary.md", "Reference"), ("START HERE.md", "Home")):
        if (root / f).exists():
            row = {"path": f, "type": kind}
            if f == "GAPS.md":
                row["open"] = open_gaps(root)
            notes.append(row)
    mats = sorted(str(p.relative_to(root)) for p in (root / "materials").rglob("*") if p.is_file() and p.name not in ("README.md", ".DS_Store")) \
        if (root / "materials").is_dir() else []
    return {"course": course.get("slug"), "title": course.get("title"), "purpose": course.get("purpose", "curiosity"),
            "credential": course.get("credential", ""), "mode": course.get("mode"), "notes": notes, "materials": mats}


def build_home(root: Path) -> list:
    course = load_course(root)
    events, _ = read_events(root)
    changed = sync_concepts(root, course)   # first: START HERE and the index count the concept notes
    changed += sync_auto_gaps(root, "", [], concept_mastery(root, events))   # an auto gap whose concept has since landed

    def put(p: Path, text: str):
        if not p.exists() or read(p) != text:
            write(p, text)
            changed.append(str(p.relative_to(root)))
    put(root / "START HERE.md", start_here_text(root, course, events))
    idx = root / "Lessons" / "Lessons - Index.md"
    if idx.exists():
        t = read(idx)
        if INDEX_START in t and INDEX_END in t:
            a, b = t.index(INDEX_START) + len(INDEX_START), t.index(INDEX_END)
            put(idx, t[:a] + "\n" + index_table(root, course, events) + "\n" + t[b:])
    gl = render_glossary(root, course)
    gl = sync_logo_text(gl, logo_parts(root))
    put(root / "Lessons" / "attachments" / "ref-01-glossary.html", gl)
    put(root / "Lessons" / "attachments" / "index.html", sync_logo_text(course_index_html(root, course, events), logo_parts(root)))
    put(root / ".learned" / "index.json", json.dumps(vault_index(root, course), indent=1, ensure_ascii=False) + "\n")
    if course.get("mode") in ("vault", "existing"):
        canvas = json.dumps(build_canvas(root, course, lesson_notes(root), complete_events(events)), indent=1)
        put(root / "Course Map.canvas", canvas + "\n")
    if sync_logos(root):
        changed.append("inline logos")
    return changed


def cmd_home(args):
    root = find_course(args.course)
    touch_registry(root)
    changed = build_home(root)
    print("home: " + (", ".join(changed) if changed else "everything already current"))


# ----------------------------------------------------------------- check
def wiki_targets(root: Path) -> set:
    names = set()
    for p in root.rglob("*"):
        if ".learned" in p.parts or "cache" in p.parts:
            continue
        if p.is_file():
            names.add(p.name.lower())
            if p.suffix == ".md":
                names.add(p.stem.lower())
            if p.suffix == ".canvas":
                names.add(p.stem.lower())
    return names


def strip_code(md: str) -> str:
    md = re.sub(r"(?ms)^(```|````).*?^\1", "", md)
    return re.sub(r"`[^`\n]*`", "", md)


def norm_title(s: str) -> str:
    """Case, accents, punctuation and spacing do not count when a card's title is compared with YouTube's."""
    s = "".join(ch for ch in unicodedata.normalize("NFKD", html.unescape(s or "")) if not unicodedata.combining(ch))
    return " ".join(re.sub(r"[\W_]+", " ", s.casefold()).split())


def oembed(url: str) -> dict:
    q = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(url, safe="")
    with urllib.request.urlopen(urllib.request.Request(q, headers={"User-Agent": "learned/1"}), timeout=12) as r:
        return json.loads(r.read().decode())


def link_parts(text: str, node) -> tuple:
    """(title, meta) text of an .l-link card node from scan_html(text)."""
    inner = text[node["start"]:node.get("end") or len(text)]

    def part(cls):
        m = re.search(r'class="[^"]*\b' + cls + r'\b[^"]*"[^>]*>(.*?)</span>', inner, re.S)
        return " ".join(html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).split()) if m else ""
    return part("l-link-title"), part("l-link-meta")


def online_check(urls: list) -> list:
    """[(url, state, detail)], state 'ok', 'warn' or 'error'. YouTube via oEmbed (the card's title and channel
    must match), others by HTTP status; a host that blocks scripts (401/403/429) is a warning to open by hand."""
    out = []
    lock = threading.Lock()

    def one(item):
        url, expect_channel, expect_title = (tuple(item) + ("", ""))[:3]
        yt = bool(re.search(r"(youtube\.com/watch|youtu\.be/)", url))
        try:
            if yt:
                data = oembed(url)
                author, title = data.get("author_name", ""), data.get("title", "")
                state = "ok"
                detail = f"“{title}” — {author}"
                if expect_channel and expect_channel.lower() not in author.lower() and author.lower() not in expect_channel.lower():
                    state, detail = "error", detail + f" (card says channel “{expect_channel}”)"
                if expect_title and norm_title(expect_title) != norm_title(title):
                    state, detail = "error", detail + f" (card says title “{expect_title}”; use YouTube's exact title)"
            else:
                req = urllib.request.Request(url, method="GET", headers={"User-Agent": "Mozilla/5.0 learned/1"})
                with urllib.request.urlopen(req, timeout=12) as r:
                    state, detail = ("ok" if r.status < 400 else "error"), f"HTTP {r.status}"
        except urllib.error.HTTPError as e:
            if not yt and e.code in (401, 403, 429):
                state, detail = "warn", f"HTTP {e.code}: the site blocks scripts, so open it by hand to confirm it is live"
            else:
                state, detail = "error", f"HTTP {e.code}" + (" — video does not exist or is private" if yt else "")
        except Exception as e:
            state, detail = "error", f"error {e.__class__.__name__}: {e}"
        with lock:
            out.append((url, state, detail))
    threads = [threading.Thread(target=one, args=(u,)) for u in urls]
    for t in threads:
        t.start()
    for t in threads:
        t.join(20)
    return out


def cmd_check(args):
    root = find_course(args.course)
    course = load_course(root)
    fix = args.fix
    errors, warns, fixed = [], [], []
    d = today()
    vals = {"COURSE_TITLE": course["title"], "COURSE_SLUG": course["slug"], "TOPIC": course.get("topic", ""),
            "DATE": d, "LEARNER": course.get("learner", "the learner"), "WHY": course.get("why") or "FILL",
            "LEVEL": course.get("level") or "FILL", "SIZE": course.get("size", ""), "MISSION_TITLE": "FILL",
            "MODE": course.get("mode"), "PATH": str(root), "PORT": course["port"]}
    if fix:   # concept notes first, so a lesson note's [[concept]] links are checked against notes that exist
        made = [x for x in sync_concepts(root, course) if not x.startswith("gap")]
        if made:
            fixed.append("concept notes: " + ", ".join(made))

    # 1. files and folders
    for sub in REQUIRED_DIRS:
        if not (root / sub).is_dir():
            if fix:
                (root / sub).mkdir(parents=True, exist_ok=True)
                fixed.append(f"created {sub}/")
            else:
                errors.append(f"missing folder {sub}/")
    for f in REQUIRED_FILES:
        p = root / f
        if p.exists():
            continue
        if not fix:
            errors.append(f"missing {f}")
            continue
        if f in TEMPLATE_FOR:
            write(p, fill_template(TEMPLATE_FOR[f], vals))
        elif f.endswith(("learned.css", "learned.js", "theme.css")):
            shutil.copy2(COMPONENTS / Path(f).name, p)
        elif f.endswith("audio.py"):
            shutil.copy2(SKILL / "scripts" / "audio.py", p)
        elif f.endswith("Start Server.command"):
            write(p, read(TEMPLATES / "Start Server.command"))
            p.chmod(0o755)
        elif f.endswith("events.jsonl"):
            p.touch()
        elif f == "START HERE.md":
            pass  # rebuilt below
        else:
            errors.append(f"missing {f} (cannot recreate)")
            continue
        fixed.append(f"recreated {f}")

    # 2. frontmatter on dossier notes
    dossier = [root / f for f in ("README.md", "MISSION.md", "NOTES.md", "GAPS.md", "RESOURCES.md", "Guide - Table of Contents.md")]
    dossier += list(root.glob("Guide - Module *.md")) + list((root / "Lessons").glob("*.md")) + list((root / "learning-records").glob("*.md"))
    for p in dossier:
        if not p.exists():
            continue
        t = read(p)
        fm, _ = frontmatter(t)
        missing = [k for k in ("type", "title", "description", "tags", "created") if k not in fm]
        if "updated" not in fm and "date" not in fm and not p.parent.name == "learning-records":
            missing.append("updated")
        if missing:
            if fix:
                h1 = re.search(r"^# (.+)$", t, re.M)
                defaults = {"type": {"learning-records": "Learning Record"}.get(p.parent.name, "Note"),
                            "title": json.dumps(h1.group(1).strip() if h1 else p.stem, ensure_ascii=False), "description": '""',
                            "tags": "[]", "created": d, "updated": d}
                write(p, set_frontmatter_keys(t, {k: defaults[k] for k in missing}))
                fixed.append(f"frontmatter {', '.join(missing)} → {p.relative_to(root)}")
            else:
                errors.append(f"{p.relative_to(root)}: frontmatter missing {', '.join(missing)}")
        end = t.find("\n---", 4) if t.startswith("---\n") else -1
        bad_yaml = [l for l in t[4:end].split("\n") if yaml_line_bad(l)] if end > 0 else []
        if bad_yaml:
            warns.append(f"{p.relative_to(root)}: YAML (so Obsidian) misreads this frontmatter line, quote the value: {bad_yaml[0][:90]}")

    # 3. links in notes
    targets = wiki_targets(root)
    fill_warned = set()
    for p in root.rglob("*.md"):
        if ".learned" in p.parts or "_archive" in p.parts or "cache" in p.parts:
            continue
        t = strip_code(read(p))
        for m in re.finditer(r"!?\[\[([^\]\|#]+)(?:#[^\]\|]*)?(?:\\?\|[^\]]*)?\]\]", t):
            name = m.group(1).strip().rstrip("\\").strip().lower()
            if name and name not in targets and name + ".md" not in targets:
                if "fill" in name or name.endswith((".m4a", ".mp3")):
                    warns.append(f"{p.relative_to(root)}: [[{m.group(1)}]] not there yet" + (" (audio not built)" if "fill" not in name else ""))
                else:
                    errors.append(f"{p.relative_to(root)}: broken link [[{m.group(1)}]]")
        for m in re.finditer(r"(?<!!)\[[^\]]*\]\(([^)\s]+)\)", t):
            href = m.group(1)
            if re.match(r"^(https?:|mailto:|#|FILL|url$)", href):
                continue
            tgt = (p.parent / urllib.parse.unquote(href.split("#")[0])).resolve()
            if not tgt.exists():
                errors.append(f"{p.relative_to(root)}: broken link ({href})")
        if "FILL" in t and p.name not in ("START HERE.md",):
            warns.append(f"{p.relative_to(root)}: still has FILL placeholders")
            fill_warned.add(p)
        left = sorted(set(re.findall(r"\{\{[A-Z][A-Z0-9_]*\}\}", t)))
        if left:
            warns.append(f"{p.relative_to(root)}: template placeholders never filled: {', '.join(left)}")

    # 4. lessons: notes, html, widgets, ids, recaps
    events, bad = read_events(root)
    done = complete_events(events)
    notes = lesson_notes(root)
    note_nns = {n["nn"] for n in notes}
    notes_by_nn = {n["nn"]: n for n in notes}
    for n in notes:
        t = read(n["note"])
        heads = re.findall(r"^## (.+?)\s*$", t, re.M)
        for s in NOTE_SECTIONS:
            if s not in heads:
                errors.append(f"{n['note'].name}: missing section ## {s}")
        if not n["html"] or not n["html"].exists():
            errors.append(f"{n['note'].name}: rendered lesson not found ({n['fm'].get('rendered')})")
        elif link_names(n["fm"].get("concepts")):   # the lesson names its concepts: every scored question says which one it tests
            pg = page_items(n["html"]) or {}
            cm = pg.get("concepts", {})
            bare = [w for w in pg.get("fin", []) if ("", w) not in cm] + [f"{a}:{b}" for a, b in pg.get("rev", []) if (a, b) not in cm]
            if bare:
                warns.append(f"{n['html'].name}: {len(bare)} scored question(s) have no data-concept ({', '.join(bare[:6])}); "
                             "tag each with the idea it tests (pedagogy.md#concepts)")
        elif n["fm"].get("mode") == "quick" and any("l-audio" in x["cls"] for x in scan_html(read(n["html"])).nodes):
            errors.append(f"{n['html'].name}: a quick-mode lesson (note says mode: quick) still has an .l-audio card that promises audio; delete the card")
        if n["nn"] in done and (recap_state(t, True) == "owed" or not n["fm"].get("finished")):  # owed, or written before Phase E
            if fix:
                finish_lesson(root, n["nn"])   # recap (keeps a teacher's note), note keys, concept mastery, auto gaps
                fixed.append(f"results written for L{nn2(n['nn'])}")
                if n["note"] not in fill_warned and "FILL" in strip_code(read(n["note"])):  # its teacher's note is yours to write
                    warns.append(f"{n['note'].relative_to(root)}: still has FILL placeholders (the teacher's note under the new recap)")
            elif recap_state(t, True) == "owed":
                errors.append(f"{n['note'].name}: finished but Recap not written")
            else:
                warns.append(f"{n['note'].name}: finished, but its results (score, time, concepts) are not in the note yet (check --fix writes them)")
    pages = lesson_html_files(root)
    for hp in pages:
        if hp.name[:4] not in note_nns:
            warns.append(f"{hp.name}: no matching lesson note")
        text = read(hp)
        scan = scan_html(text)
        own = hp.name[:4]

        def scope_of(node):  # items in or on [data-from] are the source lesson's (learned.js keys them lesson:id)
            host = review_host(node)
            return review_from(host["attrs"]["data-from"]) if host else own
        for node in scan.nodes:  # learned.js logs a review item under its data-from, and the server takes only 0001-9999
            v = (node["attrs"].get("data-from") or "").strip() if "data-from" in node["attrs"] else None
            if v is None or re.fullmatch(r"\d{4}", v) and lesson_int(v):
                continue
            if re.fullmatch(r"\d{1,3}", v) and lesson_int(v):
                warns.append(f"{hp.name}: data-from=\"{v}\": write the 4-digit lesson number (data-from=\"{review_from(v)}\"); learned.js reads it that way")
            else:
                errors.append(f"{hp.name}: data-from=\"{v}\" is not a lesson number (0001-9999), so the server rejects every answer given under it")
        ids, edits, review_ids = {}, [], []
        for kind, node in widget_nodes(scan):
            # the browser keeps the FIRST data-id; an empty or repeated one is rewritten, never added to
            vals_ = [(v or "").strip() for k, v in node["attr_list"] if k == "data-id"]
            wid = vals_[0] if vals_ else None
            broken = broken_why(kind, node, scan)  # learned.js shows "This question is broken" and counts it nowhere
            if kind == "l-mcq" and broken:
                errors.append(f"{hp.name}: MCQ {wid or '(no id)'} has {broken}")
            if kind == "l-mcq" and node["children_opts"] < 2:
                errors.append(f"{hp.name}: MCQ {wid or '(no id)'} has {node['children_opts']} options")
            if kind == "l-recall" and broken:
                errors.append(f"{hp.name}: recall {wid or '(no id)'} has no .l-answer (the model answer): learned.js marks it broken")
            if kind in ("l-match", "l-order") and broken:
                errors.append(f"{hp.name}: {kind[2:]} {wid or '(no id)'} has {broken}: learned.js marks it broken")
            elif kind in ("l-match", "l-order"):  # 2 items shuffle as a coin flip: half the time the answer shows as authored
                lists = [x for x in scan.nodes if x["tag"] in ("ul", "ol") and any(p is node for p in x["parents"])]
                items = [x for x in scan.nodes if x["tag"] == "li" and lists and
                         next((p for p in reversed(x["parents"]) if p["tag"] in ("ul", "ol")), None) is lists[0]]
                if len(items) < 3:
                    warns.append(f"{hp.name}: {kind[2:]} {wid or '(no id)'} has {len(items)} {'pairs' if kind == 'l-match' else 'items'};"
                                 " use 3 or more so its shuffle can hide the answer")
            scope = scope_of(node)
            if wid and len(vals_) == 1:
                if (scope, wid) in ids:
                    errors.append(f"{hp.name}: duplicate data-id \"{wid}\"" + (f" among the review items from {scope}" if scope != own else ""))
                ids[(scope, wid)] = kind
                if scope != own:
                    review_ids.append((scope, wid))
            elif scope != own:
                errors.append(f"{hp.name}: a review item from {scope} has no usable data-id; give it that lesson's own data-id "
                              "for the item (check --fix cannot guess which)")
            else:
                edits.append((kind, node, next((v for v in vals_ if v), "")))
        for node in worked_steps(scan):  # "your turn" steps share the id space with the widgets
            wid, scope = (node["attrs"].get("data-id") or "").strip(), scope_of(node)
            if not wid:
                continue
            if broken_why("step", node, scan):
                errors.append(f"{hp.name}: your-turn step {wid} has no .l-answer (the worked step): learned.js marks it broken")
            if (scope, wid) in ids:
                errors.append(f"{hp.name}: duplicate data-id \"{wid}\" (a worked step and a widget"
                              + (f", among the review items from {scope})" if scope != own else ")"))
            ids[(scope, wid)] = "step"
            if scope != own:
                review_ids.append((scope, wid))
        for scope, wid in review_ids:  # a review re-asks the source item under its own id, so its schedule continues
            src = next((p for p in pages if p.name.startswith(scope + "-")), None)
            items = page_items(src) if src else None
            if items is None:
                warns.append(f"{hp.name}: review item {scope}:{wid} names lesson {scope}, which has no page")
            elif wid not in items["ids"]:
                warns.append(f"{hp.name}: review item {scope}:{wid} is not an item of {src.name}; reuse that item's data-id so its review schedule continues")
        if edits:
            if fix:
                plan = []
                for kind, node, keep in sorted(edits, key=lambda e: e[1]["start"]):  # number in document order
                    nid, k = keep, 1
                    while not nid or (own, nid) in ids:
                        nid, k = f"{WIDGETS[kind]}{k}", k + 1
                    ids[(own, nid)] = kind
                    plan.append((kind, node, nid))
                new = text
                for kind, node, nid in sorted(plan, key=lambda e: -e[1]["start"]):  # edit from the end
                    raw = node["raw"]
                    pos = node["start"]
                    if new[pos:pos + len(raw)] != raw:
                        errors.append(f"{hp.name}: could not place id on a {kind}")
                        continue
                    bare = re.sub(r"""\s+data-id(?![\w-])(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?""", "", raw, flags=re.I)
                    new = new[:pos] + bare[:-1].rstrip("/").rstrip() + f' data-id="{nid}"' + (" />" if raw.endswith("/>") else ">") + new[pos + len(raw):]
                write(hp, new)
                fixed.append(f"{hp.name}: assigned {len(edits)} missing or empty data-id(s)")
            else:
                errors.append(f"{hp.name}: {len(edits)} widget(s) without a usable data-id (missing, empty or repeated)")
        if "FILL" in re.sub(r"<!--.*?-->", "", text, flags=re.S):
            errors.append(f"{hp.name}: unfilled template text (FILL)")
        for k, href, node in scan.links:
            if re.match(r"^(https?:|mailto:|#|data:|javascript:|about:)", href) or "{{" in href or "FILL" in href:
                continue
            tgt = (hp.parent / urllib.parse.unquote(href.split("#")[0].split("?")[0])).resolve()
            if not tgt.exists():
                if href.endswith(".m4a") or href.endswith(".chapters.js"):
                    continue
                errors.append(f"{hp.name}: broken {k}=\"{href}\"")
        quick = (notes_by_nn.get(own) or {}).get("fm", {}).get("mode") == "quick"
        videos, picks = 0, 0
        for node in scan.nodes:
            a = node["attrs"]
            if "l-audio" in node["cls"] and a.get("data-src") and not quick:  # quick: reported above as an error
                if not (hp.parent / a["data-src"]).exists():
                    warns.append(f"{hp.name}: audio not built yet ({a['data-src']})")
            if "l-link" in node["cls"] and (a.get("data-kind") or "video") == "video":
                videos += 1
                picks += "data-pick" in a
                if "youtube" not in (a.get("href") or "") and "youtu.be" not in (a.get("href") or ""):
                    warns.append(f"{hp.name}: video card not on YouTube, verify by hand: {a.get('href')}")
                meta = link_parts(text, node)[1]
                mm = re.search(r"(?<![\d:])(?:(\d+):)?(\d{1,2}):(\d\d)(?![\d:])", meta)
                if mm and "data-long" not in a and int(mm.group(1) or 0) * 3600 + int(mm.group(2)) * 60 + int(mm.group(3)) > 20 * 60:
                    warns.append(f"{hp.name}: video {a.get('href')} is {mm.group(0)}, over 20 minutes without data-long (tools.md)")
        # lesson anatomy (pedagogy.md, tools.md): cheap static rules the walk-through cannot see
        finishes = sum(1 for x in scan.nodes if "l-finish" in x["cls"])
        if not finishes:
            errors.append(f"{hp.name}: no .l-finish: the learner cannot finish or copy results, and no recap is ever triggered")
        elif finishes > 1:
            warns.append(f"{hp.name}: {finishes} .l-finish blocks (a lesson has one Finish screen)")
        if any(x["tag"] == "iframe" for x in scan.nodes):
            errors.append(f"{hp.name}: has an <iframe>; lessons never embed one (link out with an .l-link card instead)")
        if not (videos == 0 and re.search(r"no good video found", text, re.I)):
            if not 2 <= videos <= 4:
                warns.append(f"{hp.name}: {videos} video card(s); a lesson ranks 2–4 (or says \"No good video found\")")
            if videos and picks != 1:
                warns.append(f"{hp.name}: {picks} video cards carry data-pick; exactly one is the start-here pick")
        sims = max(sum(1 for x in scan.nodes if "l-sim" in x["cls"]), len(re.findall(r"\bnew\s+p5\s*\(", text)))
        if sims > 1:
            warns.append(f"{hp.name}: {sims} simulations; a lesson has at most one (tools.md)")

    brand = root / "Lessons" / "attachments" / "brand.html"
    if brand.exists() and "FILL" in re.sub(r"<!--.*?-->", "", read(brand), flags=re.S):
        # the one-screen preview is shown to the learner before Lesson 01, so it must be finished by then
        (errors if pages else warns).append("brand.html: still has FILL template text; replace every FILL (brand.md) before the learner sees it")

    # 5. assets current
    assets = root / "Lessons" / "attachments" / "assets"
    for f in ("learned.css", "learned.js"):
        p = assets / f
        if p.exists():
            want = read(COMPONENTS / f).splitlines()[0]
            have = read(p).splitlines()[0] if read(p) else ""
            if want != have or (read(p) != read(COMPONENTS / f) and args.strict_assets):
                if fix:
                    shutil.copy2(COMPONENTS / f, p)
                    fixed.append(f"refreshed assets/{f} ({have[:30]} → {want[:30]})")
                else:
                    warns.append(f"assets/{f} is {have[:40]}; skill has {want[:40]}")

    # 6. theme contrast
    tp = assets / "theme.css"
    if tp.exists():
        errors.extend(theme_problems(read(tp), read(assets / "learned.css") if (assets / "learned.css").exists() else ""))

    # 7. events
    if bad:
        if fix:
            # under the events lock, from a fresh read: good lines are kept byte-for-byte, appends made meanwhile survive
            moved = drop_bad_event_lines(root / ".learned" / "events.jsonl", root / ".learned" / "events.rejected.jsonl")
            events, _ = read_events(root)
            if moved:
                fixed.append(f"moved {moved} bad event line(s) to events.rejected.jsonl")
        else:
            errors.append(f"events.jsonl: {len(bad)} unreadable line(s), first: line {bad[0][0]} ({bad[0][2]})")
    if fix:
        write_reviews(root, events)
    elif not (root / ".learned" / "reviews.json").exists():
        warns.append("reviews.json missing (review or check --fix rebuilds it)")

    # 8. home + registry + logos
    if fix:
        ch = build_home(root)
        if ch:
            fixed.append("rebuilt " + ", ".join(ch))
    else:
        exp = start_here_text(root, course, events)
        sh = root / "START HERE.md"
        if sh.exists() and re.sub(r"updated: .*", "", read(sh)) != re.sub(r"updated: .*", "", exp):
            warns.append("START HERE.md is stale (home rebuilds it)")
        parts = logo_parts(root)
        for p in (root / "Lessons" / "attachments").glob("*.html"):
            if sync_icon_text(sync_logo_text(read(p), parts), root) != read(p):
                warns.append(f"{p.name}: inline logo or icon link out of sync with assets/logo.svg / favicon.svg")
    if course.get("mode") == "existing" and course.get("vault") and Path(course["vault"]) not in root.parents:
        warns.append(f"the course folder is outside its vault {course['vault']}: Obsidian cannot see it and Course Map.canvas links will not resolve")
    reg = load_registry()
    entry = next((c for c in reg["courses"] if c.get("slug") == course["slug"]), None)
    if not entry or Path(entry["path"]) != root:
        if fix and not args.no_register:
            register(course, root)
            fixed.append("re-registered the course")
        else:
            warns.append("course not registered at this path (check --fix registers it)")

    # 9. online
    if args.online:
        urls = []
        files = lesson_html_files(root)
        if args.lesson:
            files = [f for f in files if f.name.startswith(nn4(args.lesson))]
        for hp in files:
            text = read(hp)
            sc = scan_html(text)
            for node in sc.nodes:
                href = node["attrs"].get("href") or ""
                if not href.startswith("http"):
                    continue
                channel, title = "", ""
                if "l-link" in node["cls"]:  # a card names its video: the title and channel must be YouTube's own
                    title, meta = link_parts(text, node)
                    channel = meta.split("·")[0].strip()
                urls.append((href, channel, title))
        seen, uniq = set(), []
        for u in urls:
            if u[0] not in seen:
                seen.add(u[0])
                uniq.append(u)
        for url, state, detail in sorted(online_check(uniq)):
            if state == "ok":
                print(f"  ✓ {url}  {detail}")
            else:
                (warns if state == "warn" else errors).append(f"online: {url} — {detail}")

    touch_registry(root)
    for f in fixed:
        print(f"fixed: {f}")
    for w in warns:
        print(f"warn:  {w}")
    for e in errors:
        print(f"ERROR: {e}")
    print(f"check: {len(errors)} error(s), {len(warns)} warning(s), {len(fixed)} fix(es)")
    sys.exit(1 if errors else 0)


# ----------------------------------------------------------------- verify
def resolve_target(root: Path, target: str) -> Path:
    att = root / "Lessons" / "attachments"
    if target == "brand":
        return att / "brand.html"
    if target in ("glossary", "ref"):
        return att / "ref-01-glossary.html"
    if re.fullmatch(r"\d{1,4}", target):
        hits = sorted(att.glob(f"{nn4(target)}-*.html"))
        if not hits:
            die(f"no rendered lesson {nn4(target)} in {att}")
        return hits[0]
    p = Path(target).expanduser()
    p = p if p.is_absolute() else (Path.cwd() / p)
    if not p.exists():
        die(f"no such file {p}")
    return p.resolve()


def cmd_verify(args):
    root = find_course(args.course)
    sync_logos(root)
    page = resolve_target(root, args.target)
    try:
        rel = page.relative_to(root)
    except ValueError:
        die("verify only serves pages inside the course folder")
    if ".learned" in [x.casefold() for x in rel.parts]:
        die(f"{rel} is inside .learned/, which the course server never serves; publish to tools/publish/ (the default) "
            "or another folder in the course, then verify that copy")
    att = root / "Lessons" / "attachments"
    # a lesson keeps its own folder; any other page is named by its whole path, so a published copy
    # (tools/publish/0001-x.html) never replaces the lesson's screenshots
    name = page.stem if page.parent == att else re.sub(r"[^\w.-]+", "-", str(rel.with_suffix(""))).strip("-")
    out = root / ".learned" / "verify" / name
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    ev_path = out / "events.jsonl"
    srv = make_server(root, 0, events_path=ev_path)
    port = srv.server_address[1]
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    url = f"http://127.0.0.1:{port}/" + urllib.parse.quote(str(rel))
    node = shutil.which("node") or next((str(c) for c in (Path(os.environ.get("LEARN3D_TOOLS", str(Path.home() / ".learn3d"))) / "bin" / "node",)
                                         if c.exists()), None) or die("node not found (verify needs Node >= 22; run the Learn3D setup.sh)")
    cmd = [node, str(SKILL / "scripts" / "verify.mjs"), "--url", url, "--out", str(out), "--reloads", str(1 if args.lite else args.reloads),
           "--timeout", str(args.timeout)]
    if args.play:
        cmd.append("--play")
    if args.lite:
        cmd.append("--lite")
    if args.probe:
        cmd += ["--probe", args.probe]
    note = next((n for n in lesson_notes(root) if n["html"] and n["html"].resolve() == page), None)
    if note and note["fm"].get("mode") == "quick":
        cmd.append("--quick")  # an audio card left in a quick lesson is then an error
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=args.timeout + 30)
    except subprocess.TimeoutExpired:
        srv.shutdown()
        die("verify timed out")
    srv.shutdown()
    try:
        report = json.loads(read(out / "report.json"))
    except Exception:
        print(r.stdout[-3000:], r.stderr[-3000:])
        die("verify produced no report")
    saved = read_events(root, ev_path)[0] if ev_path.exists() else []
    report["server_saved_events"] = len(saved)
    play = report.get("play") or {}
    # the probe's own events reach the same server after the walk: compare with the total including them
    emitted = play.get("eventsTotal") if args.probe and play.get("eventsTotal") is not None else play.get("events")
    if args.play and emitted is not None:
        if len(saved) != emitted:
            report["errors"].append(f"server saved {len(saved)} events but the page emitted {emitted}"
                                    + (" (walk and probe)" if emitted != play.get("events") else ""))
            report["ok"] = False
    write(out / "report.json", json.dumps(report, indent=2))
    print(f"verify {rel}: {'OK' if report['ok'] else 'PROBLEMS'}  (screens {report.get('screens')}, "
          f"shuffle balanced {report['shuffle']['balanced']} {report['shuffle']['histogram']}, "
          f"events page→server {emitted if emitted is not None else '-'}→{len(saved)})")
    if report.get("play"):
        print(f"  kinds: {report['play'].get('kinds')}  pill: {report['play'].get('pill')}")
    for e in report["errors"]:
        print(f"  ERROR {e}")
    for w in sorted(set(report["warnings"]))[:12]:
        print(f"  warn  {w}")
    if report.get("probe") is not None:
        print(f"  probe: {json.dumps(report['probe'])[:600]}")
    print(f"  screenshots ({len(report['shots'])}) in {out}/ — look at them:")
    print("    " + "  ".join(Path(s).name for s in report["shots"]))
    sys.exit(0 if report["ok"] else 1)


# ----------------------------------------------------------------- publish / cover
def cmd_publish(args):
    root = find_course(args.course)
    sync_logos(root)
    page = resolve_target(root, args.target)
    base = page.parent
    text = read(page)

    def inline_css(m):
        href = m.group(1)
        p = (base / href)
        if href.startswith("http") or not p.exists():
            return m.group(0)
        css = read(p)
        css = re.sub(r"url\((['\"]?)(?!data:|https?:)([^)'\"]+)\1\)", lambda u: f"url({data_uri(p.parent / u.group(2))})", css)
        return f"<style>/* {href} */\n{css}\n</style>"

    def data_uri(p: Path):
        if not p.exists():
            return str(p.name)
        mt = {".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".svg": "image/svg+xml"}.get(p.suffix.lower()) or mimetypes.guess_type(str(p))[0] or "application/octet-stream"
        return f"data:{mt};base64," + base64.b64encode(p.read_bytes()).decode()

    def inline_js(m):
        src = m.group(1)
        p = base / src
        if src.startswith("http") or not p.exists():
            return m.group(0)
        js = read(p).replace("</script", "<\\/script")
        return f"<script>/* {src} */\n{js}\n</script>"
    text = re.sub(r'<link rel="stylesheet" href="([^"]+)">', inline_css, text)
    text = re.sub(r'<script src="([^"]+)"( defer)?></script>', inline_js, text)
    text = re.sub(r'\s*<meta name="learned-port"[^>]*>', "", text)  # no localhost from an artifact
    text = re.sub(r'<link rel="icon"[^>]*>', "", text)

    def media(m):
        attr, src = m.group(1), m.group(2)
        p = base / src
        if src.startswith(("http", "data:")) or not p.exists():
            return m.group(0)
        if p.suffix in (".m4a", ".mp3") and not args.with_audio:
            return m.group(0)
        return f'{attr}="{data_uri(p)}"'
    text = re.sub(r'\b(src)="([^"]+\.(?:png|jpe?g|svg|webp|gif))"', media, text)
    inlined = 0
    if args.with_audio:
        for m in list(re.finditer(r'data-src="([^"]+\.m4a)"', text)):
            p = base / m.group(1)
            js = base / (m.group(1).rsplit(".", 1)[0] + ".chapters.js")
            if not (p.exists() and js.exists()):
                continue
            text = text.replace(m.group(0), f'data-src="{data_uri(p)}"', 1)
            # learned.js uses LEARNED_AUDIO[key] when it is already defined
            text = text.replace("</head>", f"<script>{read(js)}</script>\n</head>", 1)
            inlined += 1
    dropped = 0
    if not inlined:  # a card whose audio is not in the file would say "still being made" forever
        text, dropped = remove_elements(text, "l-audio", "audio")
    # default: inside the course (so `verify tools/publish/<name>` can serve it) but outside the lesson folders
    out = Path(args.out).expanduser() if args.out else root / "tools" / "publish" / page.name
    write(out, text)
    size = out.stat().st_size / 1e6
    blocked = re.findall(r'<link rel="stylesheet" href="(https?://(?!fonts\.googleapis\.com)[^"]+)"', re.sub(r"<!--.*?-->", "", text, flags=re.S))
    print(json.dumps({"out": str(out), "mb": round(size, 2), "fits_artifact": size <= 16,
                      "audio": "inlined" if inlined else ("card removed (no audio in this copy; --with-audio inlines it once built)" if dropped else "none"),
                      "warning": ("artifacts load stylesheets only from Google Fonts; these may be blocked: " + ", ".join(blocked)) if blocked else None,
                      "note": "Progress cannot reach the course server from an artifact; learners use Copy results for Claude."}, indent=2))


def yt_search(query: str) -> list:
    """Videos on YouTube's own search results page (the listing is a JSON blob, ytInitialData, inside the HTML):
    [{id, url, title, channel, length, seconds, views}] in YouTube's order."""
    url = "https://www.youtube.com/results?" + urllib.parse.urlencode({"search_query": query, "hl": "en", "gl": "US"})
    req = urllib.request.Request(url, headers={"Accept-Language": "en-US,en;q=0.9", "User-Agent":
                                 "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"})
    with urllib.request.urlopen(req, timeout=20) as r:
        page = r.read().decode("utf-8", "replace")
    m = re.search(r"(?:var ytInitialData|window\[\"ytInitialData\"\])\s*=\s*", page)
    if not m:
        raise ValueError("YouTube's results page had no ytInitialData (the page format changed, or a consent page came back)")
    data = json.JSONDecoder().raw_decode(page, m.end())[0]

    def txt(o):
        return (o.get("simpleText") or "".join(r.get("text", "") for r in o.get("runs", []))) if isinstance(o, dict) else ""
    out, seen, todo = [], set(), [data]
    while todo:  # iterative walk: the blob is deeply nested
        o = todo.pop()
        if isinstance(o, dict):
            v = o.get("videoRenderer")
            if isinstance(v, dict) and v.get("videoId") and v["videoId"] not in seen:
                seen.add(v["videoId"])
                length = txt(v.get("lengthText"))
                parts = [int(x) for x in length.split(":")] if re.fullmatch(r"[\d:]+", length or "x") else []
                secs = sum(x * 60 ** i for i, x in enumerate(reversed(parts))) if parts else None
                out.append({"id": v["videoId"], "url": f"https://www.youtube.com/watch?v={v['videoId']}", "title": txt(v.get("title")),
                            "channel": txt(v.get("ownerText")) or txt(v.get("longBylineText")), "length": length or "live/unknown",
                            "seconds": secs, "views": txt(v.get("viewCountText")) or txt(v.get("shortViewCountText"))})
            todo.extend(reversed(list(o.values())))
        elif isinstance(o, list):
            todo.extend(reversed(o))
    return out


def cmd_videos(args):
    try:
        found = yt_search(args.query)
    except Exception as e:
        die(f"YouTube search failed: {e}")
    cands = found[: max(1, args.n)]
    confirmed, lock = {}, threading.Lock()

    def one(v):
        try:
            data = oembed(v["url"])
        except Exception:
            return  # oEmbed 4xx: removed, private or not embeddable, so never cite it
        with lock:  # oEmbed's title and channel are the ones to put on the card
            confirmed[v["id"]] = dict(v, title=data.get("title") or v["title"], channel=data.get("author_name") or v["channel"])
    threads = [threading.Thread(target=one, args=(v,)) for v in cands]
    for t in threads:
        t.start()
    for t in threads:
        t.join(20)
    rows = [confirmed[v["id"]] for v in cands if v["id"] in confirmed]
    if args.json:
        print(json.dumps(rows, indent=2, ensure_ascii=False))
    else:
        print(f"{len(rows)} of {len(cands)} results confirmed with oEmbed (length and views come from the search listing):")
        for v in rows:
            long = " (over 20 min: needs data-long)" if v["seconds"] and v["seconds"] > 20 * 60 else ""
            print(f"{v['id']} | {v['length']}{long} | {v['channel']} | {v['title']} | {v['views']}\n    {v['url']}")
    if not rows:
        sys.exit(1)


def cmd_module(args):
    root = find_course(args.course)
    title = re.sub(r"[\x00-\x1f\x7f]+", " ", args.title).strip() or die("--title is empty")
    if args.n < 1:
        die("the module number starts at 1")
    p = root / f"Guide - Module {args.n}.md"
    if p.exists():
        die(f"{p} already exists; edit it instead")
    write(p, fill_template("Guide - Module.md", {"N": args.n, "MODULE_TITLE": title, "DATE": today()}))
    print(json.dumps({"guide": str(p), "next": "write the module's source text (formats/GUIDE-FORMAT.md); replace every FILL"}, indent=2, ensure_ascii=False))


def cmd_record(args):
    root = find_course(args.course)
    title = re.sub(r"[\x00-\x1f\x7f]+", " ", args.title).strip() or die("--title is empty")
    d = root / "learning-records"
    nums = [int(p.name[:4]) for p in d.glob("[0-9][0-9][0-9][0-9]-*.md")]
    nnnn = f"{max(nums, default=0) + 1:04d}"
    p = d / f"{nnnn}-{slugify(title, 'record')}.md"
    write(p, fill_template("learning-record.md", {"NNNN": nnnn, "TITLE": title, "DATE": today()}))
    print(json.dumps({"record": str(p), "next": "replace every FILL (formats/LEARNING-RECORD-FORMAT.md)"}, indent=2, ensure_ascii=False))


def cmd_cover(args):
    root = find_course(args.course)
    course = load_course(root)
    parts = logo_parts(root) or die("assets/logo.svg missing")
    att = root / "Lessons" / "attachments"
    tmp = att / ".cover.html"
    write(tmp, f"""<!doctype html><html data-theme="light"><head><meta charset="utf-8">
<link rel="stylesheet" href="assets/theme.css"><link rel="stylesheet" href="assets/learned.css">
<style>html,body{{margin:0;width:1400px;height:1400px;overflow:hidden}}
body{{display:grid;place-items:center;background:var(--brand);color:var(--on-brand);position:relative}}
body::before{{content:"";position:absolute;inset:0;background-image:var(--motif);background-size:96px 96px;opacity:.25}}
.c{{position:relative;text-align:center}} svg{{width:520px;height:520px;color:var(--on-brand)}}
h1{{font-family:var(--font-display);font-size:120px;line-height:1;margin:40px 60px 0;color:var(--on-brand)}}</style></head>
<body><div class="c"><svg data-learned-logo></svg><h1>{html.escape(course['title'])}</h1></div></body></html>""")
    write(tmp, sync_logo_text(read(tmp), parts))
    out = att / "media" / "cover.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    prof = root / ".learned" / "chrome-cover"
    try:
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={prof}",
                        "--window-size=1400,1400", "--virtual-time-budget=3000", f"--screenshot={out}", tmp.as_uri()],
                       capture_output=True, timeout=60)
    except subprocess.TimeoutExpired:
        pass
    finally:
        tmp.unlink(missing_ok=True)
        shutil.rmtree(prof, ignore_errors=True)
    if not out.exists():
        die("cover render failed (is Google Chrome installed?)")
    print(f"cover: {out} ({out.stat().st_size // 1024} KB) — look at it before using it")


# ----------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(prog="learned.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def add(name, fn, **kw):
        p = sub.add_parser(name, **kw)
        p.add_argument("-c", "--course", help="course folder or registered slug")
        p.add_argument("--debug", action="store_true", help="show the Python traceback on errors (or LEARNED_DEBUG=1)")
        p.set_defaults(fn=fn)
        return p

    p = add("new", cmd_new, help="scaffold a course")
    p.add_argument("--title", required=True)
    p.add_argument("--topic", required=True)
    p.add_argument("--home", choices=["folder", "vault", "existing"], default="folder")
    p.add_argument("--vault", help="existing vault folder (home=existing)")
    p.add_argument("--path", help="override the course folder path")
    p.add_argument("--slug")
    p.add_argument("--learner", default="the learner")
    p.add_argument("--why")
    p.add_argument("--mission", help="mission headline")
    p.add_argument("--level")
    p.add_argument("--size", choices=["short", "full", "single"], default="short")
    p.add_argument("--purpose", choices=PURPOSES, default="curiosity",
                   help="what the course is for (interview question 1); anything but curiosity gets COVERAGE.md")
    p.add_argument("--credential", help="certification, class or job standard the course follows (round two)")
    p.add_argument("--exam-date", help="exam or deadline, as the learner said it (round two)")
    p.add_argument("--target", help="the goal: pass, pass with margin, master it for work … (round two)")
    p.add_argument("--port", type=int)
    p.add_argument("--no-register", action="store_true")
    p = add("homes", cmd_homes, help="list Obsidian vaults (read-only)")
    p.add_argument("--json", action="store_true")
    add("list", cmd_list, help="registered courses")
    p = add("status", cmd_status, help="position report")
    p.add_argument("--ack", action="store_true", help="mark current explanations as given feedback")
    p = add("serve", cmd_serve, help="course server")
    p.add_argument("--port", type=int)
    p.add_argument("--detach", action="store_true")
    p.add_argument("--stop", action="store_true")
    p.add_argument("--status", action="store_true")
    p.add_argument("--open", nargs="?", const=True, default=False, help="open the browser (optionally at a path)")
    p = add("lesson", cmd_lesson, help="create lesson NN from templates")
    p.add_argument("nn")
    p.add_argument("--title")
    p.add_argument("--slug")
    p.add_argument("--module", type=int)
    p.add_argument("--accent", type=int, choices=range(1, 7))
    p.add_argument("--quick", action="store_true", help="quick mode: no audio card, note marked mode: quick, no narration file")
    p = add("review", cmd_review, help="due review items")
    p.add_argument("--json", action="store_true")
    p.add_argument("--limit", type=int, default=8)
    p.add_argument("--date", help="pretend today is YYYY-MM-DD")
    p = add("log", cmd_log, help="append one event")
    p.add_argument("--lesson", required=True)
    p.add_argument("--item", required=True)
    p.add_argument("--kind", required=True, choices=KINDS)
    p.add_argument("--score", required=True, type=float)
    p.add_argument("--prompt")
    p.add_argument("--response")
    p = add("ingest", cmd_ingest, help="ingest pasted Copy-results text")
    p.add_argument("file", nargs="?", default="-")
    p = add("recap", cmd_recap, help="lesson recap")
    p.add_argument("nn")
    p.add_argument("--write", action="store_true")
    p.add_argument("--force", action="store_true")
    p = add("check", cmd_check, help="self-heal")
    p.add_argument("--fix", action="store_true")
    p.add_argument("--online", action="store_true")
    p.add_argument("--lesson")
    p.add_argument("--strict-assets", action="store_true", help="also refresh assets that differ within a version")
    p.add_argument("--no-register", action="store_true")
    add("home", cmd_home, help="rebuild START HERE, index, glossary, canvas")
    p = add("reinforce", cmd_reinforce, help="scaffold a five-minute reinforcement for weak concepts")
    p.add_argument("--concept", action="append", default=[], help='a concept to reinforce (repeat, or "A; B")')
    p = add("finish", cmd_finish, help="write a finished lesson's results now (the server does this on Finish)")
    p.add_argument("nn")
    p = add("verify", cmd_verify, help="headless Chrome check")
    p.add_argument("target", help="lesson number, 'brand', 'glossary' or a path")
    p.add_argument("--play", action="store_true")
    p.add_argument("--reloads", type=int, default=4)
    p.add_argument("--timeout", type=int, default=150)
    p.add_argument("--lite", action="store_true", help="draft check: desktop walk only (no dark, phone, reduced motion), one reload")
    p.add_argument("--probe", help="JS run in the page after the walk (async function body); result in report.probe")
    p = add("publish", cmd_publish, help="one-file HTML for an artifact")
    p.add_argument("target")
    p.add_argument("--out")
    p.add_argument("--with-audio", action="store_true")
    add("cover", cmd_cover, help="render media/cover.png")
    p = add("videos", cmd_videos, help="search YouTube, print results confirmed with oEmbed")
    p.add_argument("query")
    p.add_argument("--n", type=int, default=8, help="how many search results to confirm (default 8)")
    p.add_argument("--json", action="store_true")
    p = add("module", cmd_module, help="create Guide - Module N.md from the template")
    p.add_argument("n", type=int)
    p.add_argument("--title", required=True)
    p = add("record", cmd_record, help="create the next learning-records/NNNN-slug.md")
    p.add_argument("--title", required=True)
    args = ap.parse_args(argv)
    try:
        args.fn(args)
    except KeyboardInterrupt:
        sys.exit(130)
    except Exception as e:  # one line, like every other learned: message; --debug keeps the traceback
        if args.debug or os.environ.get("LEARNED_DEBUG") == "1":
            raise
        if isinstance(e, OSError) and e.strerror:
            msg = f"{e.strerror}: {e.filename}" if e.filename else e.strerror
        elif isinstance(e, KeyError):
            msg = f"a record is missing the field {e}"
        else:
            msg = f"{e.__class__.__name__}: {e}"
        die(f"{msg} (run again with --debug for the traceback)")


if __name__ == "__main__":
    main()
