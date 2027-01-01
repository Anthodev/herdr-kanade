# mods/

One folder, one lot, one writer. Each `main.js` opens with the contract of its mod: read it first, it says more than this table.
Every block of the final layout is already in place: no lot has to touch `layouts/` or `kanade-core`.

| Mod | Lot | Its files, besides `main.js` | Where it shows | Commands | Keys it writes |
|---|---|---|---|---|---|
| `kanade-core` | 2 | `base`, `compose`, `install`, `found`, `follow`, `themes/`, `fonts/`, `icons/` (`lucide/`, `logos/`) | `core`, 0 px | `fold` `right` `reset-split` `hide-names` `go` `settings` `settings-<section>` `undo` `repair` | `kanade.found` `.side` `.stateHistory` `.settings.section` `.core.*` |
| `kanade-side` | 3 | `column`, `top`, `model`, `tree`, `rows`, `menus`, `agents`; `foot` and `machine-card` are lot 9's | `side-top` {top}, `side-body` {body} | `focus` | `kanade.spaceIcons` |
| `kanade-pane` | 4 | `menu`, `facts`, `links`, `equalize`, `corner`, `context`, `context-io`, `locate`, `agent-*` | head of each pane {head}; `terminal_menu` | | |
| `kanade-strip` | 5 | `strip`, `menus`, `halves`, `welcome` | `right-head` {head}, `low-head` {low}, `right-foot` {foot} | `focus` `undo` | `kanade.right` `.slide` `.mods` `.undo` |
| `kanade-files` | 6 | `where`, `folder`, `git`, `disk`, `diff`, `parse`, `rows`, `pace`, `paths`, `discard`, `actions`, `code` | `files` {page} | `focus` `undo` | `kanade.news.files` `.undo` `.files.undo` |
| `kanade-notes` | 7 | `notes-page`, `long`, `calendar`, `bell`, `share`, `disk`, `store`, `items`, `due`, `remind`, `markdown`; `tests/notes-*` | none in the active layout; a tab of its own {tab} | `new` `open` `undo` `focus` (the visible tab) | `.undo` |
| `kanade-sessions` | 8 | `actions`; `sessions` of `lib/` | `sessions` {page} | `focus` | `kanade.news.sessions` `kanade.sessions.show` `kanade.sessions.scope` |
| `kanade-quota` | 9 | `collect`, `providers`, `report`, `helpers/`; `kanade-side/{foot,measures}` | `quota`, 0 px | `refresh` | `kanade.quota` |
| `kanade-machine` | 9 | `collect`, `parse`, `sh`, `shown`; `kanade-side/{foot,machine-card,measures}` | `machine`, 0 px | | `kanade.machine` |
| `kanade-quick` | 10 | `controller`, `head` | `quick`, 0 px; the head of its window | `toggle` `peek:<address>` | `kanade.quick` |
| `kanade-go` | 11 | `match`, `sources`, `commands`, `files`, `words`, `ops`, `results`, `past` | overlay, sized by its `mod.json` | | `kanade.go.*` |
| `kanade-preview` | — | its own files beside `main.js` (see its header) | floating window: overlay, `kind: "window"`, key `kanade-preview`, frame `none` | | |
| `kanade-editor` | — | its own files beside `main.js` (see its header) | a tab of its own (`tab.new`, `mod: "kanade-editor"`) | | |
| `kanade-settings` | 12 | `window`, `choices`, `column`, `sections`, `mods-section`, `font-section`, `update-section` | overlay, sized by its `mod.json` | `undo` | `kanade.theme` `.fonts` `.mods` `.right` `.updates` `.settings.last` `.undo` |
| `kanade-toast` | 13 | `words` | `toast` of the layout | | |
| `kanade-update` | 14 | `details`, `update/`; `.github/`, `scripts/{sync-install,release*}` | `update`, 0 px | `check` `apply` `undo` `notes` `replace-edits` `ask-agent` | `kanade.update` |
| `kanade-subagent` | 16 | `find`, `sh`, `pi`, `files`, `procs`, `merge`, `talk`, `window`, `words` | `subagent`, 0 px; `openKid()`'s window | | `kanade.kids` `.kids.ask` |

{…} is `props().part`. The shared formats are in `lib/README.md`; those `kanade-core` reads are at the top of its `main.js`.

## Stop, transcripts, scope and hidden quota windows

- **Stop is not Kill.** No mod signals a PID or types into a terminal to end a sub-agent; the old process `STOP` shell is gone and must not come back through a lot. The one stop path is the `@tintinweb/pi-subagents` mailbox of `integrations/kanade-context.js` (only under `KANADE_PI_STOP=1`, for a top-level background task at depth one), rechecked at every gate: `readKids` keeps `stop` only for a local root with a valid channel and start (`lib/kids.js`, copied), `stopKid` stamps that launch, `answer()` of `kanade-subagent` refuses a remote root or anything without a channel, `stopInPi` re-reads the publisher file and waits for a `settled` / `rejected` / unknown answer, and the extension re-verifies the same launch through `subagents:rpc:list` before it emits `rpc:stop`. Process-found tasks and `nicobailon/pi-subagents` tasks stay read-only.
- **Transcripts are offered only when unambiguous.** A file or output claimed by two independent rows is cleared for both (and loses its stop slot), never guessed to the nearer one; a PID-backed dump (`proc-<pid>.jsonl`, `privateDump`) is read only while its kid is live and its process birth still matches, so a reused PID cannot inherit it. Paths are validated as POSIX, Windows drive or UNC (`pathOf` in `kanade-subagent/words.js` and the extension). A child Pi without a session file gets that text-only sidecar from the extension — last 500 user/assistant messages, no tool payloads or thinking — replaced by its real file when one appears; without the extension there is usually no conversation. For Tintinweb, a missing `sessionFile` is reconciled by asking `subagents:rpc:list` again and refreshing the row when it arrives.
- **The Sessions scope is the panel's own.** `kanade.sessions.scope` (`space` by default, then `repository`, `all`) is written by `kanade-sessions` alone and shared with its tab; Go to never reads it and keeps its space folders. Repository tops are asked once per machine-and-folder, kept apart from what is in flight, and an answer landing after the space moved only rescopes what is current — it cannot widen another space. Unfolded sessions and extracts survive a rescoping by path.
- **Hidden quota windows are display state.** `lib/quota-hidden.js` (`kanade.side.hiddenQuotaWindows`, beside `.hiddenQuotas`) is written through its helpers by `kanade-settings` (provider, then its windows; under a hidden provider a window row is inert) and by the side foot's Hide window. Collection and `kanade.quota` still publish every window; the foot figures its row from the shown ones, and a failure reason still stands when they are all hidden.
- **Attention and finished intermediates.** `error` and `needs_attention` are `blocked` everywhere (`agentStatus` of `lib/kin.js`), including a workflow step consolidated with its runner and a Pi child reported through `activity.state`/`activityState`; `kinOf` routes tabs, pane heads, Go to, history and the side tree through finished terminals and omitted Pi links to the nearest live ancestor, so their descendants keep counting without the intermediate showing as active. The core records that same snapshot when it paints, not on a later timer.

## Looking at and editing a file

`kanade-preview` and `kanade-editor` are Kanade's own viewers. Neither docks in the layout: the preview is opened with `openOverlay` (`kind: "window"`, `key: "kanade-preview"`, `frame: "none"`), the editor with `tab.new` (`mod: "kanade-editor"`), both through `lookFile(props)` and `editFile(props)` of `lib/inspect.js`. The props are one object: `{ file, folder, on, line? }` — `file` absolute, `folder` the root it was found under, `on` the machine it lives on or `null`, `line` the line to go to or `null`.

Files and Go to are the doors: Space in Files quick-looks the selected file, and a file result in Go to previews the same way; Edit opens the integrated editor. Opening a file externally — the person's editor (`lib/open.js`), else its application — stays available beside both. Neither mod is a page of the right column.

## What the lots to come must write

- **Lot 10**, `kanade.quick = { v: 1, shells: [{ tab, terminal, shown }] }`: the shell kept for each tab, by its address in `terminals()`, and whether its
  window is open. `kanade-side` shows a row for it, and runs `kanade-quick.toggle` once the tab is shown. Sub-agents open with `openHelper()` of `lib/kids.js`.
- **Lot 12**, `kanade.updates = { v: 1, mode }`, `mode`: `"notify"`, `"auto"` or `"off"`. To show the updates, `shared("kanade.update").text`, as it is; what can be
  done, `actionsOf()` at the end of `lib/update-state.js`, or `run("kanade-update.check")`, `.apply`, `.undo`, `.notes`. The menu of the left column reads
  `{ state, latest }` of it. All the fields are at the top of that file.
- **Lot 9**, the foot: `footRows(view)` in `kanade-side/foot.js` gives rows of `lib/list.js`; `view` has `floats`, `nav`, `open`. In a rail only those of the
  first level are drawn, with their `title` (else name and detail) as a tooltip, and a press unfolds the column: put there what matters, `lv` 1 for the rest.

## Who applies what

- **Say what you want, don't do it.** Write `kanade.right`, `kanade.mods`, `kanade.fonts`, `kanade.theme` through `lib/`; `kanade-core` brings the
  layout to it. No other mod runs `layout.*` or `app.theme`, or writes in `layouts/` or `themes/`; the shares of the halves too: `kanade-core.reset-split`.
  Only the strip plays a change of page (`layout.select`).
- **Go to, settings, folding:** `run("kanade-core.go")`, `run("kanade-core.settings-right")`, `run("kanade-core.fold")`. A command only reaches a copy
  on screen, and `kanade-core` always is: a shortcut goes to it, or to a mod with a 0 px block.
- **Undo:** do the thing, then `offerUndo("kanade-files", "File deleted")` of `lib/undo.js`. Your command `undo` is called back, and the notification goes.
  With a third argument, `"files"`, your page is shown first: only a copy on screen hears it.
- **A page changes half without starting again**, and keeps its scroll and what is being written: nothing to do for it.
- **A mod that is off** leaves the layout and stops. Its data stay. It must cope with having missed what happened.

## Rules for every lot

- From `render()`, act by `cx.timer.after(0, cx => …)`, never `cx.spawn`: what it starts still runs inside the drawing, where `cx.notify()` is
  refused. `status` doesn't show it: `grep -a ERROR /var/tmp/kanade-bench.$KANADE_BENCH/app.log` does.
- Never edit a copy of `lib/` (its first line says so), nor `lib/` itself: ask its writer.
- After an import: `node scripts/sync-lib.mjs --mod kanade-x`.
- Never the word of another layout in the code; code taken from elsewhere brings its licence in `licenses/`, and `cloned_from` in `mod.json`.
- A bench of your own, by the number of your lot, and `down` at the end:

```sh
export KANADE_BENCH=lot6
scripts/bench/up && scripts/bench/seed
scripts/bench/install layouts/herdr-kanade.json mods/kanade-*/ --show herdr-kanade   # themes come by themselves
scripts/bench/install mods/kanade-files                                             # yours again: Herdr reloads it
scripts/bench/do check kanade-files; scripts/bench/do status                         # "errors": []
node --test tests/*.test.mjs                                                         # with the types, while the bench runs
node scripts/sync-lib.mjs --check
scripts/bench/down
```
