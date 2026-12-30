// Copied from lib/ by scripts/sync-lib.mjs. Edit it there.
// The second press an action that destroys asks for, within 4 s.

export const ARM_MS = 4000;

/** One for each view (List has its own): two copies of a mod must not share a first press. */
export class Arms {
  constructor() {
    /** @type {string | null} */ this.id = null;
    this.until = 0;
  }
  /** @param {string} id @returns {boolean} */
  is(id) { return this.id === id && Date.now() < this.until; }
  drop() { this.id = null; }
  /** True when this press is the second one. @param {string} id @param {import("gpui-kit").Context} cx */
  press(id, cx) {
    if (this.is(id)) { this.drop(); return true; }
    const until = Date.now() + ARM_MS;
    this.id = id; this.until = until;
    cx.timer.after(ARM_MS + 20, cx => { if (this.until === until) { this.drop(); cx.notify(); } });
    cx.notify();
    return false;
  }
}
