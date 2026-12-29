#!/usr/bin/env bash
# Plays the blocks of the level in the real game: starts Vite and headless Chrome on free ports, and stops only them.
# Usage: scripts/verify/block-play.sh <outDir> <retry|win|altar|touch|level>   (env of block-play.mjs: CPU, SHOTS, RECORD)
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/verify/workspace.sh
verify_start 4
verify_run node scripts/verify/block-play.mjs "$CDP_PORT" "http://127.0.0.1:$VITE_PORT/" "$1" "$2"
