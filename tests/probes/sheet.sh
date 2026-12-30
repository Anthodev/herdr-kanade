#!/usr/bin/env bash
# A contact sheet of the S3 probe: one line per way to change pages, one column per moment.
#   sheet.sh OUT.png LABEL=BURST_DIR...
set -euo pipefail
out=$1; shift
times=(0 30 60 90 120 150 180 210 240 280 330)
font=$(fc-match -f '%{file}' sans)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
rows=()
for pair in "$@"; do
  label=${pair%%=*} dir=${pair#*=} cells=()
  for t in "${times[@]}"; do
    # The frame whose capture was the closest to that moment.
    best="" gap=9999
    for f in "$dir"/[0-9]*.png; do
      n=$(basename "$f" ms.png); a=$((10#${n%-*})) b=$((10#${n#*-})); d=$(((a + b) / 2 - t)); d=${d#-}
      if ((d < gap)); then gap=$d best=$f; fi
    done
    cell=$tmp/$label-$t.png
    magick "$best" -gravity NorthEast -crop 320x450+0+0 +repage -resize 50% -bordercolor '#45475a' -border 1 "$cell"
    cells+=("$cell")
  done
  magick "${cells[@]}" -background '#000' -splice 6x0 +append "$tmp/line.png"
  magick "$tmp/line.png" -background '#000' -gravity NorthWest -splice 0x24 -fill '#cdd6f4' -font "$font" -pointsize 14 \
    -annotate +8+4 "$label" "$tmp/row-$label.png"
  rows+=("$tmp/row-$label.png")
done
magick "${rows[@]}" -append "$tmp/all.png"
magick "$tmp/all.png" -background '#000' -gravity NorthWest -splice 0x24 "$tmp/head.png"
i=0; draw=(); for t in "${times[@]}"; do draw+=(-annotate "+$((10 + i * 168))+4" "$t ms"); i=$((i + 1)); done
magick "$tmp/head.png" -fill '#89b4fa' -font "$font" -pointsize 14 -gravity NorthWest "${draw[@]}" "$out"
echo "$out $(magick identify -format '%wx%h' "$out")"
