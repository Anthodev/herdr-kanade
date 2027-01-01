# Kanade

A native Herdr App layout with one active tab between two columns. Use this recipe to understand the pieces, reproduce the setup in an isolated Herdr home and check that they still work together. For a personal installation, follow [Install](README.md#install) instead.

## What you see

| Area | Starting point | Try it |
| --- | --- | --- |
| Left | 272 px for spaces, tabs and sub-agents; quotas and machine readings at the foot | Fold to the icon rail. The most urgent state stays visible. |
| Middle | The current tab, with a header on every pane and 8 px gaps | Split a terminal. Open a header menu to see the folder and repository. |
| Right | 320 px for Files and Sessions, with an icon strip at the top | Shift-click another icon to show it below. Drag the divider and reset the split from the menu. |
| Floating | Go to, layout settings, menus, a quick shell per tab, a file preview window and agent conversations | Open Go to, select a setting and return to the shell. Quick-look a file from Files, then edit it in a tab of its own. |

At 2,000 px wide the columns start at 304 and 368 px. Try both Mocha and Dark, then compact rows. Changing a font must not require changing Herdr's own font settings.

## How the pieces fit

All 17 mod folders travel together. Herdr loads the mods directly. The layout assigns their places; the mods do not dock themselves.

| Mods (prefix `kanade-`) | Responsibility |
| --- | --- |
| `core` | Installs embedded themes, composes the layout, finds external mods and routes commands to visible views. |
| `side`, `pane`, `toast` | Show the same work in the space tree, pane headers, terminal menu and notifications. |
| `subagent`, `quick` | Find tasks without terminals, show conversations and manage floating terminals. |
| `quota`, `machine` | Supply the left column with local provider limits and measurements from the active space's machine, respectively. |
| `strip`, `files`, `sessions` | Select and split pages, browse the working tree and reopen conversations. |
| `go`, `settings` | Search across the layout and edit its choices. |
| `preview`, `editor` | Look at a file in a floating window and edit text in a tab of its own, both from Files and from a file result in Go to. Opening a file externally stays available. |
| `update` | Check for releases, show conflicts and coordinate installation, recovery and Undo. |

### First load

1. Install real copies of `mods/kanade-*`, then `layouts/herdr-kanade.json`. No other layout or agent extension is needed. The layout initially names Herdr's built-in `graphite` theme so it can load before Kanade's themes exist.
2. Select `herdr-kanade`. The zero-height blocks in the middle keep services available even when both columns are closed. Core copies the embedded theme files and applies the chosen fonts, theme and enabled mods.
3. Change a choice in **Layout settings**. Native options go in `settings.json` under `layouts.herdr-kanade`. Other choices use shared keys such as `kanade.mods`, `kanade.fonts` and `kanade.right`. Core keeps the last layouts and theme contents in `kanade/managed/` to distinguish its own writes from hand edits.
4. Switch away and back. The layout should remember the choice. A hand-edited layout stays untouched until you request repair. Work on the canonical layout, not a renamed clone.

With `./link.sh`, the mods and themes instead point into the checkout. The installed layout must still be a regular file. Preserve unrelated layouts, key sections and data, including kumi's. Never mix a linked updater with copied mods. `./link.sh` does not install the optional Pi extension either; link `integrations/kanade-context.js` by hand if you want it (see [Optional Pi extension](README.md#optional-pi-extension)).

### Interactions to preserve

- **Stable rows.** Hover over a tab while another agent finishes. Its state can change; a different row must not move under the pointer. Test a slow click with Motion off.
- **Two pages.** Show Files above Sessions and move a page between halves. Switching pages or spaces keeps what is shown. A short window hides the lower half until there is room again.
- **Looking at and editing a file.** In Files, Space on a file quick-looks it in the floating preview (`kanade-preview`, an overlay window); a file result in Go to previews the same way. Edit opens the integrated editor (`kanade-editor`) as a tab (`tab.new`); both take `{ file, folder, on, line? }`, honour the line, and keep the quiet header — file name, muted path beside it — in both themes and densities. The external open (the person's editor, else the file's application) is still there beside them.
- **HTML in the browser.** For `.html` and `.htm` files, click the globe in Quick look or the editor, or choose **Open in Browser** from the Files or editor menu (Shift+F10). In Quick look, Tab to the globe and press Enter. The preview stays open. The browser shows the saved file. Save and refresh to see your edits. Kanade serves the page and supported web assets from the repository, or the file’s folder outside a repository. The server skips hidden files, links, files of 8 MiB or more and sensitive filenames. It serves JSON only under `assets/` at the root. It needs `python3` locally and, for remote files, on the other machine too. The temporary server listens on `127.0.0.1` and stops after 15 minutes of inactivity. Only open pages you trust: their scripts run in your browser. Keep the preview URL private.
- **Repository scope.** Compare Files with the pane menu in a plain folder, Git, colocated jj and jj without a visible `.git`. Repeat with a Git worktree inside a jj workspace. The deepest repository wins; jj wins ties. Background reads must not create operations. Opening Files or the menu may snapshot jj.
- **Recovery.** In disposable data, discard a change and undo it. Repeat after editing the path again: keep the new edit and report the backup. A destructive action without Undo needs confirmation.
- **Agents.** A terminal and a process report for the same task should produce one entry. Use fixtures for Claude Code, OMP and Pi. Without Kanade's optional Pi context extension, internal Pi tasks and workflows are absent; with it, they come from `~/.cache/herdr-kanade/context/pi/<terminal>.json`. A row is named by the task's explicit label, or by its role when there is no label — never by the prompt. Stopping an internal Pi task is present only where the extension reports that task as stoppable; a task it does not report that way is read-only. A missing or ambiguous transcript must not open another task's conversation.
- **Pi extension.** Run `node --test tests/pi-context.test.mjs` with simulated Pi events. Check the [manual setup](README.md#optional-pi-extension) against a temporary directory with a dummy source file. An existing destination must be left alone. Do not install an extension or use a personal Pi session for tests.
- **External mods.** Enable a trusted fixture, show it below, then remove it. A missing mod should not leave a blank lower half. Disabled mods retain their choices and data.

## Check the layout in isolation

For source checkouts only. Use a fresh, uniquely named bench, synthetic accounts and fake agents. The bench needs Linux, bubblewrap, a virtual Wayland session and the tools listed in `scripts/bench/README.md`. It must not reach the user's home, display, sockets, credentials or network. Never point `link.sh` at a personal installation for a test.

From the repository root, when a bench run is authorized:

```sh
export KANADE_BENCH=recipe-$$
scripts/bench/up --size 1440x900
scripts/bench/seed
scripts/bench/install mods/kanade-*/ layouts/herdr-kanade.json keys.json --show herdr-kanade
for mod in mods/kanade-*; do
  scripts/bench/do check "${mod##*/}" || break
done
scripts/bench/do status
grep -a ERROR "/var/tmp/kanade-bench.$KANADE_BENCH/app.log"
```

Stop on a failed step. Require a successful check for every mod, `errors: []` in status and no matching log lines (`grep` exits 1 for no matches). Exercise the interactions above with `scripts/bench/input` and inspect captures from `scripts/bench/shot`. Repeat at 1100×700 in a fresh bench. Run type checks while the populated bench is available. **Always run `scripts/bench/down` with the same exported name**, including after a failure.

## Check packaging and updates

Use a separate temporary home and a **loopback-only** release fixture, never a public release or a user's checkout. The updater accepts a test source in Herdr's `KANADE_UPDATE_SOURCE` environment variable of the form `http://127.0.0.1:<port>`. See `tests/update-flow.test.mjs` and `tests/update-apply.test.mjs` for fixtures and interruption points.

- **Copy:** verify that the packaged `kanade-update/install/` holds `VERSION`, `keys.json` and `manifest.txt`. Compare the installed mods after update and again after Undo. A bad archive, a failed mod check or an unresolved conflict must leave the installation intact.
- **Checkout:** only clean tracked files and a detached Git HEAD at the installed tag qualify for automatic movement. A branch, edited tracked files or a jj workspace should produce instructions instead. Confirm the checkout stays put.
- **Interruption:** test a partial swap and a complete swap awaiting acknowledgement. If Herdr falls back to its own layout, follow [After an interruption](README.md#after-an-interruption). Keep the journal until the old or new version loads as a whole.
- **Coexistence:** switch to kumi and back if a test copy is available. Compare the other layout, the user's shortcut file and notes byte for byte before and after the update. Uninstall only Kanade. Its notes and backups should remain. Removing Kanade's Pi extension link must not touch kumi's Pi extension or either Pi cache.

Report which scenarios ran and which used fixtures. A clean Node run does not establish that a real provider, remote machine, Pi extension or public release works.
