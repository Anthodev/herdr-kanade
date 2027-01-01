// kanade-preview: Quick look, one floating, read-only snapshot. A new look replaces the window.
// Overlay   kind window, key kanade-preview, frame none. Props { file, folder, on, line?, overlay }.
// Commands  none. Escape / Space dismiss, E edits, M switches between the preview and source.
// Writes    no shared state. image() needs a file in the app home: one temporary asset under kanade/preview.
// Reads     the named file on its own machine, the layout's appearance and Hide names.
// Files     document.js prepares bounded text. picture.js checks and stages a raster image.
//           browser.js opens saved HTML without dismissing the snapshot.
// Not here  opening the window or the editor tab: inspect.js.
import { View, div, image } from "gpui-kit";
import { Editor, EditorState, TextView } from "gpui-base";
import { checking, closeOverlay, props, readTextFile } from "herdr";
import { Browser, isHtml } from "./browser.js";
import { documentOf } from "./document.js";
import { button, plateOf, tool } from "./float.js";
import { fileIcon, icon } from "./icon.js";
import { editFile } from "./inspect.js";
import { ACTION, PANEL, unbound } from "./keys.js";
import { List } from "./list.js";
import { afterLayout } from "./motion.js";
import { hidden, names } from "./names.js";
import { Nav } from "./nav.js";
import { picture, raster, remove } from "./picture.js";
import { segment } from "./segment.js";
import { codeFont, sizes, windowSize } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context @typedef {import("gpui-kit").NativeElement} El */
/** @typedef {import("./inspect.js").InspectProps} Target */
/** Like Settings: space within the frameless window for the shadow. */
const EDGE = 20;
const clean = (/** @type {string} */ name) => name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "�");

/** @param {Target} p @returns {boolean} */
function valid(p) {
  return typeof p?.file === "string" && /^(?:\/|[a-z]:[\\/]|\\\\)/i.test(p.file) && !p.file.includes("\0")
    && typeof p.folder === "string" && !!p.folder && (p.on === null || (typeof p.on === "string" && !!p.on));
}

/** @param {string} value @param {string} language */
function code(value, language) {
  const font = codeFont();
  return EditorState.new({ value, language, readonly: true, line_numbers: true, folding: false,
    font_family: font.family, font_size: sizes().text, soft_wrap: true });
}

export default class Preview extends View {
  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) { this.look = new Look(cx); }
  async close() { await this.look?.close(); }
  /** @param {Context} cx */
  render(cx) { return this.look?.render(cx) ?? div(); }
}

class Look {
  /** @param {import("gpui-kit").AsyncContext} cx */
  constructor(cx) {
    const p = props();
    this.overlay = p?.overlay;
    /** @type {Target | null} */ this.target = valid(p) ? { file: p.file, folder: p.folder, on: p.on, line: p.line } : null;
    this.browser = new Browser();
    this.list = new List({ id: "reading", zone: "sheet" });
    this.nav = new Nav(cx, () => [this.list], { leave: () => this.dismiss(), first: (e, cx) => this.key(e, cx) });
    this.gone = false; /** @type {string} */ this.ring = ""; this.mode = "source"; this.rich = ""; this.note = "";
    /** @type {import("gpui-base").EditorState | null} */ this.source = null;
    /** @type {import("gpui-base").EditorState | null} */ this.json = null;
    this.markdown = "";
    /** @type {{ asset: string, width: number, height: number } | null} */ this.photo = null;
    this.message = this.target ? "Reading…" : "No file selected";
    const target = this.target;
    if (!target || checking()) return;
    cx.spawn(async cx => {
      try { await this.load(target); }
      catch { this.message = target.on ? "Couldn’t read this remote file" : "Couldn’t read this file"; }
      if (!this.gone) cx.notify();
    });
  }

  /** @param {Target} target */
  async load(target) {
    const { file, on, line } = target;
    if (raster.test(file)) {
      const result = await picture(target, () => this.gone);
      if (typeof result === "string") this.message = result;
      else if (result && this.gone) await remove(result.asset);
      else this.photo = result;
      return;
    }
    const text = await readTextFile(file, { on }).catch(error => {
      if (/too large|too big|exceeds|1 MiB/i.test(String(error))) return undefined;
      if (/utf-?8|binary/i.test(String(error))) return false;
      throw error;
    });
    if (this.gone) return;
    if (text === undefined) { this.message = "Text files up to 1 MiB can be previewed"; return; }
    if (text === null) { this.message = "File not found"; return; }
    const doc = typeof text === "string" && documentOf(file, text, line);
    if (!doc) { this.message = "No text preview for this file"; return; }
    this.message = doc.source ? "" : "Empty file";
    this.source = code(doc.source, doc.language);
    if (doc.range) this.source.set_selected_range(doc.range);
    this.note = doc.note;
    this.markdown = doc.markdown;
    if (doc.json) this.json = code(doc.json, doc.language);
    this.rich = doc.markdown ? "Rendered" : doc.json ? "Formatted" : "";
    if (!line && this.rich) this.mode = "preview";
  }

  dismiss() {
    if (!this.gone && this.overlay) { this.gone = true; closeOverlay(this.overlay); }
  }
  async close() {
    this.gone = true;
    this.source?.release(); this.json?.release();
    if (this.photo) await remove(this.photo.asset);
  }
  edit() {
    if (!this.gone && this.target && this.source && !hidden()) {
      editFile(this.target);
      this.dismiss();
    }
  }

  get html() { return this.source && this.target && isHtml(this.target.file); }

  /** @param {Context} cx */
  openInBrowser(cx) {
    const { target } = this;
    if (target && this.source) this.browser.open(cx, target, () => !this.gone && this.target === target);
  }

  /** @param {string} mode */
  switchTo(mode) {
    if (this.rich && !hidden()) {
      this.mode = mode;
      this.nav.handle.focus();
    }
  }
  /** @param {number} by @param {Context} cx */
  tab(by, cx) {
    const stops = hidden() ? ["close"] : [...(this.rich ? ["mode"] : []), ...(this.source ? ["edit"] : []), ...(this.html ? ["browser"] : []), "close"];
    const state = this.codeView();
    if (state) stops.unshift("");
    const i = this.ring || state ? stops.indexOf(this.ring) : by > 0 ? -1 : 0;
    this.ring = stops[(i + by + stops.length) % stops.length];
    if (state && !this.ring) state.focus(); else this.nav.handle.focus();
    cx.notify();
  }

  codeView() { return this.message || hidden() ? null : this.mode === "preview" ? this.json : this.source; }

  /** @param {{keystroke:string, is_held?:boolean}} e @param {Context} cx */
  key({ keystroke: key, is_held }, cx) {
    if (key === "enter" && this.ring === "browser") { if (!is_held) this.openInBrowser(cx); return true; }
    if (key === "space" || key === "escape") { if (!is_held) this.dismiss(); return true; }
    if (key === "enter" && this.ring === "close") { if (!is_held) this.dismiss(); return true; }
    if (key === "e" || (key === "enter" && this.ring === "edit")) { if (!is_held) this.edit(); return true; }
    if (key === "m" || (key === "enter" && this.ring === "mode")) {
      if (!is_held) this.switchTo(this.mode === "preview" ? "source" : "preview");
      return true;
    }
    if (this.ring === "mode" && (key === "left" || key === "right")) { this.switchTo(key === "left" ? "preview" : "source"); return true; }
    const { list } = this;
    if (this.mode !== "preview" || !this.markdown || !list.view) return false;
    const step = sizes().line, page = Math.max(step, list.view.height - step);
    const moves = { up: -step, down: step, pageup: -page, pagedown: page, home: -list.height, end: list.height };
    if (!Object.hasOwn(moves, key)) return false;
    list.scrollTo(list.offset + moves[/** @type {keyof typeof moves} */ (key)]);
    return true;
  }

  /** @param {number} width */
  toolbar(width) {
    const s = sizes(), p = palette(), { file = "", on } = this.target ?? {};
    const split = file.startsWith("/") ? file.lastIndexOf("/") : Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
    const name = clean(names("label", file.slice(split + 1))) || "Quick look";
    const path = clean([names("machine", on), names("path", file.slice(0, split || 1))].filter(Boolean).join(" · "));
    const title = [name, path].filter(Boolean).join(" · ");
    const ring = this.nav.handle.is_focused() ? this.ring : "";
    const head = div().id("head").w_full().h(s.head + 8).pl(s.x.icon).pr(s.x.inset).flex().items_center().gap(6).cursor_grab()
      .on_mouse_down("left", (_e, cx) => { this.ring = ""; this.nav.focus(); cx.notify(); })
      .child(icon(fileIcon(file), { ink: p.foreground }))
      .child(div().id("title").flex_1().min_w(0).pl(4).flex().items_center().gap(10).tooltip(title)
        .child(div().max_w(width / 2).truncate().text_size(s.text).font_weight(550).text_color(p.foreground).child(name))
        .child(div().flex_1().min_w(0).truncate().text_size(s.small).text_color(p.muted).child(path)));
    if (this.rich && !hidden()) {
      const { el } = segment({ choices: [["preview", this.rich], ["source", "Source"]], value: this.mode,
        set: (value, cx) => { this.ring = ""; this.switchTo(value); cx.notify(); } },
      { id: "mode", label: "View (M)", max: width * 0.34 });
      head.child(this.outline(el.tooltip("Switch view (M)"), ring === "mode"));
    }
    if (this.source && !hidden()) head.child(this.outline(button({ id: "edit", label: "Edit", icon: "pencil", quiet: true, zone: "float", act: () => this.edit() }).tooltip("Edit in a tab (E)"), ring === "edit"));
    if (this.html && !hidden()) head.child(tool({ id: "browser", icon: "globe", name: "Open in Browser", zone: "float", ring: ring === "browser", act: cx => this.openInBrowser(cx) }));
    return head.child(tool({ id: "close", icon: "x", name: "Close (Esc or Space)", zone: "float", ring: ring === "close", act: () => this.dismiss() }));
  }
  /** @param {El} el @param {boolean} ring */
  outline(el, ring) {
    return ring ? el.child(div().absolute().inset_0().rounded(sizes().radius.row).border(2).border_color(palette().accent)) : el;
  }

  /** @param {Context} cx @param {number} width @param {number} height */
  body(cx, width, height) {
    const s = sizes(), p = palette();
    const box = div().id("body").w(width).h(height).overflow_hidden().bg(p.background).flex().flex_col().items_center().justify_center()
      .on_mouse_down("left", (_e, cx) => {
        this.ring = "";
        if (!this.codeView()) this.nav.focus();
        cx.stop_propagation(); cx.notify();
      });
    const message = hidden() ? "Preview hidden with names" : this.photo ? "" : this.message;
    if (message) return box.text_size(s.text).text_color(p.muted).child(message);
    if (this.photo) {
      const scale = Math.min(1, (width - 16) / this.photo.width, (height - 16) / this.photo.height);
      return box.tooltip(`${this.photo.width} × ${this.photo.height}`).child(image(this.photo.asset).w(this.photo.width * scale).h(this.photo.height * scale));
    }
    const room = height - (this.note ? s.row : 0);
    if (this.note) box.child(div().h(s.row).flex().items_center().text_size(s.small).text_color(p.muted).child(this.note));
    if (this.mode === "preview" && this.markdown) {
      this.list.set([{ key: "article", draw: () => div().w_full().p(s.x.icon).text_size(s.text).line_height(`${s.line}px`).text_color(p.foreground)
        .child(TextView.markdown("markdown", this.markdown).raw_html(false).selectable(true).on_link_click(() => {})) }]);
      return box.child(this.list.scroll(cx, { width, height: room }));
    }
    const state = this.codeView();
    if (state) {
      const font = codeFont();
      box.child(Editor.new(state).w(width).h(room).font_family(font.family).text_size(s.text).line_height(`${s.line}px`))
        .child(afterLayout("code/" + this.mode, () => { if (!this.gone && !this.ring && !this.nav.left) state.focus(); }));
    }
    return box;
  }

  /** @param {Context} cx */
  render(cx) {
    const size = windowSize() ?? { width: 1100, height: 700 }, s = sizes();
    const width = Math.max(240, Math.min(1000, Math.round(size.width * 0.76))), height = Math.max(140, Math.round(size.height * 0.76));
    const plate = plateOf(div().relative().w(width).h(height).overflow_hidden()).role("dialog").accessibility_label("Quick look")
      .child(this.toolbar(width)).child(this.body(cx, width, height - s.head - 8));
    const wait = unbound(), context = "KanadePreview";
    const root = this.nav.attach(div().relative().p(EDGE).child(plate)).key_context(`${PANEL} ${context}`)
      .on_action(ACTION.next, (_e, cx) => this.tab(1, cx)).on_action(ACTION.before, (_e, cx) => this.tab(-1, cx))
      .on_action("kanade.preview.close", () => this.dismiss())
      .on_action("kanade.preview.edit", () => this.edit())
      .on_action("kanade.preview.switch", (_e, cx) => { this.key({ keystroke: "m" }, cx); cx.notify(); })
      .child(afterLayout("born", () => {
        if (!checking() && !this.gone && !this.codeView()) this.nav.handle.focus();
      }));
    // A read-only native editor can still take the keyboard to select and copy text.
    if (wait) root.child(afterLayout("viewer/" + wait, cx => {
      const keys = { escape: "close", space: "close", e: "edit", m: "switch" };
      cx.bind_keys(Object.entries(keys).map(([keystroke, name]) => ({ keystroke, context: context + " > Input", action: "kanade.preview." + name })));
    }));
    return root;
  }
}
