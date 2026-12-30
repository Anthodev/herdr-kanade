// Everything lib/ draws, in its places: not shipped. `dev/gallery.sh` puts it in the bench.
// One mod plays five blocks, by its `part`; each part is a view of its own, as a real mod would be.
import { Head } from "./head.js";
import { Page1 } from "./rows-page.js";
import { Page2 } from "./notes-page.js";
import { Side } from "./side.js";
import { Strip } from "./strip.js";
import { View, div } from "gpui-kit";
import { props } from "herdr";

const PARTS = { side: Side, head: Head, strip: Strip, rows: Page1, notes: Page2 };

export default class Gallery extends View {
  /** @param {any} _p @param {import("gpui-kit").AsyncContext} cx */
  init(_p, cx) {
    // `herdr-app check` gives no props: it then draws every part.
    const part = props()?.part;
    this.parts = (part ? [PARTS[/** @type {keyof typeof PARTS} */ (part)]] : Object.values(PARTS)).map(Part => new Part(cx));
  }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) {
    const [only, ...more] = (this.parts ?? []).map(part => part.render(cx));
    return more.length ? div().children([only, ...more]) : only;
  }
}
