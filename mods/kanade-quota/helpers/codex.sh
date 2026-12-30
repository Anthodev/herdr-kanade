#!/bin/sh
# Prints Codex's rate limits as one JSON line and exits.
#
# Modified copy of helpers/codex-limits.sh of Orca's usage-limits (https://github.com/VladTemp27/herdr-orca, Copyright 2026
# VladTemp27, Apache-2.0). Changed: no other binary than the `codex` of the PATH, its folder goes even when interrupted, and
# Codex's session logs aren't searched when it doesn't answer.
#
# Asks `codex app-server` (JSON-RPC: initialize, initialized, account/rateLimits/read); Codex signs in by itself and this script
# reads no token. Approach: Joseph Malicki's jmalicki/herdr-mod-ai-usage (MIT). No code is copied from it.
#
# Exit: 0 = printed the reply, 127 = no codex, 1 = no reply in 15 s.

codex=$(command -v codex 2>/dev/null) || exit 127

umask 077
dir=$(mktemp -d "${TMPDIR:-/tmp}/kanade-codex.XXXXXX") || exit 1
pid=
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null; rm -rf "$dir"' EXIT
# PIPE: it ended before it was asked.
trap 'exit 1' HUP INT PIPE TERM
mkfifo "$dir/in" || exit 1

"$codex" app-server <"$dir/in" >"$dir/out" 2>/dev/null &
pid=$!
exec 3>"$dir/in"
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"kanade-quota","version":"1.0"}}}' >&3
printf '%s\n' '{"jsonrpc":"2.0","method":"initialized"}' >&3
printf '%s\n' '{"jsonrpc":"2.0","id":2,"method":"account/rateLimits/read","params":{}}' >&3

i=0
while [ "$i" -lt 75 ]; do
  if grep -q '"id":2' "$dir/out" 2>/dev/null; then break; fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.2
  i=$((i + 1))
done
exec 3>&-
kill "$pid" 2>/dev/null
wait "$pid" 2>/dev/null
pid=

grep -m1 '"id":2' "$dir/out"
