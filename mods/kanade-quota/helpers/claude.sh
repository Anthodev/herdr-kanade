#!/bin/sh
# Prints Claude Code's usage (one `control_response` JSON line) and exits.
#
# Modified copy of helpers/claude-usage.sh of Orca's usage-limits (https://github.com/VladTemp27/herdr-orca, Copyright 2026
# VladTemp27, Apache-2.0). Changed: no other binary than the `claude` of the PATH, its folder goes even when interrupted.
#
# Runs your own `claude` for a moment and sends it the `get_usage` control request; it signs in by itself. This script reads no
# token and no file of its, sends no prompt and starts no turn. `--safe-mode` keeps hooks, MCP servers and customizations out.
# Approach: Joseph Malicki's jmalicki/herdr-mod-ai-usage (MIT). No code is copied from it.
#
# Exit: 0 = printed the reply, 127 = no claude, 1 = no reply in 15 s.

claude=$(command -v claude 2>/dev/null) || exit 127

umask 077
dir=$(mktemp -d "${TMPDIR:-/tmp}/kanade-claude.XXXXXX") || exit 1
pid=
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null; rm -rf "$dir"' EXIT
# PIPE: it ended before it was asked.
trap 'exit 1' HUP INT PIPE TERM
mkfifo "$dir/in" || exit 1

"$claude" -p --safe-mode --no-session-persistence \
  --input-format stream-json --output-format stream-json --verbose \
  <"$dir/in" >"$dir/out" 2>/dev/null &
pid=$!
exec 3>"$dir/in"
printf '%s\n' '{"type":"control_request","request_id":"kanade-quota","request":{"subtype":"get_usage","skip_behaviors":true}}' >&3

i=0
while [ "$i" -lt 75 ]; do
  if grep -q '"control_response"' "$dir/out" 2>/dev/null; then break; fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.2
  i=$((i + 1))
done
exec 3>&-
kill "$pid" 2>/dev/null
wait "$pid" 2>/dev/null
pid=

grep -m1 '"control_response"' "$dir/out"
