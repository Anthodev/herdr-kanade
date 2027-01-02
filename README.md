<h1 align="center">Kanade</h1>
<p align="center"><b>A minimalist layout for Herdr App.</b><br>
Shells and coding agents share the same vertical tabs. Your terminal stays in the center.</p>
<p align="center">
  <a href="#install">Install</a> · <a href="#controls">Controls</a> ·
  <a href="#configuration">Configuration</a> · <a href="#updates">Updates</a> ·
  <a href="#privacy">Privacy</a> · <a href="#development">Development</a>
</p>
<p align="center">
  <a href="VERSION"><img alt="Version 0.4.2" src="https://img.shields.io/badge/version-0.4.2-555"></a>
  <a href="https://herdr.dev/"><img alt="Herdr App 0.1.21" src="https://img.shields.io/badge/Herdr%20App-0.1.21-555"></a>
  <a href="https://github.com/Anthodev/herdr-kanade/actions/workflows/ci.yml"><img alt="CI on develop" src="https://github.com/Anthodev/herdr-kanade/actions/workflows/ci.yml/badge.svg?branch=develop"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-555"></a>
</p>

> [!IMPORTANT]
> Install from a trusted source tree or a release archive.
> **Quotas are on by default.** Opening the layout can contact providers and check GitHub for updates.
> Read [Privacy](#privacy) before first use, especially if you have an OpenCode Go key.

## About

Subtle shifts in background color separate panes without borders. Details slide into view, and rows stay put under your pointer as agents change state.

Kanade works in a plain folder, a Git worktree or a Jujutsu workspace.

![Kanade in Mocha with spaces and agents on the left, a trail profile and tests in stacked terminals, and Git changes in the file tree on the right](preview.png)

Full-size screenshots: [Mocha · Split terminals](https://github.com/Anthodev/herdr-kanade/blob/develop/docs/images/kanade-mocha.png) · [Dark · Go to search](https://github.com/Anthodev/herdr-kanade/blob/develop/docs/images/kanade-dark.png)

- **Agents** — see which tab needs input, even when its sub-agents are folded away.
- **Files** — browse folders, see change counts and press Space to preview a file in Quick look.
- **Go to** — find a tab, jump to an agent or resume a past session.
- **Quotas** — choose which providers and usage windows appear in the sidebar.
- **Quick terminal** — hide each tab’s floating shell without stopping the command.

## Install

Kanade targets **Herdr App 0.1.21 on Linux**. Start Herdr once to create `~/.config/herdr-app`. Set `HERDR_APP_HOME` for a different location.

Already using Kanade? See [Updates](#updates).

### Ask your Herdr agent (recommended)

Paste this prompt into your coding agent in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md and install Kanade from
https://github.com/Anthodev/herdr-kanade following RECIPE.md.
Explain what the mods can access before installing them.
Keep my other layouts and ask before replacing any files or shortcuts.
Check each mod, then switch to Kanade.
```

If you use `HERDR_APP_HOME`, adjust the path in the prompt.

**Prefer a manual install?** Save your work, close Herdr and back up your configuration. Choose one method below and run it from the Kanade project root. No build, Pi or kumi required.

### Copy the layout and mods

This POSIX shell script checks the destination and copies all 17 mods with their subfolders before installing the layout.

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

On first use, `kanade-core` installs Mocha, Dark and their Glass variants. You no longer need the source tree.

### Link a checkout

Keep the checkout in place and run:

```sh
./link.sh
```

The script links mods and themes but copies the layout because Kanade rewrites it. **Edits to linked files affect the running layout.** Even if the script succeeds, review every `left alone` message and resolve any conflicts before continuing.

### First use

1. If your agent hasn't already added the shortcuts, merge `"layout:herdr-kanade"` from [keys.json](keys.json) into Herdr's `keys.json` by hand. Preserve your bindings and other sections. Copy the whole file only if none exists.
2. Start Herdr, press **Ctrl+Shift+L** and choose **Kanade**. Spaces appear on the left and page icons on the right.
3. Open **Layout settings…** from the top-left menu. Choose **Look** for fonts and density, **Spaces** for quotas and machine readings, or **Updates** for release checks.

If you also use kumi, keep both layouts and shortcut sections. Close palettes and hide the quick terminal before switching so they don't cover the other layout. Both layouts can read the same sessions, but their settings, notes and [Pi caches](#optional-pi-extension) stay separate.

## Controls

The bindings apply only in Kanade.

| Keys | Action |
| --- | --- |
| Ctrl+Shift+K or Cmd+Shift+K | Open or close Go to |
| Ctrl+Shift+B or Cmd+Shift+B | Fold or unfold the left column |
| Alt+Shift+B | Toggle the right column |
| Alt+Shift+S | Open layout settings |
| Alt+Shift+N | Toggle Hide names |
| Alt+Shift+Z | Use the last available Undo |
| Alt+Shift+T or Ctrl + backtick | Show or hide this tab's quick terminal |

Click a mod icon to open its sidebar page. To use a tab instead, right-click and choose **Open in tab by default**. Right-click again for a one-time switch. For hidden mods, expand the entry in **Mods** and choose **Open in tab**.

Shift-click another icon or choose **Show below** to split the sidebar. Right-click for **Reset split** or **Close the lower half**. Drag icons to reorder them.

In **Go to**, try `main.js:42` to jump to a line. Word searches use ripgrep (`rg`) or Git. The **Files** menu offers external editors and applications.

| View | Preview | Edit in a new tab |
| --- | --- | --- |
| Files | Space | E |
| Go to | Ctrl+O (Cmd+O on macOS) | Ctrl+E (Cmd+E on macOS) |
| Quick look | Esc to close | E |

The editor accepts UTF-8 files up to 512 KiB. Remote files and those with mixed line endings are read-only. Press **Ctrl+S** (**Cmd+S** on macOS) to save. If the file changed on disk, Kanade keeps your edits without overwriting it.

To recover unsaved edits from Kanade's private copy, reopen the local file from **Files** or **Go to**. If recovery is unavailable, save before closing.

For saved `.html` or `.htm` files, choose **Open in Browser** or click the globe. **Keep the URL private and open only trusted pages.** Scripts run in your browser. Save and refresh to see changes. The temporary loopback server requires `python3` on the file's machine and stops after 15 idle minutes. See the [serving rules](RECIPE.md#interactions-to-preserve).

### Git and Jujutsu

Install Git or jj on the machine hosting the folder. Git shows the branch or detached commit. Jujutsu shows the bookmark nearest `@`, or `@` and a short change ID.

Kanade prefers jj in colocated repositories and supports workspaces without a visible `.git`. It uses Git for nested Git repositories or when jj is unavailable.

**Files** normally shows the space folder. Focusing a pane in a nested or external repository shows that entire repository.

Background checks avoid snapshots. **Files and the pane menu can snapshot the jj working copy** like `jj status`. Discard saves a copy first and refuses files with conflicts. If the file changes again, Undo leaves it intact and shows the copy's location.

### Sessions and sub-agents

Expand an agent's tab to see the last hour of activity, including sub-agents. Tasks awaiting input appear as **blocked**, as do their parents. If a parent exits, its children move under the nearest active ancestor. Kanade always reports sub-agent failures.

Preview recent Claude Code, Codex, OMO, OMP and Pi conversations in **Sessions** or **Go to**. Resume or fork one with its CLI, or return to a running tab.

| Sessions scope | Conversations shown |
| --- | --- |
| Space (default) | Sessions started in the space folder or its subfolders |
| Repository | The same folders, plus their Git roots as Kanade finds them |
| All | Every readable session on the panel's machine |

The panel and tab share your saved scope. **Go to** always uses **Space**. If all terminals share a folder outside the space, Kanade uses it instead. Spaces without a folder use their terminals' current folders. Your home folder and `/` require exact matches.

Kanade detects Claude Code and OMP tasks and Pi subprocesses without an extension. Internal Pi workflows and sub-agents require the [optional extension](#optional-pi-extension).

#### Optional Pi extension

The [extension](integrations/kanade-context.js) runs with your permissions and can store temporary transcripts. Kanade never installs it automatically. Run this from a trusted checkout:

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

Existing files and links stay untouched. Keep the checkout in place and restart Pi or run `/reload` after installation and updates. To disable the extension, remove only the symlink you created and reload Pi.

<details>
<summary>How Pi stores conversations and handles Stop</summary>

The extension writes `~/.cache/herdr-kanade/context/pi/<terminal>.json`. It uses the agent's label or role as its title, never the prompt.

For `--no-session` children, the extension saves a transcript beside `proc-<pid>.json`. It keeps only user and assistant text from the last 500 messages, limited to 16,000 characters each and 1 MiB total. It excludes tool data, custom entries, settings and thinking blocks.

Kanade checks the child's start time and reads its private transcript (`0600`) only while it runs. A session file replaces the transcript if one appears. A clean exit removes unchanged transcripts. See [Privacy](#privacy).

**Stop** requires `@tintinweb/pi-subagents` with the necessary RPC features. Start the local parent Pi with `KANADE_PI_STOP=1` and load the extension. Only running, unsaved background tasks at depth one qualify. The output file must match the provider's report.

After two confirmations, Kanade and the extension recheck the task. They use a private mailbox protected by a nonce. Kanade never signals a process or types into its parent terminal to stop it. Kanade reports a task as stopped only after the provider confirms it has ended. Tasks discovered through the process table or `nicobailon/pi-subagents` remain read-only.

</details>

## Configuration

Settings take effect immediately. In **Look**, choose Mocha or Dark and adjust density, gaps and motion. Turn on **Glass** for translucent panels and terminals. Blur depends on your system.

Choose **Same as Herdr** instead of Geist or JetBrains Mono. Missing fonts fall back to the defaults without changing your preference.

Use **Mods** to reorder or disable pages. Disabling a mod preserves its data. **Enable only trusted mods**, since they run with your permissions. By default, **Right column** remembers each space's page.

For compact rows without motion, merge this into Herdr's `settings.json`:

```json
{
  "layouts": {
    "herdr-kanade": { "density": "compact", "motion": false }
  }
}
```

Editing `layouts/herdr-kanade.json` by hand can block further changes. Click the warning to run `kanade-core.repair`. It backs up your file in `kanade/backups/` before replacing it.

## Updates

Under **Layout settings → Updates**, use **New versions** to control GitHub release checks for `Anthodev/herdr-kanade`. **Check now** works in every mode.

| Mode | When a release is available |
| --- | --- |
| Notify | Kanade notifies you once. Choose **Update** to proceed. |
| Automatic | Kanade downloads eligible updates for the next launch. Choose **Update now** to apply one sooner. |
| Off | Kanade skips background checks. |

Kanade defaults to **Notify** or, if Herdr updates are disabled, **Off**. Checks start about a minute after launch and repeat every six hours. The updater lists new shortcuts but **never edits `keys.json`**.

- **Copied installations** need `mods/kanade-update/install/manifest.txt`, real mod directories, `sh`, `curl`, `tar` and either `sha256sum` or `shasum`. Kanade verifies the archive size, SHA-256 checksum, paths and files, then checks the staged mods with Herdr. Git can merge text edits.
- **Git checkouts** need clean tracked files and a detached HEAD at the installed version's exact tag. Kanade verifies the fetched tag's commit. For manual updates, see **Details**.
- **Jujutsu workspaces** always require manual updates, even with colocated Git. Never move a jj workspace with Git.

<details>
<summary>How to update a jj workspace</summary>

Use the remote and tag shown in **Details**. Only jj 0.48 was tested. Older versions may lack `--tag`.

```sh
jj git fetch --remote <remote> --tag <tag>
jj new <tag>
```

Your previous work stays in its own change.

</details>

Update development checkouts manually with Git or jj. For copies, [move the installation aside](#uninstall), keep your data and install a fresh tree. Back up mixed or unrecognized installations and reinstall using one method.

After any manual checkout update, rerun `./link.sh` with the same Herdr home and restart Herdr.

### Conflicts and rollback

If Kanade can't merge your edits, choose **Later** to keep your version. Read `kanade/update/<id>/conflicts/REPORT.md` before proceeding.

- **Replace my edits** saves conflicting files in `kanade/backups/<name>/edits/` before replacing them.
- **Ask an agent** opens an agent in a new tab. Use it only if you can share the report and both versions of the code.

Kanade rolls back failed updates. To revert later, choose **Undo the update** when available. Older backups move to `herdr-app-backups/` beside the Herdr home.

### After an interruption

Restart Herdr first. Kanade normally finishes or reverses the update. If a power outage leaves a mod missing, Herdr may open its own layout.

Read `kanade/update/<id>/error` for the recovery command and backup location. Replace `<id>` with the affected journal's ID. **Never download a recovery script.** Run the journal's command only if no other update is running:

```sh
H=${HERDR_APP_HOME:-"$HOME/.config/herdr-app"}
J="$H/kanade/update/<id>"
sh "$J/apply.sh" resume "$J"
```

Exit code 3 means the old version was restored. Code 75 means another instance is busy. For other errors, keep the journal and backups and inspect `apply.log` and `error`. After recovery, restart Herdr and select Kanade again.

### Uninstall

Switch layouts and finish any pending update or recovery.

- Before moving a linked checkout, run `./link.sh --uninstall` there with the same Herdr home. Review any `left alone` messages.
- For a copy, move `layouts/herdr-kanade.json` out first, then `mods/kanade-*` and the four themes in `themes/` (`kanade-mocha.json`, `kanade-dark.json`, `kanade-mocha-glass.json` and `kanade-dark-glass.json`). Keep edited files. Layout state lives in `layouts/.state/herdr-kanade.json` and management records in `kanade/managed/`.

Remove only `"layout:herdr-kanade"` from `keys.json`. Keep `kanade/` for notes, discarded files and backups.

## Privacy

**Quota checks run locally**, even in remote spaces. To stop them, turn off **Quotas** under **Layout settings → Spaces**. Hiding readings or disabling updates does not stop collection.

Visible quotas refresh roughly every five minutes, less often after failures. Stale readings dim and disappear after three minutes. The shared summary includes usage windows, reset times, plan labels and failures, never credentials.

Right-click a provider or window and choose **Hide** or **Hide window**. Use the eye icons in **Quotas** to restore them. Kanade remembers these choices and shows new windows by default. Hidden readings remain in the shared summary.

| Provider | How Kanade checks usage |
| --- | --- |
| Claude Code | Requests `get_usage` from `claude` without reading prompts or tokens. |
| Codex | Requests `account/rateLimits/read` from `codex app-server`. The client handles sign-in. |
| Antigravity | Checks for the ACP token file. Node.js requests `/usage` from `agy`, which handles sign-in. |
| OpenCode Go | Uses `jq` to read `opencode-go.key` from `~/.local/share/opencode/auth.json` or, failing that, `~/.pi/agent/auth.json`. It passes the bearer header to `curl` via standard input. The key goes **only to `https://opencode.ai/inference/go/v1/usage`**, without redirects. |

These paths respect `XDG_DATA_HOME` and `PI_CODING_AGENT_DIR`. Only the OpenCode Go helper reads a key directly. Other clients may contact providers and refresh credentials.

| Data | Location |
| --- | --- |
| Notes | `kanade/notes/notes.json` under the Herdr home. Kanade keeps but no longer displays them. |
| File recovery | `kanade/files/` locally or `$XDG_STATE_HOME/kanade/files/` remotely (default `~/.local/state/kanade/files/`). Discard clears copies older than 30 days. |
| [Sessions and sub-agents](#sessions-and-sub-agents) | Logs, process information and integration caches on the relevant machine. Herdr's `sessions.json` overrides local session roots. |
| Machine readings | The space's machine. Disable **Machine** separately in **Spaces**. |
| Preferences | Herdr settings, `kanade.*` and mod storage may contain names, paths and recent files. |

Kanade identifies Pi processes and pi-jar session folders on their host. It checks process start times and never sends back full command lines. It ignores symlinked reports and transcript folders and hides transcripts with multiple possible owners.

**Hide names does not redact file names or terminal output.** Mentioning a file or sharing a note with an agent pastes text without submitting it. This can replace non-text clipboard contents.

## Limitations

- Switching spaces or pages saves a note but closes its editor.
- After dismissing the floating terminal menu with Escape, click the shell to regain focus.
- Dragging settings can move the window offscreen. Long font lists may scroll slowly.
- Kanade limits the number of entries shown in large folders. Native Windows lacks discard and sub-agent discovery.
- Pi shows up to 400 rows per terminal. Indentation stops at three levels. An abrupt exit can leave a temporary transcript on disk, but Kanade stops reading it.
- The [browser preview](#controls) skips symlinks, dotfiles and assets in hidden folders, so pages there may look incomplete.
- Tests simulate external integrations. Live providers, macOS and Windows remain unverified.

## Design principles

- **Keep targets still.** New results wait rather than move rows under the pointer.
- **Leave a way back.** Destructive actions offer Undo or require a second press.
- **Show what's known.** Missing measurements leave room for available readings.

## Development

Follow the [recipe](RECIPE.md) and `AGENTS.md` for isolated testing and regeneration. Use a recent Node.js 22.x release with `registerHooks`, as in CI:

```sh
node scripts/sync-lib.mjs --check
node scripts/sync-install.mjs --check
node --test tests/*.test.mjs
```

Tests use temporary repositories and loopback servers. Full coverage requires jj, ripgrep and Git with SHA-256 support. Type checks need `tsc` and Herdr's `gpui-kit.d.ts`. Set `KANADE_TYPES` to its directory or use a populated `KANADE_BENCH`. Check for skipped tests.

Include a regression test, describe UI checks and keep generated files in sync.

## Acknowledgements

Kanade builds on Herdr App, kumi, Herdr Roundup, Herdr Orca and Herdr Power Tools. It uses Geist, Lucide and Lobe Icons. See [licenses/](licenses/) for third-party terms and notices.

## License

Kanade uses the [MIT license](LICENSE).
