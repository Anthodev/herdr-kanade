#!/bin/sh
# Prints {"http": <code>}, then {"usage": …} when there is one, and exits.
#
# Modified copy of helpers/opencode-go-usage.sh of Orca's usage-limits (https://github.com/VladTemp27/herdr-orca, Copyright 2026
# VladTemp27, Apache-2.0). Changed: the address can't be replaced from outside, ~/.curlrc isn't read, and of the reply only the
# usage leaves this script.
#
# OpenCode Go has no program that tells its usage: this asks its API with the Go key, so it has to read it. The key stays in this
# script: it reaches curl on its standard input, never in an argument, an environment or a file, and goes to the one address
# below. curl follows no redirection (no -L); -q keeps a ~/.curlrc from saying otherwise.
# The key: OpenCode's auth.json, else Pi's.
#
# Exit: 0 = got an HTTP reply, 127 = no Go key (or no curl, no jq), 1 = no reply in 15 s.

url=https://opencode.ai/inference/go/v1/usage

command -v curl >/dev/null 2>&1 || exit 127
command -v jq >/dev/null 2>&1 || exit 127

# One that came from the environment would go on to every program below, with the key in it.
unset key reply
for f in "${XDG_DATA_HOME:-$HOME/.local/share}/opencode/auth.json" "${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/auth.json"; do
  [ -r "$f" ] || continue
  key=$(jq -r '.["opencode-go"].key // empty' "$f" 2>/dev/null)
  [ -n "$key" ] && break
done
[ -n "$key" ] || exit 127

reply=$(printf 'Authorization: Bearer %s\n' "$key" | curl -q -sS -m 15 -H @- -w '\n%{http_code}' "$url" 2>/dev/null) || exit 1
key=
printf '{"http":%d}\n' "$(printf '%s\n' "$reply" | tail -n 1)"
printf '%s\n' "$reply" | sed '$d' | jq -c '{usage: .usage}' 2>/dev/null
exit 0
