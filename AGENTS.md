# Kanade

`Anthodev/herdr-kanade` is a native Herdr App layout. The switch name is `herdr-kanade`. Use English for user-facing text and repository documentation.

## Protect the running session

- Treat the user's Herdr configuration and state as read-only. A linked checkout can change a running layout immediately. Establish which tree you are editing before changing runtime files.
- **One-time reload exception:** Only when the user explicitly requests a layout reload, you may target their personal Herdr session to reload the active `herdr-kanade` layout once. Confirm the target session and active layout first. If either is unclear or a direct reload is unavailable, ask before proceeding. This does not authorize configuration edits, switching layouts, restarting Herdr or Pi, or testing in that session.
- Test UI changes only in an authorized, uniquely named `KANADE_BENCH`. Read [the bench guide](scripts/bench/README.md) and [the recipe](RECIPE.md#check-the-layout-in-isolation) first. For tests, use `scripts/bench/do` for Herdr and `hc` and never target a personal session. Never kill processes by name or reuse someone else's bench.
- Use fake agents, credentials and provider responses. Verify the fake program wins in the bench terminal's actual `PATH`. Do not install Pi extensions or contact live services for tests.
- In a jj workspace even `jj status` can record a snapshot. For inspection use `jj --ignore-working-copy --at-op=@` with a read command, or `git --no-optional-locks` for Git metadata. Do not move a jj workspace with Git. Commit, push, tag or publish only on explicit request.

## Before editing

- **Mod or shortcut:** read the target `main.js` contract, [mod boundaries](mods/README.md) and [shared APIs](lib/README.md). If present, read `tasks/brief-mods.md` for lot constraints. Check Herdr's installed `AGENTS.md` and declarations for host API questions, read-only.
- **Interaction or appearance:** follow [DESIGN.md](DESIGN.md). Check the matching prototype in `prototypes/` and the examples in `dev/kanade-gallery/`. Use shared palette, sizing, list, keyboard and focus helpers.
- **Installation or update:** compare [the user instructions](README.md#install) with `link.sh`, `mods/kanade-core/install.js` and `mods/kanade-update/update/`. Preserve other layouts, local edits, notes and shortcut sections. Keep `CHANGELOG.md` under Unreleased until a release is requested.

## Keep the contracts intact

1. A mod imports local files. Edit shared code in `lib/`, never generated copies or `self.js`. A local file with the same name as a library file counts as a copy. Bring third-party licenses and notices into `licenses/` and the receiving mod; record provenance in `mod.json`.
2. Publish only changed `kanade.*` values: each shared write persists and redraws every mod. Core applies layout choices; the strip selects pages. A command reaches a visible instance only. Bind keys under `layout:herdr-kanade` to core or an always-present service.
3. Keep stable row IDs and pointer targets, including with Motion off. Preserve active input across redraws. Provide keyboard and menu access to hover actions, and Undo or a second press for destructive actions. Treat file names, agent output and remote text as data.
4. Use `lib/repo.js` for repository discovery. Background reads must not snapshot jj or trigger Git maintenance. Check plain folders, Git, both jj forms and a nested Git repository.

## Regenerate in order

For one assigned mod, replace `kanade-side` in `node scripts/sync-lib.mjs --mod kanade-side` with its name. Check with the same command plus `--check`. Stay within your write scope; report shared changes to the integrator.

**Integrator only**, after all source changes are present:

1. Run `node scripts/sync-lib.mjs` to propagate library changes.
2. If the base layout, its options or themes changed, run `KANADE_WRITE=1 node --test tests/layout.test.mjs` to regenerate the layout and embedded themes. Leave `KANADE_WRITE` unset for validation.
3. Run `node scripts/sync-install.mjs` last when mods, `VERSION` or `keys.json` changed. It owns `mods/kanade-update/install/`. The manifest uses SHA-256 Git blob IDs and executable bits, not raw file checksums. Inspect the generated diff.

## Verify

Run focused Node tests first. For integration use the [CI commands](README.md#development) and [.github/workflows/ci.yml](.github/workflows/ci.yml). The full suite writes temporary Git and jj repositories and binds loopback ports. If either is forbidden, select tests that do neither and state the gap. Type tests can skip without `tsc` or `gpui-kit.d.ts`; set `KANADE_TYPES` to its directory or keep your populated bench running.

For UI work, verify each affected mod, `errors: []` and a clean `app.log`. Inspect captures and exercise real input in both themes and densities at 1440×900 and 1100×700. Stop your bench with `scripts/bench/down` even on failure. Report changed files, commands, exit codes, skips and unverified cases separately.
