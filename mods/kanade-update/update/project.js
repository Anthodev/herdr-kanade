// All the updater has to know about whom it updates. The scripts of a release read it too; apply.sh, which must stand
// alone, holds the same names written out (tests/update-apply.test.mjs compares them).

export const PROJECT = Object.freeze({
  /** On GitHub, the only place a release comes from. */
  repo: "Anthodev/herdr-kanade",
  /** The release's archive (`<layout>-vX.Y.Z.tar.gz`), its top folder, and the layout's name. */
  layout: "herdr-kanade",
  /** Its mods are mods/<prefix>*; `host`, the one this runs in, is swapped last. */
  prefix: "kanade-",
  host: "kanade-update",
  /** Its folder in Herdr's: <data>/update/ and <data>/backups/ are the updater's, nothing else in it is. */
  data: "kanade",
  /** What a release says of itself. */
  asset: "kanade-release.json",
  title: "Kanade",
  /** Of Herdr's environment, for tests: http://127.0.0.1:<port> in place of GitHub. */
  env: "KANADE_UPDATE_SOURCE",
  shared: Object.freeze({ status: "kanade.update", mode: "kanade.updates" }),
});
