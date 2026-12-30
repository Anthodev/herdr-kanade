#!/usr/bin/env python3
"""A real wheel in the bench, through libei: `input scroll` goes by KWin's fake input, which has neither a
notch nor a source, and GPUI drops such an event. Run in the sandbox, after `input move X Y`:

  scripts/bench/do -- python3 scripts/bench/wheel.py NOTCHES [MS]     >0: down. MS between two notches (20)
"""

import ctypes
import os
import select
import sys
import time
from pathlib import Path

import gi

gi.require_version("Gio", "2.0")
# PyGObject makes these two when it runs: no checker can see them.
from gi.repository import Gio, GLib  # noqa: E402  # pyright: ignore[reportAttributeAccessIssue]

if not os.environ.get("KANADE_BENCH_ROOT", "").startswith("/var/tmp/kanade-bench."):  # noqa: S108 (a name compared, no file made)
    sys.exit("wheel: only runs in the bench")

CONNECT, DISCONNECT, SEAT_ADDED = 1, 2, 3
DEVICE_ADDED, DEVICE_RESUMED = 5, 8
CAP_SCROLL = 1 << 4
notches, gap = int(sys.argv[1]), float(sys.argv[2]) / 1000 if len(sys.argv) > 2 else 0.02

ei = ctypes.CDLL("libei.so.1")
for name in ("ei_new_sender", "ei_get_event", "ei_event_get_seat", "ei_event_get_device", "ei_device_ref"):
    getattr(ei, name).restype = ctypes.c_void_p
ei.ei_now.restype = ctypes.c_uint64
P = ctypes.c_void_p


def bus_address():
    """The bench's own bus: KWin was started on it, this process wasn't."""
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            if Path(f"/proc/{pid}/comm").read_text().strip() == "kwin_wayland":
                env = Path(f"/proc/{pid}/environ").read_text().split("\0")
                return next(v.split("=", 1)[1] for v in env if v.startswith("DBUS_SESSION_BUS_ADDRESS="))
        except OSError:
            continue
    sys.exit("wheel: no KWin here")


flags = Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION
bus = Gio.DBusConnection.new_for_address_sync(bus_address(), flags, None, None)
answer, fds = bus.call_with_unix_fd_list_sync(
    "org.kde.KWin", "/org/kde/KWin/EIS/RemoteDesktop", "org.kde.KWin.EIS.RemoteDesktop", "connectToEIS",
    GLib.Variant("(i)", (7,)), None, Gio.DBusCallFlags.NONE, 3000, None, None)
fd = fds.get(answer.unpack()[0])

ctx = P(ei.ei_new_sender(None))
ei.ei_configure_name(ctx, b"kanade-bench")
if ei.ei_setup_backend_fd(ctx, fd):
    sys.exit("wheel: libei refused the connection")
device = None
end = time.time() + 3
while device is None and time.time() < end:
    select.select([ei.ei_get_fd(ctx)], [], [], 0.2)
    ei.ei_dispatch(ctx)
    while event := ei.ei_get_event(ctx):
        kind = ei.ei_event_get_type(P(event))
        if kind == SEAT_ADDED:
            ei.ei_seat_bind_capabilities(P(ei.ei_event_get_seat(P(event))), CAP_SCROLL, 1 << 0, 0)
        elif kind == DEVICE_RESUMED and ei.ei_device_has_capability(P(ei.ei_event_get_device(P(event))), CAP_SCROLL):
            device = P(ei.ei_device_ref(P(ei.ei_event_get_device(P(event)))))
        ei.ei_event_unref(P(event))
if device is None:
    sys.exit("wheel: KWin gave no device that scrolls")
ei.ei_device_start_emulating(device, 1)
for _ in range(abs(notches)):
    ei.ei_device_scroll_discrete(device, 0, 120 if notches > 0 else -120)
    ei.ei_device_frame(device, ctypes.c_uint64(ei.ei_now(ctx)))
    ei.ei_dispatch(ctx)
    time.sleep(gap)
ei.ei_device_stop_emulating(device)
ei.ei_dispatch(ctx)
time.sleep(0.05)
