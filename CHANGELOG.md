# Changelog

## [Unreleased]

- docs(kanade): document agent reliability and visibility controls
- fix(preview): allow explicitly selected HTML pages in hidden directories
- feat(quotas): support per-window visibility preferences
- feat(sessions): add space, repository and all session scopes
- fix(notifications): preserve attention alerts and suppress premature completions
- fix(agents): preserve active descendants and consistent activity history
- fix(subagents): secure transcript discovery and targeted stop requests
- fix(pi): reconcile nested workflows and background agent lifecycles
- feat(layout): add optional Glass mode to Mocha and Dark
- docs(readme): add Kanade screenshots and Herdr gallery preview

## [0.3.0] - 2027-01-01

### Features

- feat(files): open HTML in the browser from Files, Quick Look and the editor ([c69cb167b10f](https://github.com/Anthodev/herdr-kanade/commit/c69cb167b10f91fa040f3891ec16af9985a1209c449ea1ee7606ce846f241c8e))
- feat(motion): unify hover fades and slide idle agent counts beside aligned actions ([19bf26feefbf](https://github.com/Anthodev/herdr-kanade/commit/19bf26feefbffd6a8fb53f99625466d7ce1fa047235367f9668fb7bef27b4866))

### Fixes

- fix(spaces): right-align idle agent counts when branch names are hidden ([3fa0ef33f7b4](https://github.com/Anthodev/herdr-kanade/commit/3fa0ef33f7b4a1991734564d4d2cef298a1db95adbaa38f8f9764ef82f54c120))
- fix(sessions): limit Sessions and Go to results to the active space ([4d21b90b7b4a](https://github.com/Anthodev/herdr-kanade/commit/4d21b90b7b4a4011a1025b1ac60053297038f99739450dfde0c9e080b64fc88d))
- fix(spaces): exclude agents with running sub-agents from idle counts ([4ee1f47a71dc](https://github.com/Anthodev/herdr-kanade/commit/4ee1f47a71dcbafa8a13e923ae1b7c33e38537993e48504f5f3ab3a747704898))

### Performance

- perf(spaces): assign space icons once per sidebar render ([3be89f580c7d](https://github.com/Anthodev/herdr-kanade/commit/3be89f580c7d035a793ed5f2eeff887eb9fef1b59a53aa6fd8b5b0c58fcbff93))

Full changelog: [v0.2.0...v0.3.0](https://github.com/Anthodev/herdr-kanade/compare/v0.2.0...v0.3.0)

## [0.2.0] - 2027-01-01

### Features

- feat(spaces): launch terminals and agents from the space menu ([1ebed5a8ed6e](https://github.com/Anthodev/herdr-kanade/commit/1ebed5a8ed6e1364a092e83daeaf085c97a3bcccc1d968bfe994bf3bb6abc4b1))
- feat(spaces): show idle agent counts beside aligned branch names ([1c6c5105187d](https://github.com/Anthodev/herdr-kanade/commit/1c6c5105187dc80cc62112e22fdc26faf66dcad1a4fb1dea5ed354508955c771))
- feat(quota): hide individual providers from the sidebar or layout settings ([0a83a0828508](https://github.com/Anthodev/herdr-kanade/commit/0a83a0828508e43cd1a482a9e02fffc85f4132614516e45abcebc97c59549cd1))
- feat(toast): adapt notifications to agent, terminal and tool icons ([7e2e71cc0ede](https://github.com/Anthodev/herdr-kanade/commit/7e2e71cc0edec7736c278794757bdc2175fb4446ff5489a1126c750fc87c05d5))

### Fixes

- fix(tabs): close tabs in one click and confirm before closing a space ([1d1e7331ed5c](https://github.com/Anthodev/herdr-kanade/commit/1d1e7331ed5c60a6f39c8b992ffe6a04607ab5c9d251be6b999cf319c461cc53))
- fix(update): prevent duplicate recovery launches during swaps and rollbacks ([c4e4307ddf5d](https://github.com/Anthodev/herdr-kanade/commit/c4e4307ddf5df74b1d5b47166af30ea1382f7f9da894cfe3bdd664521b7c8da8))
- fix(update): guard recovery against stale locks and late exit signals ([7b7145555a1e](https://github.com/Anthodev/herdr-kanade/commit/7b7145555a1eda341bbd238b66b5ad71748a87d64a5cf3c3a39b09c51bfa3f32))

Full changelog: [v0.1.0...v0.2.0](https://github.com/Anthodev/herdr-kanade/compare/v0.1.0...v0.2.0)

## [0.1.0] - 2026-12-31

Kanade is a native Herdr App layout built around a single design language. Shells, coding agents, and files share the same compact row. An icon tells you what you’re looking at. A thin stroke of color tells you what needs attention.

Subtle shifts in background tone separate the workspace from the sidebars without drawing borders around each pane. Details unfold where you find them: sub-agents beneath their parent, a diff beneath its file. The result is a dense workspace that stays quiet until something needs you.

### Features

- feat(layout): initialize Herdr Kanade ([2a90c053704b](https://github.com/Anthodev/herdr-kanade/commit/2a90c053704be84b06dba865ce09d164054b0f8df79f0c46f35cee6e2dedc8eb))

### Fixes

- fix(files): distinguish missing folders from access errors across shells

### Changes

- Notes is included in the source for this first release but is not shown in the active layout, settings or Go to; its code and data stay on disk.
