# Temporary folder of the browser checks: everything they write goes in one folder, which is deleted however the check ends.
# Source it from the root of the project, then:
#   verify_start <seconds>   starts Vite and headless Chrome on free ports (VITE_PORT, CDP_PORT) and waits for them
#   verify_run <command...>  runs the check; a signal stops it at once instead of when it finishes
# A trap cleans up after a success, a failure, Ctrl+C, a closed terminal or a `kill`. Nothing can trap `kill -9`, so a guard in its
# own session waits for the check to disappear and cleans up then: `workspace.sh guard <pid> <folder>`. fit-check.py uses it too.

# Stops what was started from the folder ($1/pids* and whatever names the folder in its command line) and deletes it.
verify_clean() {
  local work="$1" pids pid
  [ -n "$work" ] && [ -d "$work" ] || return 0
  pids="$(cat "$work"/pids* 2>/dev/null || true) $(pgrep -f -- "$work/" || true)"
  for pid in $pids; do [ "$pid" = "$$" ] || kill "$pid" 2>/dev/null || true; done
  # Chrome writes in its profile until it is gone
  for _ in $(seq 50); do
    pids="$(for pid in $pids; do [ "$pid" != "$$" ] && kill -0 "$pid" 2>/dev/null && echo "$pid"; done || true)"
    [ -n "$pids" ] || break
    sleep 0.1
  done
  for pid in $pids; do kill -9 "$pid" 2>/dev/null || true; done
  for _ in $(seq 20); do rm -rf "$work" 2>/dev/null && return 0; sleep 0.1; done
  echo "could not delete $work" >&2
}

verify_free_port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }

verify_run() {
  local status=0
  "$@" & echo $! >"$WORK/pids-run"
  wait $! || status=$?
  # a finished process gives its number back: it must not be stopped later
  : >"$WORK/pids-run"
  return "$status"
}

verify_start() {
  WORK=''
  trap 'verify_clean "$WORK"' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
  WORK=$(mktemp -d -t gow-verify.XXXXXX)
  setsid bash scripts/verify/workspace.sh guard "$$" "$WORK" </dev/null >/dev/null 2>&1 &
  # what Chrome and Node leave in the temporary folder of the system goes in ours
  export TMPDIR="$WORK"
  VITE_PORT=$(verify_free_port); CDP_PORT=$(verify_free_port)
  node node_modules/vite/bin/vite.js --port "$VITE_PORT" --strictPort >"$WORK/vite.log" 2>&1 & echo $! >>"$WORK/pids"
  google-chrome --headless=new --remote-debugging-port="$CDP_PORT" --user-data-dir="$WORK/profile" --no-first-run about:blank >"$WORK/chrome.log" 2>&1 & echo $! >>"$WORK/pids"
  verify_run sleep "${VERIFY_WAIT:-$1}"
}

if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "${1:-}" = guard ]; then
  while kill -0 "$2" 2>/dev/null && [ -d "$3" ]; do sleep 0.5; done
  verify_clean "$3"
fi
