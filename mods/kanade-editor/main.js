// kanade-editor: a native text editor tab. Props { file, folder, on, line? }.
// Commands  focus, save, find, reload
// Writes    only on Save, local existing UTF-8 files, comparing the original bytes.
//           Unsaved local edits: private localStorage before close, never shared.
// Reads     readTextFile on the file's own machine; remote files are read-only.
// Browser   Open in Browser serves the saved file (never the draft) through
//           browser.js: a temporary loopback preview of the project assets.
// Files     document.js: text, line endings and offsets. recovery.js: closed drafts.
import { View, div } from "gpui-kit";
import { Editor, EditorState, Input, InputState } from "gpui-base";
import { checking, keys, props, readTextFile, spaces, window, writeTextFile } from "herdr";
import { Arms } from "./arm.js";
import { bar } from "./bar.js";
import { Browser, isHtml } from "./browser.js";
import { commands } from "./bus.js";
import { UNSEEN } from "./color.js";
import { compose, FileIssue, find, LIMIT, language, lineStart, snapshot, target } from "./document.js";
import { Floats, tool } from "./float.js";
import { fileIcon, icon } from "./icon.js";
import { editorLine } from "./inspect.js";
import { keyText } from "./keys.js";
import { afterLayout, onSize } from "./motion.js";
import { hidden, names } from "./names.js";
import { current, keep, recovery, verifiedBase } from "./recovery.js";
import { codeFont, sizes } from "./sizes.js";
import { palette } from "./theme.js";

/** @typedef {import("gpui-kit").Context} Context */
const WHERE = "KanadeEditor";
const visibleTab = () => spaces().find(s => s.active)?.tabs.find(t => t.active);
const BIND = { "ctrl-s": "save", "cmd-s": "save", "ctrl-f": "find", "cmd-f": "find", "shift-f10": "menu" };
let bound = "";
const hint = (/** @type {string} */ key) => {
  const mac = window()?.platform === "macos";
  return keyText((mac ? "cmd-" : "ctrl-") + key, mac);
};
const clean = (/** @type {string} */ text) => text.replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu, "�");
const TOO_LONG = "Too long to save or recover. Shorten the text before closing.";
const UNREADABLE = "Can't read this file. Check access, size and UTF-8 encoding.";

export default class EditorTab extends View {
  /** Set in init(). @type {import("gpui-base").InputState} */ query = /** @type {any} */ (null);
  /** @type {import("gpui-kit").FocusHandle} */ handle = /** @type {any} */ (null);
  /** @type {Floats} */ floats = /** @type {any} */ (null);
  arms = new Arms();
  /** @type {import("gpui-base").EditorState | null} */ state = null;
  /** @type {ReturnType<typeof snapshot> | null} */ base = null;
  /** @type {string | null} */ pending = null;
  // A previous tab's write may have landed, even if the user undid back to base.
  /** @type {string | null} */ unverified = null;
  /** @type {import("./recovery.js").Slot | null} */ slot = null;
  owner = "";
  recoveryFailed = false;
  dirty = false;
  writing = false;
  browser = new Browser();
  restored = false;
  loading = false;
  closed = false;
  message = "";
  finding = false;
  missed = false;
  wrap = false;
  width = 600;

  /** @param {unknown} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) {
    this.source = target(props());
    this.handle = cx.focus_handle();
    this.floats = new Floats(cx, { onClose: () => this.arms.drop() });
    this.floats.back = () => this.focus();
    this.query = InputState.new({ placeholder: "Find in file" });
    this.query.on("submit", (e, cx) => this.step(cx, e.shift));
    this.query.on("change", (_e, cx) => { this.missed = false; cx.notify(); });
    if (checking()) return;
    commands(cx, { focus: () => this.focus(), save: cx => this.save(cx), reload: cx => this.reload(cx), find: cx => this.search(cx) });
    this.handle.focus();
    if (!this.source) this.message = "Open a file from Files or Go to.";
    else if (this.readonly) this.reload(cx);
  }

  focus() {
    if (hidden()) this.handle.focus();
    else if (this.finding) this.query.focus();
    else if (this.state) this.state.focus();
    else this.handle.focus();
  }

  get readonly() { return this.source?.on != null || Boolean(this.base?.mixed); }
  get html() { return Boolean(this.source && isHtml(this.source.file)); }
  get busy() { return this.loading || this.pending !== null; }

  /** @param {string | undefined} text */
  hasEdits(text) { return this.unverified !== null || text !== this.base?.text; }

  /** The host can interrupt close() even before its first await. setItem
   * updates the live store immediately and queues persistence in the host.
   * @param {string} text */
  checkpoint(text) {
    if (!this.source || this.source.on !== null || !this.base || text.length > LIMIT) return;
    try {
      if (this.slot && !current(this.slot)) return;
      if (!this.readonly && (this.hasEdits(text) || this.pending !== null)) {
        this.slot = keep(this.slot, this.owner, this.source.file, this.base.raw, text, this.unverified ?? this.pending);
      } else if (this.slot) {
        localStorage.removeItem(this.slot.key);
        this.slot = null;
      }
      this.recoveryFailed = false;
    } catch { this.recoveryFailed = true; }
  }

  /** Don't discard typing between the second press and completion of the read.
   * Keep the old control (including undo) until its replacement is ready. @param {Context} cx */
  reload(cx) {
    const source = this.source;
    if (!source || (!source.on && !this.owner) || this.busy || this.closed || (this.state && hidden())) return;
    const before = this.state?.value();
    if (this.base && !this.readonly && this.hasEdits(before) && !this.arms.press("reload", cx)) return;
    this.arms.drop();
    this.loading = true;
    cx.notify();
    cx.spawn(async cx => {
      let disk;
      try { disk = await readTextFile(source.file, { on: source.on }); }
      catch { disk = undefined; }
      if (this.closed) return;
      this.loading = false;
      try {
        if (before !== this.state?.value()) throw new FileIssue("Reload cancelled. You edited the file.");
        const draft = !this.state && source.on === null ? recovery(this.owner, source.file, disk ?? null) : null;
        if (!draft && disk == null) throw new FileIssue(disk === null ? "File not found." : UNREADABLE);
        const base = draft?.base ?? snapshot(/** @type {string} */ (disk));
        this.install(source, base, draft?.text ?? base.text, draft?.unverified ?? null);
        if (draft) this.slot = draft.slot;
        this.restored = Boolean(draft && this.dirty);
        this.message = draft && disk !== base.raw ? "Draft restored. The file changed or is unavailable." : "";
        this.checkpoint(draft?.text ?? base.text);
      } catch (e) {
        this.message = e instanceof FileIssue ? e.message : UNREADABLE;
      }
      cx.notify();
    });
  }

  /** @param {import("./document.js").Target} source @param {ReturnType<typeof snapshot>} base
   * @param {string} text @param {string | null} unverified */
  install(source, base, text, unverified) {
    const font = codeFont();
    const next = EditorState.new({ value: text, language: language(source.file), font_family: font.family, font_size: sizes().text,
      readonly: source.on !== null || base.mixed, soft_wrap: this.wrap, hard_tabs: /^\t/m.test(text) });
    if (next.value() !== text) { next.release(); throw new FileIssue("Can't represent this text without changes."); }
    const at = this.state ? Math.min(text.length, this.state.selected_range().start) : lineStart(text, source.line);
    next.set_selected_range({ start: at, end: at });
    const focus = this.handle.is_focused() || this.writing;
    next.on("focus", () => { if (next === this.state) this.writing = true; });
    next.on("blur", () => { if (next === this.state) this.writing = false; });
    next.on("change", (_e, cx) => {
      if (this.state !== next || this.closed) return;
      this.arms.drop();
      const value = next.value();
      this.dirty = this.hasEdits(value);
      this.checkpoint(value);
      if (value.length > LIMIT) this.message = TOO_LONG;
      else if (this.message === TOO_LONG) this.message = "";
      this.missed = false;
      cx.notify();
    });
    this.state?.release();
    this.writing = false;
    this.state = next;
    this.base = base;
    this.unverified = unverified;
    this.dirty = this.hasEdits(text);
    if (focus) this.focus();
  }

  /** @param {Context} cx */
  save(cx) {
    const { source, state, base } = this;
    if (!source || source.on !== null || !state || !base || base.mixed || this.busy || this.closed || hidden()) return;
    this.arms.drop();
    const text = state.value();
    if (!this.hasEdits(text)) return;
    if (text.length > LIMIT) { this.message = TOO_LONG; cx.notify(); return; }
    let raw;
    try { raw = compose(base, text); }
    catch (e) { this.message = e instanceof FileIssue ? e.message : "Can't save this text."; cx.notify(); return; }
    this.pending = raw;
    this.checkpoint(text);
    cx.notify();
    cx.spawn(async cx => {
      try {
        let expected = base.raw;
        if (this.unverified !== null) {
          // Resolve the previous write before replacing its recovery information.
          const disk = await readTextFile(source.file, { on: source.on });
          if (this.closed) return;
          const verified = verifiedBase(base.raw, this.unverified, disk);
          if (!verified || verified.mixed || (this.slot && !current(this.slot))) throw new FileIssue("File changed.");
          // Seeing A after undoing a pending A → B does not mean B failed.
          // A no-op save must not throw away the user's intent to restore A.
          if (disk === raw && raw !== this.unverified) throw new FileIssue("Write not verified.");
          this.base = verified;
          expected = verified.raw;
          this.unverified = null;
          this.dirty = this.hasEdits(state.value());
          this.checkpoint(state.value());
        }
        if (raw !== expected) await writeTextFile(source.file, raw, expected);
        if (this.closed) return;
        // The user can keep typing while the write is in flight.
        this.base = { ...base, raw, text };
        this.restored = false;
        const value = state.value();
        this.dirty = value !== text;
        this.message = value.length > LIMIT ? TOO_LONG : "";
      } catch {
        if (this.closed) return;
        this.message = "Not saved. The file changed or can't be written. Your edits are still here.";
      }
      this.pending = null;
      this.checkpoint(state.value());
      cx.notify();
    });
  }

  /** Serves the saved file only: a draft is neither saved nor sent, and
   * stays exactly as it is, whatever the browser makes of the file on disk.
   * @param {Context} cx */
  openInBrowser(cx) {
    const { source, state } = this;
    const owner = this.owner || visibleTab()?.id;
    if (!source || !state || !owner) return;
    this.browser.open(cx, source, () => !this.closed && !this.busy && this.source === source && this.state === state && visibleTab()?.id === owner);
  }

  close() {
    this.closed = true;
    this.state?.release();
    this.query.release();
  }

  /** @param {Context} cx */
  search(cx) {
    if (!this.state || hidden()) return;
    this.finding = true;
    this.missed = false;
    this.query.focus();
    this.query.set_selected_range({ start: 0, end: this.query.value().length });
    cx.notify();
  }

  /** @param {Context} cx */
  endSearch(cx) { this.finding = false; this.focus(); cx.notify(); }

  /** @param {Context} cx */
  step(cx, backwards = false) {
    const { state } = this, query = this.query.value();
    if (!state || !query) return;
    const match = find(state.value(), query, state.selected_range(), backwards);
    this.missed = !match;
    if (match) state.set_selected_range(match);
    cx.notify();
  }

  /** @returns {import("./float.js").MenuSpec} */
  menu() {
    return { label: "Editor", rows: m => [
      this.state && !this.readonly && { key: "save", name: "Save", icon: "save", detail: hint("s"), act: m.go(cx => this.save(cx)) },
      this.state && this.html && !hidden() && { key: "browser", name: "Open in Browser", icon: "globe", detail: this.dirty ? "Saved file" : undefined, act: m.go(cx => this.openInBrowser(cx)) },
      this.state && { key: "find", name: "Find in file", icon: "search", detail: hint("f"), act: m.go(cx => this.search(cx)) },
      this.state && { key: "wrap", name: "Wrap lines", check: this.wrap, act: m.go(() => { this.wrap = !this.wrap; this.state?.set_soft_wrap(this.wrap); }) },
      this.source && { key: "reload", icon: "refresh-cw", name: this.arms.is("reload") ? "Press again to discard edits" : this.dirty ? "Discard edits and reload" : "Reload",
        act: cx => { this.reload(cx); if (!this.arms.is("reload")) m.close(cx); } },
    ] };
  }

  /** @param {Context} cx */
  more(cx, keyboard = false) { this.floats.open(cx, "more", this.menu(), undefined, keyboard); }

  head() {
    const s = sizes(), p = palette(), { source, width } = this;
    const file = source?.file ?? "", at = file.startsWith("/") ? file.lastIndexOf("/") : Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
    const name = clean(names("label", file.slice(at + 1))) || "Editor", path = clean(names("path", file.slice(0, at + 1)));
    const full = path ? path + (/[\\/]$/.test(path) ? "" : "/") + name : name;
    const status = this.loading ? "Loading…" : this.pending !== null ? "Saving…" : this.dirty ? this.restored ? "Restored · Unsaved" : "Unsaved" :
      source?.on ? "Read-only · " + clean(names("machine", source.on)) : this.base?.mixed ? "Read-only · Mixed line endings" : "";
    const head = div().id("header").relative().flex().flex_none().items_center().h(s.head).pl(s.x.icon).pr(s.x.inset).gap(4)
      .child(bar(this.message ? "blocked" : this.dirty ? "modified" : null, { id: "change", h: s.head }))
      .child(div().id("title").flex_1().min_w(0).flex().items_center().gap(10).overflow_hidden().tooltip(full).accessibility_label(full)
        .child(icon(fileIcon(file))).child(div().min_w(0).truncate().font_weight(550).text_color(p.foreground).child(name))
        .when(width >= 380, el => el.child(div().flex_1().min_w(0).truncate().text_size(s.small).text_color(p.muted).child(path))));
    if (status) head.child(div().id("status").max_w(Math.max(60, width * 0.35)).truncate().text_size(s.small).text_color(p.muted).tooltip(status).child(status));
    if (this.state && width >= 300) head.child(tool({ id: "find", icon: "search", name: "Find · " + hint("f"), zone: "sheet", size: s.act, act: cx => this.search(cx) }));
    if (this.state && this.html && width >= 380) head.child(tool({ id: "browser", icon: "globe", name: this.dirty ? "Open in Browser · saved file" : "Open in Browser", zone: "sheet", size: s.act, act: cx => this.openInBrowser(cx) }));
    if (this.state && !this.readonly) head.child(tool({ id: "save", icon: "save", name: "Save · " + hint("s"), zone: "sheet", size: s.act, act: cx => this.save(cx) }));
    return head.child(tool({ id: "more", icon: "ellipsis", name: "Editor menu", zone: "sheet", size: s.act,
      floats: this.floats, align: "right", act: cx => this.more(cx) }));
  }

  finder() {
    const s = sizes(), p = palette();
    return div().id("finder").flex().flex_none().items_center().pl(s.x.icon).pr(s.x.inset).h(s.row).gap(4)
      .child(icon("search"))
      .child(div().flex_1().min_w(0).pl(6).accessibility_label("Find in file")
        .child(Input.new(this.query).w_full().h(s.line).p(0).rounded(0).border(0).bg(UNSEEN).text_size(s.text).text_color(p.foreground)))
      .when(this.missed, el => el.child(div().text_size(s.small).text_color(p.muted).child("No match")))
      .child(tool({ id: "previous", icon: "chevron-up", name: "Previous · Shift Enter", zone: "sheet", size: s.act, act: cx => this.step(cx, true) }))
      .child(tool({ id: "next", icon: "chevron-down", name: "Next · Enter", zone: "sheet", size: s.act, act: cx => this.step(cx) }))
      .child(tool({ id: "end", icon: "x", name: "Close find · Esc", zone: "sheet", size: s.act, act: cx => this.endSearch(cx) }));
  }

  /** Only the visible tab mounts. Herdr publishes it after init(). If
   * selection changes before the first frame settles, wait for the next
   * visible paint rather than borrowing a different tab's name or slot.
   * @param {Context} cx */
  mount(cx) {
    const tab = visibleTab();
    if (!tab) return;
    cx.timer.after(0, cx => {
      if (this.closed || this.owner || !this.source) return;
      if (visibleTab()?.id !== tab.id) { cx.notify(); return; }
      this.owner = tab.id;
      this.source.line ??= editorLine(this.source.file, tab.name);
      this.handle.focus();
      this.reload(cx);
    });
  }

  /** @param {Context} cx */
  render(cx) {
    if (this.source && !this.readonly && !this.owner && !checking()) this.mount(cx);
    const s = sizes(), p = palette(), font = codeFont();
    if (hidden()) return div().id("hidden").size_full().flex().items_center().justify_center().track_focus(this.handle)
      .bg(p.surface).text_color(p.muted).text_size(s.text).child(this.dirty ? "Editor hidden with names · Unsaved" : "Editor hidden with names");
    const root = onSize(div().id("editor").size_full().flex().flex_col().overflow_hidden().text_size(s.text).bg(p.surface), (size, cx) => {
      if (size.width !== this.width) { this.width = size.width; cx.notify(); }
    }).track_focus(this.handle).key_context(WHERE)
      .on_action("kanade.editor.save", (_e, cx) => this.save(cx))
      .on_action("kanade.editor.find", (_e, cx) => this.search(cx))
      .on_action("kanade.editor.menu", (_e, cx) => this.more(cx, true))
      .on_key_down((e, cx) => {
        if (this.floats.isOpen()) return;
        if (e.key === "escape" && this.finding) this.endSearch(cx);
        else if (e.key === "menu" || e.keystroke === "shift-f10") this.more(cx, true);
        else if (e.keystroke === "ctrl-s" || e.keystroke === "cmd-s") this.save(cx);
        else if (e.keystroke === "ctrl-f" || e.keystroke === "cmd-f") this.search(cx);
        else return;
        cx.stop_propagation();
      })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.more(cx); })
      .child(this.head());
    if (this.message) root.child(div().id("notice").flex_none().px(s.x.icon).py(4).text_size(s.small).text_color(p.foreground).bg(p.tint).child(this.message));
    if (this.recoveryFailed) root.child(div().id("recovery").flex_none().px(s.x.icon).py(4).text_size(s.small).text_color(p.foreground).bg(p.tint).child("Recovery unavailable. Save before closing."));
    if (this.finding) root.child(this.finder());
    if (this.state) root.child(Editor.new(this.state).flex_1().min_h(0).font_family(font.family).text_size(s.text).line_height(`${s.line}px`));
    // Native editor and find controls own shortcuts at the Input level.
    const signature = checking() ? bound : JSON.stringify(keys() ?? []);
    if (signature !== bound) root.child(afterLayout("editor-keys-" + signature.length, cx => {
      bound = signature;
      cx.bind_keys(Object.entries(BIND).map(([keystroke, cmd]) => ({ keystroke, action: "kanade.editor." + cmd, context: WHERE + " > Input" })));
    }));
    return root;
  }
}
