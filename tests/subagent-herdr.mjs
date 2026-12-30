// What kanade-subagent asks of Herdr, over the stubs of lib-stubs.mjs: `sh` for real, in a home of its own.
import { execFile } from "node:child_process";
import { registerHooks } from "node:module";
import { host } from "./lib-stubs.mjs";

const HERDR = `const h = globalThis.kanadeHost;
export * from "herdr:stub";
export const exec = (...a) => h.exec(...a), hc = async () => ({ stdout: "" }), agents = () => h.agents ?? [], terminals = () => h.terminals ?? [], machines = () => h.machines ?? [], panes = () => h.panes ?? [];
export const home = () => h.home ?? "/home/me", closeOverlay = id => { h.runs.push(["close", id]); }, props = () => h.props ?? null, notify = note => { (h.notes ??= []).push(note); };`;

const KIT = `export * from "gpui-base:stub"; import { div } from "gpui-kit"; export const TextView = { markdown: (id, text) => div().id(id).child(text) };`;

/** Once, before the mod is imported. */
export function herdr() {
  /** @type {Record<string, string>} */ const own = { herdr: HERDR, "gpui-base": KIT };
  registerHooks({ resolve: (name, context, next) => name.endsWith(":stub") ? next(name.slice(0, -5), context)
    : own[name] && /\/kanade-subagent\//.test(context.parentURL ?? "") ? { url: `data:text/javascript,${encodeURIComponent(own[name])}`, shortCircuit: true } : next(name, context) });
}
/** @param {Record<string, string | undefined>} env */
export const shell = env => (cmd, args = [], { cwd, on } = {}) => new Promise((ok, no) => {
  (host.calls ??= []).push([cmd, args, on ?? null]);
  if (host.away) { no(new Error("unreachable")); return; }
  execFile(cmd, args, { cwd, env, maxBuffer: 8 << 20 }, (e, stdout, stderr) => e && typeof e.code !== "number" ? no(e) : ok({ code: e?.code ?? 0, stdout, stderr }));
});
