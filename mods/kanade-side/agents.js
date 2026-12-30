// The agents that can be started, by computer. Asking takes a moment (Herdr asks a shell), so the last answer is kept.
import { knownAgents } from "herdr";

/** @typedef {import("herdr").Program & { run: string[], installed: boolean }} Agent @typedef {{ list: Agent[], failed: boolean, at: number }} Known */

const KEPT = "agents", AGAIN = 60_000;

export class Agents {
  /** @param {() => void} changed */
  constructor(changed) {
    this.changed = changed;
    /** @type {Record<string, Known>} */ this.known = {};
    try { for (const [on, list] of Object.entries(JSON.parse(localStorage.getItem(KEPT) ?? "{}"))) if (Array.isArray(list)) this.known[on] = { list, failed: false, at: 0 }; } catch { /* It will be asked. */ }
  }
  /** @param {string | null} machine @returns {Known} */
  of(machine) { return this.known[machine ?? ""] ?? { list: [], failed: false, at: 0 }; }
  /** Asks again, at most once a minute. @param {string | null} machine */
  look(machine) {
    const was = this.of(machine), on = machine ?? "", now = Date.now();
    if (now - was.at < AGAIN && !was.failed) return;
    this.known[on] = { ...was, failed: false, at: now };
    knownAgents({ on: machine }).then(list => {
      this.known[on] = { list, failed: false, at: now };
      localStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(Object.entries(this.known).map(([on, { list }]) => [on, list]))));
    }).catch(() => { this.known[on] = { ...was, failed: true, at: now }; }).then(this.changed);
  }
}
