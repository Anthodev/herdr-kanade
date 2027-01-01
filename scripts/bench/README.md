# Bench

A real Herdr in a virtual screen, cut off from yours: a bubblewrap sandbox with its own
processes, `/run`, `/tmp`, home and no network. Your home is an empty folder in there.
`up` checks this first and refuses to start otherwise.

```sh
scripts/bench/up --size 1440x900         # or 1100x700, 2480x1292
scripts/bench/seed                       # 3 spaces, 2 fake agents, 1 helper
scripts/bench/seed agent review blocked  # working | blocked | idle | child | exit
scripts/bench/install --show herdr-kanade # real copies of themes/, mods/, layouts/, then shows one
scripts/bench/install mods/kanade-side   # one mod again: Herdr reloads it
scripts/bench/do status                  # also: ls, commands, check MOD, hc ls, layout.select --stack ...
scripts/bench/do -- env                  # any program, in the bench's environment
scripts/bench/shot out.png               # fails if the picture isn't the size asked for
scripts/bench/shot --burst 30 dir -- MOD.COMMAND   # about 80 frames a second, dated from the command
scripts/bench/input click 90 60 wait 300 key escape text abc drag 10 10 90 90 400
scripts/bench/do -- python3 $PWD/scripts/bench/wheel.py 5   # a real wheel, 5 notches down, under the last `input move`
scripts/bench/down                       # no process, no folder left (--keep, then up --again)
```

- `KANADE_BENCH=name` before each command runs a second bench beside the first.
- Everything is in `/var/tmp/kanade-bench.<name>`: `app.log` (a mod's `console.log`),
  `bench.jsonl` (`script_ms`, `materialize_ms`, `frame_ms` each second), `opened` (what
  `xdg-open` was asked), `agents/`.
- Positions are pixels of the window. The keyboard is a US one, and `text` types plain
  letters, digits and simple punctuation.
- `input shift-click X Y` holds Shift during the click.
- `input middle X Y` sends a real middle-button click (`BTN_MIDDLE`), for the close-on-middle-click path.
- `input scroll` reaches nothing in Herdr: GPUI drops KWin's fake wheel. Use `wheel.py`.
- herdr-core works out `PATH` again for each terminal and puts `$R/bin` last: a fake `pi` or `claude` there loses to
  the real program of the same name (`/usr/bin/pi` is a calculator). Put it first in the bench's own shell:
  `echo 'PATH=$KANADE_BENCH_ROOT/bin:$PATH' >>/var/tmp/kanade-bench.<name>/home/.bashrc`.
- A picture is the last frame Herdr drew, not one the screen showed.
- `app.restart` ends the session: use `down --keep`, then `up --again`.
- Needs `bwrap`, `nsenter`, `kwin_wayland`, `dbus-run-session`, `magick`, `jq`, `cc`,
  `wayland-scanner` and the Wayland client headers. `fake-input.xml` is KDE's (LGPL-2.1-or-later).
