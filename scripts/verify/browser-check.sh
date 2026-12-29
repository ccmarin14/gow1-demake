#!/usr/bin/env bash
# Browser check of a change: starts Vite and headless Chrome on free ports, runs
# scripts/verify/capture.mjs and stops only the processes it started.
# Usage: scripts/verify/browser-check.sh [out.json] [-- extra capture args]
# Example: SCENARIO=legionnaire scripts/verify/browser-check.sh /tmp/run.json -- 20 square2:10
# Without out.json the capture is deleted at the end, with the rest of the temporary folder.
# Prints `frames N errors E failed F`; the result must be errors 0 and failed 0.
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${1:-}"
[ "${2:-}" = "--" ] && shift 2 || shift $(( $# > 0 ? 1 : 0 ))
ARGS=("$@")
[ ${#ARGS[@]} -eq 0 ] && ARGS=(20)
source scripts/verify/workspace.sh
verify_start 7
verify_run timeout 150 node scripts/verify/capture.mjs "$CDP_PORT" "http://127.0.0.1:$VITE_PORT/" "${OUT:-$WORK/capture.json}" "${ARGS[@]}"
if [ -n "$OUT" ]; then echo "capture: $OUT"; fi
