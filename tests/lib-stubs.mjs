// Herdr, small enough for node: import this first, then lib/ by `await import()`. `host` is what Herdr would answer;
// an element keeps what it was told, so a test can look for it in the tree.
import { registerHooks } from "node:module";

export const host = globalThis.kanadeHost = {
  options: {}, shared: {}, runs: [], layout: null, keys: [], theme: null, settings: { ui_font_family: "Test", font_family: "Mono", zoom: 1 },
  files: {}, checking: false, fonts: ["Geist"], focused: { pane: "p1" }, spaces: [], timers: [],
};

const HERDR = `const h = globalThis.kanadeHost;
export const theme = () => h.theme, settings = () => h.settings, layoutOptions = () => h.options, layout = () => h.layout, keys = () => h.keys, fonts = () => h.fonts;
export const shared = k => h.shared[k] ?? null, setShared = (k, v) => { h.shared[k] = JSON.parse(JSON.stringify(v)); h.writes = (h.writes ?? 0) + 1; };
export const run = (name, args) => { h.runs.push([name, args]); if (name === "layout.select") h.select?.(args); };
export const focused = () => h.focused, spaces = () => h.spaces, checking = () => h.checking, window = () => ({ platform: h.platform ?? "linux", visible: true }), home = () => "/home/me", appHome = () => "/app";
export const readTextFile = async p => h.files[p] ?? null;
export const writeTextFile = async (p, text, old) => { if ((h.files[p] ?? null) !== old) throw new Error("stale"); h.files[p] = text; };
export const openOverlay = o => { h.runs.push(["overlay", o]); return "o1"; }, nextCommand = () => new Promise(() => {}), panes = () => [], props = () => null, notify = () => "n";`;
const KIT = `
export class El {
  constructor(tag) { this.tag = tag; this.kids = []; this.set = {}; this.on = {}; this.moves = {}; this.hovered = null;
    return new Proxy(this, { get(me, name, self) {
      if (name in me || typeof name === "symbol") return me[name];
      return (...args) => {
        if (/^on_/.test(name)) me.on[name === "on_action" ? "action:" + args[0] : name + (args.length > 1 ? ":" + args[0] : "")] = args.at(-1);
        else me.set[name] = args.length > 1 ? args : args.length ? args[0] : true;
        return self;
      };
    } }); }
  child(x) { this.kids.push(x); return this.self(); }
  children(all) { this.kids.push(...all); return this.self(); }
  content(x) { return this.child(x); }
  when(yes, f) { return yes ? f(this.self()) : this.self(); }
  hover(f) { this.hovered = new El("style"); f(this.hovered); return this.self(); }
  transition(prop, policy) { this.moves[prop] = policy; return this.self(); }
  loop(prop) { this.moves.loop = prop; return this.self(); }
  self() { return this.me ?? this; }
}
const make = tag => { const el = new El(tag); el.me = el; return el; };
export const div = () => make("div"), svg = path => { const el = make("svg"); el.path = path; return el; }, image = path => { const el = make("image"); el.path = path; return el; };
export const h_flex = div, v_flex = div;
export class View {}
class State { constructor(o = {}) { this.text = o.value ?? ""; this.heard = {}; this.range = { start: 0, end: 0 }; }
  value() { return this.text; } set_value(t) { this.text = t; } on(name, f) { this.heard[name] = f; return true; } focus() { this.focused = true; } blur() {} release() { this.gone = true; }
  set_selected_range(r) { this.range = r; } selected_range() { return this.range; } set_auto_grow() {} replace(t) { this.text = this.text.slice(0, this.range.start) + t + this.text.slice(this.range.end); } }
const kept = { new: o => new State(o) }, framed = { new: () => make("input") };
export const InputState = kept, TextareaState = kept, Input = framed, Textarea = framed, Popup = { new: () => make("popup") };
export const ScrollHandle = { new: () => ({ y: 0, offset() { return { x: 0, y: this.y }; }, scroll_to_item(i) { this.to = i; } }) };`;

const url = source => `data:text/javascript,${encodeURIComponent(source)}`;
const MODULES = { herdr: url(HERDR), "gpui-kit": url(KIT), "gpui-base": url(KIT) };
registerHooks({ resolve: (name, context, next) => MODULES[name] ? { url: MODULES[name], shortCircuit: true } : next(name, context) });

/** A cx whose timers wait in `host.timers`; tick(ms) runs those due. */
export function makeCx() {
  const cx = { notified: 0, stopped: 0, notify() { this.notified++; }, stop_propagation() { this.stopped++; }, bind_keys() {}, phase: () => "event",
    spawn(f) { f(cx); return { cancel() {} }; }, new: (Class, props) => { const view = new Class(); view.init?.(props, cx); return view; },
    focus_handle: () => ({ on: false, focus() { this.on = true; }, is_focused() { return this.on; } }),
    timer: { after(ms, f) { host.timers.push({ ms, f }); return { cancel() {} }; }, every: () => ({ cancel() {} }) } };
  return cx;
}
export function tick(cx) { for (const { f } of host.timers.splice(0)) f(cx); }

/** Every element under one, itself first. */
export function* tree(el) { yield el; for (const kid of el?.kids ?? []) if (kid && typeof kid === "object" && kid.kids) yield* tree(kid); }
export const byId = (el, id) => [...tree(el)].find(e => e.set.id === id);
export const texts = el => [...tree(el)].flatMap(e => e.kids.filter(kid => typeof kid === "string"));
