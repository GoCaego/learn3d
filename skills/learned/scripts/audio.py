#!/usr/bin/env python3
# learned-audio v1.3.2
"""audio.py — build a lesson's narration locally with Kokoro. Zero cost, nothing uploaded.

    python3 tools/lesson-audio/audio.py tools/lesson-audio/segments/0001-slug.json [--verify]

Reads a segments JSON (see README.md next to this file), synthesises each
segment with Kokoro (cached by text+voice+speed), joins them with the
requested silences, and writes:

    <out>.m4a           AAC mono with embedded chapters (+ cover art if
                        Lessons/attachments/media/cover.png exists)
    <out>.chapters.js   chapter times for the lesson page's audio player

Safe to run in the background while the lesson is open: the page shows
"Audio is still being made" until the .chapters.js file appears, and that
file is written last, only after the .m4a is complete.

--verify transcribes the result back (whisper.cpp via ~/.local/bin/transcribe,
or whisper-cli with the small.en model when that wrapper is missing) and
prints where the spoken words differ from the script.

A segments file outside a course (no .learned/ folder above it) needs --out.

Batch (v1.3): pass several segments files and they are built in one run that loads the Kokoro model
once, e.g. a lesson's narration and all its walkthroughs:

    python3 tools/lesson-audio/audio.py tools/lesson-audio/segments/0014-*.json

Every m4a is tagged "AI narration (Kokoro-82M, Apache-2.0)" in its comment field.

Two voices (v1.2): give the file a "cast" and write a segment as "lines" instead of
"text" — a conversation between two hosts, each line in its own Kokoro voice:

    "cast": [{"id": "A", "name": "Jenny", "voice": "af_heart"},
             {"id": "B", "name": "Kyle", "voice": "am_michael"}],
    {"id": "03-idea", "chapter": "The one idea", "lines": [
        {"who": "A", "text": "So everything starts with the tub."},
        {"who": "B", "text": "I see.", "gap": -0.25},          # negative gap: talks over the end of the last line
        {"who": "B", "text": "...so the tub comes first, and the rest bolts on?"}]}

The .chapters.js then also carries the cast, every line's time and speaker, and a
loudness + tone envelope per speaker (25 frames a second) that the lesson's voice
visualiser draws, so the waves follow each voice's highs and lows even offline.

Runs under any python3: if kokoro_onnx is not importable it re-executes itself
with the Kokoro venv. If Kokoro, its model or ffmpeg is missing it prints setup
steps and exits with code 2, without touching the lesson.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HOME = Path.home()
TOOLS = Path(os.environ.get("LEARN3D_TOOLS", HOME / ".learn3d"))  # where setup.sh installs everything


def _pick(ours: Path, shared: Path) -> Path:
    """setup.sh's copy, unless only a HyperFrames install already has it."""
    return shared if shared.exists() and not ours.exists() else ours


VENV_PY = _pick(TOOLS / "tts-venv/bin/python", HOME / ".local/share/hyperframes/tts-venv/bin/python")
MODEL = Path(os.environ.get("KOKORO_MODEL") or _pick(TOOLS / "models/kokoro-v1.0.onnx", HOME / ".cache/hyperframes/tts/models/kokoro-v1.0.onnx"))
VOICES = Path(os.environ.get("KOKORO_VOICES") or _pick(TOOLS / "models/voices-v1.0.bin", HOME / ".cache/hyperframes/tts/voices/voices-v1.0.bin"))
WHISPER_MODEL = Path(os.environ.get("WHISPER_MODEL") or _pick(TOOLS / "models/ggml-small.en.bin", HOME / ".cache/hyperframes/whisper/models/ggml-small.en.bin"))
SR = 24000

SETUP = f"""
Local narration needs Kokoro (free, offline). One-time setup:

  uv venv --python 3.12 {VENV_PY.parent.parent}
  uv pip install --python {VENV_PY} kokoro-onnx==0.5.0 soundfile numpy
  mkdir -p {MODEL.parent} {VOICES.parent}
  curl -L -o {MODEL} https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
  curl -L -o {VOICES} https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
  brew install ffmpeg            # or any ffmpeg on PATH

Then re-run this command. The lesson works without audio meanwhile.
"""


def fail_setup(why: str):
    print(f"audio.py: {why}\n{SETUP}", file=sys.stderr)
    sys.exit(2)


def ensure_kokoro():
    try:
        import kokoro_onnx  # noqa: F401
        import numpy  # noqa: F401
        import soundfile  # noqa: F401
        return
    except ImportError:
        pass
    if VENV_PY.exists() and Path(sys.executable).resolve() != VENV_PY.resolve() and not os.environ.get("LEARNED_AUDIO_REEXEC"):
        os.environ["LEARNED_AUDIO_REEXEC"] = "1"
        os.execv(str(VENV_PY), [str(VENV_PY), str(Path(__file__).resolve())] + sys.argv[1:])
    fail_setup("kokoro_onnx / soundfile / numpy are not importable")


def find_ffmpeg():
    for c in (shutil.which("ffmpeg"), str(TOOLS / "bin/ffmpeg"), str(HOME / ".local/bin/ffmpeg"), "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"):
        if c and Path(c).exists():
            return c
    return None


def course_root(start: Path):
    for d in [start] + list(start.parents):
        if (d / ".learned").is_dir():
            return d
    return None  # not in a course: the caller needs --out (never write into the cwd)


UNITS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen "
                                    "fourteen fifteen sixteen seventeen eighteen nineteen".split())}
TENS = {w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())}
SCALES = {"hundred": 100, "thousand": 1000, "million": 1000000, "billion": 1000000000}
SPELL = {"metres": "meters", "metre": "meter", "centre": "center", "litres": "liters", "litre": "liter",
         "colour": "color", "grey": "gray", "programme": "program"}


def words_to_digits(words):
    """Collapse spoken numbers ("nine hundred and ninety") into digits ("990") so a
    transcript that writes numerals does not show up as a difference."""
    out, i = [], 0
    while i < len(words):
        w = words[i]
        if w in UNITS or w in TENS:
            total, cur, j = 0, 0, i
            while j < len(words):
                x = words[j]
                if x in UNITS:
                    cur += UNITS[x]
                elif x in TENS:
                    cur += TENS[x]
                elif x == "hundred":
                    cur = max(cur, 1) * 100
                elif x in SCALES:
                    total += max(cur, 1) * SCALES[x]
                    cur = 0
                elif (x == "and" and j > i and words[j - 1] in SCALES and j + 1 < len(words)
                      and (words[j + 1] in UNITS or words[j + 1] in TENS)):
                    pass
                else:
                    break
                j += 1
            out.append(str(total + cur))
            i = j
        else:
            out.append(w)
            i += 1
    return out


def norm_words(s: str):
    s = s.lower().replace("’", "'")
    s = re.sub(r"(?<=\d)[ ,](?=\d{3}\b)", "", s)          # 20 000 / 20,000 -> 20000
    toks = re.findall(r"\d+(?:\.\d+)?|[a-z']+|[.,;:!?]", s)   # punctuation stays as a boundary
    words = words_to_digits([SPELL.get(t, t) for t in toks])
    return [w for w in words if w not in ".,;:!?"]


def transcribe(out: Path, lang=None):
    """Return (text, problem): ~/.local/bin/transcribe, else whisper-cli + WHISPER_MODEL directly."""
    tool = shutil.which("transcribe") or str(HOME / ".local/bin/transcribe")
    if Path(tool).exists():
        args = ["--model", "small", "--lang", lang] if lang else ["--model", "small.en"]   # small.en is English only
        r = subprocess.run([tool, str(out), *args], capture_output=True, text=True)
        txt = out.with_suffix(".txt")
        if r.returncode != 0 or not txt.exists():
            return None, "transcription failed\n" + r.stderr[-1500:]
        heard = txt.read_text()
        txt.unlink()
        return heard, None
    whisper = shutil.which("whisper-cli") or str(HOME / ".local/bin/whisper-cli")
    ffmpeg = find_ffmpeg()
    if not Path(whisper).exists() or not WHISPER_MODEL.exists() or not ffmpeg:
        return None, (f"neither `transcribe` (~/.local/bin/transcribe) nor whisper-cli with {WHISPER_MODEL} "
                      "and ffmpeg found. Listen to it instead.")
    with tempfile.TemporaryDirectory() as td:
        wav, base = Path(td) / "heard.wav", Path(td) / "heard"
        r = subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(out), "-ar", "16000", "-ac", "1",
                            "-c:a", "pcm_s16le", str(wav)], capture_output=True, text=True)
        if r.returncode == 0:
            r = subprocess.run([whisper, "-m", str(WHISPER_MODEL), "-f", str(wav), "-otxt", "-of", str(base)],
                               capture_output=True, text=True)
        txt = base.with_suffix(".txt")
        if r.returncode != 0 or not txt.exists():
            return None, "transcription failed (whisper-cli)\n" + r.stderr[-1500:]
        return txt.read_text(), None


def verify(out: Path, spec: dict):
    if not out.exists():
        print(f"verify: audio not built yet ({out}). Build it first.")
        return 1
    voices = [c.get("voice", "") for c in spec.get("cast", [])] or [spec.get("voice", "")]
    lang = {"e": "es", "f": "fr"}.get(voices[0][:1]) if voices and all(v[:1] == voices[0][:1] for v in voices) else None
    heard, problem = transcribe(out, lang)
    if problem:
        print("verify: " + problem)
        return 1
    said = " ".join(seg_text(s) for s in spec["segments"])
    a, b = norm_words(said), norm_words(heard)
    import difflib
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    diffs = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op != "equal":
            diffs.append((" ".join(a[i1:i2]), " ".join(b[j1:j2])))
    print(f"verify: {sm.ratio() * 100:.1f}% word match ({len(a)} words scripted, {len(b)} heard)")
    for want, got in diffs[:25]:
        print(f"  script: {want or '∅':<40} heard: {got or '∅'}")
    if len(diffs) > 25:
        print(f"  … {len(diffs) - 25} more differences")
    print("Read each difference: numbers, units and names are the usual culprits. Fix the text, re-run (cached segments are reused).")
    return 0


ENV_FPS = 25
ENV_ABC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"   # 64 levels per frame


# lines the hosts must never say: the lesson talking about itself instead of teaching (v1.3.1)
BANNED_LINES = re.compile(r"\bthat(?:['’]s| is) (?:this|the) lesson\b", re.I)

def seg_lines(s, default_who):
    """A segment as a list of {who, text, gap}: "lines" as written, or its "text" as one line."""
    if s.get("lines"):
        return [{"who": str(l.get("who", default_who)), "text": " ".join(str(l.get("text", "")).split()),
                 "gap": l.get("gap")} for l in s["lines"]]
    return [{"who": str(s.get("who", default_who)), "text": " ".join(str(s.get("text", "")).split()), "gap": None}]


def seg_text(s):
    return " ".join(l["text"] for l in seg_lines(s, "A"))


def envelope(track, np):
    """Loudness (RMS, compressed) and tone (spectral centroid, 150–3500 Hz) per frame, 0–63, as two strings."""
    hop = SR // ENV_FPS
    n = len(track) // hop
    if n == 0:
        return "", ""
    fr = track[: n * hop].reshape(n, hop)
    rms = np.sqrt((fr ** 2).mean(axis=1))
    lvl = np.clip(np.sqrt(rms / 0.12), 0, 1)
    spec = np.abs(np.fft.rfft(fr * np.hanning(hop), axis=1))
    freqs = np.fft.rfftfreq(hop, 1 / SR)
    cen = (spec * freqs).sum(axis=1) / np.maximum(spec.sum(axis=1), 1e-9)
    tone = np.clip((cen - 150) / (3500 - 150), 0, 1) * (lvl > 0.08)
    enc = lambda a: "".join(ENV_ABC[int(round(v * 63))] for v in a)
    return enc(lvl), enc(tone)


def build_one(seg_file, args, shared):
        seg_path = Path(seg_file).resolve()
        spec = json.loads(seg_path.read_text(encoding="utf-8"))
        root = course_root(seg_path.parent)
        if root is None and not args.out:
            print(f"audio.py: {seg_path} is not inside a course (no .learned/ folder above it). Pass --out <file.m4a>.",
                  file=sys.stderr)
            sys.exit(1)
        out = Path(args.out).resolve() if args.out else (root / spec.get("out", f"Lessons/attachments/media/{seg_path.stem}.m4a"))
        if args.verify_only:
            return verify(out, spec)

        ensure_kokoro()
        ffmpeg = find_ffmpeg() or fail_setup("ffmpeg not found")
        for p in (MODEL, VOICES):
            if not p.exists():
                fail_setup(f"missing {p}")
        segs = spec.get("segments") or []
        # No letter or digit ("... — !?") gives Kokoro nothing to say: it makes a stray sound instead.
        bad = [s.get("id") for s in segs if any("FILL" in l["text"] or not any(c.isalnum() for c in l["text"]) for l in seg_lines(s, "A"))]
        banned = [s.get("id") for s in segs if any(BANNED_LINES.search(l["text"]) for l in seg_lines(s, "A"))]
        if banned:
            print(f"audio.py: {seg_path.name}: segment(s) {', '.join(map(str, banned))} say \"That's this lesson\". Never use that line; say the next thing instead.", file=sys.stderr)
            sys.exit(1)
        if not segs or bad:
            print(f"audio.py: segments missing, unfilled or with no words to say: {bad or 'none given'}", file=sys.stderr)
            sys.exit(1)

        import numpy as np
        import soundfile as sf
        import kokoro_onnx
        import inspect

        voice = args.voice or spec.get("voice") or "af_heart"
        speed = float(args.speed or spec.get("speed") or 1.0)
        cast = spec.get("cast") or [{"id": "A", "name": spec.get("narrator", "Narrator"), "voice": voice}]
        if args.voice:
            cast[0]["voice"] = args.voice
        who_voice = {str(c["id"]): (c.get("voice") or voice, float(c.get("speed") or speed)) for c in cast}
        default_who = str(cast[0]["id"])
        unknown = sorted({l["who"] for s in segs for l in seg_lines(s, default_who)} - set(who_voice))
        if unknown:
            print(f"audio.py: lines spoken by {unknown}, who are not in \"cast\"", file=sys.stderr)
            sys.exit(1)
        stem = out.stem
        # Outside a course (--out given) there is no .learned/ to report to, and the cache sits next to the output.
        lock = err = None
        if root:
            lock, err = root / ".learned" / f"audio-{stem}.lock", root / ".learned" / f"audio-{stem}.error"
            lock.write_text(str(os.getpid()))
            err.unlink(missing_ok=True)
        cache = (seg_path.parent.parent / "cache" / stem) if root else (out.parent / ".audio-cache" / stem)
        cache.mkdir(parents=True, exist_ok=True)
        t0 = time.time()
        try:
            placed, chapters, synth_n, cached_n, t = [], [], 0, 0, 0.0   # placed: (start sample, who, audio)
            segtimes, linetimes = [], []

            def say(seg_id, i, who, text):
                nonlocal synth_n, cached_n
                v, sp = who_voice[who]
                lang = {"b": "en-gb", "e": "es", "f": "fr-fr"}.get(v[:1], "en-us")
                h = hashlib.sha1(f"{v}|{sp}|{lang}|{text}".encode()).hexdigest()[:12]
                wav = cache / f"{seg_id}-{i}-{h}.wav" if i else cache / f"{seg_id}-{h}.wav"
                if wav.exists():
                    a, sr = sf.read(str(wav), dtype="float32")
                    cached_n += 1
                else:
                    if shared.get("kokoro") is None:   # loaded once per run, however many files
                        shared["kokoro"] = kokoro_onnx.Kokoro(str(MODEL), str(VOICES))
                    kokoro = shared["kokoro"]
                    kw = {"voice": v, "speed": sp}
                    if "lang" in inspect.signature(kokoro.create).parameters:
                        kw["lang"] = lang
                    a, sr = kokoro.create(text, **kw)
                    a = np.asarray(a, dtype="float32")
                    sf.write(str(wav), a, sr)
                    synth_n += 1
                if sr != SR:
                    fail_setup(f"unexpected sample rate {sr}")
                return a

            for s in segs:
                sid = str(s.get("id", "seg"))
                lines = seg_lines(s, default_who)
                if s.get("chapter"):
                    chapters.append({"t": round(t, 2), "label": str(s["chapter"])})
                seg_start, cur, end = t, t, t
                for i, l in enumerate(lines):
                    a = say(sid, i if len(lines) > 1 else 0, l["who"], l["text"])
                    if i > 0:
                        gap = l["gap"] if l["gap"] is not None else 0.2
                        cur = max(seg_start, end + max(float(gap), -0.6))     # an overlap never reaches back more than 0.6 s
                    placed.append((int(round(cur * SR)), l["who"], a))
                    linetimes.append({"seg": sid, "who": l["who"], "t": round(cur, 2), "d": round(len(a) / SR, 2)})
                    end = max(end, cur + len(a) / SR)
                segtimes.append({"id": sid, "t": round(seg_start, 2), "d": round(end - seg_start, 2)})   # walkthrough cues key on these
                t = end
                pause = float(s.get("pause", 1.0) or 0)
                t += max(pause, 0)
                who = "+".join(dict.fromkeys(l["who"] for l in lines))
                print(f"  {sid:<18} {end - seg_start:6.1f}s +{pause:.1f}s  {who}" + (f"  [ch] {s['chapter']}" if s.get("chapter") else ""), flush=True)
            total = t
            n = int(round(total * SR)) + 1
            mix = np.zeros(n, dtype="float32")
            tracks = {w: np.zeros(n, dtype="float32") for w in who_voice}
            for st, w, a in placed:
                a = a[: n - st]
                mix[st: st + len(a)] += a
                tracks[w][st: st + len(a)] += a
            peak = float(np.abs(mix).max() or 1)
            if peak > 0.99:          # two voices overlapping can clip: scale the whole mix down, never per line
                mix *= 0.99 / peak
            env = {"fps": ENV_FPS, "who": {}}
            for w, tr in tracks.items():
                if np.abs(tr).max() > 0:
                    lv, tn = envelope(tr, np)
                    env["who"][w] = {"lvl": lv, "tone": tn}
            combined = cache / "_combined.wav"
            sf.write(str(combined), mix, SR)

            meta = [";FFMETADATA1", f"title={spec.get('title', stem)}", f"artist={spec.get('artist', 'learned')}",
                    f"album={spec.get('artist', 'learned')}", "genre=Speech", f"date={time.strftime('%Y')}",
                    "comment=AI narration (Kokoro-82M, Apache-2.0)"]
            for i, c in enumerate(chapters):
                end = chapters[i + 1]["t"] if i + 1 < len(chapters) else total
                title = c["label"].replace("=", "\\=").replace(";", "\\;").replace("#", "\\#")
                meta += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(c['t'] * 1000)}", f"END={int(end * 1000)}", f"title={title}"]
            metaf = cache / "_meta.txt"
            metaf.write_text("\n".join(meta) + "\n", encoding="utf-8")

            cover = (root / "Lessons/attachments/media/cover.png") if root else (out.parent / "cover.png")
            out.parent.mkdir(parents=True, exist_ok=True)
            tmp_out = out.with_name(out.stem + ".part.m4a")
            cmd = [ffmpeg, "-y", "-v", "error", "-i", str(combined), "-i", str(metaf)]
            if cover.exists() and not args.no_cover:
                cmd += ["-i", str(cover), "-map", "0:a", "-map", "2:v", "-c:v", "mjpeg", "-disposition:v:0", "attached_pic"]
            else:
                cmd += ["-map", "0:a"]
            cmd += ["-map_metadata", "1", "-map_chapters", "1", "-c:a", "aac", "-b:a", "72k", "-ar", str(SR), "-ac", "1",
                    "-movflags", "+faststart", str(tmp_out)]
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode != 0:
                raise RuntimeError("ffmpeg failed: " + r.stderr[-1500:])
            tmp_out.replace(out)
            # Written last: its existence tells the page the audio is complete.
            js = out.with_name(stem + ".chapters.js")
            data = {"duration": round(total, 2), "chapters": chapters, "segments": segtimes, "voice": voice,
                    "cast": [{"id": str(c["id"]), "name": c.get("name", str(c["id"])), "voice": who_voice[str(c["id"])][0]} for c in cast],
                    "lines": linetimes, "env": env, "built": time.strftime("%Y-%m-%dT%H:%M:%S")}
            js.write_text(f"(window.LEARNED_AUDIO = window.LEARNED_AUDIO || {{}})[{json.dumps(stem)}] = {json.dumps(data, ensure_ascii=False)};\n",
                          encoding="utf-8")
            print(json.dumps({"out": str(out), "duration": f"{int(total // 60)}:{int(total % 60):02d}", "seconds": round(total, 1),
                              "chapters": len(chapters), "segments_synthesised": synth_n, "segments_cached": cached_n,
                              "cover": cover.exists() and not args.no_cover, "mb": round(out.stat().st_size / 1e6, 2),
                              "build_seconds": round(time.time() - t0, 1)}, indent=2))
        except Exception as e:
            if err:
                err.write_text(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {e}\n")
            print(f"audio.py: failed — {e}", file=sys.stderr)
            sys.exit(1)
        finally:
            if lock:
                lock.unlink(missing_ok=True)
        if args.verify:
            return verify(out, spec)
        return 0



def main():
    ap = argparse.ArgumentParser(description="Build lesson narration with local Kokoro")
    ap.add_argument("segments", nargs="+", help="segments JSON (several: built in one run, the model loaded once)")
    ap.add_argument("--out", help="output .m4a (default: the JSON's \"out\")")
    ap.add_argument("--voice")
    ap.add_argument("--speed", type=float)
    ap.add_argument("--verify", action="store_true", help="transcribe the result back and diff it against the script")
    ap.add_argument("--verify-only", action="store_true", help="skip building; just verify the existing output")
    ap.add_argument("--no-cover", action="store_true")
    args = ap.parse_args()

    if args.out and len(args.segments) > 1:
        print("audio.py: --out works with one segments file only", file=sys.stderr)
        sys.exit(1)
    shared, worst, t_all = {}, 0, time.time()
    for i, f in enumerate(args.segments):
        if len(args.segments) > 1:
            print(f"[{i + 1}/{len(args.segments)}] {Path(f).name}", flush=True)
        worst = max(worst, build_one(f, args, shared) or 0)
    if len(args.segments) > 1:
        print(f"audio.py: {len(args.segments)} files in {round(time.time() - t_all, 1)} s (the model loaded once)")
    sys.exit(worst)


if __name__ == "__main__":
    main()
