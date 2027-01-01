// The column under its top: "Go to", the spaces, the foot. It reads Herdr, keeps what the person chose there, and does
// what the rows and the menus ask.
import { v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { agents, checking, machines, panes, run, setAgentOrder, setShared, shared, spaces, terminals, window } from "herdr";
import { Agents } from "./agents.js";
import { Arms } from "./arm.js";
import { listen, commands } from "./bus.js";
import { Fields } from "./fields.js";
import { Floats, tool } from "./float.js";
import { footRows, footState } from "./foot.js";
import { IconPicker } from "./icon-picker.js";
import { spaceIcon } from "./icon.js";
import { liveKids, openHelper, stopKid } from "./kids.js";
import { List, isBlock } from "./list.js";
import { newMenu } from "./menus.js";
import { Clock, QUICK, inOrder, movedTo, settleIcons, shellsOf, worldOf } from "./model.js";
import { hidden } from "./names.js";
import { Nav, toTerminal } from "./nav.js";
import { shortcut } from "./keys.js";
import { option } from "./options.js";
import { places } from "./repo.js";
import { menuSlot, rowHeight } from "./row.js";
import { itemOf } from "./rows.js";
import { sizes, zoom } from "./sizes.js";
import { palette } from "./theme.js";
import { everyMinute } from "./time.js";
import { NARROW, foldName, isMac, toBody, toTop } from "./top.js";
import { ANY, agentOrder, spaced, steady, treeOf } from "./tree.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./list.js").Item} Item @typedef {import("./tree.js").Row} Row */
/** @typedef {import("./model.js").Space} Space @typedef {import("./model.js").Tab} Tab @typedef {import("./model.js").Helper} Helper @typedef {import("./model.js").World} World */
/** A change asked for in the column, let through while its rows are held: until it is seen, or too late. @typedef {{ key: string, seen(world: World): boolean, until: number }} Wait */

const ICONS = "kanade.spaceIcons", FOLDS = "folds";
/** ms: how long something asked for can take; a tab shown, before what stands over it; how long to try to scroll. */
const LATE = 3000, SOON = 80, TRYING = 1000;
/** ms: between two looks at the repositories. */
const LOOK = 15_000;
/** Around "Go to", and around the foot. */
const ABOVE = 3, BELOW = 11, APART = 10, END = 8, PLUS = 34;

export class Column {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.floats = new Floats(cx); this.fields = new Fields(); this.arms = new Arms(); this.clock = new Clock();
    this.icons = new IconPicker(cx, this, { label: "Space icon", valid: id => Boolean(this.spaceAt(id)), current: id => this.iconOf(id), write: (id, name) => this.setIcon(id, name) });
    const { floats, fields } = this;
    this.go = new List({ id: "go", floats }); this.list = new List({ id: "spaces", floats, fields }); this.foot = new List({ id: "foot", floats });
    this.nav = new Nav(cx, () => [this.go, this.list, this.foot], { floats, fields, width: 272, first: e => e.keystroke === "up" && this.above() });
    this.agents = new Agents(() => floats.call(() => {}));
    /** What was unfolded or folded by hand, by row: of the foot too. @type {Record<string, boolean>} */ this.open = this.folds();
    /** Idle-only disclosures never change the saved space folds. @type {Set<string>} */ this.showIdle = new Set();
    this.rail = false;
    /** @type {World} */ this.world = { spaces: [], machines: [] };
    /** What was last drawn. @type {Row[]} */ this.rows = [];
    /** Those that stay while the pointer is here. @type {Row[] | null} */ this.held = null;
    /** Rows whose own rows may change, once. @type {Set<string>} */ this.free = new Set();
    /** Rows that may go. @type {Set<string>} */ this.dropped = new Set();
    /** @type {Wait[]} */ this.waits = [];
    /** @type {Item[]} */ this.low = [];
    this.sign = ""; this.lowSign = "";
    /** The row being written. @type {string | null} */ this.editing = null; this.byMouse = false;
    /** An order asked for, before Herdr has it. @type {{ kind: "space" | "tab", group: string, ids: string[], until: number } | null} */ this.order = null;
    /** @type {string | null} */ this.lifted = null;
    /** Agent under the pointer, and the visible keyboard ring. @type {string | null} */ this.hovered = null;
    /** @type {string | null} */ this.ring = null;
    /** Pointer in the scrolling viewport; blank lines held above it, by tab. @type {number | null} */ this.pointerY = null;
    /** @type {Set<string>} */ this.gaps = new Set();
    /** The current row as last drawn. @type {{ front: string, seen: boolean, offset: number }} */ this.was = { front: "", seen: false, offset: 0 };
    /** Until when it is still to be brought in sight. */ this.due = 0;
    this.agentSign = "";
    /** The folders last looked at. */ this.folders = "";
    listen(cx, toBody, (_, cx) => { this.nav.focus("go"); cx.notify(); });
    commands(cx, { focus: () => this.nav.focus() });
    everyMinute(cx, () => window()?.visible !== false);
    cx.timer.every(LOOK, () => this.glance(true));
  }

  /* ---------- what is there ---------- */

  read() {
    const live = terminals() ?? [], now = Date.now(), { order } = this;
    const world = worldOf({ spaces: spaces(), panes: panes(), agents: agents(), terminals: live, kids: liveKids(live.filter(t => t.state === "live").map(t => t.address)), shells: shellsOf(shared(QUICK)), machines: machines() ?? [], clock: this.clock, now });
    if (!order) return this.world = world;
    const list = order.kind === "space" ? world.spaces : world.spaces.find(space => space.id === order.group)?.tabs ?? [], among = list.map(x => x.id).filter(id => order.ids.includes(id));
    if (among.join() === order.ids.filter(id => among.includes(id)).join() && order.until < Infinity || now > order.until) this.order = null;
    else if (order.kind === "space") world.spaces = inOrder(world.spaces, order.ids);
    else for (const space of world.spaces) if (space.id === order.group) space.tabs = inOrder(space.tabs, order.ids);
    return this.world = world;
  }
  spaceAt(/** @type {string} */ id) { return this.world.spaces.find(space => space.id === id) ?? null; }
  tabAt(/** @type {string} */ id) { for (const space of this.world.spaces) for (const tab of space.tabs) if (tab.id === id) return { space, tab }; return null; }
  helperAt(/** @type {string} */ id) { for (const space of this.world.spaces) for (const tab of space.tabs) for (const helper of tab.helpers) if (helper.id === id) return { space, tab, helper }; return null; }

  /** @param {string} id */
  iconOf(id) { return spaceIcon(id, /** @type {any} */ (shared(ICONS)), this.world.spaces.map(space => space.id)); }
  /** @param {string} id @param {string} name */
  setIcon(id, name) { setShared(ICONS, { ...settleIcons(shared(ICONS), this.world.spaces.map(space => space.id)), [id]: name }); }

  /* ---------- the rows ---------- */

  /** @param {Context} cx */
  render(cx) {
    const { nav, go, list, foot, floats } = this, s = sizes(), rail = this.rail = nav.width < NARROW, world = this.read(), width = nav.width;
    this.settle(world, cx);
    this.rows = this.arrange(world);
    const items = this.rows.map(row => itemOf(row, this)), at = nav.at(list, items);
    const quiet = rail || list.hand?.on || this.editing;
    this.ring = !quiet && at?.ring ? at.key : null;
    if (quiet || !nav.inside) this.hovered = this.pointerY = null;
    const before = this.ring && list.slots.get(this.ring)?.h;
    this.peeks(items);
    list.set(items);
    go.set([rail && isMac() && { key: "fold", icon: "panel-left", name: foldName(true), title: foldName(true), act: () => { run("kanade-core.fold"); } }, this.goRow()]);
    foot.set(this.footItems());
    this.glance();

    const top = ABOVE + go.height + BELOW, low = Math.min(foot.height, Math.floor((nav.height + s.top) * s.footShare)), tall = Math.max(0, nav.height - top - END - (low ? low + APART : 0));
    this.follow(tall, cx);
    // The repository may have arrived after the arrow key already revealed the first line.
    if (this.ring && before === s.row && list.slots.get(this.ring)?.h === s.row + s.line) list.reveal(this.ring);
    const head = div().relative().w_full().h(top).flex_none().pt(ABOVE).child(div().w(rail ? width : width - PLUS).child(go.draw(cx, { width: rail ? width : width - PLUS, rail })));
    if (!rail) head.child(div().absolute().right(14).top(ABOVE + 1).child(tool({ id: "plus", icon: "plus", name: "New terminal, agent or space", floats, align: "right", act: cx => floats.open(cx, "plus", newMenu(this)) })));
    const body = list.scroll(cx, { width, height: tall, here: true, rail });
    if (nav.inside || this.ring) body.on_window_mouse_move((e, cx) => this.track(e, cx));
    return nav.attach(v_flex().size_full().bg(palette().chrome).child(head)
      .child(body)
      .child(div().flex_none().mt(low ? APART : 0).child(foot.scroll(cx, { width, height: low, rail }))));
  }

  /** @returns {import("./row.js").RowSpec} */
  goRow() {
    const open = (/** @type {Context} */ cx) => this.go.menu(cx, "go", true), keys = shortcut("kanade-core.go");
    return { key: "go", icon: "search", name: "Go to", say: "Go to a tab, a file or a command", title: keys ? `Go to, ${keys}` : "Go to", act: () => { run("kanade-core.go"); }, menu: () => newMenu(this), keys: { n: open, right: open } };
  }

  /** The pointer is in the column, or something there isn't finished. */
  get busy() { return this.nav.inside || this.floats.isOpen() || Boolean(this.list.hand) || Boolean(this.fields.active()) || this.editing !== null; }

  /** @param {World} world @returns {Row[]} */
  arrange(world) {
    const { rail, open } = this, tabs = option("tabs"), helpers = option("helpers"), sign = `${rail} ${tabs} ${helpers}`, now = Date.now();
    // Another way to show them all is no news from elsewhere.
    if (sign !== this.sign || !this.busy) { this.held = null; this.dropped.clear(); this.waits = []; }
    else if (!this.held && this.rows.length) this.held = this.rows;
    this.sign = sign;
    this.waits = this.waits.filter(wait => now < wait.until);
    const seen = this.waits.filter(wait => wait.seen(world)), free = new Set([...this.free, ...seen.map(wait => wait.key)]), { held, dropped } = this;
    this.waits = this.waits.filter(wait => !seen.includes(wait)); this.free.clear();
    const built = treeOf(world, { rail, tabs, helpers, open, showIdle: this.showIdle, held: held && new Map(held.map(row => [row.key, row])), free });
    // Once there is nothing left to fold back, the next idle agent starts hidden again.
    if (this.showIdle.size) this.showIdle = new Set(built.flatMap(row => row.space && row.idle?.action === "hide" ? [row.space.id] : []));
    const rows = held && !this.order ? steady(held, built, { free, dropped }) : built;
    if (held) this.held = rows;
    return spaced(rows, rail);
  }

  /** A key can silence hover leaves. Release even over a non-agent, a margin or the foot.
   * @param {import("gpui-kit").MouseMoveEvent} e @param {Context} cx */
  track({ local_position }, cx) {
    const { list } = this, z = zoom(), x = local_position.x / z, y = local_position.y / z;
    this.pointerY = x >= 0 && x < list.width && y >= 0 && y < (list.view?.height ?? 0) ? y : null;
    if (this.pointerY === null && this.hovered) this.hover(this.hovered, false, cx);
    for (const key of this.gaps) {
      const slot = list.slots.get(key);
      if (!slot || this.pointerY === null || y + list.offset < slot.y + slot.h) { cx.notify(); break; }
    }
  }

  /** Collapse the old peek immediately, but leave its space above the pointer. Add the gap
   * before the following item so neither row's name or actions are recentered. @param {Item[]} items */
  peeks(items) {
    const { list, hovered, ring, pointerY, gaps, nav } = this, s = sizes();
    const pointed = list.hand?.key ?? hovered;
    const y = pointerY !== null ? pointerY + list.offset : pointed ? list.slots.get(pointed)?.y : undefined;
    const hold = nav.inside && !list.hand?.on && !(nav.keyboard && list.wanted);
    this.gaps = new Set();
    items.forEach((item, i) => {
      if (isBlock(item)) return;
      if (item.key !== hovered && item.key !== ring) item.peek = undefined;
      const next = items[i + 1];
      if (!hold || item.peek || !next || y === undefined) return;
      const old = list.slots.get(item.key);
      if (!old || y < old.y + s.row || !(gaps.has(item.key) || ("peek" in old.item && old.item.peek))) return;
      this.gaps.add(item.key);
      next.gap = (next.gap ?? 0) + s.line;
    });
  }

  /** A late leave from the previous row must not close the new one. @param {string} key @param {boolean} inside @param {Context} cx */
  hover(key, inside, cx) {
    if (inside && (this.list.hand?.on || this.editing)) return;
    if (inside === (this.hovered === key)) return;
    this.hovered = inside ? key : null;
    cx.notify();
  }

  /** Folders shown beside names, in pointer tooltips, or under a focused agent. @returns {import("./repo.js").Place[]} */
  inSight() {
    const { inside } = this.nav, beside = option("branch") === "beside";
    if (checking() || this.rail || window()?.visible === false || !(inside || beside || this.ring)) return [];
    const ready = new Set(this.world.machines.filter(m => m.layout === "ready").map(m => m.name));
    return this.rows.flatMap(({ key, kind, gone, space, tab }) => gone || !space || (space.machine && !ready.has(space.machine)) ? []
      : kind === "space" && (inside || beside) ? [{ dir: space.folder, on: space.machine }]
      : kind === "tab" && (inside || (key === this.ring && tab?.lead?.status)) ? [{ dir: tab?.lead?.cwd, on: space.machine }] : []);
  }
  /** Reads where they are, when they aren't those last looked at, or from time to time. @param {boolean} [again] */
  glance(again = false) {
    const list = this.inSight(), sign = JSON.stringify(list);
    if (!again && sign === this.folders) return;
    this.folders = sign;
    if (list.length) places.refresh(list).then(changed => { if (changed) this.floats.call(() => {}); });
  }

  /** The foot is another's: while the pointer is here its rows stay too, unless one was unfolded, or a quota was hidden or shown — an explicit choice is never held, folded or not. */
  footItems() {
    const state = footState(this), now = /** @type {Item[]} */ (footRows(this, state)), { sign } = state;
    const items = this.nav.inside && sign === this.lowSign ? this.low.map(was => now.find(item => item.key === was.key) ?? was) : now;
    this.lowSign = sign; this.low = items;
    // Folded, it says the rest in its tooltips; a press unfolds the column.
    return this.rail ? items.flatMap(/** @returns {Item[]} */ item => isBlock(item) || item.lv ? [] : [{ ...item, unfold: undefined, acts: undefined, title: item.title ?? [item.name, item.detail].filter(Boolean).join(", "), act: () => { run("kanade-core.fold"); } }]) : items;
  }

  /** What has to be told to others, when it changed. @param {World} world @param {Context} cx */
  settle(world, cx) {
    if (checking()) return;
    const order = agentOrder(world, agents().map(a => a.address)), sign = order.join();
    if (sign !== this.agentSign) { this.agentSign = sign; setAgentOrder(order); }
    const kept = shared(ICONS), ids = world.spaces.map(space => space.id);
    if (ids.length && settleIcons(kept, ids) !== kept) cx.timer.after(0, () => { const kept = shared(ICONS), next = settleIcons(kept, ids); if (next !== kept) setShared(ICONS, next); });
  }

  /** The current row comes in sight when another becomes it, and stays there when others come above it or there is less room; never under the pointer, nor against the wheel. @param {number} tall @param {Context} cx */
  follow(tall, cx) {
    const { list, was } = this, front = this.rows.find(row => row.front)?.key, slot = front && list.slots.get(front);
    if (!front || !slot || tall <= 0) return;
    const { offset } = list, top = Math.max(0, Math.min(offset, list.height - tall)), seen = slot.y >= top && slot.y + slot.h <= top + tall;
    if (front !== was.front || (was.seen && offset === was.offset)) this.due = Infinity;
    this.was = { front, seen, offset };
    if (seen) this.due = 0;
    if (!this.due || this.busy) return;
    // A list not laid out yet doesn't scroll: for a moment, it is asked again.
    if (this.due === Infinity) this.due = Date.now() + TRYING;
    if (Date.now() > this.due) { this.due = 0; return; }
    list.reveal(front, "middle");
    cx.timer.after(SOON, cx => { if (this.due) cx.notify(); });
  }

  /** From the first row, up goes to the top. */
  above() {
    const { cursor } = this.nav, first = this.nav.stops()[0];
    if (!cursor || !first || cursor.key !== first.key || cursor.list !== first.list.id) return false;
    this.nav.keyboard = false;
    toTop.send(null);
    return true;
  }

  /* ---------- what the person does ---------- */

  /** @returns {Record<string, boolean>} */
  folds() { try { const kept = JSON.parse(localStorage.getItem(FOLDS) ?? "{}"); return kept && typeof kept === "object" && !Array.isArray(kept) ? kept : {}; } catch { return {}; } }

  /** Folds or unfolds a row: at once, wherever the pointer is. `on` null: as if it had never been touched. `of`: the row it changes, when it is another. @param {string} key @param {boolean | null} on @param {Context} cx @param {string} [of] */
  fold(key, on, cx, of = key) {
    if (key.startsWith("s-")) this.showIdle.delete(key.slice(2));
    if (on === null) delete this.open[key]; else this.open[key] = on;
    if (!on) delete this.open[`${key}-all`];
    this.free.add(of);
    // Spaces and machines stay as they were left; a tab's sub-agents come and go.
    const kept = Object.entries(this.open).filter(([key]) => /^[sm]-/.test(key)).slice(-200);
    try { localStorage.setItem(FOLDS, JSON.stringify(Object.fromEntries(kept))); } catch { /* Only until the next start. */ }
    cx.notify();
  }

  /** Already in the tree? Move the ring from tab to tab, never select one for the person.
   * @param {string} id @param {Context} cx */
  idleTabs(id, cx) {
    const key = `s-${id}`, idle = this.rows.find(row => row.key === key && !row.gone)?.idle;
    if (this.rail || !idle) return;
    if (idle.action === "find") {
      const current = idle.keys.indexOf(this.nav.cursor?.key ?? "");
      this.nav.focus(idle.keys[(current + 1) % idle.keys.length]);
    } else {
      if (idle.action === "show") this.showIdle.add(id); else this.showIdle.delete(id);
      // Only these tabs may come or go. A change to a sibling still waits for the pointer to leave.
      for (const tab of idle.keys) this.free.add(`idle:${tab}`);
    }
    cx.notify();
  }

  /** @param {string} key @param {(world: World) => boolean} seen */
  wait(key, seen) { this.waits.push({ key, seen, until: Date.now() + LATE }); }
  /** @param {string} id */
  waitActive(id) { if (!this.spaceAt(id)?.active) this.wait(`s-${id}`, world => Boolean(world.spaces.find(space => space.id === id)?.active)); }
  /** @param {string} id */
  waitTab(id) { const were = new Set(this.spaceAt(id)?.tabs.map(tab => tab.id)); this.wait(`s-${id}`, world => Boolean(world.spaces.find(space => space.id === id)?.tabs.some(tab => !were.has(tab.id)))); }

  /** @param {Space} space @param {Context} cx */
  showSpace(space, cx) {
    // Folded, a space can't say which of its tabs waits: a press goes there.
    const asks = this.rail && space.tabs.find(tab => tab.all === "blocked");
    if (asks) { this.showTab(asks, cx); return; }
    this.waitActive(space.id);
    run("space.select", { id: space.id });
    this.leave(cx);
  }
  /** @param {Tab} tab @param {Context} cx */
  showTab(tab, cx) { this.waitActive(tab.space); run("tab.select", { id: tab.id }); this.leave(cx); }
  /** The keyboard goes to the terminal shown, once it is. @param {Context} cx */
  leave(cx) { this.nav.keyboard = false; cx.timer.after(SOON, () => toTerminal()); }

  /** The creation menu of one space, at its row: the row's own menu slot, as `List.menu` places it. @param {string} id @param {Context} cx @param {string} key @param {boolean} [byKeys] */
  openNewFor(id, cx, key, byKeys = false) {
    const item = this.list.item(key);
    if (!item || !this.spaceAt(id)) return;
    const s = sizes(), x = (item.lv ?? 0) * s.x.level;
    this.floats.open(cx, menuSlot(this.list.rowId(key)), newMenu(this, id), { x: s.x.name - s.x.inset + (byKeys ? 0 : Math.max(0, this.list.width - s.x.name - x - s.float.menu)), y: rowHeight(item, s) - 1 }, byKeys);
  }
  /** @param {Space} space @param {string[] | null} argv @param {Context} cx */
  newTab(space, argv, cx) { const now = this.spaceAt(space.id); if (!now) return; this.waitTab(now.id); run("tab.new", { space: now.id, ...(argv && { argv }) }); this.leave(cx); }
  /** @param {string | null} machine @param {Context} cx @param {string[] | null} [argv] */
  newSpace(machine, cx, argv = null) {
    const were = new Set(this.world.spaces.map(space => space.id));
    this.wait(ANY, world => world.spaces.some(space => !were.has(space.id)));
    run("space.new", { machine: machine ?? "", ...(argv && { argv }) });
    this.leave(cx);
  }

  /** @param {Tab} tab @param {Context} cx */
  closeTab(tab, cx) {
    const now = this.tabAt(tab.id);
    if (!now) return;
    // At once, ordinarily. Never `confirmed`: were this the space's last tab by the time Herdr acts, it asks
    // before the space goes too — that answer is the one warning, with no second press on top of it. A tab
    // known to be last is not dropped yet, in case the answer is refused.
    if (now.space.tabs.length > 1) this.dropped.add(`t-${tab.id}`);
    run("tab.close", { id: tab.id });
    cx.notify();
  }
  /** @param {Space} space @param {Context} cx */
  closeSpace(space, cx) { this.dropped.add(`s-${space.id}`); run("space.close", { id: space.id, confirmed: true }); cx.notify(); }

  /** Its terminal, over the rest, or its conversation to read. @param {Helper} helper @param {Context} _cx */
  look(helper, _cx) { openHelper(helper); }
  /** @param {Helper} helper @param {Context} cx */
  stop(helper, cx) { this.dropped.add(`h-${helper.id}`); if (helper.address) run("terminal.kill", { terminal: helper.address }); else if (helper.kid) stopKid(helper.kid); cx.notify(); }
  /** Gives a terminal without a pane a tab, in the space of the tab it belongs to. @param {string} terminal @param {string} key @param {Tab} tab @param {Context} cx */
  keep(terminal, key, tab, cx) {
    this.dropped.add(key); this.waitTab(tab.space);
    // Herdr keeps it in the space shown.
    if (!this.spaceAt(tab.space)?.active) run("space.select", { id: tab.space });
    run("terminal.keep", { terminal, place: "tab" });
    this.leave(cx);
  }
  /** @param {Tab} tab @param {Context} cx */
  showQuick(tab, cx) { this.showTab(tab, cx); cx.timer.after(2 * SOON, () => { run("kanade-quick.toggle"); }); }

  /** An action by its key: twice, as under the pointer. @param {string} key @param {string} id @param {Context} cx */
  twice(key, id, cx) {
    const item = this.list.item(key), act = item && !isBlock(item) ? item.acts?.find(act => act.id === id) : null;
    if (act && this.list.arms.press(`${key}/${id}`, cx)) act.act(cx);
  }

  /* ---------- a name ---------- */

  /** @param {string} key @param {Context} cx */
  rename(key, cx) { if (this.rail) return; this.byMouse = !this.nav.keyboard; this.editing = key; this.list.reveal(key); cx.notify(); }
  /** Emptied, a name goes back to the one Herdr gives. @param {string} key @param {{ name: string, named: boolean }} of @param {string} shown @returns {import("./row.js").Edit | null} */
  editOf(key, of, shown) {
    if (this.editing !== key) return null;
    // A name that is hidden isn't written there either: left empty, it stays.
    const secret = hidden(), value = of.named && !secret ? of.name : "";
    return { value, hint: secret ? "Another name" : shown, label: "Name", save: (text, _stay, cx) => {
      this.editing = null;
      const name = text?.trim();
      if (name !== undefined && name !== value) run(key.startsWith("s-") ? "space.rename" : "tab.rename", { id: key.slice(2), name });
      if (this.byMouse) this.leave(cx);
      cx.notify();
    } };
  }

  /* ---------- an order ---------- */

  /** Those a row can go between: the spaces of its computer, the tabs of its space. @param {"space" | "tab"} kind @param {string} group */
  among(kind, group) { return kind === "space" ? this.world.spaces.filter(space => (space.machine ?? "") === group).map(space => space.id) : this.spaceAt(group)?.tabs.map(tab => tab.id) ?? []; }
  /** @param {"space" | "tab"} kind @param {string} id @param {string} group */
  dragOf(kind, id, group) {
    const drag = {
      start: () => { this.lifted = `${kind} ${group}`; this.order = { kind, group, ids: this.among(kind, group), until: Infinity }; },
      over: (/** @type {string} */ key, /** @type {boolean} */ below) => { if (this.order) this.order.ids = movedTo(this.order.ids, id, key.slice(2), below); },
      end: (/** @type {boolean} */ ok, /** @type {Context} */ cx) => { this.lifted = null; if (ok && this.order) this.place(kind, id, group, this.order.ids); else this.order = null; this.leave(cx); },
    };
    const move = (/** @type {-1 | 1} */ by, /** @type {Context} */ cx) => {
      const ids = this.among(kind, group), other = ids[ids.indexOf(id) + by];
      if (other) this.place(kind, id, group, movedTo(ids, id, other, by > 0));
      cx.notify();
    };
    return { drag, move, drop: this.lifted === `${kind} ${group}` };
  }
  /** @param {"space" | "tab"} kind @param {string} id @param {string} group @param {string[]} ids */
  place(kind, id, group, ids) {
    const before = kind === "space" ? spaces().findIndex(space => (space.machine ?? "") === group) : 0;
    this.order = { kind, group, ids, until: Date.now() + LATE };
    run(kind === "space" ? "space.move" : "tab.move", { id, index: before + ids.indexOf(id) + 1 });
  }
}
