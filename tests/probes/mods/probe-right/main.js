// S3: a page of the native stack that slides in. One mod plays the strip and the three pages;
// they only talk through shared state, as separate mods would.
import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, nextCommand, props, run, setShared, shared, theme } from "herdr";
import { KEY, MODES, Page } from "./page.js";

const PAGES = ["files", "notes", "sessions"];
const ROWS = {
  files: [["src", "+18 −4"], ["main.js", "+12 −3"], ["page.js", "+6 −1"], ["added.js", "+9"], ["tests", ""], ["README.md", "+2"], ["package.json", ""], ["tsconfig.json", ""], ["themes", ""], ["mocha.json", ""], ["dark.json", ""], ["LICENSE", ""]],
  notes: [["Answer the review", "today"], ["Compare the two pages side by side", ""], ["Measure 80 rows", "yesterday"], ["Everywhere", ""], ["Renew the certificate", "12 Jan"], ["Write the release notes", ""], ["Done", "3"]],
  sessions: [["Right column", "4 min"], ["Fix the login form", "1 h"], ["Port the quota reader", "3 h"], ["Rename the shared keys", "1 d"], ["Bench in a virtual screen", "1 d"], ["Read Herdr's motion code", "2 d"], ["First prototype", "5 d"], ["Colour roles", "6 d"], ["Icon sizes", "8 d"]],
};
/** @param {any} n @returns {string | undefined} */
const activeOf = n => n?.id === "pages" ? n.active : (n?.children ?? []).map(activeOf).find(Boolean);

export default class Right extends View {
  init(_p, cx) {
    this.me = props() ?? { role: "strip" }; // null in `herdr-app check`
    if (this.me.role === "page") { this.page = new Page(this.me.id); return; }
    this.mode = "slide"; this.slow = 1;
    if (shared(KEY)) setShared(KEY, null); // a strip reloaded in the middle of a change
    cx.spawn(async cx => {
      for (;;) {
        const c = await nextCommand();
        if (PAGES.includes(c)) this.go(c, cx);
        else if (c.startsWith("mode-") && MODES[c.slice(5)]) this.mode = c.slice(5);
        else if (c.startsWith("slow-")) this.slow = Number(c.slice(5)) || 1;
        else if (c === "marker") setShared("probe.marker", !shared("probe.marker"));
        cx.notify();
      }
    });
  }

  /** The page the person asked for last. `layout()` only follows a moment after `layout.select`. */
  now() {
    const shown = activeOf(layout()) ?? "files";
    if (this.want === shown && !this.leaving) this.want = null;
    return this.want ?? shown;
  }

  /** @param {string} id @param {any} cx */
  go(id, cx) {
    if (id === this.now()) return;
    console.log(`PROBE ${Date.now()} strip click ${id} mode=${this.mode}`);
    this.want = id;
    // While a page leaves, only the target changes: the wait isn't started again.
    if (this.leaving) return;
    const from = activeOf(layout()) ?? "files", m = MODES[this.mode];
    if (!m.out) return this.enter(from, cx);
    this.leaving = true;
    this.tell("out", from, id);
    cx.timer.after(m.out * this.slow, cx => { this.leaving = false; this.enter(from, cx); });
  }

  /** @param {"out" | "in" | "back"} phase @param {string} from @param {string} id */
  tell(phase, from, id) {
    this.n = Math.max(this.n ?? 0, shared(KEY)?.n ?? 0) + 1;
    setShared(KEY, { phase, mode: this.mode, id, from, dir: PAGES.indexOf(id) > PAGES.indexOf(from) ? 1 : -1, n: this.n, at: Date.now(), w: 320, slow: this.slow });
  }

  /** @param {string} from @param {any} cx */
  enter(from, cx) {
    const id = this.want ?? from, n = (this.n ?? 0) + 1;
    // Back on the page that was leaving: it is still there, so nothing tells it that it is shown
    // again. "back" does, else it would stay out of sight.
    this.tell(id === from ? "back" : "in", from, id);
    run("layout.select", { stack: "pages", child: id });
    // Whatever was missed, every page is drawn at rest a moment later.
    cx.timer.after(400 * this.slow, () => { if (shared(KEY)?.n === n) setShared(KEY, null); });
  }

  render(_cx) {
    const t = theme();
    if (this.me.role === "page") {
      const id = this.me.id, rows = ROWS[id];
      const body = v_flex().size_full().bg(t.chrome).pt(4).text_size(13).children(rows.map(([name, detail], i) =>
        h_flex().h(30).pl(20).pr(20).gap(10).items_center()
          .child(div().size(14).rounded(3).border(1).border_color(t.dim))
          .child(div().flex_1().truncate().text_color(i ? t.muted : t.foreground).child(name))
          .child(div().text_size(12).text_color(t.dim).child(detail))));
      // Measured on captures (tests/probes/edge.py): each page's edges, in a colour of its own.
      const marked = shared("probe.marker") ? div().relative().size_full().child(body).child(div().absolute().left(0).bottom(0).w(320).h(4).bg({ files: "#ff0000", notes: "#00ff00", sessions: "#0000ff" }[id])) : body;
      return this.page.root(marked, what => console.log(`PROBE ${Date.now()} ${id} ${what}`));
    }
    const on = this.now(), at = PAGES.indexOf(on);
    return v_flex().size_full().bg(t.chrome).pl(12).pr(12)
      .child(h_flex().h(41).pl(8).items_center().text_size(13).font_semibold().text_color(t.foreground).child(on[0].toUpperCase() + on.slice(1)))
      .child(div().relative().h(32)
        .child(div().id("plate").absolute().top(0).left(at * 76).w(72).h(28).rounded(6).bg(t.selected).transition("left", { duration: 200 * this.slow, easing: "ease-out" }))
        .children(PAGES.map((p, i) => div().id(`to-${p}`).absolute().top(0).left(i * 76).w(72).h(28).flex().items_center().justify_center()
          .text_size(12).text_color(p === on ? t.foreground : t.muted).child(p)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { this.go(p, cx); cx.notify(); }))));
  }
}
