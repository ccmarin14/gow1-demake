#!/usr/bin/env bash
# Starts Vite and headless Chrome, captures the real game canvas with the HUD variant of the URL query.
# Usage: scripts/verify/hud-shot.sh <hud id: pixel|faithful> <out.png> [ticks]
# Prints the capture summary of scripts/verify/hud-shot.mjs; the result must be errors 0 and failed 0.
set -euo pipefail
cd "$(dirname "$0")/../.."
HUD="${1:?usage: hud-shot.sh <pixel|faithful> <out.png> [ticks]}"
OUT="${2:?usage: hud-shot.sh <pixel|faithful> <out.png> [ticks]}"
TICKS="${3:-60}"
source scripts/verify/workspace.sh
verify_start 7
verify_run timeout 150 node scripts/verify/hud-shot.mjs "$CDP_PORT" "http://127.0.0.1:$VITE_PORT/?hud=$HUD${EXTRA_QUERY:+&$EXTRA_QUERY}" "$OUT" "$TICKS"
echo "shot: $OUT"
