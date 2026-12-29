#!/usr/bin/env bash
# Records a grab sequence in the real game (headless Chrome over CDP), one PNG per simulation tick.
# usage: scripts/verify/grab_rec.sh <name> <steps>   e.g. grab_rec.sh pummel "l,w250,l,w300,l,w300,l,w300,l,w500,l,w500,l,w500,l,w500,l"
# Output: docs/tmp/grab-rec/<name>/ (git-ignored). Then: python3 scripts/verify/grab_sheet.py docs/tmp/grab-rec/<name> 30 90 3 4 out.png
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/verify/workspace.sh
verify_start 5
rm -rf "docs/tmp/grab-rec/$1"
verify_run node scripts/verify/grab_rec.mjs "$CDP_PORT" "http://127.0.0.1:$VITE_PORT/" "$1" "$2"
