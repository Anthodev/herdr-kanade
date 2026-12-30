// The providers: whom to ask, and what the answer means. Pure.
//
// Modified copy of providers/*.js of Orca's usage-limits (https://github.com/VladTemp27/herdr-orca, Copyright 2026 VladTemp27,
// Apache-2.0). Changed: one file, report.js's shapes, no session log for Codex.
import { HOURS_5, WEEK, WHY, jsonLines, lengthOf, whyOf, windowOf } from "./report.js";

/** @typedef {import("./report.js").Report} Report @typedef {{ id: string, name: string, helper: string, parse(text: string): Report }} Provider */

/** `plan`: a word or two; anything else, an address or a key say, isn't one. @param {import("./report.js").Window[]} windows @param {unknown} [plan] @returns {Report} */
const report = (windows, plan) => windows.length ? { windows, plan: typeof plan === "string" && /^[\w +-]{1,20}$/.test(plan) ? plan : null } : { why: WHY.garbled };

/** `claude`'s own `get_usage`. @param {string} text @returns {Report} */
export function claude(text) {
  const reply = jsonLines(text).find(m => m.type === "control_response")?.response;
  if (!reply) return { why: WHY.garbled };
  if (reply.subtype !== "success") return { why: whyOf(reply.error) };
  const { rate_limits: limits, subscription_type: plan } = reply.response ?? {};
  // Paid by use, there is nothing to run out of.
  if (!limits) return { none: true };
  const windows = Array.isArray(limits.limits) ? limits.limits.flatMap((/** @type {any} */ l) => {
    const kind = String(l?.kind ?? "limit"), scope = l?.scope?.model?.display_name || l?.scope?.surface || "", word = kind === "session" ? HOURS_5 : /^weekly/.test(kind) ? WEEK : kind.replace(/_/g, " ");
    return windowOf({ id: scope ? `${kind}:${scope}` : kind, name: scope ? `${scope}, ${word.toLowerCase()}` : word, used: l?.percent, resets: l?.resets_at });
  }) : [["session", HOURS_5, limits.five_hour], ["weekly_all", WEEK, limits.seven_day]].flatMap(([id, name, w]) => windowOf({ id, name, used: w?.utilization, resets: w?.resets_at }));
  return windows.length ? report(windows, plan) : { none: true };
}

/** `codex app-server`'s account/rateLimits/read. @param {string} text @returns {Report} */
export function codex(text) {
  const reply = jsonLines(text).find(m => m.id === 2);
  if (reply?.error) return { why: whyOf(`${reply.error.code} ${reply.error.message}`) };
  const own = reply?.result?.rateLimits, all = reply?.result?.rateLimitsByLimitId ?? (own ? { [own.limitId ?? "codex"]: own } : {});
  // Its main limit first.
  const ids = Object.keys(all).sort((a, b) => Number(b === "codex") - Number(a === "codex"));
  return report(ids.flatMap(id => ["primary", "secondary"].flatMap(slot => {
    const w = all[id]?.[slot], word = lengthOf(Number(w?.windowDurationMins) || null);
    return windowOf({ id: `${id}:${slot}`, name: id === "codex" ? word : `${all[id].limitName || id}, ${word.toLowerCase()}`, used: w?.usedPercent, resets: w?.resetsAt });
  })), own?.planType ?? all[ids[0]]?.planType);
}

/** OpenCode Go's API, GET /inference/go/v1/usage. @param {string} text @returns {Report} */
export function opencodeGo(text) {
  const lines = jsonLines(text), http = Number(lines.find(m => m.http !== undefined)?.http) || 0, usage = lines.find(m => m.usage)?.usage;
  if (http !== 200) return { why: http === 0 ? WHY.silent : whyOf(http) };
  return report([["rolling", HOURS_5], ["weekly", WEEK], ["monthly", "Month"]].flatMap(([id, name]) => windowOf({ id, name, used: usage?.[id]?.percent, resets: usage?.[id]?.resetsAt })), "Go");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Dec 16, 2026, 23:12 UTC" @param {string | undefined} text */
function agyTime(text) {
  const [, month, day, year, hour, minute] = /^(\w{3}) (\d{1,2}), (\d{4}), (\d{2}):(\d{2}) UTC$/.exec(text ?? "") ?? [];
  return month && MONTHS.includes(month) ? Date.UTC(Number(year), MONTHS.indexOf(month), Number(day), Number(hour), Number(minute)) / 1000 : null;
}
/** agy's reply to `/usage`: under "Quota Limits", groups of models, each with what remains. @param {string} text @returns {Report} */
export function antigravity(text) {
  const reply = jsonLines(text).find(m => typeof m.usage === "string")?.usage ?? "", section = /^### Quota Limits$([\s\S]*?)(?=^### |(?![\s\S]))/m.exec(reply)?.[1] ?? "";
  /** @type {import("./report.js").Window[]} */ const windows = [];
  let group = "";
  for (const line of section.split("\n")) {
    group = /^- \*\*(.+)\*\*$/.exec(line)?.[1] ?? group;
    const [, label, left, resets] = /^ {2}- \*\*(.+?):\*\* (\d+)% remaining(?: \(resets (.+)\))?$/.exec(line) ?? [];
    if (!label || !group) continue;
    const word = /five hour/i.test(label) ? HOURS_5 : /weekly/i.test(label) ? WEEK : label;
    // "Claude and GPT models": its first word tells it from the others.
    windows.push(...windowOf({ id: `${group}:${word}`, name: `${group.replace(/\s+models?$/i, "").split(/\s+/)[0]}, ${word.toLowerCase()}`, used: 100 - Number(left), resets: agyTime(resets) }));
  }
  return report(windows);
}

/** In the order of the rows. @type {Provider[]} */
export const PROVIDERS = [
  { id: "claude", name: "Claude Code", helper: "claude.sh", parse: claude },
  { id: "codex", name: "Codex", helper: "codex.sh", parse: codex },
  { id: "opencode-go", name: "OpenCode Go", helper: "opencode-go.sh", parse: opencodeGo },
  { id: "antigravity", name: "Antigravity", helper: "antigravity.sh", parse: antigravity },
];
