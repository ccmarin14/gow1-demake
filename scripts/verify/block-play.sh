#!/usr/bin/env bash
# Plays the blocks of the level in the real game: starts Vite and headless Chrome on free ports, and stops only them.
# Usage: scripts/verify/block-play.sh <outDir> <retry|win|altar|touch|level>   (env of block-play.mjs: CPU, SHOTS, RECORD)
set -euo pipefail
cd "$(dirname "$0")/../.."
free_port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }
VITE_PORT=$(free_port); CDP_PORT=$(free_port); TMP=$(mktemp -d)
node node_modules/vite/bin/vite.js --port "$VITE_PORT" --strictPort >"$TMP/vite.log" 2>&1 & VITE_PID=$!
google-chrome --headless=new --remote-debugging-port="$CDP_PORT" --user-data-dir="$TMP/profile" --no-first-run about:blank >"$TMP/chrome.log" 2>&1 & CHROME_PID=$!
cleanup() { kill "$VITE_PID" "$CHROME_PID" 2>/dev/null || true; wait 2>/dev/null || true; rm -rf "$TMP"; }
trap cleanup EXIT
sleep 4
node scripts/verify/block-play.mjs "$CDP_PORT" "http://127.0.0.1:$VITE_PORT/" "$1" "$2"
