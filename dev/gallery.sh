#!/usr/bin/env bash
# Puts the gallery in the running bench: its files with their copy of lib/, the icons, both themes, the layout.
#   KANADE_BENCH=name dev/gallery.sh [--quick]    --quick: the mod alone, Herdr loads it again
# The copies are made in /tmp, never beside the gallery.
set -euo pipefail
cd "$(dirname "$0")/.."
name=${KANADE_BENCH:-main} bench=/var/tmp/kanade-bench.${KANADE_BENCH:-main}/home/.config/herdr-app
[[ -d $bench ]] || { echo "no bench $name: scripts/bench/up" >&2; exit 1; }
build=$(mktemp -d); trap 'rm -rf "$build"' EXIT
cp -r dev/kanade-gallery "$build/"
node scripts/sync-lib.mjs --mod "$build/kanade-gallery" >/dev/null
if [[ ${1:-} != --quick ]]; then
  # Only the icons of kanade-core are needed, and it may not be a mod yet.
  mkdir -p "$bench/mods/kanade-core"; cp -r mods/kanade-core/icons "$bench/mods/kanade-core/"
  scripts/bench/install themes/*.json >/dev/null
fi
scripts/bench/install "$build/kanade-gallery" >/dev/null
[[ ${1:-} == --quick ]] || { scripts/bench/install dev/layouts/kanade-gallery.json --show kanade-gallery; scripts/bench/do check kanade-gallery; }
if command -v tsc >/dev/null && [[ -f $bench/mods/kanade-gallery/gpui-kit.d.ts || -f lib/gpui-kit.d.ts ]]; then
  cp lib/jsconfig.json "$build/kanade-gallery/"; cp "$(ls "$bench"/mods/*/gpui-kit.d.ts lib/gpui-kit.d.ts 2>/dev/null | head -1)" "$build/kanade-gallery/"
  (cd "$build" && tsc -p kanade-gallery/jsconfig.json) && echo "types ok"
fi
