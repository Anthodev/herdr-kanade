// kanade-pane: the head of each pane, and the menu of a right click in a terminal. Lot 4.
//
// Places    the head of `main`'s panes, 36 px: props { part: "head", pane, terminal }, one copy for each pane.
//           `terminal_menu` of the layout: props { tab: "pane", target: { pane, terminal }, overlay }, sized by mod.json:
//           as high as its rows, up to that height
// Commands  none: a hidden pane doesn't hear them
// Writes    nothing shared
// Reads     panes(), terminals(), kanade.kids (kids.js); layout(), to know which column is away: the window's buttons and
//           the one of the right column are here when that one is (kanade-strip has them when it is open), the one of the
//           left column when that one is hidden without its rail. The agents' own files, never written: context.js. The
//           repository of the pane (repo.js): as the pointer comes on the head, and when its menu opens
// Files     main.js; menu.js (both menus), facts.js, links.js, equalize.js; corner.js (the buttons, and in which pane);
//           context.js (when the gauge is read), context-io.js, locate.js, agent-*.js (one by agent); licenses/ here
import { View, div } from "gpui-kit";
import { checking, closeOverlay, focused, home, panes, props, run, terminals, window } from "herdr";
import { Arms } from "./arm.js";
import { kidSnapshot } from "./kids.js";
import { ContextReader, contextGauge, shareText } from "./context.js";
import { makeIo } from "./context-io.js";
import { away, cornerButtons, places, roomFor } from "./corner.js";
import { folderOf, nameOf, paneState } from "./facts.js";
import { Floats } from "./float.js";
import { gauge } from "./gauge.js";
import { List } from "./list.js";
import { changesOf, headRows, linksFor, lookAt, spaceOf, terminalRowsOf, whereOf } from "./menu.js";
import { fade } from "./motion.js";
import { hidden, names } from "./names.js";
import { Nav } from "./nav.js";
import { menuSlot } from "./row.js";
import { sizes } from "./sizes.js";
import { textWidth } from "./text.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("herdr").PaneInfo} Pane */
/** Narrower than that, the folder is in the tooltip. A name cut shorter than FEW px, beside the buttons, says nothing. The press that closes a menu must not open it again. */
const NARROW = 300, FEW = 40, SAME_PRESS = 300;
const KEY = "pane";

/** A head has one row: once its menu is gone, the keyboard goes to the terminal under it. */
class HeadFloats extends Floats { back() { run("pane.focus", { pane: props()?.pane }); } }

class Head {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.arms = new Arms(); this.floats = new HeadFloats(cx, { onClose: () => this.arms.drop() });
    this.list = new List({ id: "head", zone: "sheet", floats: this.floats });
    this.nav = new Nav(cx, () => [this.list], { floats: this.floats, width: 600, height: 36, leave: () => { run("pane.focus", { pane: props()?.pane }); } });
    /** Whether the menu has a row for the repository, what changed there, and for which menu that was asked. */ this.repo = false; this.changes = ""; this.asked = 0;
    /** The folder last looked at while the pointer was here. */ this.folder = "";
    /** The panes, as they were when their places were last asked. */ this.shape = "";
    this.context = checking() ? null : new ContextReader(makeIo((ms, f) => cx.timer.after(ms, f)), { onScreen: () => this.onScreen() });
    this.unfollow = checking() ? () => {} : places.follow(cx);
  }
  close() { this.context?.close(); this.unfollow(); }

  /** @returns {Pane | undefined} */
  pane() { return panes().find(p => p.pane === props()?.pane); }
  onScreen() { return window()?.visible !== false && focused()?.tab === this.pane()?.tab; }

  /** Which corners of the window this pane holds, with nothing beside it. @param {Pane | undefined} pane @param {Context} cx */
  corners(pane, cx) {
    const left = away("sidebar"), right = away("right");
    if (!pane || (!left && !right)) { this.shape = ""; return { left: false, right: false }; }
    const own = () => panes().filter(p => p.tab === pane.tab), members = own(), machine = spaceOf(pane)?.machine ?? null, zoomed = members.some(p => p.zoomed);
    if (right) {
      // Its width too: panes put side by side, then one above the other, keep their order.
      const shape = members.length > 1 && !zoomed ? [members.map(p => p.pane), Math.round(this.nav.width)].join() : "";
      if (shape && shape !== this.shape) places.stir(cx, own, machine);
      this.shape = shape;
    }
    return { left: left && (pane.zoomed || (!zoomed && members[0]?.pane === pane.pane)), right: right && places.top(members, machine).pane === pane.pane };
  }

  /** @returns {import("./float.js").MenuSpec} */
  menu() {
    const pane = this.pane(), { floats, arms } = this;
    arms.drop(); this.changes = ""; this.repo = whereOf(pane) !== null; this.asked++;
    if (pane?.cwd) this.ask(pane);
    return { label: names("label", nameOf(pane), pane?.program?.name), rows: m => headRows({ ...m, arms, go: f => cx => { floats.close(cx); f(cx); } }, pane?.pane ?? "", { share: this.context?.share ?? null, repo: this.repo, changes: this.changes }) };
  }
  /** @param {Pane} pane */
  ask(pane) {
    const { floats, asked } = this;
    lookAt(pane).then(changed => { if (changed) floats.call(() => {}); });
    changesOf(pane).then(text => { if (text && asked === this.asked) floats.call(() => { this.changes = text; }); });
  }
  /** Before the menu is asked for: it then opens with its row. @param {Pane | undefined} pane */
  glance(pane) {
    const folder = this.nav.inside && !checking() ? pane?.cwd ?? "" : "";
    if (folder !== this.folder && pane && folder) lookAt(pane);
    this.folder = folder;
  }

  /** Under the head, where its words begin. @param {Context} cx @param {number} left */
  open(cx, left) {
    const { floats } = this, slot = menuSlot(this.list.rowId(KEY)), s = sizes();
    if (floats.closed.slot === slot && Date.now() - floats.closed.when < SAME_PRESS) return;
    run("pane.focus", { pane: props()?.pane });
    floats.open(cx, slot, this.menu(), { x: 8 - s.x.inset - left, y: s.head + 4 }, this.nav.keyboard);
  }

  /** @param {Context} cx */
  render(cx) {
    const { nav, list, context } = this, s = sizes(), pane = this.pane(), at = this.corners(pane, cx), room = roomFor(at, s), width = Math.max(0, nav.width - room.left);
    context?.see(pane, cx); this.glance(pane);
    const front = Boolean(pane?.focused), alone = !pane || pane.zoomed || panes().filter(p => p.tab === pane.tab).length < 2, share = context?.share ?? null;
    // Among splits, the focused head is tinted and ruled at the top: clear of the gauge at its foot and of the corner
    // buttons, which stand at the centre. Alone or zoomed there is one head only, so it stays plain.
    const lit = front && !alone, ground = lit ? palette().selected : palette().background;
    const folder = hidden() ? names("path", pane?.cwd, spaceOf(pane)?.name) : folderOf(pane?.cwd, home()), narrow = width - room.right < NARROW, name = names("label", nameOf(pane), pane?.program?.name), menu = (/** @type {Context} */ cx) => this.open(cx, room.left);
    // Beside the buttons: the name whole or long enough, else the icon alone, else nothing under them.
    const free = room.right ? width - room.right - 12 : Infinity, bare = free - s.x.name < Math.min(FEW, textWidth(name, s.text, { heavy: true })), tight = free < s.x.icon + 16;
    let state;
    if (pane?.terminal) {
      const snapshot = kidSnapshot(terminals());
      if (pane.status !== null || snapshot.blocked.has(pane.terminal)) state = paneState(pane, snapshot.terminals, snapshot.kids, panes());
    }
    list.set([{
      key: KEY, h: s.head, icon: tight ? undefined : pane?.program ?? (pane?.mod ? "blocks" : "terminal"), name: bare ? "" : name, head: true, quietDetail: true, ink: front || alone ? "front" : "rest", front, state,
      detail: narrow ? "" : folder, title: narrow || bare ? [name, folder].filter(Boolean).join(", ") : undefined, end: room.right ? room.right - s.x.end + 12 : 0,
      say: share === null ? bare ? name : undefined : `${name}, ${shareText(share)} of its context used`, act: menu, unfold: menu, open: false, menu: () => this.menu(),
    }]);
    const head = div().absolute().top(0).left(room.left).w(width).h(s.head);
    if (lit) head.child(div().id("pane-front").absolute().top(0).left(0).w(Math.max(0, width - room.right)).h(3).bg(palette().accent));
    head.child(list.draw(cx, { width, here: front }));
    const el = div().relative().size_full().overflow_hidden().bg(ground).child(head);
    const measure = contextGauge(share), wide = Math.max(0, width - s.x.icon - (room.right ? room.right + 12 : s.x.end));
    if (measure && wide > 0) el.child(fade(div().id("context").absolute().left(room.left + s.x.icon).bottom(0).w(wide).h(2)).child(gauge(measure, { id: "context/gauge", width: wide, notch: ground })));
    return nav.attach(el.children(cornerButtons(at)));
  }
}

/** Herdr draws the ground of this menu, its border and its corners. */
class TerminalMenu {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.arms = new Arms(); this.list = new List({ id: "menu", zone: "float" });
    /** @type {Record<string, boolean>} */ this.opened = {};
    this.nav = new Nav(cx, () => [this.list], { width: 288, leave: () => this.close() });
    this.links = checking() ? [] : linksFor(props().target);
    this.nav.handle.focus();
  }
  close() { closeOverlay(props()?.overlay); }
  /** @param {Context} cx */
  render(cx) {
    const { nav, list } = this;
    list.set(terminalRowsOf({ arms: this.arms, opened: this.opened, flip: (key, cx) => { this.opened[key] = !this.opened[key]; cx.notify(); }, go: f => cx => { this.close(); f(cx); } }, props().target, this.links));
    return nav.attach(div().w_full().h(list.height + 12).py(6).bg(palette().popover).child(list.draw(cx, { width: nav.width })));
  }
}

export default class PaneMod extends View {
  /** @param {any} _props @param {AsyncContext} cx */
  init(_props, cx) { this.view = props()?.target ? new TerminalMenu(cx) : new Head(cx); }
  /** @param {Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
  async close() { if (this.view instanceof Head) this.view.close(); }
}
