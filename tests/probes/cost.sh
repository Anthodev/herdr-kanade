#!/usr/bin/env bash
# S2: what a slide of the whole list costs, from HERDR_APP_BENCH (one line per second).
#   cost.sh ROWS LAYERS [turn|sel|idle]
# turn: every row moves, asked again every 250 ms, so the slide never stops. sel: only the plate.
set -euo pipefail
B=$(cd "$(dirname "$0")/../../scripts/bench" && pwd)
rows=$1 layers=$2 how=${3:-turn} secs=6
"$B/do" -- bash -c '
  herdr-app do probe-rows.n-'"$rows"' >/dev/null; herdr-app do probe-rows.layers-'"$layers"' >/dev/null; sleep 2
  wc -l <"$HERDR_APP_BENCH" >"$KANADE_BENCH_ROOT/tmp/from"
  end=$((SECONDS + '"$secs"')); i=0
  while ((SECONDS < end)); do
    case '"$how"' in
      turn) herdr-app do probe-rows.turn >/dev/null ;;
      sel) herdr-app do probe-rows.sel-$((i % 12)) >/dev/null ;;
    esac
    i=$((i + 1)); sleep .24
  done
  tail -n "+$(($(cat "$KANADE_BENCH_ROOT/tmp/from") + 3))" "$HERDR_APP_BENCH" | head -n 4' |
  jq -rs --arg l "rows=$rows layers=$layers $how" 'def r: . * 100 | round / 100;
    (map(.scripts) | add) as $s | (map(.materialize) | add) as $m | (map(.window) | add) as $w |
    "\($l): script \(if $s > 0 then (map(.script_ms) | add) / $s | r else "-" end) ms/render (\($s / length)/s), " +
    "materialize \(if $m > 0 then (map(.materialize_ms) | add) / $m | r else "-" end) ms/frame, " +
    "frame \(if $w > 0 then (map(.frame_ms) | add) / $w | r else "-" end) ms (\($w / length)/s), main thread \((map(.frame_ms + .script_ms) | add) / length / 10 | r) %"'
