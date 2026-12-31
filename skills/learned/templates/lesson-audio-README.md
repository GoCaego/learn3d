# Lesson audio builder

Turns a narration script into an `.m4a` audio lesson with chapters (and cover
art when `Lessons/attachments/media/cover.png` exists). Runs entirely on this
machine with Kokoro — no API, no account, nothing uploaded, zero cost.

## Build one

```bash
python3 tools/lesson-audio/audio.py tools/lesson-audio/segments/0001-slug.json
```

Run from the course folder. Output lands at the segments file's `"out"` path
(default `Lessons/attachments/media/<same name>.m4a`) plus a `.chapters.js` file
the lesson's player reads. Segment audio is cached in `tools/lesson-audio/cache/`,
so re-running only rebuilds what changed.

Verify by transcribing the result back and reading what it actually said:

```bash
python3 tools/lesson-audio/audio.py tools/lesson-audio/segments/0001-slug.json --verify
```

| Flag | Does |
|---|---|
| `--verify` | build (or reuse the cache), then transcribe the result and print where the spoken words differ from the script |
| `--verify-only` | skip building; transcribe the existing output (says "audio not built yet" when there is none) |
| `--out <file.m4a>` | write somewhere other than the JSON's `"out"`. **Required for a segments file outside a course** (no `.learned/` above it): nothing is written into the current folder, the cache goes to `<out folder>/.audio-cache/`, and the cover is `cover.png` next to the output |
| `--voice <name>` / `--speed <x>` | override the JSON's voice or speed for this run |
| `--no-cover` | leave the cover art out |

A segment whose text is empty, still says `FILL`, or has no letter or digit to
say is refused before anything is built. A quick-mode lesson has no segments
file and no audio.

## Segments file

```json
{
  "title": "Lesson 01 — Why Rockets Push",
  "voice": "af_heart",
  "speed": 1.0,
  "out": "Lessons/attachments/media/0001-why-rockets-push.m4a",
  "segments": [
    {"id": "01-open", "chapter": "Why this matters", "text": "…", "pause": 1.0},
    {"id": "02-q1", "chapter": "Retrieval check", "text": "Question… Pause and answer out loud.", "pause": 8}
  ]
}
```

A segment with a `chapter` starts a new chapter. `pause` is trailing silence in
seconds: ~1 between sections, 6–10 after a question so the listener can answer.

## Two hosts, in conversation (audio.py 1.2, the default)

Never have a host say "That's this lesson" or anything like it: don't talk about the lesson, teach the next thing. `audio.py` refuses to build that line.

Every narration (the lesson audio and every 3D replay or walkthrough) is a
conversation between two hosts: **Jenny** (`af_heart`, young adult American woman)
and **Kyle** (`am_michael`, young adult American man). Give the file a `cast` and
write each segment as `lines`:

```json
{
  "cast": [{"id": "A", "name": "Jenny", "voice": "af_heart"},
           {"id": "B", "name": "Kyle", "voice": "am_michael"}],
  "segments": [
    {"id": "03-idea", "chapter": "The one idea", "pause": 0.8, "lines": [
      {"who": "A", "text": "A supercar is built around one stiff carbon shell..."},
      {"who": "B", "text": "and everything else bolts onto it.", "gap": 0.05},
      {"who": "A", "text": "That's it."},
      {"who": "B", "text": "Mm-hm.", "gap": -0.2}
    ]}
  ]
}
```

- `gap` is the silence before a line (default 0.2 s). A **negative** gap starts the
  line before the last one ends (up to 0.6 s): use it for backchannels ("Mm-hm.",
  "Right.", "Got it.") that land over the end of the other host's sentence.
- **Write it like two people talking**, not one script split in two: one host asks
  what the listener would ask; the other answers. Hosts react ("I see.", "That's a
  good point.", "Huh."), finish each other's sentences (end a line with "..." and
  start the next in lower case with a gap of 0.05), and restate the idea in their
  own words. Keep lines short; no host talks for more than about four sentences.
- **Names only in the welcome.** Jenny and Kyle introduce themselves once at the start
  of the lesson audio ("I'm Jenny." / "And I'm Kyle.") and never use names after that,
  nor in replays or walkthroughs: addressing each other by name sounds mechanical.
  Sound natural with short reactions ("Yeah.", "Okay.", "Right.", "Huh."), questions
  and finished sentences instead.
- **Facts stay checked.** Fillers and reactions are free; every claim either host
  makes is in the fact-check ledger, exactly as for a single narrator.
- A replay or walkthrough keeps one segment per step (`r1`, `r2`…, `w1`…), each with
  its own `lines`, so the voice still drives the steps.
- Other voices: `am_puck`, `am_liam`, `am_fenrir` (men), `af_bella`, `af_nicole`
  (women). A course can set its own `"cast"` in `.learned/course.json`; new lesson
  files copy it. A plain `"text"` segment still works (spoken by the first cast member).

The `.chapters.js` file then also carries the cast, each line's time and speaker,
and a loudness and tone envelope per speaker. The lesson page draws it as the
**voice deck**: a dark card with one glowing wave per host that rises and falls
with that voice's highs and lows, and the speaking host's name lit up.

## Writing for the ear

- Spell out units, symbols and numbers: "nine point eight metres per second squared".
- Acronyms are usually fine (NASA, ISS); check them in the transcript.
- Never let a version number run into a size; put a clause boundary between them.
- Re-author tables and diagrams as prose. Don't read them out.
- Real silence after questions. Reading the answer straight away defeats retrieval.

## Requirements (already on this Mac when built)

| | |
|---|---|
| Python | `~/.learn3d/tts-venv/bin/python` (3.12) with `kokoro-onnx`, `soundfile`, `numpy` |
| Model | `~/.learn3d/models/kokoro-v1.0.onnx` + `~/.learn3d/models/voices-v1.0.bin` (or the paths in `KOKORO_MODEL` / `KOKORO_VOICES`) |
| ffmpeg | on PATH (`~/.local/bin/ffmpeg`) |
| Transcription | `~/.local/bin/transcribe` (whisper.cpp) for `--verify`; without it, `whisper-cli` (on PATH or in `~/.local/bin`) with the model at `WHISPER_MODEL` (default `~/.cache/hyperframes/whisper/models/ggml-small.en.bin`) and ffmpeg |

If any is missing, `audio.py` prints the exact setup commands and exits without
touching the lesson. Voices: `af_heart` (US, young female, default), `af_bella` (US, brighter), `bf_emma` (UK), `bm_george`
(UK male), `am_adam` (US male).
