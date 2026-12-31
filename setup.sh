#!/usr/bin/env bash
# Learn3d installer: puts the /learn3d and /learned skills into Claude Code, installs the
# free local tools they use, and tests the 3D engine in real Chrome before saying "ready".
#
#   bash setup.sh            # asks before installing anything
#   bash setup.sh --yes      # installs everything without asking
#   bash setup.sh --no-audio # skip the narration voice (lessons still work, no audio)
#
# Safe to run again: it skips what is already there.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILLS="$HOME/.claude/skills"
TOOLS="${LEARN3D_TOOLS:-$HOME/.learn3d}"
YES=0; AUDIO=1; WHISPER=0
for a in "$@"; do
  case "$a" in
    --yes|-y) YES=1 ;;
    --no-audio) AUDIO=0 ;;
    --whisper) WHISPER=1 ;;
    -h|--help) sed -n 2,9p "$0"; echo "  bash setup.sh --whisper  # also install whisper.cpp to double-check narration (~500 MB)"; exit 0 ;;
  esac
done

bold() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
bad()  { printf '  \033[31m✗\033[0m %s\n' "$*"; }
ask()  { [ "$YES" = 1 ] && return 0; printf '  %s [Y/n] ' "$1"; read -r r </dev/tty || r=n; [ -z "$r" ] || [ "$r" = y ] || [ "$r" = Y ]; }
have() { command -v "$1" >/dev/null 2>&1; }
PROBLEMS=0

bold "Learn3d setup"
OS="$(uname -s)"
if [ "$OS" = Darwin ]; then ok "macOS $(sw_vers -productVersion 2>/dev/null)"; else warn "$OS: Learn3d is built and tested on macOS. Linux should work; Windows needs WSL."; fi

# Everything we download lives in ~/.learn3d (no admin password, no Homebrew needed).
mkdir -p "$TOOLS/bin" "$TOOLS/models"
ARCH="$(uname -m)"
fetch() { curl -fL --retry 2 --progress-bar -o "$2.part" "$1" && mv "$2.part" "$2"; }

install_node() {
  local plat ext f
  case "$OS-$ARCH" in
    Darwin-arm64) plat=darwin-arm64 ext=tar.gz ;; Darwin-x86_64) plat=darwin-x64 ext=tar.gz ;;
    Linux-x86_64) plat=linux-x64 ext=tar.xz ;; Linux-aarch64) plat=linux-arm64 ext=tar.xz ;;
    *) bad "no Node.js download for $OS-$ARCH: install Node 22+ from https://nodejs.org"; return 1 ;;
  esac
  local base=https://nodejs.org/dist/latest-v22.x
  local line; line="$(curl -fsSL "$base/SHASUMS256.txt" | grep " node-v22[.0-9]*-$plat\.$ext\$")" || { bad "couldn't reach nodejs.org"; return 1; }
  f="${line##* }"; local sum="${line%% *}"
  echo "  downloading ${f}…"; fetch "$base/$f" "$TOOLS/$f" || return 1
  local got; got="$(shasum -a 256 "$TOOLS/$f" 2>/dev/null || sha256sum "$TOOLS/$f")"; got="${got%% *}"
  [ "$got" = "$sum" ] || { bad "Node download checksum didn't match"; rm -f "$TOOLS/$f"; return 1; }
  rm -rf "$TOOLS/node"; mkdir -p "$TOOLS/node" && tar -xf "$TOOLS/$f" -C "$TOOLS/node" --strip-components 1 && rm -f "$TOOLS/$f"
  ln -sf "$TOOLS/node/bin/node" "$TOOLS/bin/node"
}

install_uv() {
  local t
  case "$OS-$ARCH" in
    Darwin-arm64) t=aarch64-apple-darwin ;; Darwin-x86_64) t=x86_64-apple-darwin ;;
    Linux-x86_64) t=x86_64-unknown-linux-gnu ;; Linux-aarch64) t=aarch64-unknown-linux-gnu ;; *) return 1 ;;
  esac
  echo "  downloading uv (it fetches the right Python for the voice)…"
  fetch "https://github.com/astral-sh/uv/releases/latest/download/uv-$t.tar.gz" "$TOOLS/uv.tar.gz" &&
    tar -xzf "$TOOLS/uv.tar.gz" -C "$TOOLS/bin" --strip-components 1 && rm -f "$TOOLS/uv.tar.gz"
}

bold "1/5  Claude Code"
if have claude; then ok "claude $(claude --version 2>/dev/null | head -1)"
else warn "The 'claude' command isn't on PATH. That's fine if you use the Claude desktop app's Code tab. Otherwise install Claude Code: https://claude.com/claude-code"; fi

bold "2/5  Tools the skill runs"
PY=""
for p in python3 /usr/bin/python3; do have "$p" && "$p" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null && { PY="$(command -v "$p")"; break; }; done
if [ -n "$PY" ]; then ok "Python $("$PY" -c 'import platform; print(platform.python_version())')"
else
  warn "Python 3.9+ not found"
  if [ "$OS" = Darwin ]; then
    echo "  macOS will now offer to install Apple's free command line tools (they include Python 3)."
    xcode-select --install 2>/dev/null || true
    warn "Finish the Apple installer window, then run 'bash setup.sh' again."; exit 1
  fi
  bad "Install Python 3.9+ (https://www.python.org/downloads/), then run this again."; exit 1
fi

node22() { "$1" -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null; }
node_ok() { { have node && node22 node; } || { [ -x "$TOOLS/bin/node" ] && node22 "$TOOLS/bin/node"; }; }
if have node && node22 node; then ok "Node $(node -v)"
elif [ -x "$TOOLS/bin/node" ] && node22 "$TOOLS/bin/node"; then ok "Node $("$TOOLS/bin/node" -v) (Learn3d's own copy)"
else
  warn "Node.js 22+ not found ($(have node && node -v || echo none)). It runs the automatic lesson checks."
  if ask "Download Node.js 22 into ~/.learn3d (~50 MB, only Learn3d uses it)?" && install_node && node_ok; then ok "Node $("$TOOLS/bin/node" -v) installed"
  else bad "Node.js not installed"; PROBLEMS=$((PROBLEMS+1)); fi
fi

CHROME=""
for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
         "/Applications/Chromium.app/Contents/MacOS/Chromium" "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
         "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"; do [ -x "$c" ] && { CHROME="$c"; break; }; done
[ -z "$CHROME" ] && for n in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge; do have "$n" && { CHROME="$(command -v "$n")"; break; }; done
if [ -n "$CHROME" ]; then ok "Browser for checks: $CHROME"
else warn "Google Chrome not found. Claude uses it (hidden, in the background) to test every lesson."
  bad "Install Google Chrome from https://www.google.com/chrome/ then run this again."; PROBLEMS=$((PROBLEMS+1)); fi

bold "3/5  Installing the skills into Claude Code"
mkdir -p "$SKILLS"
STAMP="$(date +%Y%m%d-%H%M%S)"
for s in learned learn3d; do
  if [ -e "$SKILLS/$s" ]; then
    mkdir -p "$HOME/.claude/skills-backup"
    mv "$SKILLS/$s" "$HOME/.claude/skills-backup/$s-$STAMP"
    warn "an older $s was moved to ~/.claude/skills-backup/$s-$STAMP"
  fi
  cp -R "$HERE/skills/$s" "$SKILLS/$s"
  find "$SKILLS/$s" -name '__pycache__' -prune -exec rm -rf {} + 2>/dev/null
  ok "/$s → $SKILLS/$s"
done
V="${LEARN3D_HOME:-$HOME/Desktop/Learn3D Courses}"; mkdir -p "$V/.obsidian/snippets"
for f in app.json appearance.json graph.json; do [ -f "$V/.obsidian/$f" ] || cp "$SKILLS/learned/templates/obsidian/$f" "$V/.obsidian/$f" 2>/dev/null || true; done
[ -f "$V/.obsidian/snippets/learned-theme.css" ] || cp "$SKILLS/learned/templates/obsidian/learned-theme.css" "$V/.obsidian/snippets/" 2>/dev/null || true
ok "Your courses will be saved in the Learn3d vault: ${V/#$HOME/~} (open it in Obsidian, or just browse the folder)"

bold "4/5  Narration voice (Kokoro, free, runs offline)"
if [ "$AUDIO" = 0 ]; then warn "skipped (--no-audio). Lessons work without audio; run this again any time to add it."
else
  VPY="$TOOLS/tts-venv/bin/python"
  # kokoro-onnx is pinned: 0.6.x can't find its espeak data on a clean install (checked 2026-10-31)
  KOKORO_PIN="kokoro-onnx==0.5.0"
  voice_ok() { [ -x "$VPY" ] && "$VPY" -c 'import importlib.metadata as m, kokoro_onnx, soundfile, numpy, imageio_ffmpeg; assert m.version("kokoro-onnx") == "0.5.0"' 2>/dev/null; }
  if voice_ok; then ok "Kokoro already installed"
  elif ask "Install the Kokoro voice (~400 MB download, one time, only Learn3d uses it)?"; then
    UV="$(command -v uv 2>/dev/null)"; [ -x "$TOOLS/bin/uv" ] && UV="$TOOLS/bin/uv"
    [ -z "$UV" ] && install_uv && UV="$TOOLS/bin/uv"
    if [ -n "$UV" ]; then
      rm -rf "$TOOLS/tts-venv"
      "$UV" venv -q --python 3.12 "$TOOLS/tts-venv" && "$UV" pip install -q --python "$VPY" "$KOKORO_PIN" soundfile numpy imageio-ffmpeg
    fi
    if voice_ok; then ok "Kokoro installed"; else bad "Kokoro didn't install (see the error above). Lessons still work without audio."; PROBLEMS=$((PROBLEMS+1)); fi
  else warn "skipped"; fi
  if voice_ok; then
    if have ffmpeg; then ok "ffmpeg $(command -v ffmpeg)"
    else ln -sf "$("$VPY" -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')" "$TOOLS/bin/ffmpeg" && ok "ffmpeg (Learn3d's own copy)"; fi
    REL="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
    for f in kokoro-v1.0.onnx voices-v1.0.bin; do
      if [ -s "$TOOLS/models/$f" ]; then ok "$f"
      else echo "  downloading ${f}…"; fetch "$REL/$f" "$TOOLS/models/$f" && ok "$f" || { bad "couldn't download $f"; PROBLEMS=$((PROBLEMS+1)); }; fi
    done
  fi
  if [ "$WHISPER" = 1 ]; then
    if have whisper-cli; then ok "whisper-cli"
    elif have brew && ask "Install whisper-cpp with Homebrew?"; then brew install whisper-cpp
    else warn "whisper-cli not found: install whisper.cpp (https://github.com/ggml-org/whisper.cpp) to double-check narration. Optional."; fi
    W="$TOOLS/models/ggml-small.en.bin"
    [ -s "$W" ] && ok "whisper model" || { echo "  downloading the whisper model…"; curl -fL --progress-bar -o "$W.part" https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin && mv "$W.part" "$W" && ok "whisper model"; }
  fi
fi

bold "5/5  Testing the 3D engine in Chrome"
if [ -z "$PY" ] || ! node_ok || [ -z "$CHROME" ]; then bad "skipped: Python, Node 22+ and Chrome are all needed for the test"; PROBLEMS=$((PROBLEMS+1))
else
  T="$(mktemp -d)"; export LEARNED_REGISTRY="$T/registry.json" LEARN3D_HOME="$T" CHROME
  L3="$PY $SKILLS/learn3d/scripts/learn3d.py"
  if $L3 new --title "Setup Test" --topic "kit test" --path "$T/Setup Test" --no-register >"$T/new.log" 2>&1 \
     && cp "$SKILLS/learn3d/examples/kit-fixture.html" "$T/Setup Test/Lessons/attachments/" \
     && (cd "$T/Setup Test" && $L3 verify -c . "Lessons/attachments/kit-fixture.html") >"$T/verify.log" 2>&1 \
     && grep -q "learn3d self-test: OK" "$T/verify.log"; then
    ok "3D lesson built, opened in Chrome and every check passed"
  else
    bad "the test lesson failed. Log:"; tail -25 "$T/new.log" "$T/verify.log" 2>/dev/null | sed 's/^/    /'; PROBLEMS=$((PROBLEMS+1))
  fi
  rm -rf "$T"
fi
if [ "$AUDIO" = 1 ] && [ -x "${VPY:-/nonexistent}" ] && [ -s "$TOOLS/models/voices-v1.0.bin" ]; then
  T="$(mktemp -d)"
  printf '{"voice":"af_heart","title":"Setup test","segments":[{"id":"01","chapter":"Test","text":"Learn three D is ready.","pause":0.3}]}' > "$T/seg.json"
  if "$PY" "$SKILLS/learned/scripts/audio.py" "$T/seg.json" --out "$T/test.m4a" --no-cover >"$T/a.log" 2>&1 && [ -s "$T/test.m4a" ]; then ok "narration voice works"
  else bad "narration test failed:"; tail -8 "$T/a.log" | sed 's/^/    /'; PROBLEMS=$((PROBLEMS+1)); fi
  rm -rf "$T"
fi

bold "Done"
if [ "$PROBLEMS" = 0 ]; then
  echo "  Everything is ready. Open Claude Code (restart it if it was already open) and type:"
  echo
  echo "      /learn3d how volcanoes work"
  echo
else
  echo "  $PROBLEMS thing(s) need attention (marked ✗ above). Fix them and run 'bash setup.sh' again."
  echo "  The skills are installed either way; only the parts marked ✗ won't work yet."
  exit 1
fi
