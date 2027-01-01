// The foot of the left column: what is left of each plan, then the machine of the current space. kanade-quota and
// kanade-machine collect it, measures.js says it. Lot 9's, though the folder is lot 3's.
import { run, shared } from "herdr";
import { openCard } from "./machine-card.js";
import { LEFT, gaugeOf, illOf, linesOf, machineNow } from "./measures.js";
import { isOn } from "./mods.js";
import { option } from "./options.js";
import { hiddenIds, setHiddenQuotas } from "./quota-hidden.js";
import { ago } from "./time.js";

/** What the foot may use of the column. `rail`: folded. @typedef {{ floats: import("./float.js").Floats, nav: import("./nav.js").Nav, open: Record<string, boolean>, rail?: boolean }} SideView */
/** @typedef {import("./row.js").RowSpec} RowSpec @typedef {import("./measures.js").Ill} Ill @typedef {import("gpui-kit").Context} Context */
/** Of kanade.quota. @typedef {{ id: string, name: string, left: number, resets: number | null }} Window */

/** The programs of the providers, for their logos. @type {Record<string, any>} */
const LOGOS = { claude: { key: "claude", icon: "icons/claude.svg", tint: true }, codex: { key: "codex", icon: "icons/codex.svg" }, "opencode-go": { key: "opencode", icon: "icons/opencode.svg", tint: true }, antigravity: { key: "antigravity", icon: "icons/antigravity.svg" } };
const lower = (/** @type {string} */ text) => text.charAt(0).toLowerCase() + text.slice(1);

/** @param {SideView} view @param {string} key */
const flip = (view, key) => (/** @type {Context} */ cx) => { view.open[key] = !view.open[key]; cx.notify(); };
/** What the chevron does, for a menu. Folded, the column has no room to unfold a row. @param {SideView} view @param {string} key @param {import("./float.js").MenuCtx} m */
const details = (view, key, m) => !view.rail && { key: "fold", icon: view.open[key] ? "fold-vertical" : "unfold-vertical", name: view.open[key] ? "Hide the details" : "Show the details", act: m.go(flip(view, key)) };
/** Hide a provider from its row's menu: the latest hidden ids are read when acted on, the others stand, and hiding an already hidden one writes nothing. Display only — no refresh is asked. The menu is forgotten first: m.go has closed it, but Floats still holds it until its fade is out, and the write below removes the row anchoring its popup — a closing draw would then notify that dead view. @param {SideView} view @param {string} id */
const hideQuota = (view, id) => { const slot = view.floats?.current?.slot; if (slot) view.floats.forget(slot); const ids = hiddenIds(); if (!ids.includes(id)) setHiddenQuotas([...ids, id]); };
/** Folded, the gauge isn't drawn: a limit crossed shows as a mark. @param {SideView} view @param {boolean | undefined} past @returns {Partial<RowSpec>} */
const mark = (view, past) => view.rail ? { state: past ? "modified" : null } : {};
/** Why there is nothing newer. @param {string} key @param {Ill} ill @returns {RowSpec} */
const reason = (key, ill) => ({ key: `${key}-ill`, lv: 1, icon: "unplug", name: ill.why, ink: "low" });
/** Keep the age beside a stale gauge; the tooltip names the window or measure. @param {Ill} ill @param {string} [value] */
const said = (ill, value = "") => ill.gone ? "no reading" : value ? `${value} · ${ill.age.replace(" min", "m")}` : ill.age;

/** Quota rows the pointer is on, by their stable key: of this column view alone, so an enter or exit redraws only that view, and only when it actually changes. */
const hovering = new WeakMap();
/** @param {SideView} view @returns {Set<string>} */
const hoveredOf = view => { let set = hovering.get(view); if (!set) hovering.set(view, set = new Set()); return set; };

/** @param {SideView} view @param {string[]} hidden @returns {RowSpec[]} */
function quotaRows(view, hidden) {
  const value = /** @type {any} */ (shared("kanade.quota")), now = Date.now();
  if (!isOn("quota") || value?.v !== 1 || !Array.isArray(value.providers)) return [];
  return value.providers.flatMap((/** @type {any} */ p) => {
    // Hidden is display only: the provider is still collected and published, its row just isn't drawn.
    if (hidden.includes(p.id)) return [];
    const key = `q-${p.id}`, open = Boolean(view.open[key]), ill = illOf(p.failed), windows = ill?.gone ? [] : /** @type {Window[]} */ (p.windows);
    // Past its end, a window is full again: its figure was that of the one before.
    const over = (/** @type {Window} */ w) => w.resets !== null && w.resets * 1000 <= now, live = windows.filter(w => !over(w));
    // The main one speaks for the others, unless another runs out.
    const low = live.filter(w => w.left <= LEFT).sort((a, b) => a.left - b.left)[0], speaks = low ?? live[0], first = speaks === windows[0];
    const text = !speaks ? windows.length ? "just reset" : "" : first ? `${speaks.left}% left` : `${speaks.name} ${speaks.left}% left`;
    // Until a window comes back, said the same on hover and unfolded: rounded up to the minute, two units at most ("1 h 30 min", "2 d 4 h").
    const until = (/** @type {Window} */ w) => w.resets === null ? 0 : Math.max(1, Math.ceil((w.resets * 1000 - now) / 60_000));
    const til = (/** @type {Window} */ w) => {
      const minutes = until(w);
      if (!minutes) return "";
      const rest = minutes >= 1440 ? Math.floor(minutes / 60) % 24 * 60 : minutes >= 60 ? minutes % 60 : 0;
      return [minutes, rest].filter(Boolean).map(n => ago(n * 60_000)).join(" ");
    };
    // The same, short enough for the row itself under the pointer ("1h30", "2d4h", "45m"), days keeping only their hours.
    const short = (/** @type {Window} */ w) => {
      const minutes = until(w);
      if (!minutes) return "";
      if (minutes >= 1440) { const hours = Math.floor(minutes / 60) % 24; return `${Math.floor(minutes / 1440)}d${hours ? `${hours}h` : ""}`; }
      if (minutes >= 60) { const rest = minutes % 60; return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, "0") : ""}`; }
      return `${minutes}m`;
    };
    // A window's short name on hover: its length condensed ("5h", "wk", "mo", "30d"); a scoped one keeps its first word, which tells it apart ("opus").
    const tag = (/** @type {Window} */ w) => {
      const name = w.name.trim().toLowerCase(), hours = /^(\d+) hours?$/.exec(name), days = /^(\d+) days?$/.exec(name);
      return hours ? `${hours[1]}h` : days ? `${days[1]}d` : name === "week" ? "wk" : name === "month" ? "mo" : name.split(",")[0].trim().split(/\s+/)[0];
    };
    const week = first && speaks?.name === "5 hours" ? live.find(w => w.name === "Week" && w.left < 100) : null, shown = week ? `${text} · ${week.left}% wk` : text;
    const all = live.map((w, i) => { const duration = til(w); return `${i ? lower(w.name) : w.name} ${w.left}% left${duration ? ` (${w.left < 100 ? "full" : "resets"} in ${duration})` : ""}`; }).join(", ");
    // On hover, when each live window resets, full ones included; in failure the kept figure and its age stay.
    const waits = ill ? [] : live.flatMap(w => { const duration = short(w); return duration ? [`${tag(w)}: ${duration}`] : []; });
    // The pointer on this quota row, said back at once and only on an actual enter or exit: its two details then fade between drawings, on explicit targets.
    const hovered = hoveredOf(view), onHover = waits.length ? (/** @type {boolean} */ inside, /** @type {Context} */ cx) => { if (inside === hovered.has(key)) return; if (inside) hovered.add(key); else hovered.delete(key); cx.notify(); } : undefined;
    if (!waits.length) hovered.delete(key);
    // A name ending in its plan word (“OpenCode Go”, plan “Go”) drops that word on the row: the plan stays in the title, and the shorter name is not cut at the column’s standard width. Read aloud it stays whole.
    const shortName = p.plan && p.name.toLowerCase().endsWith(` ${String(p.plan).toLowerCase()}`) ? p.name.slice(0, -(String(p.plan).length + 1)) : p.name;
    /** @type {RowSpec & { hoverDetailOn?: boolean }} */ const row = {
      key, icon: LOGOS[p.id] ?? "gauge", name: shortName, say: shortName !== p.name ? [p.name, ill && `${ill.why}, ${ill.when}`, all || text].filter(Boolean).join(", ") : undefined, ink: ill ? "low" : "rest", detail: ill ? said(ill, speaks ? `${speaks.left}% left` : "") : shown, hoverDetail: waits.length ? waits.join(" · ") : undefined, hoverDetailOn: waits.length ? hovered.has(key) : undefined, onHover, gauge: speaks ? gaugeOf(speaks.left, LEFT) : null, ...mark(view, Boolean(low)),
      title: [p.plan ? `${p.name} (${p.plan})` : p.name, ill && `${ill.why}, ${ill.when}`, all || text].filter(Boolean).join(", "),
      act: flip(view, key), unfold: flip(view, key), open,
      menu: () => ({ label: p.name, rows: m => {
        const wait = p.failed?.why === "Asked too often";
        return [details(view, key, m), { key: "read", icon: "refresh-cw", name: "Read again", detail: wait ? "later" : "", ink: wait ? "low" : "rest", act: wait ? undefined : m.go(() => { run("kanade-quota.refresh"); }) }, { key: "hide", icon: "eye-off", name: "Hide", act: m.go(() => hideQuota(view, p.id)) }];
      } }),
    };
    if (!open) return [row];
    return [row, ...(ill ? [reason(key, ill)] : []), ...windows.map(w => {
      // What the row above says isn't said twice.
      const told = w === speaks && !ill, duration = w.left < 100 ? til(w) : "";
      const detail = over(w) ? "just reset" : !duration ? `${w.left}% left` : told ? `full in ${duration}` : `${w.left}% · ${duration}`;
      return /** @type {RowSpec} */ ({ key: `${key}-${w.id}`, lv: 1, icon: /hour/.test(w.name) ? "hourglass" : "calendar-clock", name: w.name, ink: ill ? "low" : "rest", detail, gauge: told || over(w) ? null : gaugeOf(w.left, LEFT) });
    })];
  });
}

/** The detailed measures kept under the folded machine row, as a local preference of the column (localStorage): their ids, in the order pinned. The key kept its old name; what it now holds is a list, and the old single id as a string reads as a one-item list, rewritten as one the first time it is read. */
const PIN = "machine-pin";
/** Read once when the module loads; a restart reads it again. @type {string[] | undefined} */
let pinKept;
/** Tidied to a list of ids: duplicates and empty or non-string entries dropped; a single id is a one-item list. Pure. @param {any} kept @returns {string[]} */
const pinListOf = kept => [...new Set((typeof kept === "string" ? [kept] : Array.isArray(kept) ? kept : []).filter(id => typeof id === "string" && id))];
/** @param {string[]} ids */
const savePins = ids => {
  pinKept = [...ids];
  try {
    if (ids.length) localStorage.setItem(PIN, JSON.stringify(ids));
    else localStorage.removeItem(PIN);
  } catch { /* Only until the next start. */ }
};
/** @returns {string[]} */
const pinIds = () => {
  if (pinKept === undefined) {
    try {
      const raw = localStorage.getItem(PIN), kept = raw === null ? null : JSON.parse(raw);
      pinKept = pinListOf(kept);
      if (raw !== null && JSON.stringify(kept) !== JSON.stringify(pinKept)) savePins(pinKept);
    }
    catch { pinKept = []; }
  }
  return pinKept;
};
/** Pinning a pinned measure unpins it; pinning another adds it beside the others. An empty id changes nothing. The old single id (or null) is accepted too. Pure. @param {string | string[] | null} current @param {string} id @returns {string[]} */
export const toggledPin = (current, id) => { const list = pinListOf(current); return !id ? list : list.includes(id) ? list.filter(x => x !== id) : [...list, id]; };
/** The same toggle, under the name of what it now returns. */
export const toggledPins = toggledPin;
/** Pinning or unpinning one detailed measure, then drawing again. @param {string} id @returns {(cx: Context) => void} */
const togglePin = id => cx => { savePins(toggledPin(pinIds(), id)); cx.notify(); };
/** How a measure is said on its parent row: what is left, free. @param {import("./measures.js").Line} x */
const spokenOf = x => x.left === null ? x.detail : `${x.left}% free`;

/** @param {SideView} view @returns {RowSpec[]} */
function machineRows(view) {
  if (!isOn("machine")) return [];
  const { name, icon, reading, ill } = machineNow(), key = "machine", all = linesOf(reading?.measures ?? []).filter(x => x.id !== "swap" && x.id !== "vram"), bars = all.flatMap(x => x.left === null ? [] : [{ ...x, left: x.left }]);
  const some = all.length > 0 || Boolean(ill), open = some && Boolean(view.open[key]), card = (/** @type {Context} */ cx) => openCard(view, cx), low = bars.length ? bars.reduce((a, x) => x.left - x.limit < a.left - a.limit ? x : a) : null;
  // One gauge for each kind: of the disks, that of the fullest.
  const kinds = bars.filter(x => !x.id.startsWith("disk:") || !bars.some(o => o.id.startsWith("disk:") && (o.left < x.left || (o.left === x.left && bars.indexOf(o) < bars.indexOf(x)))));
  // The summary row says what it always said — the tightest, or a gauge for each kind: a pin never changes it, it only adds rows under it.
  const every = option("measures") === "all" && !open, gauges = every ? kinds.map(x => gaugeOf(x.left, x.limit)).filter(x => x !== null) : null, sum = bars.map(x => `${x.name} ${x.left}%`).join(", ");
  /** @type {RowSpec} */ const row = {
    key, icon, name, ink: ill ? "low" : "rest", detail: ill ? said(ill, !open && low ? spokenOf(low) : "") : low ? `${low.name.split(" ")[0]} ${low.left}% free` : "", gauge: every || open ? null : low ? gaugeOf(low.left, low.limit) : null, gauges, ...mark(view, low !== null && low.left <= low.limit),
    title: [name, ill && `${ill.why}, ${ill.when}`, sum && `${sum} free`].filter(Boolean).join(", "),
    act: some ? flip(view, key) : card, unfold: some ? flip(view, key) : undefined, open, acts: [{ id: "card", icon: "activity", name: "All about it", act: card }],
    menu: () => ({ label: name, rows: m => [{ key: "card", icon: "activity", name: "All about it", act: m.go(card) }, some && details(view, key, m)] }),
  };
  /** One detailed measure, fresh from the last reading: the row it has open, and the same row under the summary when it is pinned and the machine is folded. @param {import("./measures.js").Line} x @returns {RowSpec} */
  const detailRow = x => {
    const pinnedHere = pinIds().includes(x.id);
    return { key: `${key}-${x.id}`, lv: 1, icon: x.icon, name: x.name, ink: ill ? "low" : "rest", detail: x.detail, gauge: gaugeOf(x.left, x.limit), act: cx => openCard(view, cx, x.id), title: pinnedHere ? `${x.name}, pinned, ${x.detail}` : undefined, acts: [{ id: "pin", icon: pinnedHere ? "pin-off" : "pin", name: pinnedHere ? "Unpin" : "Pin", act: togglePin(x.id) }], keys: { p: togglePin(x.id) }, menu: () => ({ label: x.name, rows: m => [{ key: "card", icon: "activity", name: "All about it", act: m.go(cx => openCard(view, cx, x.id)) }, { key: "pin", icon: pinnedHere ? "pin-off" : "pin", name: pinnedHere ? "Unpin" : "Pin", act: m.go(togglePin(x.id)) }] }) };
  };
  // Folded, the pinned measures stand under the summary in reading order; open, they are already among all, once each.
  if (!open) return [row, ...all.filter(x => pinIds().includes(x.id)).map(detailRow)];
  return [row, ...(ill ? [reason(key, ill)] : []), ...all.map(detailRow)];
}

/** What was last given to each column. @type {WeakMap<object, { sign: string, rows: RowSpec[] }>} */
const last = new WeakMap();


/** Both pointer holds must release on the same explicit changes. @param {SideView} view */
export function footState(view) {
  const hidden = hiddenIds();
  // Fold hidden rows before recording the pointer hold, so the first click after restoring opens them.
  for (const id of hidden) delete view.open[`q-${id}`];
  return { hidden, sign: JSON.stringify([view.rail, view.open, hidden]) };
}

/** Its rows, from top to bottom; none when nothing was measured. @param {SideView} view @returns {RowSpec[]} */
export function footRows(view, { hidden, sign } = footState(view)) {
  // The pointer gone from the column, or folded to the rail: no quota row is hovered, before this drawing is built.
  const wasHovered = hovering.get(view);
  if (wasHovered && (view.rail || !view.nav.inside)) wasHovered.clear();
  // A small gap before the machine when the quotas stand above it: two groups, not one list.
  const all = [...quotaRows(view, hidden), ...machineRows(view)], now = all.filter((row, i) => all.findIndex(x => x.key === row.key) === i).map((row, i) => row.key === "machine" && i > 0 ? { ...row, gap: 6 } : row), was = last.get(view);
  // Under the pointer the column keeps its rows (column.js): one whose measure is gone, on another machine say, keeps its place and nothing else.
  const gone = view.nav.inside && was?.sign === sign ? was.rows.filter(row => !now.some(x => x.key === row.key)).map(({ key, lv, icon, name }) => /** @type {RowSpec} */ ({ key, lv, icon, name, ink: "low", detail: "gone" })) : [];
  const rows = [...now, ...gone];
  // Nothing stale under the pointer: a quota row that went, lost its times, folded to the rail, or whose column the pointer left says no hover again.
  const hovered = hovering.get(view);
  if (hovered) {
    const live = view.rail || !view.nav.inside ? null : new Set(rows.filter(row => row.hoverDetail).map(row => row.key));
    for (const key of [...hovered]) if (!live?.has(key)) hovered.delete(key);
  }
  last.set(view, { sign, rows });
  return rows;
}
