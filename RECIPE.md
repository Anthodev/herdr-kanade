# Kanade

Kanade is a minimalist layout for Herdr App. Shells and coding agents share a vertical tab list on the left. The terminal stays in the center while you review changes on the right.

Use this recipe to test Kanade in an isolated Herdr home. For your own setup, follow [Install](README.md#install).

## What you see

Look for subtle changes in background color instead of borders. Unfold an agent tree and watch the details slide into place. When a sub-agent needs input, its tab should show it even with the tree folded.

| Area | Starting point | Try it |
| --- | --- | --- |
| Left | 272 px for spaces, tabs and sub-agents; quotas and machine readings at the foot | Hide one quota window, then fold the column to the icon rail. Check that alerts stay visible. |
| Middle | The current tab, with a header on every pane and 8 px gaps | Split a terminal. Open a header menu to see the folder and repository. |
| Right | 320 px for Files and Sessions, with an icon strip at the top | Shift-click Sessions to show it below Files. Switch from Space to Repository or All, then back. |
| Floating | Go to, layout settings, menus, a quick shell per tab, a file preview window and agent conversations | Find a past session in Go to. Hide the quick shell while a command runs, then reopen it. |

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
- **Two pages.** Show Files above Sessions, drag the divider and reset the split from the menu. Move a page between halves. Switching pages or spaces keeps what is shown. A short window hides the lower half until there is room again.
- **Looking at and editing a file.** In Files, Space on a file quick-looks it in the floating preview (`kanade-preview`, an overlay window); a file result in Go to previews the same way. Edit opens the integrated editor (`kanade-editor`) as a tab (`tab.new`); both take `{ file, folder, on, line? }`, honour the line, and keep the quiet header — file name, muted path beside it — in both themes and densities. The external open (the person's editor, else the file's application) is still there beside them.
- **HTML in the browser.** For `.html` and `.htm` files, click the globe in Quick look or the editor, or choose **Open in Browser** from the Files or editor menu (Shift+F10). In Quick look, Tab to the globe and press Enter. The preview stays open. The browser shows the saved file. Save and refresh to see your edits. Kanade serves the page and supported web assets from the repository, or the file’s folder outside a repository. The page explicitly opened may be under a hidden directory (for example `.reports/latest/page.html`) and is served; every other route still refuses hidden components anywhere in its path, so assets sitting under that hidden folder return 404 and the page renders without them, while non-hidden assets elsewhere in the project still load. A dotfile page itself is refused, links are never followed (a symlinked page or asset is 404), and files of 8 MiB or more and sensitive filenames are skipped. It serves JSON only under `assets/` at the root. It needs `python3` locally and, for remote files, on the other machine too. The temporary server listens on `127.0.0.1` and stops after 15 minutes of inactivity. Only open pages you trust: their scripts run in your browser. Keep the preview URL private. In a fixture, check the hidden-folder page loads, its hidden neighbours and a symlinked replacement do not, and the same holds through the fake remote reader.
- **Repository scope.** Compare Files with the pane menu in a plain folder, Git, colocated jj and jj without a visible `.git`. Repeat with a Git worktree inside a jj workspace. The deepest repository wins; jj wins ties. Background reads must not create operations. Opening Files or the menu may snapshot jj.
- **Recovery.** In disposable data, discard a change and undo it. Repeat after editing the path again: keep the new edit and report the backup. A destructive action without Undo needs confirmation.
- **Agents.** A terminal and a process report for the same task should produce one entry. Use fixtures for Claude Code, OMP and Pi. Without Kanade's optional Pi context extension, internal Pi tasks and workflows are absent; with it, they come from `~/.cache/herdr-kanade/context/pi/<terminal>.json`. A row is named by the task's explicit label, or by its role when there is no label — never by the prompt. A task reporting `needs_attention` (as nested `activity.state`, as `activityState`, or on a workflow step consolidated with its runner) reads **blocked**, including in the tab, space, pane-head and Go to aggregates; `error` reads blocked too. Nest the fixtures several levels deep, then end an intermediate while its descendant still runs: the descendant stays under the nearest live ancestor, the ancestor keeps its working/blocked state and duration, idle counts exclude panes with such a descendant, and the last-hour strip still credits the ancestor — without the ended intermediate reappearing as active. Out-of-order and duplicated snapshots, unknown states and cycles in a fixture must neither duplicate rows nor lose the live ones. Stopping is present only where the extension reports that exact task as stoppable through the opt-in Tintinweb mailbox (top-level, background, local; see [Sessions and sub-agents](README.md#sessions-and-sub-agents)); every other task, process-found ones included, is read-only, and no fixture may be ended by PID signal or typed input. A settled answer, a refusal and no answer must read differently. A missing or ambiguous transcript must not open another task's conversation: a file two rows could claim opens for neither, and a PID-backed transcript is read only while its child lives and its start still matches.
- **Sessions scope.** In the Sessions panel, switch the selector through Space, Repository and All. Space never widens beyond the space's folders; Repository starts there, then adds each folder's Git root as answers land (a folder with no repository stays itself, a failed lookup stays un-widened); All lists every readable session on that machine. Switch A → B → A while a lookup is outstanding: a late answer widens only its own space, the unfolded session and its preview survive by path, and commas in folder names change nothing. With no repository and with no active space, Space and Repository say so honestly and All still reads locally. Open Go to afterwards: its session scope has not followed the selector. (Fixtures only; the lookups that snapshot jj are the ones Files already warns about.)
- **Quota windows.** With a fake provider publishing several windows, hide one window from its unfolded foot row and from Layout settings → Spaces → Quotas: the other windows and the provider stay, figured without it, and collection continues in `kanade.quota`. Hide the last shown window and the row goes — unless the provider is failing, whose reason remains with no hidden figures in it. Hide the provider instead: its window rows read **With provider** and do nothing until it returns, keeping their own choices. Re-show each in settings; let a new window appear and confirm it shows by itself; take a provider offline and back and confirm hidden choices were remembered.
- **Notifications.** A sub-agent that finishes with an error is told, even while its parent Pi is between sub-agents; an ordinary intermediate finish is still held back while a sub-agent works or wants input, and a need for input is always told. Let a toast's tab, pane or agent end before pressing it: the press does nothing, and a quick-terminal peek for a finished terminal is not offered.
- **Pi extension.** Run `node --test tests/pi-context.test.mjs` with simulated Pi events. Check the [manual setup](README.md#optional-pi-extension) against a temporary directory with a dummy source file. An existing destination must be left alone. Do not install an extension or use a personal Pi session for tests. Simulate a child Pi with no session file: the extension publishes a `proc-<pid>.json` whose file is the text-only `.jsonl` sidecar (no tool payloads, thinking or model settings), and a real session file replaces and removes it; simulate the file appearing after the first message, and the child ending, before trusting the path. Likewise simulate Tintinweb reporting a task before its session file exists, then arriving through `subagents:rpc:list`.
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
