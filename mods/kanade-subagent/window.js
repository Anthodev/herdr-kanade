// The conversation of a sub-agent, to read: what it was asked, what it said, each of its tools on a line. It goes on by itself while the
// window is open. At the end, what comes keeps the end in sight; elsewhere, nothing moves under the reader's eyes.
import { div } from "gpui-kit";
import { TextView } from "gpui-base";
import { checking, closeOverlay, panes, props, run, shared, spaces, terminals, window } from "herdr";
import { stateOf } from "./bar.js";
import { Floats, plateOf } from "./float.js";
import { canStopKid, launch, openHelper, readKids, stopKid } from "./kids.js";
import { List, isBlock } from "./list.js";
import { afterLayout } from "./motion.js";
import { hidden, names } from "./names.js";
import { Nav } from "./nav.js";
import { AGENTS, logoOf } from "./sessions.js";
import { readTail } from "./sh.js";
import { codeFont, sizes } from "./sizes.js";
import { MOST, SPARE, Talk, clock, inert, parts } from "./talk.js";
import { palette } from "./theme.js";
import { machineOf, pathOf, privateDump } from "./words.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("./list.js").Item} Item @typedef {import("./talk.js").Entry} Entry @typedef {import("./row.js").Act} Act */

/** ms between two looks at the file: here, on another machine. */
const HERE = 1000, AWAY = 3000;
/** Bytes of its end that are read first; when no record ends there, once more. */
const TAIL = 512 << 10, LONG = 4 << 20;
/** Room left around for the shadow: an overlay cuts what leaves it. */
const EDGE = 20;
/** Under the head; px from the end that are still the end. */
const PAD = 6, NEAR = 24;
/** By what a tool does. @type {[RegExp, string][]} */
const TOOLS = [[/bash|shell|exec|command|terminal/i, "terminal"], [/edit|write|patch|replace/i, "file-pen"], [/grep|find|search|glob|^ls$/i, "search"], [/read|view|open/i, "file-text"], [/web|fetch|browser|http/i, "globe"], [/agent|task/i, "bot"], [/todo|plan/i, "list-todo"]];
const iconFor = (/** @type {string} */ name) => TOOLS.find(([like]) => like.test(name))?.[1] ?? "wrench";
const some = (/** @type {number} */ n, /** @type {string} */ one) => `${n} ${one}${n === 1 ? "" : "s"}`;

export class Conversation {
  /** @param {AsyncContext} cx */
  constructor(cx) {
    this.id = String(props()?.kid ?? ""); this.overlay = props()?.overlay;
    this.floats = new Floats(cx);
    this.head = new List({ id: "head", zone: "float", floats: this.floats });
    this.list = new List({ id: "talk", zone: "float" });
    this.nav = new Nav(cx, () => [this.head, this.list], { floats: this.floats, width: 560, height: 560, leave: () => this.close(), first: (e, cx) => this.key(e, cx) });
    /** As it was last published: it may leave the list before the window. @type {import("./kids.js").Kid | null} */ this.kid = null;
    this.live = false; this.talk = new Talk(); this.path = ""; this.from = 0; this.inode = ""; this.size = 0;
    /** What stands in the way of reading. @type {"" | "missing" | "unread"} */ this.trouble = ""; this.read = false; this.busy = false; /** Looks since it ended. */ this.after = 0; this.shut = false;
    /** Unfolded. @type {Set<number>} */ this.open = new Set();
    /** Heights, measured or guessed: List only keeps those of what it drew. @type {Map<string, number>} */ this.tall = new Map();
    this.follow = true; /** Only a word on why there is nothing. */ this.plain = true; /** How far the list went when it was last drawn. */ this.end = 0;
    const root = this.sync()?.root;
    if (checking() || !this.id) return;
    void this.look(cx);
    this.timer = cx.timer.every(root && machineOf(root) ? AWAY : HERE, cx => { if (window()?.visible !== false) void this.look(cx); });
  }
  close() { closeOverlay(this.overlay); }
  /** The window is gone. */
  end_() { this.shut = true; this.timer?.cancel(); }

  sync() {
    const kid = readKids().find(k => k.id === this.id);
    // A sub-agent of a terminal that closed is only kept in the list until the next look.
    this.live = Boolean(kid && terminals().some(t => t.address === kid.root && t.state === "live"));
    if (!this.live || !kid?.can.includes("stop") || !this.kid || launch(kid) !== launch(this.kid)) this.head.arms.drop();
    if (kid) {
      const old = this.kid?.source;
      this.kid = kid;
      const path = this.file();
      if (path !== this.path || old?.instance !== kid.source.instance || old?.birth !== kid.source.birth) {
        this.path = path; this.talk = new Talk(); this.from = 0; this.inode = ""; this.size = 0;
        this.read = false; this.trouble = ""; this.after = 0;
        this.tall.clear(); this.list.still(); this.open.clear(); this.follow = true;
      }
    }
    return kid;
  }
  /** Where it is written. */
  file() { const { source } = this.kid ?? {}; return pathOf(source?.file, ".jsonl") ?? pathOf(source?.output, ".output") ?? ""; }

  /** What was added to the file, if anything. @param {AsyncContext} cx */
  async look(cx) {
    const path = this.file(), on = this.kid ? machineOf(this.kid.root) : null;
    if (this.busy || this.shut || !path || this.after > 3 || (!this.live && privateDump(path))) return;
    this.busy = true;
    const talk = this.talk, birth = String(this.kid?.source.birth ?? "");
    let changed = !this.read;
    const was = this.trouble;
    try {
      let piece = await readTail(on, path, { from: this.from, inode: this.inode, most: TAIL, birth });
      // One record longer than all that was read.
      if (piece.missing === false && piece.again && piece.from > 0 && !/^\{.*\}$/m.test(piece.text)) piece = await readTail(on, path, { from: 0, inode: "", most: LONG, birth });
      if (this.shut || talk !== this.talk || (!this.live && privateDump(path))) return;
      if (piece.missing === true) this.trouble = "missing";
      else {
        this.trouble = "";
        if (piece.again && this.read && this.inode) { this.talk = new Talk(); this.tall.clear(); this.list.still(); this.open.clear(); this.follow = true; changed = true; }
        if (piece.again && piece.from > 0) this.talk.cut = true;
        this.from = piece.next; this.inode = piece.inode;
        if (piece.text && this.talk.add(piece.text)) changed = true;
      }
    } catch { if (talk !== this.talk) return; this.trouble = "unread"; } finally { this.busy = false; }
    this.read = true;
    if (!this.live) this.after++;
    if ((changed || this.trouble !== was) && !this.shut) cx.notify();
  }

  /* ---------- what can be done ---------- */

  /** To the terminal it works for. @param {Context} _cx */
  go(_cx) {
    const root = this.kid?.root ?? "", pane = panes().find(p => p.terminal === root), space = pane && spaces().find(s => s.tabs.some(tab => tab.id === pane.tab));
    this.close();
    if (!pane || !space) { openHelper({ address: root, kid: null }); return; }
    if (!space.active) run("space.select", { id: space.id });
    run("tab.select", { id: pane.tab }); run("pane.focus", { pane: pane.pane });
  }
  /** @returns {Act[]} */
  acts() {
    const { kid } = this;
    if (!kid) return [];
    /** @type {Act[]} */ const acts = this.live ? [{ id: "go", icon: "corner-down-left", name: "Show the agent it works for", act: cx => this.go(cx) }] : [];
    if (this.live && kid.can.includes("stop")) acts.push({ id: "stop", icon: "circle-stop", name: "Stop", sure: "Press again to stop it", act: () => { if (this.live && canStopKid(kid)) stopKid(kid); } });
    return acts;
  }
  /** @returns {import("./float.js").MenuSpec} */
  menu() {
    const path = this.file(), { arms } = this.head;
    arms.drop();
    return { label: "Sub-agent", rows: m => [
      ...this.acts().map(act => { const armed = arms.is(`menu/${act.id}`); return { key: act.id, icon: armed ? "check" : act.icon, name: armed && act.sure ? act.sure : act.name, act: (/** @type {Context} */ cx) => { if (!act.sure || arms.press(`menu/${act.id}`, cx)) m.go(act.act)(cx); } }; }),
      Boolean(path) && { key: "path", icon: "clipboard", name: "Copy the path of its file", act: m.go(cx => { cx.write_to_clipboard(path); }) },
      { key: "close", icon: "x", name: "Close", act: m.go(() => this.close()) },
    ] };
  }

  /** The arrows go from line to line; a message longer than the window is read on its way. @param {import("gpui-kit").KeyEvent} e @param {Context} cx */
  key({ keystroke }, cx) {
    const { list, nav } = this, view = list.view;
    if (!view || this.floats.isOpen()) return false;
    const by = (/** @type {number} */ px) => { const top = Math.max(0, Math.min(this.end, list.offset + px)); if (Math.abs(top - list.offset) < 1) return false; list.scrollTo(top); this.follow = top >= this.end - 1; cx.notify(); return true; };
    if (keystroke === "pageup" || keystroke === "pagedown" || keystroke === "space") { by((keystroke === "pageup" ? -1 : 1) * (view.height - 40)); return true; }
    if (keystroke === "home") { list.scrollTo(0); this.follow = false; }
    if (keystroke === "end") { list.scrollTo(this.end); this.follow = true; }
    const slot = nav.cursor?.list === list.id ? list.slots.get(nav.cursor.key) : null, top = list.offset;
    if (!slot || !isBlock(slot.item) || slot.h <= view.height) return false;
    if (keystroke === "down" && slot.y + slot.h > top + view.height + 1 && slot.y < top + view.height) return by(60);
    if (keystroke === "up" && slot.y < top - 1 && slot.y + slot.h > top) return by(-60);
    return false;
  }

  /* ---------- what is drawn ---------- */

  /** @returns {import("./row.js").RowSpec} */
  headRow() {
    const { kid, talk } = this, p = kid && terminals().find(t => t.program?.key === kid.program)?.program, agent = AGENTS.find(a => a === kid?.program);
    const name = names("label", kid?.name ?? "Sub-agent", p?.name), type = kid?.type ? names("label", kid.type) : "", said = this.live ? "" : kid ? "ended" : "", acts = this.acts(), stop = acts.find(act => act.id === "stop");
    return {
      key: "head", h: sizes().head + 4, icon: p ?? (agent ? logoOf(agent) : "bot"), name, head: true, ink: "front", state: this.live ? stateOf(kid?.status) : null, pin: true, detail: [type, talk.model, said].filter(Boolean).join(" · "),
      say: ["Conversation", name, type, said].filter(Boolean).join(", "), acts: [...acts, { id: "close", icon: "x", name: "Close (Esc)", act: () => this.close() }], menu: () => this.menu(), keys: stop ? { delete: cx => { if (this.head.arms.press("head/stop", cx)) stop.act(cx); } } : undefined,
    };
  }

  /** Why there is nothing to read; "" when there is. @returns {[string, string] | null} */
  why() {
    const { kid, live, talk } = this;
    if (!kid) return ["This sub-agent isn’t there any more", "It ended before its conversation was opened."];
    if (!this.file()) return ["Its conversation can’t be read", live ? "Its agent doesn’t say where it is written. It shows here as soon as it does." : "Its agent never said where it was written."];
    if (hidden()) { const tools = talk.entries.filter(e => e.kind === "tool").length; return ["What was said is hidden with the names", `${some(talk.entries.length - tools, "message")}, ${some(tools, "tool call")}`]; }
    if (talk.entries.length) return null;
    if (!this.read) return ["Reading…", ""];
    if (this.trouble === "unread") return ["Its conversation can’t be read", machineOf(kid.root) ? "The other computer didn’t answer. It is asked again." : "Its file can’t be opened."];
    return live ? ["Nothing written yet", "What it says shows here as it goes."] : ["It left no conversation", this.trouble === "missing" ? "Its file isn’t there any more." : "Nothing in its file is a message."];
  }

  /** @param {Entry} entry @returns {Item[]} */
  itemsOf(entry) {
    const { n, kind, at } = entry, s = sizes(), key = `e${n}`, open = this.open.has(n), time = clock(at);
    if (kind === "tool" || kind === "thinking") {
      const tool = kind === "tool", more = tool ? entry.args || entry.text : entry.text, flip = more ? (/** @type {Context} */ cx) => { if (!this.open.delete(n)) this.open.add(n); cx.notify(); } : undefined, going = tool && !entry.done && this.live;
      /** @type {Item} */ const row = { key, icon: tool ? iconFor(entry.name) : "lightbulb", name: tool ? [entry.name, entry.hint].filter(Boolean).join("  ") : `Thinking  ${entry.text.slice(0, 120).replace(/\s+/g, " ")}`, ink: tool ? "rest" : "low", detail: entry.failed ? "failed" : going ? "running" : time,
        say: tool ? `${entry.name}, ${entry.hint}${entry.failed ? ", failed" : going ? ", running" : ""}` : "Thinking", title: tool ? [entry.name, entry.hint, time].filter(Boolean).join(", ") : "", act: flip, unfold: flip, open: more ? open : undefined };
      return open && more ? [row, { key: `${key}/more`, draw: () => tool ? this.back(entry) : this.sheet().text_color(palette().muted).child(entry.text) }] : [row];
    }
    return [{ key, gap: 4, keys: {}, say: entry.text.slice(0, 400), draw: () => this.message(entry, s) }];
  }
  sheet() { const s = sizes(); return div().w_full().pt(2).pb(8).pl(s.x.name).pr(s.x.end).text_size(s.text).line_height(`${s.line}px`); }
  /** What a tool was given, and what it gave back. @param {Entry} entry */
  back({ args, text, failed }) {
    const p = palette(), mono = codeFont(), part = (/** @type {string} */ said, /** @type {import("./color.js").Color} */ ink) => div().w_full().text_color(ink).child(said);
    return this.sheet().font_family(mono.family).text_size(mono.size).line_height(`${mono.line}px`).flex().flex_col().gap(6)
      .children([args && part(args, p.dim), text && part(text, failed ? p.foreground : p.muted)].filter(Boolean));
  }
  /** @param {Entry} entry @param {import("./sizes.js").Sizes} s */
  message({ n, kind, text }, s) {
    const p = palette(), asked = kind === "user", wrong = kind === "error";
    const el = div().relative().w_full().py(8).pl(s.x.name).pr(s.x.end + (asked ? 8 : 0)).text_size(s.text).line_height(`${s.line}px`).text_color(p.foreground);
    // What the sub-agent was asked stands on a ground of its own: the rest is its answer.
    if (asked) el.child(div().absolute().top(0).bottom(0).left(s.x.inset).right(s.x.inset).rounded(s.radius.row).bg(p.popover_hover));
    if (wrong) return el.child(div().absolute().left(s.x.bar).top(8 + (s.line - s.bar.full) / 2).w(s.bar.w).h(s.bar.full).rounded(s.radius.bar).bg(p.blocked)).child(text);
    // Someone else's text: no HTML, no picture, and a link only shows its address when copied.
    const mono = codeFont();
    return el.child(div().relative().w_full().flex().flex_col().gap(8).children(parts(text).map((part, i) => part.code
      ? div().w_full().px(10).py(6).rounded(s.radius.row).bg(p.background).font_family(mono.family).text_size(mono.size).line_height(`${mono.line}px`).child(part.text)
      : div().w_full().child(TextView.markdown(`m${n}/${i}`, inert(part.text)).raw_html(false).selectable(true).on_link_click((url, cx) => { cx.write_to_clipboard(url); })))));
  }

  /** @returns {Item[]} */
  items() {
    const why = this.why(), s = sizes();
    if (why) {
      const [first, then] = why;
      return [{ key: "why", draw: () => div().w_full().pt(10).pb(12).pl(s.x.icon).pr(s.x.end).text_size(s.text).line_height(`${s.line}px`).child(div().text_color(palette().muted).child(first)).child(div().text_size(s.small).text_color(palette().dim).child(then || " ")) }];
    }
    const { talk } = this;
    return [...(talk.cut ? [/** @type {Item} */ ({ key: "cut", icon: "ellipsis", name: "What came before isn’t shown", ink: "low" })] : []), ...talk.entries.flatMap(entry => this.itemsOf(entry))];
  }

  /** A guess of how high a block is, until it is drawn. @param {string} key @param {number} width */
  guess(key, width) {
    const s = sizes(), n = Number(key.slice(1).replace("/more", "")), entry = this.talk.entries[n - (this.talk.entries[0]?.n ?? 0)], text = key.endsWith("/more") ? `${entry?.args}\n${entry?.text}` : entry?.text ?? "";
    const across = Math.max(20, (width - s.x.name - s.x.end) / 7);
    return 16 + s.line * text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / across)), 0);
  }

  /** @param {Context} cx */
  render(cx) {
    if (!this.id) return div();
    this.sync(); shared("kanade.kids");
    const { nav, list, head, talk } = this, width = Math.max(0, nav.width - 2 * EDGE), tall = Math.max(0, nav.height - 2 * EDGE), { measured } = list;
    head.set([this.headRow()]);
    const room = Math.max(0, tall - head.height - 2 * PAD), top = list.offset;
    // Where the reader is: at the end, or on a line that must stay where it is.
    if (list.view && !list.going) this.follow = top >= this.end - NEAR;
    talk.trim(MOST + (this.follow ? 0 : SPARE));
    const eye = this.follow ? null : [...list.slots.values()].filter(slot => slot.until === undefined && slot.y + slot.h > top).sort((a, b) => a.y - b.y)[0], from = eye ? eye.y : 0;
    const items = this.items(), plain = items[0]?.key === "why";
    // What is hidden goes at once, without a fade.
    if (plain !== this.plain) { this.plain = plain; list.still(); }
    for (const item of items) if (isBlock(item) && item.key !== "why") { const h = measured.get(item.key); if (h !== undefined) this.tall.set(item.key, h); else measured.set(item.key, this.tall.get(item.key) ?? this.guess(item.key, width)); }
    list.set(items);
    this.end = Math.max(0, list.height - room);
    if (this.follow) { if (Math.abs(top - this.end) > 1) list.scrollTo(this.end); }
    else if (eye && !list.wanted && !list.mark) { const now = list.slots.get(eye.item.key); if (now && Math.abs(now.y - from) > 0.5) list.scrollTo(Math.max(0, Math.min(this.end, top + now.y - from))); }
    const plate = plateOf(div().relative().size_full().overflow_hidden()).role("dialog").accessibility_label("Conversation of a sub-agent")
      .child(head.draw(cx, { width })).child(div().w_full().h(1).bg(palette().border).mb(PAD - 1)).child(list.scroll(cx, { width, height: room }));
    return nav.attach(div().relative().size_full().p(EDGE).child(plate).child(afterLayout("born", cx => { nav.handle.focus(); cx.notify(); })));
  }
}
