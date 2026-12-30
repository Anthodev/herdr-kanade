#!/usr/bin/env python3
"""Where each page is, frame by frame, from bursts of the S3 probe with its marker on.

  edge.py [-q] BURST_DIR...

Prints page, left edge in the 320 px column, opacity. Then checks each burst: the page that
arrives never shows at rest before it slid, and never goes back. -q: only the verdicts.
"""

import glob
import os
import sys
from itertools import pairwise

import numpy as np
from PIL import Image

PAGES = ["files", "notes", "sessions"]
CHROME = np.array([0x11, 0x11, 0x1B])


def look(path):
    """(page, left, right, opacity) of the marker in the column's last rows, or None."""
    im = np.asarray(Image.open(path).convert("RGB")).astype(float)
    h, w = im.shape[:2]
    share = (im[h - 2, w - 320 :] - CHROME) / (255 - CHROME)
    page = int(share.max(axis=0).argmax())
    on = np.where(share[:, page] > 0.015)[0]
    if not len(on):
        return None
    return PAGES[page], int(on[0]), int(on[-1]), float(share[:, page].max())


def judge(folder, quiet):
    before = look(folder + "/before.png")
    first = before[0] if before else "?"
    if not quiet:
        print(folder, "before:", before)
    seen = []
    for f in sorted(glob.glob(folder + "/[0-9]*.png")):
        name, at = os.path.basename(f)[:-4], look(f)
        seen.append((name, at))
        if not quiet:
            where = f"{at[0]:<8} {at[1]:>3}..{at[2]:<3} opacity {at[3]:.2f}" if at else "(empty column)"
            print(f"  {name}  {where}")
    new = [(name, at) for name, at in seen if at and at[0] != first]
    gap = [max(at[1], 319 - at[2]) for _, at in new]  # distance to rest, from either side
    wrong = []
    if not new:
        wrong.append("the other page never came")
    if any(b > a + 1 for a, b in pairwise(gap)):
        wrong.append(f"went back: {gap}")
    if new and new[0][1][3] > 0.5 and gap[0] < 20:
        wrong.append(f"first seen almost at rest ({gap[0]} px, {new[0][0]})")
    if gap and gap[-1]:
        wrong.append(f"ends {gap[-1]} px away")
    empty = sum(at is None for _, at in seen)
    steps = len({g for g in gap if g})
    print(
        f"{'BAD ' if wrong else 'ok  '}{folder}: {first} -> {new[0][1][0] if new else '?'}, "
        f"starts {gap[0] if gap else '?'} px away, {steps} places on the way, "
        f"{empty} empty frame(s) {'; '.join(wrong)}"
    )
    return not wrong


if __name__ == "__main__":
    args = sys.argv[1:]
    quiet = args[:1] == ["-q"]
    verdicts = [judge(d, quiet) for d in args[quiet:]]
    sys.exit(not all(verdicts))
