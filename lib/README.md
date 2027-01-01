# lib/

What every kanade mod draws with. `DESIGN.md` says how things look; this says how to get it.
You import `./x.js` in your mod and run `sync-lib`, which copies the file and what it needs beside
your `main.js`. Never edit a copy. A change to `lib/` goes through its one author.

`dev/kanade-gallery` uses all of it: the quickest answer to "how do I…" is there.

## A mod that works

`mods/kanade-hello/mod.json`: `{ "place": "none", "focusable": true }`

`mods/kanade-hello/main.js`:

```js
import { View, div } from "gpui-kit";
import { spaces } from "herdr";
import { commands } from "./bus.js";
import { Fields } from "./fields.js";
import { Floats } from "./float.js";
import { List } from "./list.js";
import { names } from "./names.js";
import { Nav } from "./nav.js";
import { palette } from "./theme.js";

export default class Hello extends View {
  init(_props, cx) {
    this.floats = new Floats(cx);
    this.fields = new Fields();
    this.list = new List({ id: "rows", floats: this.floats, fields: this.fields });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, fields: this.fields, width: 272 });
    this.front = null;
    commands(cx, { focus: () => this.nav.focus() });
  }
  render(cx) {
    const { nav } = this;
    this.list.set(spaces().map(space => ({
      key: space.id, name: names("space", space.name), icon: "house", detail: `${space.tabs.length}`, state: null,
      front: this.front === space.id, act: cx => { this.front = space.id; cx.notify(); },
      menu: { label: space.name, rows: m => [{ key: "go", icon: "corner-down-left", name: "Show", act: m.go(cx => { this.front = space.id; cx.notify(); }) }] },
    })));
    return nav.attach(div().size_full().bg(palette().chrome).child(this.list.scroll(cx, { width: nav.width, height: nav.height, here: true })));
  }
}
```

The order matters: `list.set(items)`, then `list.scroll()` or `list.draw()`, then `nav.attach(root)` last.
`attach` gives the root its id, its focus, its keys and its size (`nav.width`, `nav.height`).

## Check it

```sh
node scripts/sync-lib.mjs --mod kanade-hello      # then --check, before you hand over
node --test tests/lib-*.test.mjs                  # tests/lib-stubs.mjs lets you test your own mod in node
KANADE_BENCH=mine scripts/bench/up && KANADE_BENCH=mine dev/gallery.sh   # themes, icons, a layout
KANADE_BENCH=mine scripts/bench/install mods/kanade-hello
KANADE_BENCH=mine scripts/bench/do check kanade-hello && KANADE_BENCH=mine scripts/bench/do status   # "errors": []
```

Types: Herdr writes `gpui-kit.d.ts` in each mod folder it loads. Copy `lib/jsconfig.json` and that file
beside your code, then `tsc -p jsconfig.json`. Both stay out of your mod's folder in Git.

## Modules

| Module | For | Example |
|---|---|---|
| `list.js` `List` | every row, everywhere, even a single one | `list.set(items)`; `list.draw(cx, { width, here, rail })`; `list.scroll(cx, { width, height })` or `max` in place of `height` |
| `row.js` | the types: `RowSpec`, `Act`, `Edit`, `Drag` | see “A row” |
| `nav.js` `Nav`, `toTerminal` | keyboard, focus, size of the view | `nav.focus("key")`; `nav.inside`: the pointer is over the view; `nav.left`: something else took the keyboard; `toTerminal()` |
| `float.js` `Floats`, `tool`, `button`, `plateOf` | menus, panels, icon buttons | `tool({ id: "new", icon: "plus", name: "New", floats, act: cx => floats.open(cx, "new", spec) })` |
| `fields.js` `Fields` | a text field; `List` drives it for `edit` | `fields.begin(cx, id, { value, hint, multi: true }, { save })`, then `fields.element(id, { width, size, line })` |
| `segment.js` `segment`, `plates` | short choices; a strip of icons or names | `plates({ id, items, on, pick(key, e, cx) {} })` |
| `bar.js` `bar`, `worst`, `stateOf`, `SAY` | the vertical mark | `state: stateOf(agent.status)`; `worst(statuses)` for what a row hides |
| `gauge.js` `gauge`, `gauges`, `hourStrip` | measures, the last hour | `gauge: { value: 86, limit: 80, past: true }` in a row |
| `icon.js` `icon`, `fileIcon`, `spaceIcon`, `SPACE_ICONS` | names of `scripts/icons.txt`, or a `program` of Herdr's | `icon: pane.program`; `fileIcon(path, isFolder, open)` |
| `icon-picker.js` `IconPicker` | the panel that chooses an icon, for a space or for a mod | `new IconPicker(cx, view, { label, valid, current, write })`, then `picker.open(cx, id)` from a menu — `valid(id)` says the target is still there, `current(id)` the icon it has, `write(id, name)` keeps the choice; the icons are `SPACE_ICONS` |
| `theme.js` `palette`, `skin`; `color.js` | colours by role | `palette().muted`; never a `#hex`, never `theme()` |
| `sizes.js` `sizes`, `codeFont`, `windowSize`, `zoom` | measures of the density | `const s = sizes(); s.row; s.line; s.x.name` |
| `motion.js` `slide`, `fade`, `reveal`, `fill`, `afterLayout`, `onSize`, `moving` | what moves outside of a list | `slide(div().id("plate").left(x), "left")` |
| `text.js` `textWidth` | the width of a line in the font in use | `textWidth(name, s.text)` |
| `options.js` `option`, `setOption`, `OPTIONS`, `SECTIONS`, `idle`, `layoutOptionsOf` | the choices of the person | `option("tabs") === "every"`; `await setOption("density", "compact")` |
| `fonts.js` `fontList`, `fontFields`, `setFont` | the two fonts | `setFont("ui", SAME)`; kanade-core: `fontFields(shared(FONTS), fonts())` |
| `mods.js` `MODS`, `MOD_ICONS`, `modsOn`, `isOn`, `withMod`, `withMove`, `setMods`, `readModIcons`, `modIconOf`, `withModIcon`, `setModIcon`, `setModIcons`, `faceOf` | which mods, in which order, and the icon chosen for each | `setMods(withMod(shared(KEY), "files", false))`; `setModIcon("files", "lamp")`, `setModIcon("files", null)` for its own icon back — `faceOf` shows the chosen one |
| `quota-hidden.js` `detectedQuotas`, `hiddenIds`, `setHiddenQuotas`, `toggleQuota`, `hiddenWindowIds`, `setHiddenQuotaWindows`, `toggleQuotaWindow`, `quotaWindowId`, `isQuotaShown` | the quota providers detected here, which of them the foot draws, and which single windows of theirs it draws | `detectedQuotas()` reads the providers `kanade.quota` (v1) publishes, each with its valid `windows` in order — the settings list only those, provider then indented windows; `hiddenIds()` / `toggleQuota(id)`; `toggleQuotaWindow(provider, window)` and the foot's Hide window; `setHiddenQuotas(ids)` / `setHiddenQuotaWindows(ids)` for a reset — writing only on a change, and keeping the ids of providers and windows gone for a while. A hidden provider hides every window; a hidden window hides only itself (under a hidden provider the settings row reads "With provider" and is not toggleable, while its own choice is kept); a window never hidden — even one just discovered — shows. Display only: collection and `kanade.quota` are unchanged |
| `right.js` `rightNow`, `roomy`, `pageNow`, `lowNow`, `withPage`, `withLow`, `withSwap`, `withoutMod`, `publish`, `newsOf` | what the right column shows | `setRight(withPage(space, "sessions"))`; `publish("sessions", { text: "2 waiting", state: "late" })` |
| `page.js` `Page`, `Pages` | the change of page | a mod of the column: `this.page.root(el, nav.width)` inside `attach()`; the strip: `pages.go(id, dir, cx)`, and `pages.give(id)` when the space changes meanwhile |
| `bus.js` `commands`, `Signal`, `listen` | commands of the mod; between its views | `commands(cx, { refresh: cx => …, "*": (cx, name) => … })`; `const stop = listen(cx, signal, f)`: call it in `close()` |
| `arm.js` `Arms` | the second press of a `button` | `button({ …, sure: "Press again", arms: this.arms })` |
| `keys.js` `shortcut`, `keyText` | a shortcut as the person has it | `detail: shortcut("tab.new")` |
| `time.js` `ago`, `since`, `everyMinute` | times | `everyMinute(cx)` in `init()`; `since(agent.since)` |
| `names.js` `names` | hidden names | `names("branch", pane.branch)`; `"label"` takes the program's name after it |
| `title.js` `telling` | what an agent's title says that its program doesn't | `telling(t.title, t.address, t.program)`, "" when nothing |
| `history.js` `StateRecorder`, `hourParts`, `HISTORY_KEY` | the last hour | `hourStrip(hourParts(shared(HISTORY_KEY), address), { id, width })` |
| `repo.js` `places`, `whereNow`, `sayWhere`, `readChanges`, `topOf`, `filesFolder` | the jj or git repository of a folder: bookmark, branch or change; where it begins; how much changed, as Files counts it; which folder Files shows for a pane | in `render()`: `const where = whereNow(pane.cwd, machine, pane.branch)`, then `textOf(where, hide)` and `sayWhere(where, hide)`; elsewhere: `if (await places.refresh([{ dir, on }])) …` |
| `open.js` `openFile`, `askEditor`, `hasEditor` | a file in the person's editor, else in its application — the external way, still kept beside `inspect.js` | `openFile(path, { folder, on, line }).catch(…)`; `askEditor()` once before |
| `browser.js` `Browser`, `isHtml` | open saved local or remote HTML via the editor’s temporary Python server | one `new Browser()` per view; `browser.open(cx, { file, on }, stillCurrent)` rechecks visibility and the target before launching. The explicitly chosen page may be under a hidden directory; every other served path still refuses hidden components, dotfile pages, links and sensitive names (see `html-preview.py`) |
| `inspect.js` `lookFile`, `editFile` | a file looked at or edited inside Kanade: the preview window and the editor tab | `lookFile(props)`; `editFile(props)` — see below |
| `kin.js` `kinOf`, `agentStatus` | who owns whom when a terminal or kid has ended: finished terminals are links, not rows | `kinOf(terminals, roots)` gives `live`, `owner` (each live terminal's root pane) and `parent` (its nearest live ancestor), cycle-safe, so a descendant of a finished intermediate stays with that root without the intermediate looking active; `agentStatus("error" \| "needs_attention")` is `"blocked"`, anything else itself or `null` |
| `world.js` `worldOf`, `shellsOf`, `Clock` | the spaces, their tabs, who leads each and its sub-agents, named as the left column names them | `worldOf({ spaces: spaces(), panes: panes(), terminals: terminals(), kids, shells: shellsOf(shared(QUICK)) }).spaces` — helpers are placed by `kinOf`, so a live sub-agent under a finished terminal still belongs to its tab, with `owner` its root pane and `parent` its nearest live ancestor |
| `update-state.js` `readUpdate`, `actionsOf`, `busy` | what kanade-update says, and what can be done | `readUpdate(shared("kanade.update")).text` |
| `undo.js` `offerUndo` | “Undo” after something done; its notification goes once it is undone | `offerUndo("kanade-files", "File deleted")`; your command `undo` is called |
| `sessions.js` `listSessions`, `liveSessions`, `readExtract`, `commandOf`, `showSession`; `SCOPE_KEY`, `SCOPES`, `SCOPE_LABELS`, `scopeOf`, `scopedRoots`, `sameFolders`, `topKey`, `unaskedTops`, `settleTops` | the past conversations of the agents, from their own files, and the Sessions panel's scope | never in `render()`: `const { sessions, more } = await listSessions({ on: space.machine, folders: [space.folder] })`; `commandOf(session)` is run in `session.cwd`; `folders: null` lists every folder. `scopeOf(value)` is `"space"` unless the value names `space`/`repository`/`all`; `scopedRoots(scope, folders, tops, on)` is `null` for `all`, the folders alone for `space`, them plus each folder's kept repo top for `repository` — tops are keyed by machine and folder (`topKey`, never a joined string), asked once per folder (`unaskedTops`/`settleTops`), and a failed, unanswered lookup keeps the folder alone without re-asking in a loop |
| `kids.js` | sub-agents without a terminal; `openHelper` opens any; `stopKid`/`kidAsked` carry a stop ask | `liveKids(agents().map(a => a.address))`; `openHelper({ address, kid })`. A `stop` survives `readKids` only for a local root whose source carries a mailbox `channel` (32 hex) and a `startedAt`; `stopKid` stamps the launch (root, channel, session, start) beside the id, and `kidAsked` answers only while that exact launch is still the row — there is no process-signal fallback |
| `pane-map.js` | the splits of a tab, from the core's document | `topPane(paneMap(tabRoot(value, tab, machine)))` |
| `native-process.js` | processes on Windows | `powershell(exec, script)` |
| `settings.js` `editSettings` | settings.json, without losing someone else's change | `editSettings(data => { … })` |
| `self.js` | made by `sync-lib` | `import { MOD } from "./self.js"` |

`inspect.js` takes one props object for both doors: `{ file, folder, on, line? }` — `file` absolute, `folder` the root it was found under, `on` the machine it lives on or `null`, `line` the line to go to or `null`. `lookFile(props)` opens `kanade-preview` as a floating window (`openOverlay` with `kind: "window"`, `key: "kanade-preview"`, `frame: "none"`); `editFile(props)` opens `kanade-editor` in a tab of its own (`tab.new` with `mod: "kanade-editor"`). Files and Go to call them; external opening (`open.js`) stays available beside them. Import `./inspect.js` and run sync-lib for your mod, as for any other.

### A row

`key` and `name` are enough. `state`: a mark, `null` when there is none now, left out when there never is.
`marks`: the letters of the name that were found.
`detail` may be runs `{ text, tone: "added" | "removed" }`, drawn in `done`/`blocked`; joined, they are the detail that is measured, read aloud and given whole in a tooltip. `detail` gives way to `acts` (three at most) under the pointer; `aside` puts them beside it, `pin` shows them
always. `act` is the press, `unfold` with `open` the chevron, `menu` the right click. `sure` on an act asks
twice. `keys` are keystrokes (`"space"`, `"delete"`, `"f2"`, `"n"`), `move` is Alt and an arrow. `h` is only for a pane's head.

A block is `{ key, draw(width) }`: code, a note, a calendar. Without `h` it is measured and may wrap.
Indent its text by `s.x.name + lv * s.x.level`.

```js
{ key: "note", name: note.text, icon: "sticky-note", check: note.done, gone: note.done, act: tick,
  edit: this.writing === note.id ? { value: note.text, label: "Note", save: (text, stay, cx) => { if (text) note.text = text; this.writing = null; cx.notify(); } } : null,
  drag: { start() {}, over: (key, below, cx) => {}, end: (ok, cx) => {} }, drop: true }
```

`save(null)` is Escape. `stay` is true after Enter: keep `edit` in the item to write another one.

### A panel of your own

`floats.custom(cx, slot, { width, label, draw(cx), lists: () => [this.panel], key?, opened? })`, and `floats.slot(slot)`
inside the element it hangs from. Its lists are made with `zone: "float"` and `run: f => this.floats.call(f)`.
The panel is a view of its own: `cx.notify()` there draws only it, `floats.call(cx => …)` runs in yours and draws both.
`key(e, cx)` sees each key first, true when it used it: `"tab"` and `"shift-tab"` come there too, even while a field in the panel is written in.

## Shared keys

| Key | Written by | What |
|---|---|---|
| `kanade.side.hiddenQuotas` | settings, side | Provider IDs hidden from the foot (`string[]`), chosen in Layout settings → Spaces → Quotas or the foot row's Hide menu (`quota-hidden.js`), which lists only the providers `kanade.quota` (v1) currently publishes; collection and `kanade.quota` are unchanged, and a hidden id is kept while its provider is gone. A hidden provider hides all its windows. |
| `kanade.side.hiddenQuotaWindows` | settings, side | `(provider, window)` pairs hidden on their own (`string[]`, joined by NUL — `quotaWindowId()` — because window ids already carry `:`), chosen in Layout settings (indented under their provider) or the foot's unfolded Hide window menu; same display-only rule, and a hidden id is kept while its window is absent. A window never named here shows, even newly discovered. |
| `kanade.mods` | settings, strip | `{ v, on, order }` (`mods.js`) |
| `kanade.modIcons` | who offers a mod its icon (the strip) | `{ [id]: a name of SPACE_ICONS }` (`mods.js`); absent, `faceOf()` gives the mod its own icon |
| `kanade.fonts` | settings | `{ v, ui, mono }` (`fonts.js`) |
| `kanade.right` | strip | `{ v, open, page, low }` by space, or `"*"` (`right.js`) |
| `kanade.slide` | strip | the change of page going on (`page.js`) |
| `kanade.news.<id>` | each mod of the column | `{ text, state, rev }` (`publish()`); someone else's mod writes `<mod>.news` |
| `<mod>.button` | someone else's mod | `{ icon, name }`: only read (`faceOf()`) |
| `kanade.found` | kanade-core | `{ v, mods: [{ id, name, overlay, author? }] }`: someone else's mods (`faceOf()` takes the name) |
| `kanade.stateHistory` | kanade-core | the last hour (`history.js`) |
| `kanade.kids` | kanade-subagent | sub-agents without a terminal and optional `blocked` entries for tasks represented by live terminals. Use `kidSnapshot(terminals)` to apply attention without adding duplicate rows. See `kids.js` for the format. |
| `kanade.kids.ask` | anyone | `stopKid(kid)` → `{ id, act: "stop", at, launch }`, the launch being root, mailbox channel, session and start; kanade-subagent reads `kidAsked()` (which rechecks that launch against the live row) and puts it back to null |
| `kanade.sessions.scope` | kanade-sessions | The Sessions panel's `space` \| `repository` \| `all` (`sessions.js`); absent or unknown means `space`. The panel and its tab share it; Go to does not read it. |

`setShared` writes to disk and draws every mod again: write only what changed on screen, as these functions do.
Your own keys start with `kanade.<mod>.`.

## Traps

- `List`, `Nav`, `Floats`, `Pages` are made in `init()`, never in `render()`. `Floats` needs `cx`.
- `props()`, `theme()` and `windowSize()` are null in `herdr-app check`; start nothing there (`checking()`).
- Never keep a `cx`: use the one each function is given.
- Sizes and positions that come from Herdr's events are in window px. `nav.width`, `onSize()` and `List` have
  already divided them by the zoom; your own handlers must do it (`zoom()`).
- What moves needs a stable `.id()`; only px move, not `%`. An element drawn for the first time doesn't move.
- Use `slide` for position and `reveal` for hover information and buttons. `List` tracks entry and exit for `hoverDetail`, chevrons and actions; don't schedule a redraw per pointer move.
- The ids of the rows change only after `list.still()` or with the density, with Motion or without: an id that changes between a press and its release loses the click.
- Another space, another page: `list.still()` before `set()`, else every row slides. Its scroll: `list.offset`, then `list.scrollTo(y)`: before or after
  `set()`, whatever the list held before, and on a page that isn't shown yet. The rows stay unseen until they are there.
- Past 80 rows only those near the view are drawn: use `scroll()`, or give `view` to `draw()`.
- A mark that breathes draws the mod 25 times a second. `List` does it for rows in sight; do it nowhere else.
- Two views of a mod share its modules: what belongs to one goes on the instance.
- A name between `names()` and the screen: menus, tooltips and `label` too. An error that quotes a name says something else.
- `.hover()` can't change the ink of an icon inside: two layers (see `tool`).
- `nav.inside` is true: add and remove nothing above the pointer. You are drawn again when it comes and when it leaves, after a key too.
  Herdr only says where a view is when the pointer does something: the very first time a view shows under a still pointer, `inside` is false until it moves.
- `Nav` gives a field its keyboard rules: gone elsewhere, nobody takes it back; the page moved to the other half, the field goes on. Nothing to write for it.
- In a window too short for two halves, `lowNow()` is null and `kanade.right` keeps its choice: the half below comes back with the room.
- Window ids already carry `:`: never split a stored quota-window pair on sight. Join provider and window with NUL (`quotaWindowId`) and compare whole.
- Folder lists are compared structurally (`sameFolders`), never joined: `["/a,b", "/c"]` and `["/a", "b,/c"]` join the same way. A repo top is kept per machine (`topKey`); a top answered for a folder no longer shown must not widen another space, and `space` scope never looks one up.
- `kinOf` resolves each link once and stops at cycles or missing terminals: a path that never reaches a root has no owner in that snapshot, and a finished terminal on the path is passed through, never drawn as a live parent.
- A git repository made inside a jj workspace (a clone, a submodule, a worktree) is read as itself: the one that begins lowest wins, and jj when they share a folder.
- `places.refresh()` may run in the background, and only for what can be seen: it writes nothing, and reads a folder again after 10 s at most often. `readChanges()` adds an operation to a jj repository, as `jj status` does: only when someone asks.
- Mind the 50 ms of a render. 80 full rows take 10.

## Not as in the plan (§4)

- `Pages` (the strip's half) is in `page.js`; `fonts.js`, `text.js`, `arm.js`, `kids.js`, `settings.js`, `kin.js` are new. `kin.js` settles ownership through finished terminals; `quota-hidden.js` and `sessions.js` also carry their window/scope helpers.
- `soft` is gone: a long detail already leaves the name what it can.
- `Page.root(el, width)` takes no `cx`. `segment()` takes `max`. `tool()` takes `align`, `zone`, `ring`.
- `floats.custom` takes `lists`, `key`, `opened`; `floats.open` a last argument, `byKeys`; `nav` options `leave`, `first`.
- The theme can't be changed with `app.theme` alone: both are dark, so it sets only the dark half and nothing
  happens on a light system. Write the name at the root of the layout (`"theme": "kanade-dark"`), as for the fonts.
- `quicklook()` of pane-map and `folder()` of the names aren't taken over; `topPane()` is new.
- `sizes().page`: the room above the first row of a page of the right column.
