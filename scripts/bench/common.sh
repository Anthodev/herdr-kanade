# shellcheck shell=bash
# Shared by up, down, do, shot, input, seed and install. Sourced, never run.
#
# The bench is a real Herdr in a bubblewrap sandbox: its own processes, network
# (none but loopback), /run, /tmp and home. The real home is an empty folder in
# there, so the Herdr in use on this machine can't be reached, even by mistake.

set -euo pipefail

BENCH_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$BENCH_DIR/../.." && pwd)
NAME=${KANADE_BENCH:-main}
R=/var/tmp/kanade-bench.$NAME
H=$R/home
APP_HOME=$H/.config/herdr-app
SOCKET=kanade-bench
SESSION=kanade-bench

die() { echo "bench: $*" >&2; exit 1; }

[[ $NAME =~ ^[A-Za-z0-9_-]+$ ]] || die "KANADE_BENCH must be letters, digits, - or _"

# Everything the sandbox sees: nothing is inherited from the caller.
bench_env() {
  printf '%s\0' \
    "HOME=$H" "USER=${USER:-bench}" "LANG=C.UTF-8" "SHELL=/bin/bash" "TERM=xterm-256color" \
    "PATH=$R/bin:/usr/bin:/bin" "XDG_RUNTIME_DIR=$R/run" "XDG_CONFIG_HOME=$H/.config" \
    "XDG_STATE_HOME=$R/state" "XDG_CACHE_HOME=$R/cache" "XDG_DATA_HOME=$R/data" \
    "HC_SESSION=$SESSION" "HERDR_APP_NO_SOUND=1" "HERDR_APP_NO_UPDATE=1" "HERDR_TELEMETRY=0" \
    "DO_NOT_TRACK=1" "HERDR_APP_BENCH=$R/bench.jsonl" "KANADE_BENCH_ROOT=$R"
}

# The sandbox's first process, as this machine numbers it; empty when none runs.
bench_pid() {
  local pid start now
  [[ -r $R/pid ]] || return 0
  read -r pid start <"$R/pid" || return 0
  [[ $pid =~ ^[0-9]+$ && -r /proc/$pid/stat ]] || return 0
  now=$(started "$pid") || return 0
  # Same number, same start: the process we launched, not one that took its number.
  if [[ $now == "$start" ]] && ours "$pid"; then echo "$pid"; fi
}

# When a process started, in clock ticks: tells a process from a later one with its number.
started() { sed 's/^.*) //' "/proc/$1/stat" 2>/dev/null | cut -d' ' -f20; }

# True for a process of this bench: its environment holds the bench's home.
ours() { grep -qzxF "HOME=$H" "/proc/$1/environ" 2>/dev/null; }

# Every process of this bench still there, whoever started it.
leftovers() { grep -lzxF "HOME=$H" /proc/[0-9]*/environ 2>/dev/null | cut -d/ -f3 || true; }

# Runs a command in the sandbox. Its output and exit code come back.
inside() {
  local pid envs=()
  pid=$(bench_pid)
  [[ -n $pid ]] || die "no bench \"$NAME\" is running (scripts/bench/up)"
  mapfile -d '' -t envs < <(bench_env)
  nsenter --target "$pid" --user --mount --pid --net --ipc --preserve-credentials --wdns="$H" -- \
    /usr/bin/env -i "${envs[@]}" "WAYLAND_DISPLAY=$SOCKET" "$@"
}

# Compiles the pointer and keyboard helper when its source changed.
build_input() {
  [[ ! -x $R/bin/bench-input || $BENCH_DIR/input.c -nt $R/bin/bench-input ]] || return 0
  local build=$R/tmp/input; mkdir -p "$build"
  wayland-scanner client-header "$BENCH_DIR/fake-input.xml" "$build/fake-input.h"
  wayland-scanner private-code "$BENCH_DIR/fake-input.xml" "$build/fake-input.c"
  # shellcheck disable=SC2046
  cc -O2 -std=gnu11 -Wall -Wextra -I"$build" "$BENCH_DIR/input.c" "$build/fake-input.c" \
    -o "$R/bin/bench-input" $(pkg-config --cflags --libs wayland-client)
}

png_size() { magick identify -format '%wx%h' "$1"; }
