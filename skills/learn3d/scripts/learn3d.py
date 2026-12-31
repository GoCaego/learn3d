#!/usr/bin/env python3
"""learn3d — interactive 3D lessons on top of the /learned course engine.

Every /learned command works here (status, serve, review, log, ingest, recap, home, videos, module,
record, cover, list, homes): they are passed straight to learned.py. learn3d adds or wraps:

  new      learned `new`, then marks the course 3D and installs the kit
  kit      copy learn3d.js / learn3d.css into the course (newer versions only; --force always)
  lesson   learned `lesson`, then swaps in the 3D lesson page and creates the fact-check ledger
  facts    NN [--check]   create / check tools/factcheck/NNNN-slug.md
  check    learned `check`, then the kit sync and the 3D lint (views, importmap, part keys, ledger)
  verify   learned `verify` with L3D.selfTest() as the probe; fails when a 3D view is empty or broken
  publish  learned `publish`, then inlines the kit module so the copy is one file
  walk     NN                      the lesson's voiced beats against the budget (screens ÷ 3, at least 5 in 15)
           NN <view> [--pattern stations|orbitTour|explodeReveal|beforeAfter|followAlong] [--label Hook]
                     [--concept "…"] [--kind narrate|replay]   scaffold a walkthrough: the cue block + its Jenny/Kyle segments
           NN --build [--verify]   build every narration of the lesson (lesson + walkthroughs) in one audio.py run

Runs on the system python 3.9.
"""
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
LEARNED_PY = Path(__file__).resolve().parents[2] / "learned" / "scripts" / "learned.py"   # sibling skill folder
if not LEARNED_PY.exists():
    LEARNED_PY = Path.home() / ".claude" / "skills" / "learned" / "scripts" / "learned.py"
KIT = ("learn3d.js", "learn3d.css")
THREE_VER = "0.170.0"
CDN = f"https://cdn.jsdelivr.net/npm/three@{THREE_VER}/"
VENDOR = SKILL / "components" / "vendor"
# every addon the kit or a typical lesson imports; `L3 vendor <path>` adds more (deps follow automatically)
ADDONS = ["controls/OrbitControls.js", "renderers/CSS2DRenderer.js", "environments/RoomEnvironment.js",
          "postprocessing/EffectComposer.js", "postprocessing/RenderPass.js", "postprocessing/UnrealBloomPass.js",
          "postprocessing/OutputPass.js", "postprocessing/ShaderPass.js", "geometries/RoundedBoxGeometry.js",
          "math/MeshSurfaceSampler.js", "misc/GPUComputationRenderer.js", "loaders/GLTFLoader.js",
          "geometries/TextGeometry.js", "loaders/FontLoader.js", "utils/BufferGeometryUtils.js"]
OTHER = {"matter.min.js": "https://cdn.jsdelivr.net/npm/matter-js@0.20.0/build/matter.min.js",
         "rapier3d-compat.mjs": "https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js",
         # the Studio type (OFL; licence texts in vendor/licenses). GSAP was removed in kit 2.11 (not open source).
         "fonts/instrument-serif-400.woff2": "https://fonts.gstatic.com/s/instrumentserif/v5/jizBRFtNs2ka5fXjeivQ4LroWlx-6zUTjnTLgNs.woff2",
         "fonts/instrument-serif-400-italic.woff2": "https://fonts.gstatic.com/s/instrumentserif/v5/jizHRFtNs2ka5fXjeivQ4LroWlx-6zAjjH7Motmp5g.woff2",
         "fonts/inter-tight-var.woff2": "https://fonts.gstatic.com/s/intertight/v9/NGSwv5HMAFg6IuGlBNMjxLsH8ahuQ2e8.woff2",
         "fonts/ibm-plex-mono-400.woff2": "https://fonts.gstatic.com/s/ibmplexmono/v20/-F63fjptAgt5VM-kVkqdyU8n1i8q131nj-o.woff2",
         "fonts/ibm-plex-mono-500.woff2": "https://fonts.gstatic.com/s/ibmplexmono/v20/-F6qfjptAgt5VM-kVkqdyU8n3twJwlBFgsAXHNk.woff2"}
# a page served by the course server loads its local copy (works offline); a double-clicked page (file://)
# can only load modules from https, so it uses the CDN
IMPORTMAP_LOADER = ('<script data-learn3d-importmap="2">/* learn3d: local Three.js when served (offline OK), CDN when opened as a file */\n'
                    '(function(){var b=location.protocol===\'file:\'?\'' + CDN + '\':\'./assets/vendor/three/\';'   # import-map addresses must start with ./ (bare paths become null)
                    'document.write(\'<script type="importmap">\'+JSON.stringify({imports:{three:b+\'build/three.module.min.js\',\'three/addons/\':b+\'examples/jsm/\'}})+\'<\\/script>\');})();</script>')
STATIC_IMPORTMAP = re.compile(r'<script type="importmap">\s*\{"imports":\{\s*"three":"https://cdn\.jsdelivr\.net/npm/three@[\d.]+/build/three\.module\.min\.js",'
                              r'\s*"three/addons/":"https://cdn\.jsdelivr\.net/npm/three@[\d.]+/examples/jsm/"\}\}\s*</script>')


def fetch(url: str) -> bytes:
    import urllib.request
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "learn3d"}), timeout=60) as r:
        return r.read()


import posixpath


def vendor_fetch(extra=()):
    """Download Three.js core, the addons (with their relative imports) and the other libraries into the skill."""
    got = []
    core = VENDOR / "three" / "build" / "three.module.min.js"
    if not core.exists():
        core.parent.mkdir(parents=True, exist_ok=True); core.write_bytes(fetch(CDN + "build/three.module.min.js")); got.append("three core")
    todo, seen = list(ADDONS) + [x.split("examples/jsm/")[-1] for x in extra], set()
    while todo:
        rel = todo.pop()
        if rel in seen:
            continue
        seen.add(rel)
        dst = VENDOR / "three" / "examples" / "jsm" / rel
        if not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True); dst.write_bytes(fetch(CDN + "examples/jsm/" + rel)); got.append(rel)
        src = dst.read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(r"""(?:from|import)\s*['"](\.{1,2}/[^'"]+)['"]""", src):
            todo.append(posixpath.normpath(posixpath.join(posixpath.dirname(rel), m.group(1))))
    for name, url in OTHER.items():
        dst = VENDOR / name
        if not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True); dst.write_bytes(fetch(url)); got.append(name)
    return got


def sync_vendor(root: Path):
    """Copy the skill's vendor tree into the course (new or changed files only)."""
    if not VENDOR.exists():
        try:
            vendor_fetch()
        except Exception as e:   # offline at build time: pages fall back to the CDN only when opened as files
            print(f"learn3d: could not download the vendor libraries ({e}); served pages need them in assets/vendor/")
            return []
    out = root / "Lessons" / "attachments" / "assets" / "vendor"
    n = 0
    # kit 2.11: GSAP and SplitText are no longer used (their licence is not open source): take the old copies out
    stale = [out / "gsap", out / "LICENSES-fonts-gsap.txt"]
    for st in stale:
        if st.is_dir():
            shutil.rmtree(st); n += 1
        elif st.exists():
            st.unlink(); n += 1
    for f in VENDOR.rglob("*"):
        if f.is_file():
            d = out / f.relative_to(VENDOR)
            if not d.exists() or d.stat().st_size != f.stat().st_size:
                d.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(f, d); n += 1
    return [f"vendor ({n} files)"] if n else []


def upgrade_importmap(text: str) -> str:
    """Older pages carry a static CDN importmap, or an earlier loader: swap either for the current loader."""
    old = re.search(r"<script data-learn3d-importmap[^>]*>.*?</script>", text, re.S)
    if old:
        return text if old.group(0) == IMPORTMAP_LOADER else text.replace(old.group(0), IMPORTMAP_LOADER, 1)
    return STATIC_IMPORTMAP.sub(lambda m: IMPORTMAP_LOADER, text, count=1)


def load_learned():
    if not LEARNED_PY.exists():
        sys.exit(f"learn3d: needs the /learned skill at {LEARNED_PY.parent.parent}")
    spec = importlib.util.spec_from_file_location("learned", LEARNED_PY)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


Lm = load_learned()


def run_learned(argv, capture=False):
    r = subprocess.run([sys.executable, str(LEARNED_PY)] + argv, capture_output=capture, text=True)
    if capture and r.returncode:
        sys.stdout.write(r.stdout)
        sys.stderr.write(r.stderr)
        sys.exit(r.returncode)
    return r


def opt(argv, name, default=None):
    if name in argv:
        i = argv.index(name)
        return argv[i + 1] if i + 1 < len(argv) else default
    return default


def course_root(argv):
    return Lm.find_course(opt(argv, "-c") or opt(argv, "--course"))


def version_of(p: Path):
    m = re.search(r"v(\d+)\.(\d+)\.(\d+)", p.read_text(encoding="utf-8")[:300]) if p.exists() else None
    return tuple(int(x) for x in m.groups()) if m else (0, 0, 0)


def sync_kit(root: Path, force=False):
    assets = root / "Lessons" / "attachments" / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    done = []
    for f in KIT:
        src, dst = SKILL / "components" / f, assets / f
        if force or not dst.exists() or version_of(src) > version_of(dst):
            shutil.copy2(src, dst)
            done.append(f)
    # learned.js / learned.css / audio.py ride along when the skill has a newer version (voice stage, two voices)
    LS = LEARNED_PY.parents[1]   # the sibling learned skill
    for src, dst in ((LS / "components/learned.js", assets / "learned.js"), (LS / "components/learned.css", assets / "learned.css"),
                     (LS / "scripts/audio.py", root / "tools/lesson-audio/audio.py")):
        if src.exists() and dst.parent.exists() and (not dst.exists() or version_of(src) > version_of(dst)):
            shutil.copy2(src, dst)
            done.append(dst.name)
    done += sync_vendor(root)
    done += inline_kit(root, force=force)
    done += sync_provenance(root)
    return done


PROV_META = re.compile(r'<meta name="learn3d-provenance" content="[^"]*">\n?')


def sync_provenance(root: Path):
    """course.json "provenance" (where the content comes from, e.g. "Based on the … manual. Unofficial; not endorsed by …")
    becomes a <meta name="learn3d-provenance"> in every 3D page; the kit prints it in the credits line on the last screen."""
    try:
        prov = (Lm.load_course(root).get("provenance") or "").strip()
    except Exception:
        return []
    if not prov:
        return []
    tag = f'<meta name="learn3d-provenance" content="{Lm.html.escape(prov, quote=True)}">\n'
    done = []
    for page in sorted((root / "Lessons" / "attachments").glob("*.html")):
        text = page.read_text(encoding="utf-8")
        if 'name="learn3d"' not in text or tag in text:
            continue
        new = PROV_META.sub("", text)
        new = re.sub(r'(<meta name="learn3d" content="[^"]*">\n)', lambda m: m.group(1) + tag, new, count=1)
        if new != text:
            page.write_text(new, encoding="utf-8"); done.append(page.name + " (provenance)")
    return done


KIT_TAG = '<script type="module" src="assets/learn3d.js"></script>'
KIT_BLOCK = re.compile(r'<script type="module" data-learn3d-kit="[^"]*">.*?</script>', re.S)


def compact_js(js: str) -> str:
    """Drop indentation, blank lines and whole-line // comments (the readable copy stays in assets/)."""
    out = []
    for line in js.splitlines():
        s = line.strip()
        if s and not s.startswith("//"):
            out.append(s)
    return "\n".join(out)


def inline_kit(root: Path, force=False):
    """Put the kit inside every 3D lesson page, so the 3D also works when the page is double-clicked
    (file://), where Chrome blocks <script type="module" src>. Re-inlines when the kit version changes."""
    kit = root / "Lessons" / "attachments" / "assets" / "learn3d.js"
    if not kit.exists():
        return []
    ver = ".".join(map(str, version_of(kit)))
    block = (f'<script type="module" data-learn3d-kit="{ver}">/* assets/learn3d.js v{ver}, inlined so the 3D works '
             f'when this page is opened as a file. Generated by `learn3d.py kit`; edit the kit, not this block. */\n'
             + compact_js(kit.read_text(encoding="utf-8")).replace("</script", "<\\/script") + "\n</script>")
    done = []
    for page in sorted((root / "Lessons" / "attachments").glob("*.html")):
        text = page.read_text(encoding="utf-8")
        if 'name="learn3d"' not in text:
            continue
        up = upgrade_importmap(text)
        if up != text:
            page.write_text(up, encoding="utf-8"); text = up; done.append(page.name + " (importmap)")
        m = KIT_BLOCK.search(text)
        if m and not force and f'data-learn3d-kit="{ver}"' in m.group(0):
            continue
        if m:
            new = text[:m.start()] + block + text[m.end():]
        elif KIT_TAG in text:
            new = text.replace(KIT_TAG, block, 1)
        else:
            continue
        page.write_text(new, encoding="utf-8")
        done.append(page.name)
    return done


def ledger_path(root: Path, html: Path) -> Path:
    return root / "tools" / "factcheck" / (html.stem + ".md")


def lesson_html(root: Path, nn: str) -> Path:
    hits = sorted((root / "Lessons" / "attachments").glob(f"{Lm.nn4(nn)}-*.html"))
    return hits[0] if hits else None


# ----------------------------------------------------------------- commands
# Where new courses go: the skill's own Obsidian vault, one folder per course (a vault is just a folder with a
# .obsidian/ inside, so it works without Obsidian too). Override with LEARN3D_HOME.
HOME_DIR = Path(os.environ.get("LEARN3D_HOME", str(Path.home() / "Desktop" / "Learn3D Courses"))).expanduser()
VAULT_DIR = HOME_DIR


def ensure_vault(v: Path) -> Path:
    """The Learn3D vault: one Obsidian vault holding every /learn3d course, made on first use."""
    ob, T = v / ".obsidian", LEARNED_PY.parents[1] / "templates" / "obsidian"
    if not ob.is_dir():
        (ob / "snippets").mkdir(parents=True, exist_ok=True)
        for f in ("app.json", "appearance.json", "graph.json"):
            if (T / f).exists():
                shutil.copy2(T / f, ob / f)
        if (T / "learned-theme.css").exists():
            shutil.copy2(T / "learned-theme.css", ob / "snippets" / "learned-theme.css")
    return v


def cmd_new(argv):
    argv = list(argv)
    if "--home" not in argv:   # default: a course folder inside the Learn3D vault
        argv += ["--home", "existing", "--vault", str(ensure_vault(VAULT_DIR))]
    # a folder or a new vault goes in the courses home; inside an existing vault, learned puts it at <vault>/<title>
    if "--path" not in argv and opt(argv, "--title") and opt(argv, "--home") in ("folder", "vault"):
        argv += ["--path", str(HOME_DIR / opt(argv, "--title"))]
    r = run_learned(["new"] + argv, capture=True)
    try:
        out = json.loads(r.stdout)
    except ValueError:
        sys.stdout.write(r.stdout)
        sys.exit("learn3d: learned new printed no JSON; course not marked 3D")
    root = Path(out.get("created") or "")
    if not (root / ".learned" / "course.json").exists():
        sys.stdout.write(r.stdout)
        sys.exit("learn3d: could not find the new course folder in learned's output")
    course = Lm.load_course(root)
    course["flavor"] = "3d"
    Lm.save_course(root, course)
    sync_kit(root, force=True)
    (root / "tools" / "factcheck").mkdir(parents=True, exist_ok=True)
    out["flavor"] = "3d"
    out["kit"] = [str(root / "Lessons/attachments/assets" / f) for f in KIT]
    print(json.dumps(out, indent=2, ensure_ascii=False))


def cmd_kit(argv):
    root = course_root(argv)
    done = sync_kit(root, force="--force" in argv)
    print(f"kit: {', '.join(done) if done else 'up to date'} in {root / 'Lessons/attachments/assets'}")


def cmd_lesson(argv):
    root = course_root(argv)
    sync_kit(root)
    r = run_learned(["lesson"] + argv, capture=True)
    out = json.loads(r.stdout)
    html_p = Path(out["html"])
    course = Lm.load_course(root)
    nn = Lm.nn4(re.search(r"^(\d{4})-", html_p.name).group(1))
    slug = html_p.stem[5:]
    page = Lm.read(html_p)
    title_m = re.search(r"<title>Lesson \d+ · (.*?)</title>", page)
    module_m = re.search(r"Lesson \d+ · Module (\d+)", page)
    accent_m = re.search(r'data-accent="(\d)"', page)
    vals = {"ACCENT": accent_m.group(1) if accent_m else 1, "NN": Lm.nn2(nn), "TITLE": title_m.group(1) if title_m else slug,
            "COURSE_SLUG": course["slug"], "COURSE_TITLE": Lm.html.escape(course["title"]), "LESSON": nn, "PORT": course["port"],
            "SLUG": slug, "MODULE": module_m.group(1) if module_m else 1}
    # the title is already HTML-escaped in learned's page; fill() escapes again, so unescape first
    vals["TITLE"] = Lm.html.unescape(vals["TITLE"])
    vals["COURSE_TITLE"] = course["title"]
    new = Lm.sync_logo_text(Lm.fill(Lm.read(SKILL / "templates" / "lesson3d.html"), vals, "html"), Lm.logo_parts(root))
    if out.get("mode") == "quick":
        new, _ = Lm.remove_elements(new, "l-audio", "audio")
    Lm.write(html_p, new)
    inline_kit(root)
    led = ledger_path(root, html_p)
    if not led.exists():
        Lm.write(led, Lm.fill(Lm.read(SKILL / "templates" / "claims.md"), dict(vals, TITLE=vals["TITLE"]), "md"))
    out["template"] = "lesson3d"
    out["factcheck"] = str(led)
    print(json.dumps(out, indent=2, ensure_ascii=False))


SIGNED = re.compile(r"^checked_by:[ \t]*(?![\"']{2}[ \t]*$)\S", re.M)   # an empty value or "" is not a signature


def ledger_problems(led: Path):
    if not led.exists():
        return [f"no fact-check ledger {led.name} (L3 facts NN creates it)"]
    text = Lm.read(led)
    probs = []
    rows = [ln for ln in text.splitlines() if ln.startswith("|") and not re.match(r"\|\s*-", ln) and not re.match(r"\|\s*(#|What is simplified)", ln)]
    if any("FILL" in ln for ln in rows):
        probs.append(f"{led.name}: rows still say FILL")
    bad = [ln for ln in rows if re.search(r"\|\s*unverified\s*\|\s*$", ln)]
    if bad:
        probs.append(f"{led.name}: {len(bad)} claim(s) still unverified")
    claims = [ln for ln in rows if re.search(r"\|\s*(verified|corrected|cut|simplified)\s*\|\s*$", ln)]
    if len(claims) < 5:
        probs.append(f"{led.name}: only {len(claims)} checked claims; a lesson makes more than that")
    # a derived row cites the rows it comes from ("Arithmetic from rows 3–4", "Rows 13–14") instead of a URL
    # a geometry row that says the layout is illustrative has nothing to cite, as long as it is marked simplified
    nosrc = [ln for ln in claims if not re.search(r"https?://|\b[Rr]ows? \d|independent pass", ln) and not (re.search(r"\billustrative\b", ln, re.I) and re.search(r"\|\s*simplified\s*\|\s*$", ln))]
    if nosrc:
        probs.append(f"{led.name}: {len(nosrc)} checked claim(s) cite no URL")
    if not SIGNED.search(text):
        probs.append(f"{led.name}: checked_by is empty (the independent fact-check pass has not signed it)")
    return probs


def cmd_facts(argv):
    root = course_root(argv)
    nn = next((a for a in argv if re.fullmatch(r"\d{1,4}", a)), None) or sys.exit("usage: L3 facts NN [--check | --reuse]")
    html_p = lesson_html(root, nn) or sys.exit(f"no lesson {nn}")
    led = ledger_path(root, html_p)
    if "--reuse" in argv:   # claims earlier lessons already verified: copy matching rows instead of re-checking them
        rows = []
        for other in sorted((root / "tools" / "factcheck").glob("[0-9][0-9][0-9][0-9]-*.md")):
            if other == led or other.name[:4] >= html_p.name[:4]:
                continue
            otext = Lm.read(other)
            if not SIGNED.search(otext):
                continue   # only ledgers the independent pass signed
            for ln in otext.splitlines():
                cells = [c.strip() for c in ln.strip().strip("|").split("|")]
                if len(cells) == 5 and cells[4] in ("verified", "corrected") and re.search(r"https?://", cells[3]):
                    rows.append((other.name[:4], cells[0], cells[1], cells[3]))
        print(f"{len(rows)} signed claims from earlier lessons. Copy a row when this lesson states the same fact; keep its URL,")
        print("set Status to verified and add '(reused from NNNN #n)' to the Source. The independent pass then checks the new rows,")
        print("plus every reused row whose wording changed and a spot check of 1 in 5 of the rest (factcheck.md#reuse).\n")
        for nn, n, claim, src in rows:
            print(f"[{nn} #{n}] {claim}\n          {src[:160]}")
        return
    if "--check" in argv:
        probs = ledger_problems(led)
        for p in probs:
            print("  ERROR " + p)
        print(f"facts {html_p.stem}: {'OK' if not probs else 'PROBLEMS'}")
        sys.exit(1 if probs else 0)
    if led.exists():
        print(led)
        return
    page = Lm.read(html_p)
    title = Lm.html.unescape(re.search(r"<title>Lesson \d+ · (.*?)</title>", page).group(1))
    Lm.write(led, Lm.fill(Lm.read(SKILL / "templates" / "claims.md"),
                          {"LESSON": Lm.nn4(nn), "NN": Lm.nn2(Lm.nn4(nn)), "TITLE": title}, "md"))
    print(led)


STYLES = {"studio", "clay", "diorama", "holo", "blueprint", "riso", "kinetic", "physics"}


def view_styles(body: str, found) -> dict:
    """{view id: style}: L3D.flow is 'kinetic', L3D.physics is 'physics', L3D.view reads opts.style (default studio)."""
    out = {}
    for i, m in enumerate(found):
        if m.group(1) != "view":
            out[m.group(2)] = "kinetic" if m.group(1) == "flow" else "physics"
            continue
        seg = body[m.end():found[i + 1].start() if i + 1 < len(found) else len(body)]
        # the opts object is the last argument: the style key closest to the end of this call
        sm = re.findall(r"\bstyle\s*:\s*['\"](\w+)['\"]", seg)
        out[m.group(2)] = sm[-1] if sm else "studio"
    return out


def lint_3d(root: Path):
    errs, warns = [], []
    for html_p in sorted((root / "Lessons" / "attachments").glob("[0-9][0-9][0-9][0-9]-*.html")):
        page = Lm.read(html_p)
        if 'name="learn3d"' not in page:
            continue
        nm = html_p.name
        body = KIT_BLOCK.sub("", re.sub(r"<!--.*?-->", "", page, flags=re.S))   # the inlined kit is not lesson code
        markup = re.sub(r"<script\b.*?</script>", "", body, flags=re.S | re.I)   # hosts live in the markup, not in JS strings
        hosts = re.findall(r'data-l3d="([^"]+)"', markup)
        found = list(re.finditer(r"L3D\.(view|flow|physics)\(\s*['\"]([^'\"]+)['\"]", body))
        calls = [m.group(2) for m in found]
        for hid in hosts:
            if hid not in calls:
                errs.append(f"{nm}: [data-l3d=\"{hid}\"] has no L3D.view/flow/physics('{hid}', …)")
        for c in calls:
            if c not in hosts:
                errs.append(f"{nm}: L3D.*('{c}') has no [data-l3d=\"{c}\"] on the page")
        styles = view_styles(body, found)
        for vid, st in styles.items():
            if st not in STYLES:
                errs.append(f"{nm}: view '{vid}' uses style '{st}'; the styles are {', '.join(sorted(STYLES))} (kit.md#styles)")
        if len(styles) >= 3 and len(set(styles.values())) == 1 and 'name="learn3d-style-note"' not in body:
            warns.append(f"{nm}: all {len(styles)} views use the '{next(iter(styles.values()))}' style. Change the style where the view's job "
                         "changes (pedagogy3d.md#styles), or keep one on purpose and say why in <meta name=\"learn3d-style-note\" content=\"…\">")
        if len(set(hosts)) != len(hosts):
            errs.append(f"{nm}: a data-l3d id is used twice")
        im = max(body.find('type="importmap"'), page.find("data-learn3d-importmap"))
        _, kit = None, min([i for i in (page.find("assets/learn3d.js"), page.find("data-learn3d-kit")) if i >= 0], default=-1)
        if im < 0 or kit < 0 or im > kit:
            errs.append(f"{nm}: the importmap must come before <script type=\"module\" src=\"assets/learn3d.js\">")
        if len(hosts) < 2:
            warns.append(f"{nm}: only {len(hosts)} 3D view(s); a /learn3d lesson carries the idea in 3D (pedagogy3d.md)")
        if len(hosts) > 5:
            warns.append(f"{nm}: {len(hosts)} 3D views; more than 5 costs phones memory and the learner attention")
        if not re.search(r'class="l3d-(find|build)"', body):
            warns.append(f"{nm}: no 3D challenge (.l3d-find or .l3d-build); the learner never acts on a model")
        for m in re.finditer(r'data-answer="([^"]+)"', body):
            if f'data-part="{m.group(1)}"' not in body and f"'{m.group(1)}'" not in body:
                warns.append(f"{nm}: .l3d-find answers \"{m.group(1)}\", which no .l3d-key or k.part names")
        # kit 2.11: walkthroughs never use riso; a voiced beat every 2–3 screens; people from k.person
        for i, m in enumerate(found):
            seg = body[m.end():found[i + 1].start() if i + 1 < len(found) else len(body)]
            if styles.get(m.group(2)) == "riso" and re.search(r"k\.(narrate|replay)\(", seg):
                errs.append(f"{nm}: view '{m.group(2)}' puts a voiced walkthrough on the riso style; walkthroughs use another style (pedagogy3d.md#styles)")
        n_screens = len(re.findall(r'class="l-screen"', markup))
        voiced = len(re.findall(r"audio\s*:\s*['\"]media/[^'\"]*-walk-[^'\"]*['\"]", body))
        need = beat_budget(n_screens)
        if 'class="l-audio"' in markup and voiced < need:
            warns.append(f"{nm}: {voiced} voiced walkthrough(s) for {n_screens} screens; the budget is at least {need} (pedagogy3d.md#beats). "
                         f"`L3 walk {nm[:4]} <view>` scaffolds one")
        if re.search(r"function person\s*\(", body) and "k.person(" not in body and "k.crowd(" not in body:
            warns.append(f"{nm}: builds people by hand (function person); use k.person / k.crowd (kit.md#people) for real variety")
        if "FILL" in body:
            errs.append(f"{nm}: still has FILL placeholders")
        errs += [f"{nm}: {p}" for p in ledger_problems(ledger_path(root, html_p))]
    return errs, warns


def beat_budget(screens: int) -> int:
    """Voiced beats a lesson owes: one every 2–3 screens, so at least 5 in a 15-screen lesson (quick mode: 2)."""
    return max(2, -(-screens // 3))


def licence_problems(root: Path):
    v = root / "Lessons" / "attachments" / "assets" / "vendor"
    need = [v / "THIRD-PARTY-NOTICES.md", v / "licenses" / "three.js-LICENSE.txt", v / "licenses" / "rapier-LICENSE.txt",
            v / "licenses" / "rapier-NOTICE.txt", v / "licenses" / "matter-js-LICENSE.txt"]
    if (v / "fonts").exists():
        need += [v / "licenses" / f for f in ("InstrumentSerif-OFL.txt", "InterTight-OFL.txt", "IBMPlexMono-OFL.txt")]
    miss = [str(p.relative_to(root)) for p in need if not p.exists()]
    out = [f"licence text missing: {m} (L3 kit copies it)" for m in miss]
    if (v / "gsap").exists():
        out.append("assets/vendor/gsap is still there; GSAP is not open source (L3 kit removes it)")
    return out


def cmd_check(argv):
    r = run_learned(["check"] + argv)
    root = course_root(argv)
    if "--fix" in argv:
        done = sync_kit(root)
        if done:
            print(f"learn3d: refreshed {', '.join(done)}")
    errs, warns = lint_3d(root)
    errs += licence_problems(root)
    print(f"learn3d lint: {'OK' if not errs else 'PROBLEMS'} ({len(errs)} errors, {len(warns)} warnings)")
    for e in errs:
        print("  ERROR " + e)
    for w in warns:
        print("  warn  " + w)
    sys.exit(1 if (errs or r.returncode) else 0)


SELFTEST = "const __r3 = await L3D.selfTest();"


def cmd_verify(argv):
    root = course_root(argv)
    sync_kit(root)
    user_probe = opt(argv, "--probe")
    rest = ["--lite" if a == "--probe-only" else a for a in argv]   # the name people reach for
    if "--timeout" not in rest:   # furnished rooms take longer than /learned's 150 s, above all with --play
        rest += ["--timeout", "480" if "--play" in rest else "300"]
    if user_probe is not None:
        i = rest.index("--probe")
        del rest[i:i + 2]
    target0 = next((a for a in rest if not a.startswith("-") and a not in (opt(rest, "-c"), opt(rest, "--course"))), None)
    page0 = Lm.resolve_target(root, target0) if target0 else None
    if page0 is None or 'name="learn3d"' not in page0.read_text(encoding="utf-8"):
        sys.exit(run_learned(["verify"] + argv).returncode)   # no 3D on this page (brand, glossary): plain /learned verify
    # the 3D self-test runs first; a lesson's own probe runs after it and its return lands next to it
    probe = SELFTEST + ("\nconst __user = await (async () => {" + user_probe + "\n})();\nreturn { l3d: __r3, probe: __user };" if user_probe
                        else "\nreturn { l3d: __r3 };")
    if page0.parent == root / "Lessons" / "attachments":   # never read a previous run's self-test as this run's
        (root / ".learned" / "verify" / page0.stem / "report.json").unlink(missing_ok=True)
    r = run_learned(["verify"] + rest + ["--probe", probe], capture=False)
    target = next((a for a in rest if not a.startswith("-") and a not in (opt(rest, "-c"), opt(rest, "--course"))), None)
    page = Lm.resolve_target(root, target) if target else None
    att = root / "Lessons" / "attachments"
    name = page.stem if page and page.parent == att else (re.sub(r"[^\w.-]+", "-", str(page.relative_to(root).with_suffix(""))).strip("-") if page else "")
    rep_p = root / ".learned" / "verify" / name / "report.json"
    ok3 = False
    try:
        rep = json.loads(rep_p.read_text())
        l3 = (rep.get("probe") or {}).get("l3d")
    except Exception:
        l3 = None
    if not l3:
        print("learn3d: the 3D self-test returned nothing (did learn3d.js load? is the importmap there?)")
    else:
        ok3 = bool(l3.get("ok"))
        print(f"learn3d self-test: {'OK' if ok3 else 'PROBLEMS'}")
        for vid, v in (l3.get("views") or {}).items():
            views = ", ".join(f"{n} {int(c * 100)}%" for n, c in (v.get("views") or {}).items())
            extra = []
            if v.get("steps"):
                extra.append(f"tour {v['steps']} steps")
            if v.get("sliders"):
                extra.append(f"{len(v['sliders'])} slider(s)")
            if v.get("build"):
                extra.append(f"build {v['build']['placed']}/{v['build']['total']}")
            if v.get("finds"):
                extra.append(f"find {len(v['finds'])}")
            for rp in v.get("replays") or []:
                extra.append(f"replay '{rp.get('label')}' {rp.get('steps')} steps" + (f", {rp['shots']} shots" if rp.get("shots") else "")
                             + (", voiced" if rp.get("voiced") else " (no voice: give k.replay an audio track, kit.md#replay)"))
            for nr in v.get("narrates") or []:
                extra.append(f"walkthrough '{nr.get('label')}' {nr.get('cues')} cues over {nr.get('duration')}s" + (f", {nr['shots']} shots" if nr.get("shots") else "") + ("" if nr.get("timed") else " (no narration yet: silent clock)"))
            if not v.get("replays") and v.get("replay"):   # a kit older than 2.11
                extra.append(f"replay {len(v['replay'])} steps" + (", voiced" if v.get("voiced") else ""))
            if v.get("people"):
                extra.append(f"{v['people']} people")
            print(f"  {vid} [{v.get('style', 'studio')}] (screen {v.get('screen')}): {v.get('parts')} parts ({v.get('partsOk')} ok), covers {int(v.get('coverage', 0) * 100)}% · views {views}"
                  + (" · " + " · ".join(extra) if extra else ""))
        for e in l3.get("errors") or []:
            print("  ERROR 3D " + e)
        for w in l3.get("warnings") or []:
            print("  warn 3D " + w)
    sys.exit(0 if (r.returncode == 0 and ok3) else 1)


def cmd_publish(argv):
    root = course_root(argv)
    r = run_learned(["publish"] + argv, capture=True)
    out = json.loads(r.stdout)
    p = Path(out["out"])
    text = p.read_text(encoding="utf-8")
    kit = root / "Lessons" / "attachments" / "assets" / "learn3d.js"
    js = kit.read_text(encoding="utf-8").replace("</script", "<\\/script")
    loader = re.search(r"<script data-learn3d-importmap[^>]*>.*?</script>", text, re.S)
    if loader:   # the one-file copy has no assets/ folder: always the CDN
        text = text.replace(loader.group(0), f'<script type="importmap">{{"imports":{{"three":"{CDN}build/three.module.min.js","three/addons/":"{CDN}examples/jsm/"}}}}</script>', 1)
    if KIT_BLOCK.search(text) is None:   # lessons normally carry the kit inline already (inline_kit)
        text = text.replace(KIT_TAG, f"<script type=\"module\">/* assets/learn3d.js */\n{js}\n</script>", 1)
    p.write_text(text, encoding="utf-8")
    out["mb"] = round(p.stat().st_size / 1e6, 2)
    out["learn3d"] = "kit inlined; Three.js still loads from cdn.jsdelivr.net (allowed in artifacts)"
    print(json.dumps(out, indent=2))


def cmd_vendor(argv):
    """L3 vendor [examples/jsm/path.js …] [-c course]: download libraries into the skill, then copy into the course."""
    extra = [a for a in argv if a.endswith(".js")]
    got = vendor_fetch(extra)
    print("vendor: " + (", ".join(got) if got else "already complete") + f" in {VENDOR}")
    if opt(argv, "-c") or opt(argv, "--course"):
        print(", ".join(sync_vendor(course_root(argv))) or "course copy up to date")


# ----------------------------------------------------------------- L3 walk: the walkthrough generator (kit 2.11)
PATTERNS = ("stations", "orbitTour", "explodeReveal", "beforeAfter", "followAlong")


def view_key(page: str, view: str):
    """[(part id, name, plain description)] from the view's .l3d-key, in page order."""
    m = re.search(r'<div class="l-3d"[^>]*data-l3d="' + re.escape(view) + r'"[^>]*>(.*?)(?=<div class="l-3d"|</section>)', page, re.S)
    if not m:
        return None
    out = []
    for pm in re.finditer(r'<dt data-part="([^"]+)">(.*?)</dt>\s*<dd>(.*?)</dd>', m.group(1), re.S):
        plain = lambda x: " ".join(Lm.html.unescape(re.sub(r"<[^>]+>", "", x)).split())
        out.append((pm.group(1), plain(pm.group(2)), plain(pm.group(3))))
    return out


def walk_cues(pattern, parts, kind):
    """(cue dicts as JS source lines, segment ids). One segment per cue; the voice drives the cues."""
    js, segs = [], []
    q = lambda s: "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"
    if kind == "replay":
        for i, (pid, name, desc) in enumerate(parts, 1):
            shot = "{ type: 'push', to: %s, dist: 3.2, dur: 2.2 }" % q(pid) if i % 2 else "{ type: 'orbit', around: %s, deg: 50, dur: 2.6 }" % q(pid)
            js.append("      { title: %s, text: %s, focus: %s, glow: %s, shot: %s }," % (q(name + "."), q(desc), q(pid), q(pid), shot))
            segs.append(("r%d" % i, pid, name, desc, name))
        return js, segs
    n = 1
    js.append("      { seg: 'w1', at: 0, view: 'reset', focus: '', caption: 'FILL: what the whole view shows' },")
    segs.append(("w1", None, None, None, "Overview"))
    if pattern == "explodeReveal":
        n += 1
        js.append("      { seg: 'w%d', at: 0.2, explode: 1, focus: '', caption: 'FILL: what taking it apart shows', shot: { type: 'move', to: 'reset', fov: 46, dur: 2.6, ease: 'outExpo' } }," % n)
        segs.append(("w%d" % n, None, None, None, "Opened up"))
    for i, (pid, name, desc) in enumerate(parts, 1):
        n += 1
        if pattern == "orbitTour":
            shot = "{ type: 'orbit', around: %s, deg: 70, dur: 3.0 }" % q(pid)
        elif pattern == "followAlong":
            shot = "{ type: 'rail', path: FILL_PATH_POINTS, look: %s, dur: 3.4 }" % q(pid)
        elif pattern == "beforeAfter" and i == 2:
            shot = "{ type: 'move', to: 'reset', dur: 2.4 }"
        else:
            shot = "{ type: 'push', to: %s, dist: 3.0, dur: 2.4 }" % q(pid)
        do = ", do: (k, o) => { /* FILL: the change, honouring o.instant */ }" if pattern == "beforeAfter" else ""
        js.append("      { seg: 'w%d', at: 0.2, focus: %s, glow: %s, caption: %s, kicker: %s, title: %s, shot: %s%s }," % (n, q(pid), q(pid), q(desc), q("Stop %d" % i), q(name), shot, do))
        segs.append(("w%d" % n, pid, name, desc, name))
    n += 1
    js.append("      { seg: 'w%d', at: 0.2, explode: 0, focus: '', caption: 'FILL: the one-line takeaway', shot: { type: 'move', to: 'reset', dur: 2.8 } }," % n)
    segs.append(("w%d" % n, None, None, None, "Takeaway"))
    return js, segs


def cmd_walk(argv):
    root = course_root(argv)
    nn = next((a for a in argv if re.fullmatch(r"\d{1,4}", a)), None) or sys.exit("usage: L3 walk NN [<view> --pattern …] [--build]")
    html_p = lesson_html(root, nn) or sys.exit(f"no lesson {nn}")
    page = Lm.read(html_p)
    body = KIT_BLOCK.sub("", page)
    stem = html_p.stem
    seg_dir = root / "tools" / "lesson-audio" / "segments"
    if "--build" in argv:   # every narration of the lesson in one audio.py run: the model loads once
        sync_kit(root)   # the course's audio.py is a copy: bring it up to date first
        files = [p for p in [seg_dir / f"{stem}.json"] + sorted(seg_dir.glob(f"{stem}-walk-*.json")) if p.exists()]
        if not files:
            sys.exit(f"no segments files for {stem} in {seg_dir}")
        audio = root / "tools" / "lesson-audio" / "audio.py"
        cmd = [sys.executable, str(audio)] + [str(f.relative_to(root)) for f in files] + (["--verify"] if "--verify" in argv else [])
        print("building " + ", ".join(f.name for f in files))
        sys.exit(subprocess.run(cmd, cwd=root).returncode)
    pos = [a for a in argv if not a.startswith("-") and a != nn and a not in (opt(argv, "-c"), opt(argv, "--course"), opt(argv, "--pattern"),
                                                                              opt(argv, "--label"), opt(argv, "--concept"), opt(argv, "--kind"))]
    if not pos:   # the budget report
        markup = re.sub(r"<script\b.*?</script>", "", body, flags=re.S | re.I)
        screens = len(re.findall(r'class="l-screen"', markup))
        walks = re.findall(r"audio\s*:\s*['\"]media/([^'\"]*-walk-[^'\"]*)['\"]", body)
        need = beat_budget(screens)
        print(f"{stem}: {len(walks)} voiced walkthrough(s) for {screens} screens (budget: at least {need})")
        for w in walks:
            built = (root / "Lessons" / "attachments" / "media" / w).exists()
            print(f"  {'built ' if built else 'no audio'}  {w}")
        views = re.findall(r'data-l3d="([^"]+)"', markup)
        if len(walks) < need:
            print(f"Add {need - len(walks)} more: `L3 walk {nn} <view> --pattern stations` on one of: {', '.join(views)} (a view may carry several)")
        return
    view = pos[0]
    parts = view_key(page, view)
    if parts is None:
        sys.exit(f"no view data-l3d=\"{view}\" in {html_p.name}")
    if not parts:
        sys.exit(f"view {view} has no .l3d-key parts to walk through; add <dt data-part>/<dd> rows first")
    pattern = opt(argv, "--pattern") or "stations"
    if pattern not in PATTERNS:
        sys.exit(f"--pattern is one of {', '.join(PATTERNS)}")
    kind = opt(argv, "--kind") or "narrate"
    label = opt(argv, "--label") or ("Tour" if kind == "narrate" else "Replay")
    note = next((n for n in Lm.lesson_notes(root) if n["nn"] == Lm.nn4(nn)), None)
    concepts = []
    if note:
        fm, _ = Lm.frontmatter(Lm.read(note["note"]))
        raw = (fm or {}).get("concepts")
        concepts = [str(x).strip() for x in raw if str(x).strip()] if isinstance(raw, list) else Lm.concept_names(raw)
    concept = opt(argv, "--concept") or (concepts[0] if concepts else "")
    if concepts and concept not in concepts:
        print(f"note: '{concept}' is not in the lesson's concepts ({'; '.join(concepts)})")
    slug = Lm.slugify(label, "walk")
    name = f"{stem}-walk-{view}" + ("" if slug in ("tour", "replay") else f"-{slug}")
    seg_p = seg_dir / f"{name}.json"
    if seg_p.exists() and "--force" not in argv:
        sys.exit(f"{seg_p} exists; edit it, or pass --force to start again")
    js, segs = walk_cues(pattern, parts[:6], kind)
    course = Lm.load_course(root)
    cast = course.get("cast") or Lm.DEFAULT_CAST
    A, B = cast[0]["id"], cast[1]["id"] if len(cast) > 1 else cast[0]["id"]
    segments = []
    spoken = lambda t: " ".join(re.sub(r"\s*\((?:pp?\.|page)\s[^)]*\)", "", t).split())   # page cites stay in captions, not in the voice
    for i, (sid, pid, pname, desc, chap) in enumerate(segs):
        if pid:
            lines = [{"who": A if i % 2 else B, "text": spoken(desc)}, {"who": B if i % 2 else A, "text": "FILL: a short reaction or the learner's question", "gap": -0.2}]
        else:
            lines = [{"who": A, "text": "FILL: one line that frames this moment"}, {"who": B, "text": "FILL: a reaction, or the next thing to look at"}]
        segments.append({"id": sid, "chapter": chap, "pause": 0.5, "lines": lines})
    seg_dir.mkdir(parents=True, exist_ok=True)
    seg_p.write_text(json.dumps({"title": f"Lesson {Lm.nn2(Lm.nn4(nn))} — {label}", "artist": course["title"], "voice": cast[0]["voice"], "speed": 1.0,
                                 "cast": cast, "out": f"Lessons/attachments/media/{name}.m4a", "segments": segments}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    call = "k.narrate" if kind == "narrate" else "k.replay"
    key = "cues" if kind == "narrate" else "steps"
    print(f"wrote {seg_p.relative_to(root)} ({len(segments)} segments, two hosts; every line with a part's key text is already in the ledger, the FILL lines are yours)")
    print(f"\nPaste into L3D.view('{view}', …) (several {call} calls on one view get a chapter switch):\n")
    print(f"  {call}({{\n    label: '{label}', concept: '{concept}',\n    audio: 'media/{name}.m4a',")
    if kind == "replay":
        print("    reset: (k) => { /* FILL: put the scene back */ },")
    print(f"    {key}: [")
    print("\n".join(js))
    print("    ],\n  });")
    print(f"\nThen write the FILL lines, run `L3 walk {nn} --build` (all of the lesson's narration in one run) and `L3 verify {nn} --play`.")
    if pattern == "followAlong":
        print("followAlong: replace FILL_PATH_POINTS with the rail's points, a little outside and above the model (kit.md#cinema).")


COMMANDS = {"walk": cmd_walk, "vendor": cmd_vendor, "new": cmd_new, "kit": cmd_kit, "lesson": cmd_lesson, "facts": cmd_facts, "check": cmd_check,
            "verify": cmd_verify, "publish": cmd_publish}


def main():
    argv = sys.argv[1:]
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return
    fn = COMMANDS.get(argv[0])
    if fn and not ("-h" in argv[1:] or "--help" in argv[1:]):
        fn(argv[1:])
    else:
        sys.exit(run_learned(argv).returncode)


if __name__ == "__main__":
    main()
