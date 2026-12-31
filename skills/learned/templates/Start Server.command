#!/bin/bash
# Double-click to start this course's progress server, then open the lessons index.
# Keeps answers saving to this folder when Claude is not running. Close the window to stop.
cd "$(dirname "$0")/.."
exec python3 "$HOME/.claude/skills/learned/scripts/learned.py" serve -c "$(pwd)" --open
