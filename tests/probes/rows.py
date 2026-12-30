#!/usr/bin/env python3
"""S1: top, height and opacity of the watched row (magenta) and of the one under it (cyan),
frame by frame, from bursts of the rows probe with its marker on.   rows.py BURST_DIR..."""

import glob
import os
import sys

import numpy as np
from PIL import Image

CHROME = np.array([0x11, 0x11, 0x1B])


def band(col, channel, other):
    """Rows of the picture where the mark is seen: (top, height, opacity). `other` tells the marks apart."""
    share = (col[:, channel] - CHROME[channel]) / (255 - CHROME[channel])
    share = np.where(col[:, other] <= CHROME[other] + 1, share, 0)
    on = np.where(share > 0.02)[0]
    return (int(on[0]), int(on[-1] - on[0] + 1), round(float(share.max()), 2)) if len(on) else None


for folder in sys.argv[1:]:
    print(folder)
    last = None
    for f in [folder + "/before.png", *sorted(glob.glob(folder + "/[0-9]*.png"))]:
        col = np.asarray(Image.open(f).convert("RGB")).astype(float)[:, 270]
        at = (band(col, 0, 1), band(col, 1, 0))
        if at != last:
            print(f"  {os.path.basename(f)[:-4]:<12} new {at[0]!s:<18} next {at[1]}")
        last = at
