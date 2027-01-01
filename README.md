<h1 align="center">Kanade</h1>
<p align="center"><b>A native Herdr App layout for shells and coding agents.</b><br>
Follow work on the left, type in the middle and review changes on the right.</p>
<p align="center">
  <a href="#install">Install</a> · <a href="#controls">Controls</a> ·
  <a href="#configuration">Configuration</a> · <a href="#updates">Updates</a> ·
  <a href="#privacy">Privacy</a> · <a href="#development">Development</a>
</p>
<p align="center">
  <a href="VERSION"><img alt="Version 0.3.0" src="https://img.shields.io/badge/version-0.3.0-555"></a>
  <a href="https://herdr.dev/"><img alt="Herdr App 0.1.21" src="https://img.shields.io/badge/Herdr%20App-0.1.21-555"></a>
  <a href="https://github.com/Anthodev/herdr-kanade/actions/workflows/ci.yml"><img alt="CI on develop" src="https://github.com/Anthodev/herdr-kanade/actions/workflows/ci.yml/badge.svg?branch=develop"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-555"></a>
</p>

> [!IMPORTANT]
> Install from a trusted source tree or a release archive.
> **Quotas are on by default.** Opening the layout can contact providers and check GitHub for updates.
> Read [Privacy](#privacy) before first use, especially if you have an OpenCode Go key.

## About

Kanade keeps the terminal in view while you check a diff or return to an agent that needs input. It works in a plain folder, a Git worktree or a Jujutsu workspace.

![Kanade in Mocha with spaces and agents on the left, a trail profile and tests in stacked terminals, and Git changes in the file tree on the right](preview.png)

Full-size screenshots: [Mocha · Split terminals](https://github.com/Anthodev/herdr-kanade/blob/develop/docs/images/kanade-mocha.png) · [Dark · Go to search](https://github.com/Anthodev/herdr-kanade/blob/develop/docs/images/kanade-dark.png)

**Find the work that needs you without leaving the current tab to check each agent.**

- **Follow a task** — folded rows still show activity. Open a child terminal or read a sub-agent's conversation when available.
- **Review a change** — expand a diff, quick-look a file in a floating preview, edit it in its own tab, open it in `$EDITOR` or mention its path in an agent's input.
- **Keep a checklist** — add steps and reminders to a space or choose **Everywhere**.
- **Go to** — search spaces, tabs, agents, commands, settings, files, words in files and past sessions from one field.
- **Quick terminal** — each tab keeps its own floating shell. Hiding it leaves the command running; closing the tab ends the shell.

## Install

Start Herdr App once to create its configuration folder. These instructions target **Linux and Herdr App 0.1.21**. Run the shell examples from the root of a complete Kanade tree, with Herdr closed after saving your work. The default destination is `~/.config/herdr-app`; set `HERDR_APP_HOME` if yours differs.

Choose **one** method. Back up existing files first. If you already have Kanade, see [Updates](#updates) instead of copying over it. Neither method needs a JavaScript build, Pi or kumi.

### Copy the layout and mods

For a fresh install, use this in a POSIX shell. It checks the destination before copying. The layout goes in last so it never points at a missing mod.

```sh
(
  set -eu
  H=${HERDR_APP_HOME:-"$HOME/.config/herdr-app"}
  test -d "$H"
  for dir in mods layouts themes kanade; do
    test ! -L "$H/$dir"
  done
  for path in layouts/herdr-kanade.json mods/kanade-* themes/kanade-*.json; do
    if test -e "$H/$path" || test -L "$H/$path"; then
      echo "Already present: $H/$path" >&2
      exit 1
    fi
  done
  mkdir -p "$H/mods" "$H/layouts"
  cp -R mods/kanade-* "$H/mods/"
  cp layouts/herdr-kanade.json "$H/layouts/"
)
```

Copy all 17 mod folders intact, including their subfolders. On first use, `kanade-core` installs Mocha, Dark and their Glass variants from its own files. The copy works without the source tree.

### Link a checkout

Keep the Git or jj checkout where it is and run:

```sh
./link.sh
```

The script links the mods and themes. It **copies** the layout because Kanade rewrites that file as your choices change. Read every `left alone` message: a successful exit does not mean all links were created. Resolve collisions before continuing. Edits to linked code affect the running layout.

### First use

1. Merge the `"layout:herdr-kanade"` section of [keys.json](keys.json) into Herdr's `keys.json`, preserving other sections and your own bindings. Create the file from the example only if absent. This step is optional and always manual.
2. Start Herdr. Press **Ctrl+Shift+L** and choose **Kanade** (`herdr-kanade`). Look for spaces on the left and the page icons on the right.
3. Open **Menu → Layout settings…** at the top left. Choose **Look** for fonts and density, **Spaces** for quotas and machine readings, or **Updates** for network checks.

**Already using kumi?** Keep both layouts and both shortcut sections. Close open palettes and hide the quick terminal before switching with Herdr's layout picker. Herdr can leave them open over the other layout. Kanade ignores `kumi-*` mods, uses its own `kanade.*` state and `kanade/` folder, and does not import kumi notes. Both can read the same agent session files. Their Pi context caches are separate: each layout's own optional Pi extension writes its own, and Kanade's writes `~/.cache/herdr-kanade/context/pi/<terminal>.json` (see [Optional Pi extension](#optional-pi-extension)).

## Controls

These shortcuts apply only in Kanade, after merging the example bindings.

| Keys | Action |
| --- | --- |
| Ctrl+Shift+K or Cmd+Shift+K | Open or close Go to |
| Ctrl+Shift+B or Cmd+Shift+B | Fold or unfold the left column |
| Alt+Shift+B | Toggle the right column |
| Alt+Shift+S | Open layout settings |
| Alt+Shift+N | Toggle Hide names |
| Alt+Shift+Z | Take the last offered Undo |
| Alt+Shift+T or Ctrl + backtick | Show or hide this tab's quick terminal |

By default, clicking a mod icon shows it in the sidebar. Right-click an icon and select **Open in tab by default** to open that mod in a new tab instead. This leaves other mods unchanged. Right-click again to use the other destination just once. To open a hidden mod without enabling it in the sidebar, expand its entry in **Mods** and choose **Open in tab**.

Shift-click another page icon or choose **Show below** in its menu to see two pages. Right-click for **Reset split** or **Close the lower half**. Drag icons to reorder them. In Go to, try `main.js:42` to open a file at a line. Word search uses ripgrep (`rg`) or Git.

In **Files**, select a file and press **Space** for Quick look or **E** to edit it in a new tab. In **Go to**, select a file or text match and press **Ctrl+O** to preview or **Ctrl+E** to edit (Cmd on macOS). In Quick look, press **Esc** to close or **E** to edit. The external editor or system application is still available from the Files menu.

The editor accepts UTF-8 text up to 512 KiB. Remote files and files with mixed line endings are read-only. Save with **Ctrl+S** (**Cmd+S** on macOS). If the file changed on disk, Kanade keeps your edits rather than overwriting it. As you edit, Kanade keeps a recovery copy in the editor’s private Herdr storage. If you close the tab without saving, reopen the same local file from **Files** or **Go to** to recover your edits. If recovery is unavailable, save before closing.

For a saved `.html` or `.htm` file, choose **Open in Browser** from the Files or editor menu, or use the globe in Quick look or the editor. Kanade serves the saved page (save and refresh to see edits) and supported project assets from a temporary loopback server; keep its URL private, and only open pages you trust, since their scripts run in your browser. The page you explicitly chose may sit in a hidden folder (for example `.reports/latest/page.html`) and will be served — but assets under a hidden component still are not, a dotfile page itself is not served, and links are not followed, so a page there can load without its neighbouring files. The server stops after 15 minutes without use and needs `python3`, including on the file’s machine for a remote file. See [the recipe](RECIPE.md#interactions-to-preserve) for the full serving rules.

### Git and Jujutsu

- **Git** shows the branch or detached commit. **jj** shows the nearest bookmark to `@`, or `@` and a short change ID. Install the matching tools on the machine that owns the folder.
- Kanade prefers jj in colocated repositories and also handles jj without a visible `.git`. A Git repository, submodule or worktree nested inside a jj workspace is read as Git. Without jj, Kanade can only use Git.
- Files normally starts at the space folder. A focused pane in a repository below or outside it shows that whole repository, even from a subfolder.
- Background repository checks avoid snapshots. **Files and the pane menu can snapshot jj's working copy** like `jj status` to count current edits. Discard saves a copy first and refuses conflicts. If the file changes again, Undo leaves it alone and tells you where the copy is.

### Sessions and sub-agents

Expand an agent’s tab in the left column to see its last hour of activity, including work by its sub-agents. The same timeline appears above the sub-agents when the tab expands automatically. Collapse the tab to hide both.

A sub-agent, workflow step or nested workflow that needs input is shown as **blocked**, not working, and that state rises to its parents: the tab row, its space, pane heads and Go to all agree. Nested workflows keep their descendants across several levels. If an intermediate agent or terminal has ended, a still-active descendant stays attached to the nearest live ancestor instead of disappearing or becoming a second root — the ancestor keeps reflecting its activity, duration and idle counts, while the finished intermediate does not reappear as active. A failed sub-agent finish is never swallowed by notification filtering; an ordinary intermediate Pi finish is still held back while one of its sub-agents is working or waiting. A notification’s action is rechecked when pressed, so it cannot open a tab, pane, terminal or agent that has already gone.

**Sessions** has a scope selector at the top of the panel: **Space** (the default), **Repository** or **All**. **Space** lists only the open space’s folders (with the fallbacks below), and never widens on its own. **Repository** adds the Git roots of those folders once they have been resolved in the background, so it can widen a moment after you choose it; a folder with no repository stays as itself. **All** lists every session readable on the panel’s machine. Your choice is remembered and shared by the panel and its tab; switching spaces and back keeps each space’s resolved folders straight, and a slow Git answer for a space you have left does not widen the one you are in now. **Go to** is deliberately not widened by this selector: it keeps its space-folder scope, with the folder rules in the next paragraph.

**Sessions** and **Go to** show recent Claude Code, Codex, OMO, OMP and Pi conversations started in the open space’s folder or its subfolders. If all the space’s terminals are in the same folder outside that tree, both use that folder instead. A space with no folder of its own uses the folders its terminals are in now. The home folder and `/` match only sessions started there. Preview an exchange, resume or fork with the corresponding CLI, or return to a running tab. There is no full-text search of transcripts or action to send the last exchange to an agent.

**Pi is optional.** Without an extension, Kanade can still find Claude Code and OMP tasks and Pi subprocesses. A conversation is offered only when Kanade can tie its file to that one sub-agent unambiguously — matching process identity and start time, for example; a file several sub-agents could claim is offered to none of them. Internal Pi sub-agents and workflows are reported only when Kanade's own optional Pi extension is installed; it writes `~/.cache/herdr-kanade/context/pi/<terminal>.json` for the Herdr terminal Pi runs in. When `@tintinweb/pi-subagents` has not yet reported a session file, the extension asks it again and refreshes the row once the file is known. Context gauges also depend on available session or integration data.

#### Optional Pi extension

Kanade ships [a standalone Pi extension](integrations/kanade-context.js). Neither the layout installer nor the updater installs it. It runs with your permissions, so use a checkout you trust. From its root:

```sh
(
  set -eu
  A=${PI_CODING_AGENT_DIR:-"$HOME/.pi/agent"}
  L="$A/extensions/kanade-context.js"
  test -f integrations/kanade-context.js
  if test -e "$L" || test -L "$L"; then
    echo "Already present, left alone: $L" >&2
    exit 1
  fi
  mkdir -p "$A/extensions"
  ln -s "$PWD/integrations/kanade-context.js" "$L"
)
```

The command leaves any existing file or link in place. Start Pi or run `/reload` to load the extension.

Keep the checkout in place. After updating it, run `/reload` or restart Pi. To disable the extension, remove only the `kanade-context.js` symlink you created and reload Pi.

Kanade shows the explicit label or, if none was given, the agent's role. When several unlabeled agents in a batch share a role, Kanade adds their position in the batch (for example, `implementer-hard #2`). It never uses the prompt as a title. The extension omits technical groups, not agents named `workflow` or `parallel`. If an older session still shows a group, run `/reload` in that Pi session to refresh its cache.

A Pi child that runs without a session file (for example with `--no-session`) has nothing on disk to point at, so its extension writes a transient transcript sidecar next to its `proc-<pid>.json` instead. Only user and assistant text is kept — the last 500 messages, at most 16,000 characters each and 1 MiB in all, excluding tool payloads and results, custom entries, model settings and thinking blocks. The sidecar sits in the same owner-only cache directory (files `0600`), is replaced by the real session file if one appears, and is removed with it on a clean close when unchanged; Kanade reads it only while that child is still live and its process start still matches. Without the extension there is no sidecar, and usually no conversation to offer. See [Privacy](#privacy).

**Stopping a sub-agent is narrow on purpose.** There is no general Kill button: Kanade never signals a process by PID and never types into a parent terminal to end a task, so tasks found as processes (Claude Code, OMP, pi-jar and similar) and tasks from `nicobailon/pi-subagents` are read-only. The only **Stop** Kanade offers needs all of the following: `@tintinweb/pi-subagents` with its RPC reporting the features Kanade requires; Pi started with `KANADE_PI_STOP=1`; this extension loaded in the parent Pi on the same (local) machine; and a top-level, background, still-running task that is neither saved nor completed, at depth one, whose output file matches the one the provider reports. Pressing **Stop** asks twice, the request is tied to that exact launch, and both sides recheck the task just before acting — a reused id or a changed task is refused. The order travels through a nonce-protected mailbox in the private cache directory, never through the parent terminal. An acknowledgement alone does not count: the row is only treated as stopped when the provider reports it settled, and a refusal, an unclear answer or no answer is shown as not stopped.

## Configuration

Settings apply immediately. **Look** offers Mocha or Dark, normal or compact density, gaps and motion. Turn on **Glass** for translucent panels and terminals in either theme. Glass is off by default. Background blur depends on your system. The defaults are Geist for the interface and JetBrains Mono for terminals. Choose **Same as Herdr** for either font. A missing font falls back to the default without forgetting your choice.

**Mods** lets you disable pages, reorder them and choose trusted third-party mods. Enabling another author's mod runs their code with your permissions. Turning a mod off removes its blocks, not its data. **Right column** remembers the page per space by default.

For example, the following fragment in Herdr's `settings.json` selects compact rows and turns motion off. Merge it with existing settings.

```json
{
  "layouts": {
    "herdr-kanade": { "density": "compact", "motion": false }
  }
}
```

Use layout settings for fonts, themes and mods. Hand edits to `layouts/herdr-kanade.json` can prevent further changes. To resume automatic management, click the warning to run `kanade-core.repair`. It backs up the edited layout under `kanade/backups/` before replacing it.

## Updates

**Layout settings → Updates → New versions** controls checks for releases of `Anthodev/herdr-kanade` on GitHub. **Check now** works even in Off mode.

| Mode | What happens when a newer release exists |
| --- | --- |
| Notify | Tell you once. Choose **Update** to proceed. |
| Automatic | Download and prepare an eligible update; apply it at the next start or choose **Update now**. |
| Off | No background checks. |

The default is **Notify** unless Herdr's own updates are disabled, in which case it is Off. An explicit choice takes precedence. Background checks normally start after a minute and repeat every six hours.

- **Copy** — the updater needs `mods/kanade-update/install/manifest.txt` and real mod directories. It checks the archive size, SHA-256, paths and mod files, then checks the staged mods with Herdr. It uses `sh`, `curl`, `tar` and `sha256sum` or `shasum`. Git can merge text edits using an older release or a base file from GitHub's API.
- **Git checkout** — the updater can move a detached HEAD at the installed version's exact tag with clean tracked files. It verifies the fetched tag's commit. On a branch, with tracked edits or at another commit, review the manual commands in **Details** instead.
- **jj checkout** — always manual, including colocated Git. **Details** shows how to fetch the tag with `jj git fetch --remote … --tag …`, then use `jj new` on that tag. Your previous work stays in its own change. Only jj 0.48 was tried; older versions may lack `--tag`. Do not use Git checkout to move a jj workspace.

The updater does not follow development commits. To refresh a development copy, move the old installation aside as described under [Uninstall](#uninstall), keep your data and copy a complete new tree. For a development checkout, update the source with its own version control tool.

After a manual checkout change, rerun `./link.sh` against the same Herdr home and restart Herdr. For an unrecognized or mixed installation, back up your changes and reinstall with one method. The updater lists new shortcuts but **never edits your keys.json**.

### Conflicts and rollback

If a copy cannot be merged, **Later** keeps the current version. Inspect `kanade/update/<id>/conflicts/REPORT.md`. **Replace my edits** saves conflicting files under `kanade/backups/<name>/edits/` before taking the incoming versions. **Ask an agent** starts an installed agent in a new tab with access to the report and both sides of the conflict. Choose it only if you are comfortable sharing that code with the agent.

A failed handover rolls back. After success, use **Undo the update** when offered to return to the previous version. Older update backups move to `herdr-app-backups/` beside the Herdr home.

### After an interruption

Restart Herdr first. Kanade normally finishes or rolls back the interrupted update. If power failed between two renames, a mod may be missing and Herdr may start in its own layout instead.

Read **`kanade/update/<id>/error`** under the Herdr home for the exact recovery command and backup location. Use the affected journal's ID, not a downloaded script. With no other update running, run the indicated command in a terminal. Its form is:

```sh
H=${HERDR_APP_HOME:-"$HOME/.config/herdr-app"}
J="$H/kanade/update/<id>"
sh "$J/apply.sh" resume "$J"
```

Replace `<id>` first. Exit 3 means the old version was restored; 75 means another instance is busy. For other errors, keep the journal and backups and inspect `apply.log` and `error` there. Once recovery finishes, restart Herdr and select Kanade again.

### Uninstall

Switch to another layout first and finish any update or recovery.

- **Linked checkout:** run `./link.sh --uninstall` from the same checkout with the same Herdr home before moving it. Review files left alone.
- **Copy:** move `layouts/herdr-kanade.json` out first, then the installed `mods/kanade-*` folders and Kanade's theme files in `themes/` (`kanade-mocha.json`, `kanade-dark.json`, `kanade-mocha-glass.json` and `kanade-dark-glass.json`). Keep edited files. The layout state is `layouts/.state/herdr-kanade.json`; management records are in `kanade/managed/`.

Remove only `"layout:herdr-kanade"` from Herdr's `keys.json`. Keep `kanade/` for your notes, discarded files and backups.

## Privacy

**Quotas** run locally, even in a remote space. Turn them off in **Layout settings → Spaces → Quotas**. While visible, Kanade normally checks every five minutes and backs off after failures. A stale reading dims and disappears after three minutes. The shared summary contains usage windows, reset times, a short plan label and failure status, not credentials.

**Provider and window visibility.** Right-click a provider in the left sidebar and choose **Hide** to hide the whole provider, or unfold it, right-click one window and choose **Hide window** to hide only that window — the provider’s other windows stay, with no empty row or separator left behind. The same choices, with eye toggles, live in **Layout settings → Spaces → Quotas**: each detected provider, then its windows indented under it. A window under a hidden provider reads **With provider** and cannot be toggled there; its own choice is kept and applies again when the provider returns. Hiding the last shown live window removes the provider’s row (a provider in failure still shows why, without figures from hidden windows). Only detected providers and their current windows appear in settings, but hidden ids are remembered while a provider or window is absent, so it returns hidden; a newly discovered window is never hidden by itself and shows until you hide it. To show a provider or window again, use its toggle in Layout settings. Hiding is display only: it neither interrupts collection nor removes readings from the shared summary (the summary’s spoken figure, title and waits are figured from the windows still shown). Turn off **Quotas** to stop all checks.

| Provider | What the quota helper reads and sends |
| --- | --- |
| Claude Code | Asks `claude` for `get_usage`. No prompt or token read by Kanade. |
| Codex | Asks `codex app-server` for `account/rateLimits/read`. The client handles sign-in. |
| Antigravity | Checks for the ACP provider's token file and uses Node.js to ask its `agy` server for `/usage`. The server handles sign-in. |
| OpenCode Go | Uses `jq` to read `opencode-go.key` from `~/.local/share/opencode/auth.json`, then `~/.pi/agent/auth.json` as fallback. Sends the key via `curl` standard input as a bearer header **only to `https://opencode.ai/inference/go/v1/usage`**, without redirects. |

OpenCode and Pi paths respect `XDG_DATA_HOME` and `PI_CODING_AGENT_DIR`. Only the OpenCode Go helper reads a key directly. The other clients may contact their providers and refresh their own credentials. Turning off update checks does not turn off quotas.

| Data | Where it lives or comes from |
| --- | --- |
| Notes data | `kanade/notes/notes.json` under the Herdr home. Kept on disk; the layout no longer shows it. |
| File recovery | `kanade/files/` under the Herdr home, or `$XDG_STATE_HOME/kanade/files/` on the remote machine (default `~/.local/state/kanade/files/`). A later discard clears copies older than 30 days. |
| Sessions, context and tasks | Agent session logs, process information and integration caches on the relevant machine. For Pi children without a session file, the optional extension also keeps the transient text-only sidecar described under [Sessions and sub-agents](#sessions-and-sub-agents) in the same private cache; Kanade reads it only while the child is live. Local session roots can be overridden in Herdr's `sessions.json`. |
| Machine readings | The current space's machine, not necessarily this computer. Disable **Machine** separately in **Spaces**. |
| Preferences and activity | Herdr's settings, shared `kanade.*` keys and mod-local storage. These can include paths, names and recent files. |

**Sub-agent discovery stays on its machine.** Process discovery reads the process table there — start times, working folders and the Pi environment it already publishes — and decides there whether a process is a Pi entry point (and, when stated unambiguously, which pi-jar session folder is its). Full command lines are not sent back; a reused PID is told apart by its start time, symlinked reports and transcript folders are not followed, and a transcript that more than one sub-agent could claim is shown for none of them.

**Hide names is a display option, not redaction.** File names, terminal output and other text may still be visible. Mentioning a file or giving a note to an agent pastes text without submitting it. This can replace non-text clipboard contents.

## Limitations

- Switching spaces or pages while editing a note saves the text but closes the field.
- After dismissing a floating terminal's right-click menu with Escape, click in the shell to regain keyboard input.
- The settings window can extend beyond the screen while dragging. Scrolling long font lists can be slow.
- Large file trees and diffs have display limits. Native Windows lacks several shell-based features, including discard and sub-agent discovery.
- Sub-agent hierarchies are capped for rendering and safety: the Pi extension publishes at most 400 rows per terminal, and left-column indentation is capped (level 3 at most; deeper descendants are still listed, carried by their nearest shown ancestor). A finished intermediate is a link, not a row; a descendant whose chain no longer reaches a live tab is not shown.
- **Stop** exists only for the narrow `@tintinweb/pi-subagents` case in [Sessions and sub-agents](#sessions-and-sub-agents). Everything else — including process-discovered tasks — can be opened or read where a conversation exists, but not ended from Kanade.
- A `--no-session` Pi child shows a conversation only through the optional extension’s transient sidecar while it is live; without the extension, or after it ends, there may be nothing to open. An abruptly killed child can leave that sidecar behind in the private cache, unread once the child is gone.
- Sessions **Repository** scope resolves Git roots in the background and shows the space’s folders until answers arrive; a folder whose lookup fails stays un-widened for that page. **All** means every session readable on the shown space’s machine, not every machine you have.
- An HTML page explicitly opened from a hidden folder is served, but its neighbouring assets under hidden components are not (see [Controls](#controls)); pages that need them there will render unstyled or incomplete.
- Tests used stand-ins for providers, agents, the optional Pi extension and remote machines. Live integrations, macOS, Windows and the public release path remain unverified.

## Design principles

- **Keep the target still** — new results wait rather than move a row out from under the pointer.
- **Leave a way back** — destructive actions offer Undo or ask for a second press.
- **Show what is known** — absent measurements leave space for the readings that are available.

## Development

The [recipe](RECIPE.md) describes the layout and how to check it. From a source checkout, use a current Node.js 22.x as in CI (the test stubs need `node:module`'s `registerHooks`):

```sh
node scripts/sync-lib.mjs --check
node scripts/sync-install.mjs --check
node --test tests/*.test.mjs
```

Type checks require `tsc` and Herdr's `gpui-kit.d.ts`. Point `KANADE_TYPES` at the folder containing it or use a populated, isolated `KANADE_BENCH`. Check the skipped count. The suite writes to temporary Git and jj repositories and starts loopback servers. Use Git with SHA-256 support, jj and ripgrep for full coverage. See `AGENTS.md` for regeneration and isolation rules.

For contributions, include a focused regression test and describe any UI checks you ran. Keep generated copies in sync with their sources.

## Acknowledgements

Kanade builds on Herdr App, kumi, Herdr Roundup, Herdr Orca and Herdr Power Tools. It uses Geist, Lucide and Lobe Icons. See [licenses/](licenses/) for third-party terms and notices.

## License

[MIT](LICENSE).
