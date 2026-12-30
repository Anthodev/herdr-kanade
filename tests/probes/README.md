# Probes

Small mods that answer the questions of `tasks/plan.md` §10 in the [bench](../../scripts/bench/README.md).
They aren't shipped.

```sh
scripts/bench/up && scripts/bench/seed
scripts/bench/install tests/probes/themes/*.json tests/probes/mods/* tests/probes/layouts/probe.json --show probe
```

| Probe | Where | Try |
|---|---|---|
| S1, S2, S5 | `probe-rows` | `do probe-rows.add`, `.del`, `.turn`, `.n-80`; `rows.py` reads a burst (`.mark` first); `cost.sh 80 4` measures |
| S3 | `probe-right` | `do probe-right.mode-slide` (`cut`, `exit`, `soft`, `axis`, `near`), then `.notes`; `edge.py` reads a burst (`.marker` first); `sheet.sh` draws a contact sheet |
| S4, S6 | `probe-header` (`float.js`) | the “⋯” of a pane, a right click on a row, the `gaps` option |
| S7, S8 | `probe-float` | `do probe-rows.window-0`, then `probe-float.rows-12` |
