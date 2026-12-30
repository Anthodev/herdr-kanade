// A conversation, from the records its agent writes one by one: those of Pi, of pi-subagents (`.output`), of Claude Code and of OMP. Pure.
//
// Modified copy of `lib/subagent-transcript.js` from kumi 3.5.3 (MIT, see licenses/kumi-LICENSE). Changed: it goes on from where it
// was, what each says is made fit to be drawn, the oldest are let go, types; what finds pi-jar's file is in procs.js.
import { tidy } from "./sessions.js";

/** `n`: its place, for good. `text`: what was said; of a tool, what came back. `rev`: goes up when it changes. @typedef {{ n: number, kind: "user" | "assistant" | "thinking" | "error" | "tool", text: string, at: number | null, rev: number, name: string, hint: string, args: string, done: boolean, failed: boolean }} Entry */

/** Characters kept of what a tool was given, of what it gave back, of a message. */
const ARGS = 2400, BACK = 4000, SAID = 16_000, HINT = 160;
/** Entries kept, the last ones; how many more may wait for the reader to be back at the end. */
export const MOST = 500, SPARE = 300;
const HINTS = ["path", "file_path", "filePath", "command", "cmd", "pattern", "query", "url", "description", "prompt", "name", "id", "target"];

/** @param {unknown} said @param {number} most */
export function clip(said, most) {
  const all = String(said ?? "").replace(/\r\n?/g, "\n"), kept = tidy(all.slice(0, most));
  return all.length <= most ? kept : `${kept}\n… (${all.length - most} more characters)`;
}
const line = (/** @type {unknown} */ said) => tidy(String(said ?? "").slice(0, 4 * HINT).replace(/\s+/g, " ")).slice(0, HINT);
/** What a tool works on, in a few words. @param {any} args */
export function hintOf(args) {
  if (typeof args === "string") return line(args);
  if (!args || typeof args !== "object") return "";
  for (const said of [...HINTS.map(key => args[key]), ...Object.values(args)]) if (typeof said === "string" && said.trim()) return line(said);
  return "";
}
function argsOf(/** @type {unknown} */ args) {
  if (args === null || args === undefined) return "";
  try { return clip(typeof args === "string" ? args : JSON.stringify(args, null, 2), ARGS); } catch { return ""; }
}
const words = (/** @type {any} */ content) => typeof content === "string" ? content : (Array.isArray(content) ? content : []).flatMap(b => typeof b === "string" ? [b] : b?.type === "text" && typeof b.text === "string" ? [b.text] : []).join("\n");
/** When it was made: a record is written once its turn is over. @param {any} message @param {number | null} written */
function madeAt(message, written) {
  if (!Number.isFinite(message.timestamp)) return written;
  const span = Number.isFinite(message.durationMs) ? message.durationMs : 0, at = message.timestamp + (message.role === "toolResult" ? -span : span);
  return Math.abs(at) < 8e15 ? at : written;
}

export class Talk {
  constructor() {
    /** @type {Entry[]} */ this.entries = [];
    /** @type {Map<string, Entry>} */ this.calls = new Map();
    this.model = ""; this.n = 0; /** There was more before. */ this.cut = false;
  }
  /** @param {Entry["kind"]} kind @param {string} text @param {number | null} at @param {Partial<Entry>} [more] */
  push(kind, text, at, more) {
    /** @type {Entry} */ const entry = { n: this.n++, kind, text, at, rev: 0, name: "", hint: "", args: "", done: true, failed: false, ...more };
    this.entries.push(entry);
    return entry;
  }
  /** @param {Entry["kind"]} kind @param {unknown} said @param {number | null} at @param {number} [most] */
  say(kind, said, at, most = SAID) { const text = clip(said, most); if (text) this.push(kind, text, at); }
  /** @param {unknown} id @param {unknown} said @param {boolean} failed @param {unknown} name @param {number | null} at */
  answer(id, said, failed, name, at) {
    const text = clip(said, BACK), call = typeof id === "string" ? this.calls.get(id) : null;
    if (call) { call.text = text; call.failed = failed; call.done = true; call.rev++; }
    else this.push("tool", text, at, { name: line(name) || "Tool", failed });
  }

  /** Whole lines of the file. @param {string} text @returns {boolean} whether there is something new */
  add(text) {
    const { n } = this;
    let told = false;
    for (const raw of text.split("\n")) {
      if (!raw.startsWith("{")) continue;
      try { this.record(JSON.parse(raw)); told = true; } catch { /* cut, or not a record */ }
    }
    return told || n !== this.n;
  }
  /** Lets the oldest go. @param {number} most */
  trim(most) {
    if (this.entries.length <= most) return;
    const gone = new Set(this.entries.splice(0, this.entries.length - most));
    for (const [id, entry] of this.calls) if (gone.has(entry)) this.calls.delete(id);
    this.cut = true;
  }

  /** @param {any} record */
  record(record) {
    const { type, message } = record ?? {}, written = Date.parse(record?.timestamp) || null;
    if (type === "model_change") { this.model = line(record.model || record.modelId) || this.model; return; }
    if (!["message", "user", "assistant", "toolResult"].includes(type) || !message || typeof message !== "object") return;
    const { role, content } = message;
    if (role === "toolResult") this.answer(message.toolCallId, words(content), Boolean(message.isError), message.toolName, madeAt(message, written));
    else if (role === "user") {
      for (const b of Array.isArray(content) ? content : []) if (b?.type === "tool_result") this.answer(b.tool_use_id, words(b.content), Boolean(b.is_error), "", written);
      this.say("user", words(content), written);
    } else if (role === "assistant") {
      if (typeof message.model === "string" && message.model !== "<synthetic>") this.model = line(message.model) || this.model;
      for (const b of typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : []) {
        if (b?.type === "text") this.say("assistant", b.text, written);
        else if (b?.type === "thinking") this.say("thinking", b.thinking, written);
        else if (b?.type === "toolCall" || b?.type === "tool_use") {
          const args = b.arguments ?? b.input, call = this.push("tool", "", madeAt(message, written), { name: line(b.name) || "Tool", hint: hintOf(args), args: argsOf(args), done: false });
          if (typeof b.id === "string") this.calls.set(b.id, call);
        }
      }
      if ((message.stopReason ?? message.stop_reason) === "error") this.say("error", message.errorMessage, written, BACK);
    }
  }
}

/** A text for Herdr's Markdown. A picture would be fetched by itself: it becomes a link, and links do nothing. @param {string} text */
export const inert = text => text.replace(/!\[/g, "!\u200b[");
/** A text, and the code in it: Herdr's Markdown draws code in the font of the interface. @param {string} text @returns {{ code: boolean, text: string }[]} */
export function parts(text) {
  /** @type {{ code: boolean, lines: string[] }[]} */ const out = [{ code: false, lines: [] }];
  let fence = "";
  for (const row of text.split("\n")) {
    const mark = /^\s*(`{3,}|~{3,})(.*)$/.exec(row);
    if (!fence && mark && !mark[2].includes("`")) { fence = mark[1]; out.push({ code: true, lines: [] }); }
    else if (fence && mark && mark[1].startsWith(fence) && !mark[2].trim()) { fence = ""; out.push({ code: false, lines: [] }); }
    else out[out.length - 1].lines.push(row);
  }
  return out.map(({ code, lines }) => ({ code, text: code ? lines.join("\n") : lines.join("\n").trim() })).filter(part => part.text.trim());
}
/** "14:05", here. @param {number | null} at */
export function clock(at) {
  const date = new Date(at ?? NaN);
  return Number.isNaN(date.getTime()) ? "" : `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
