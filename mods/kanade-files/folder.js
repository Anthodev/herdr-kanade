// The folder shown: what was read of it, what is unfolded in it, and when it is read again. It lives as long as its space
// may show it again; a read that ends after another folder took its place still belongs to it.
import { exec, watchFolder, window } from "herdr";
import { FIRST, FULL, readContent } from "./diff.js";
import { listFolder } from "./disk.js";
import { baseOf, readState } from "./git.js";
import { changed, due, ended, newPace, started } from "./pace.js";
import { emptyState } from "./parse.js";
import { ancestors, dirOf, relTo, under } from "./paths.js";
import { onWindows } from "./repo.js";
import { unseen } from "./rows.js";

/** @typedef {import("gpui-kit").AsyncContext} AsyncContext @typedef {import("gpui-kit").Context} Context */
/** Processes at once. */
const LANES = 6;
/** The folders of the changed files are unfolded at first, when they are few. */
const FEW = 12;

/** At most LANES of them at a time. @template T, R @param {Iterable<T>} all @param {(x: T) => Promise<R>} f */
async function each(all, f) {
  const queue = [...all];
  await Promise.all(Array.from({ length: Math.min(LANES, queue.length) }, async () => { for (let x; (x = queue.shift()) !== undefined;) await f(x); }));
}
const front = () => window()?.active !== false;

export class Folder {
  /** @param {string} key @param {string} root @param {string | null} on its machine */
  constructor(key, root, on) {
    this.key = key; this.root = root; this.on = on;
    this.state = emptyState();
    /** @type {Map<string, import("./disk.js").Listing>} */ this.listings = new Map();
    /** @type {Map<string, string>} */ this.errors = new Map();
    /** @type {Map<string, import("./diff.js").Content>} */ this.contents = new Map();
    /** @type {Set<string>} */ this.open = new Set();
    /** @type {Set<string>} */ this.shut = new Set();
    /** @type {Set<string>} */ this.files = new Set();
    /** Those asked for in full. @type {Set<string>} */ this.long = new Set();
    /** @type {Map<string, number>} */ this.wide = new Map();
    /** Unfolded while a read was going on. @type {Folder["listings"]} */ this.late = new Map();
    this.only = false; this.offset = 0;
    /** Changes with anything above. */ this.rev = 0;
    /** The folder was read once. */ this.ready = false;
    /** @type {import("./git.js").Base | null} */ this.base = null;
    this.pace = newPace(Date.now()); this.loading = false; this.again = false;
    /** The root with its links resolved, as a watch says it. @type {string | null | undefined} */ this.real = undefined;
    /** @type {import("herdr").FolderWatch | null} */ this.watch = null; this.watching = false; this.shown = false;
    /** What the watch saw since the last read; null: anything may have changed. @type {Set<string> | null} */ this.touched = null;
  }

  /* ---------- reading ---------- */

  /** Reads all that is shown again. Not from render(). @param {AsyncContext} cx @param {(cx: AsyncContext) => void} done */
  read(cx, done) {
    if (this.loading) { this.again = true; return; }
    const began = Date.now(), { touched } = this;
    this.loading = true; this.again = false; this.touched = this.watching ? new Set() : null; this.late.clear();
    started(this.pace);
    cx.spawn(async cx => {
      try { await this.readAll(cx, touched); }
      catch (e) { console.error(e); }
      this.loading = false; this.ready = true; this.rev++;
      ended(this.pace, Date.now() - began, Date.now(), this.watching);
      done(cx);
      // Asked for meanwhile, by the person.
      if (this.again) this.read(cx, done); else this.follow(cx, done);
      cx.notify();
    });
  }

  /** @param {AsyncContext} cx @param {Set<string> | null} touched */
  async readAll(cx, touched) {
    const rest = () => cx.sleep(1), first = !this.ready, { base } = this;
    /** @type {Folder["listings"]} */ const listings = new Map();
    /** @type {Folder["errors"]} */ const errors = new Map();
    const [state] = await Promise.all([readState(this.root, this.on, base, rest), this.gather([""], listings, errors)]);
    this.base = baseOf(state);
    if (first && !this.open.size && state.files.size && state.files.size <= FEW) {
      for (const rel of state.files.keys()) for (const a of ancestors(rel)) this.open.add(a);
      await this.gather([...this.open].filter(rel => !dirOf(rel)), listings, errors);
    }
    // A file may have changed with the same count of lines: read again, unless the watch says which did (it is silent on what git ignores).
    const files = [...this.files].filter(rel => !this.contents.has(rel) || !touched || touched.has(rel) || !state.files.has(rel) || state.files.get(rel) !== this.state.files.get(rel) || String(state.lines.get(rel)) !== String(this.state.lines.get(rel)));
    await this.fill(files, state);
    for (const [rel, listing] of this.late) if (!listings.has(rel)) listings.set(rel, listing);
    this.state = state; this.listings = listings; this.errors = errors;
    // No change left: the filter has nothing to filter, and the tree is the person's again.
    if (!state.files.size) this.only = false;
  }

  /** Reads folders, and those unfolded in them. @param {string[]} rels @param {Folder["listings"]} listings @param {Folder["errors"]} errors */
  async gather(rels, listings, errors) {
    let next = rels;
    while (next.length) {
      /** @type {string[]} */ const found = [];
      await each(next, async rel => {
        try {
          const listing = await listFolder(under(this.root.replace(/[\\/]+$/, ""), rel) || "/", this.on);
          listings.set(rel, listing);
          const { list } = listing, alone = rel && list.length === 1 && list[0].dir && !list[0].link;
          for (const e of list) if (e.dir && (alone || this.open.has(under(rel, e.name)))) found.push(under(rel, e.name));
        } catch (e) { errors.set(rel, String(/** @type {any} */ (e)?.message ?? e)); }
      });
      // A link may lead back above.
      next = found.filter(rel => !listings.has(rel) && rel.split("/").length < 40);
    }
  }

  /** @param {string[]} files @param {import("./parse.js").State} state */
  async fill(files, state) {
    await each(files, async rel => {
      const content = await readContent(this.root, this.on, rel, state, this.long.has(rel) ? FULL : FIRST);
      if (this.files.has(rel)) this.contents.set(rel, content);
    });
  }

  /* ---------- what the person does ---------- */

  /** @param {string} rel @param {AsyncContext | Context} cx */
  flipFolder(rel, cx) {
    this.rev++;
    // The changed files alone fold in shut; without a change the filter is off, stale or not.
    if (this.only && this.state.files.size) { if (!this.shut.delete(rel)) this.shut.add(rel); return; }
    this.only = false;
    if (this.open.delete(rel)) return;
    this.open.add(rel);
    this.load([rel], [], cx);
  }
  /** @param {string} rel @param {AsyncContext | Context} cx */
  flipFile(rel, cx) {
    this.rev++;
    if (this.files.delete(rel)) { this.contents.delete(rel); this.long.delete(rel); return; }
    this.files.add(rel);
    this.load([], [rel], cx);
  }
  /** The rest of a file. @param {string} rel @param {AsyncContext | Context} cx */
  lengthen(rel, cx) { this.long.add(rel); this.load([], [rel], cx); }
  /** @param {string[]} rels @param {boolean} show @param {AsyncContext | Context} cx */
  showDiffs(rels, show, cx) {
    this.rev++;
    if (!show) { for (const rel of rels) { this.files.delete(rel); this.contents.delete(rel); this.long.delete(rel); } return; }
    const fresh = rels.filter(rel => !this.files.has(rel)), folders = new Set(rels.flatMap(ancestors));
    for (const rel of rels) this.files.add(rel);
    for (const rel of folders) { this.shut.delete(rel); this.open.add(rel); }
    this.load([...folders].filter(rel => !dirOf(rel)), fresh, cx);
  }
  /** Folders, then files. @param {string[]} folders @param {string[]} files @param {AsyncContext | Context} cx */
  load(folders, files, cx) {
    cx.spawn(async (/** @type {AsyncContext} */ cx) => {
      /** @type {Folder["listings"]} */ const listings = new Map();
      /** @type {Folder["errors"]} */ const errors = new Map();
      await Promise.all([this.gather(folders, listings, errors), this.fill(files, this.state)]);
      for (const [rel, listing] of listings) { this.late.set(rel, listing); this.listings.set(rel, listing); this.errors.delete(rel); }
      for (const [rel, error] of errors) this.errors.set(rel, error);
      this.rev++;
      cx.notify();
    });
  }

  /* ---------- when it is read again ---------- */

  /** Each second, while shown. @param {AsyncContext} cx @param {(cx: AsyncContext) => void} done */
  look(cx, done) { if (!this.loading && due(this.pace, front(), Date.now(), this.watching)) this.read(cx, done); }

  /** Watches this computer's folders; Herdr can't watch another machine's, nor a tree too large. @param {AsyncContext} cx @param {(cx: AsyncContext) => void} done */
  follow(cx, done) {
    if (this.on || this.watching || !this.shown) return;
    this.watching = true;
    cx.spawn(async cx => {
      try {
        if (this.real === undefined) this.real = onWindows(null) ? null : await exec("sh", ["-c", `cd "$1" && pwd -P`, "kanade-files", this.root]).then(r => r.code === 0 ? r.stdout.replace(/\n$/, "") : null, /** @returns {null} */ () => null);
        while (this.shown) {
          const paths = await (this.watch = watchFolder(this.root));
          if (!this.shown) break;
          // Herdr took it back, for another folder: what happened meanwhile isn't known.
          if (!paths?.length) { this.touched = null; this.base = null; break; }
          if (this.touch(paths) && changed(this.pace, front(), Date.now()) && !this.loading) this.read(cx, done);
          else if (this.loading) this.pace.dirty = true;
        }
      } catch { /* too large to watch: the clock does it */ }
      this.watching = false; this.watch = null; this.touched = null;
    });
  }
  /** Whether one of these paths shows. @param {string[]} paths */
  touch(paths) {
    let shows = false;
    for (const path of paths) {
      const rel = relTo(this.root, path) ?? relTo(this.real, path);
      if (rel && unseen(rel, this.state, this.listings)) continue;
      shows = true;
      // A repository made or removed here, a commit, or too much to say.
      if (!rel || rel === ".git" || rel === ".jj") this.base = null;
      if (!rel || /^\.(?:git|jj)(?:\/|$)/.test(rel)) this.touched = null; else this.touched?.add(rel);
    }
    return shows;
  }
  /** Another folder takes its place. */
  hide() { this.shown = false; this.watch?.cancel(); }
}
