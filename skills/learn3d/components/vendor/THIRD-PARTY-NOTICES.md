# Third-party notices

Every Learn3D course carries this file in `assets/vendor/`. Everything listed is open source
and free to use commercially. The full licence texts are in `assets/vendor/licenses/`.

## Shipped inside the course

| Component | Version | Licence | Copyright | Licence text |
|---|---|---|---|---|
| three.js (core + the addons in `three/examples/jsm/`) | 0.170.0 | MIT | © 2010-2024 three.js authors | `licenses/three.js-LICENSE.txt` |
| Rapier (`rapier3d-compat.mjs`) | 0.14.0 | Apache-2.0 | © 2020 Dimforge EURL | `licenses/rapier-LICENSE.txt` + `licenses/rapier-NOTICE.txt` |
| matter-js (`matter.min.js`) | 0.20.0 | MIT | © Liam Brummitt and contributors | `licenses/matter-js-LICENSE.txt` |
| Instrument Serif (`fonts/instrument-serif-*.woff2`) | Google Fonts v5, latin | SIL OFL 1.1 | © 2022 The Instrument Serif Project Authors | `licenses/InstrumentSerif-OFL.txt` |
| Inter Tight (`fonts/inter-tight-var.woff2`) | Google Fonts v9, latin | SIL OFL 1.1 | © 2022 The Inter Project Authors | `licenses/InterTight-OFL.txt` |
| IBM Plex Mono (`fonts/ibm-plex-mono-*.woff2`) | Google Fonts v20, latin | SIL OFL 1.1, Reserved Font Name "Plex" | © 2017 IBM Corp. | `licenses/IBMPlexMono-OFL.txt` |

The fonts are the latin subsets that Google Fonts serves, redistributed unchanged and with
their OFL texts. They are never sold on their own.

## Used to make the course, not shipped

| Tool | Licence | What it made |
|---|---|---|
| Kokoro-82M model weights | Apache-2.0 (`licenses/kokoro-82M-LICENSE.txt`, `licenses/kokoro-82M-NOTICE.txt`) | The narration audio ("AI narration") |
| kokoro-onnx | MIT (`licenses/kokoro-onnx-LICENSE.txt`) | Runs the model locally |
| whisper.cpp | MIT | Transcribes the narration back to check it |
| ffmpeg (command-line tool) | LGPL-2.1+ | Encodes the m4a files |

## Course code

`learn3d.js`, `learn3d.css`, `learned.js`, `learned.css` and the lesson pages are the course
author's own code. No GSAP or other non-open-source library is used (removed in kit 2.11).
