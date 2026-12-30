#!/bin/sh
# Puts this checkout in Herdr's folder, so that an edit here applies live:
#   ./link.sh              links mods/kanade-* and themes/kanade-*, and copies the layout
#   ./link.sh --uninstall  takes away what is kanade's; the notes and the backups stay
# HERDR_APP_HOME says where Herdr's folder is, when it isn't ~/.config/herdr-app.
#
# The layout is a real file: kanade-core writes the installed one again for each choice of mods, theme or font, and
# would write in this checkout through a link. Once there it is kanade-core's to keep up to date (mods/kanade-core/install.js).
#
# Nothing of someone else's is ever replaced: a file, a folder or a link that isn't ours is left alone, and named.
# What is replaced or taken away and isn't exactly what kanade wrote goes to kanade/backups/<date>/ first.
set -eu
K=$(cd "$(dirname "$0")" && pwd -P)
H=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
LAYOUT=layouts/herdr-kanade.json
MANAGED=kanade/managed/herdr-kanade
BACKUPS=kanade/backups/$(date +%Y-%m-%d)
left=0
failed=0

say() { printf '%s\n' "$*"; }
leave() { printf 'left alone: %s\n' "$*" >&2; left=$((left + 1)); }
there() { [ -e "$1" ] || [ -L "$1" ]; }
# A link of ours: into this checkout, wherever it points in it.
ours() { [ -L "$1" ] && case $(readlink "$1") in "$K"/*) true ;; *) false ;; esac; }
same() { [ -f "$1" ] && [ -f "$2" ] && cmp -s "$1" "$2"; }

# A folder of Herdr's that is a link leads out of it: not followed.
folder() {
  _path=$H
  for _part in $(printf '%s' "$1" | tr / ' '); do
    _path=$_path/$_part
    [ ! -L "$_path" ] || { leave "$1/ ($_path is a link)"; return 1; }
  done
  mkdir -p "$H/$1"
}

backup() {
  folder "$BACKUPS" || return 1
  _to=$H/$BACKUPS/$(basename "$1") _n=2
  while there "$_to"; do _to=$H/$BACKUPS/$(basename "$1" .json).$_n.json; _n=$((_n + 1)); done
  # Report a failed copy here: a caller under || switches off errexit in this function,
  # so cp/readlink failing must not fall through to the "kept a copy" below.
  if [ -f "$1" ]; then cp "$1" "$_to" || { rm -f "$_to"; return 1; }
  else readlink "$1" >"$_to" || { rm -f "$_to"; return 1; }; fi
  say "kept a copy: ${_to#"$H"/}"
}

# Beside, then renamed: Herdr never reads half a file.
put() {
  _new=$H/$2.new.$$
  cp "$1" "$_new" && mv -f "$_new" "$H/$2"
}

link() {
  if [ -L "$H/$1" ] && [ "$(readlink "$H/$1")" = "$K/$1" ]; then return 0; fi
  if there "$H/$1"; then leave "$1 (it isn't this checkout's)"; return 1; fi
  ln -s "$K/$1" "$H/$1"; say "linked $1"
}

# What kanade wrote, and nobody changed.
untouched() { same "$1" "$H/$MANAGED.last.json" || same "$1" "$H/$MANAGED.was.json" || same "$1" "$K/$LAYOUT"; }

install() {
  [ -d "$H" ] || { say "no Herdr in $H: start it once, or set HERDR_APP_HOME" >&2; exit 1; }
  ready=1
  if folder themes; then for t in "$K"/themes/kanade-*.json; do link "themes/$(basename "$t")" || :; done; fi
  if folder mods; then for m in "$K"/mods/kanade-*/; do link "mods/$(basename "$m")" || [ -f "$H/mods/$(basename "$m")/main.js" ] || ready=0; done; else ready=0; fi
  if ! folder layouts; then :
  # Herdr falls back to its own layout when a mod is missing, and nothing would bring this one back.
  elif [ "$ready" = 0 ]; then leave "$LAYOUT (a mod is missing)"
  elif ours "$H/$LAYOUT"; then
    if backup "$H/$LAYOUT"; then put "$K/$LAYOUT" "$LAYOUT"; say "copied $LAYOUT in place of its link"
    else leave "$LAYOUT (a copy could not be kept)"; failed=1; fi
  elif ! there "$H/$LAYOUT"; then put "$K/$LAYOUT" "$LAYOUT"; say "copied $LAYOUT"
  elif [ -L "$H/$LAYOUT" ] || { [ ! -f "$H/$MANAGED.last.json" ] && ! same "$H/$LAYOUT" "$K/$LAYOUT"; }; then leave "$LAYOUT (it isn't kanade's)"
  fi
  say "Show it: Ctrl Shift L, or herdr-app do layout.switch --name herdr-kanade"
  say "Shortcuts: add the section of $K/keys.json to $H/keys.json by hand"
}

uninstall_layout() {
  [ ! -L "$H/layouts" ] || { leave "layouts/ (a link)"; return 0; }
  if ours "$H/$LAYOUT"; then rm "$H/$LAYOUT"; say "removed $LAYOUT"
  elif [ -f "$H/$LAYOUT" ] && [ ! -L "$H/$LAYOUT" ] && { [ -f "$H/$MANAGED.last.json" ] || same "$H/$LAYOUT" "$K/$LAYOUT"; }; then
    if untouched "$H/$LAYOUT" || backup "$H/$LAYOUT"; then rm "$H/$LAYOUT"; say "removed $LAYOUT"
    else leave "$LAYOUT (a copy could not be kept)"; failed=1; fi
  elif there "$H/$LAYOUT"; then leave "$LAYOUT (it isn't kanade's)"
  fi
  if [ ! -L "$H/layouts" ] && ! there "$H/$LAYOUT"; then
    [ ! -L "$H/layouts/.state" ] || { leave "layouts/.state/ (a link)"; return 0; }
    rm -f "$H/layouts/.state/herdr-kanade.json"
  fi
}

uninstall() {
  # The layout first: it names the mods.
  uninstall_layout
  for dir in themes mods; do
    [ ! -L "$H/$dir" ] || { leave "$dir/ (a link)"; continue; }
    for path in "$H/$dir"/kanade-*; do
      name=$dir/$(basename "$path")
      if ours "$path" || { [ "$dir" = themes ] && [ ! -L "$path" ] && same "$path" "$K/$name"; }; then rm "$path"; say "removed $name"
      elif there "$path"; then leave "$name (a copy, or not this checkout's)"; fi
    done
  done
  if [ ! -L "$H/kanade" ] && [ ! -L "$H/kanade/managed" ]; then
    rm -f "$H/$MANAGED.last.json" "$H/$MANAGED.was.json" "$H/kanade/managed/themes.json"
    rmdir "$H/kanade/managed" "$H/kanade" 2>/dev/null || :
  fi
  [ ! -d "$H/kanade" ] || say "kept: kanade/ (notes, backups)"
  say "Take the section \"layout:herdr-kanade\" out of $H/keys.json by hand"
}

case ${1:-} in
  "") install ;;
  --uninstall) uninstall ;;
  *) say "usage: ./link.sh [--uninstall]" >&2; exit 2 ;;
esac
[ "$left" = 0 ] || say "$left left alone, see above" >&2
[ "$failed" = 0 ] || exit 1
