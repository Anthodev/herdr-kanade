# Changelog

## [Unreleased]

## [0.4.2] - 2027-01-02

### Fixes

- fix(files): keep file previews in Quick Look instead of expanding rows ([0da27364639c](https://github.com/Anthodev/herdr-kanade/commit/0da27364639c7495ac432bff98b9a0a05f8e170e05d566fc15c6c20b06d181d1))

Full changelog: [v0.4.1...v0.4.2](https://github.com/Anthodev/herdr-kanade/compare/v0.4.1...v0.4.2)

## [0.4.1] - 2027-01-02

### Fixes

- fix(settings): give options more room, fold quota details and limit panel height ([58f22c3ec785](https://github.com/Anthodev/herdr-kanade/commit/58f22c3ec785b899a74a24721cafa44ad4981d8870b38a76f817ec43f06c4b0e))

### Documentation

- docs(kanade): simplify the guides and add a Herdr agent install prompt ([1e80251145c0](https://github.com/Anthodev/herdr-kanade/commit/1e80251145c09dfdd94c9c7aecf42ec845f1a82511e36fc24462e1242dfcf4fb))

Full changelog: [v0.4.0...v0.4.1](https://github.com/Anthodev/herdr-kanade/compare/v0.4.0...v0.4.1)

## [0.4.0] - 2027-01-01

### Features

- feat(layout): add optional Glass mode to Mocha and Dark ([d1f20e0d2fa4](https://github.com/Anthodev/herdr-kanade/commit/d1f20e0d2fa4bc3a66e69fbc8cd49eae79bafa024f5274682abef6b83bc73513))
- feat(sessions): add space, repository and all session scopes ([b0c8c54dada5](https://github.com/Anthodev/herdr-kanade/commit/b0c8c54dada54291497b3920f89ae5edf024317d5900706008c2f2699dcdf459))
- feat(quotas): support per-window visibility preferences ([bbca8769106f](https://github.com/Anthodev/herdr-kanade/commit/bbca8769106f64e954d8b7aea02f08f02fcbaf3604f4ced7e30c5aaf8467b74b))

### Fixes

- fix(pi): reconcile nested workflows and background agent lifecycles ([e22db2b9dc5f](https://github.com/Anthodev/herdr-kanade/commit/e22db2b9dc5f6a9676f58ac8b05dc1d4004c1475a7b2c5ff9114e3bb8b4fb63b))
- fix(subagents): secure transcript discovery and targeted stop requests ([603e574bdbcc](https://github.com/Anthodev/herdr-kanade/commit/603e574bdbcce9623e8e223435d659748f8121b6ea5d150a0e93c5742884bb2d))
- fix(agents): preserve active descendants and consistent activity history ([72468d4db051](https://github.com/Anthodev/herdr-kanade/commit/72468d4db051611b6ae70ea43cb4c4c5f38e2b491d692fbda44b0d02c60319c7))
- fix(notifications): preserve attention alerts and suppress premature completions ([f14fbe62b2ac](https://github.com/Anthodev/herdr-kanade/commit/f14fbe62b2acf06b430c64d1e2add8884cbc72f31204790a5ecdb3b29055d974))
- fix(preview): allow explicitly selected HTML pages in hidden directories ([db7e83fc4c61](https://github.com/Anthodev/herdr-kanade/commit/db7e83fc4c619f8e032f92bb58d304bd7034336f83d78e97e33afcb156256875))

### Documentation

- docs(readme): add Kanade screenshots and Herdr gallery preview ([44e2deeea494](https://github.com/Anthodev/herdr-kanade/commit/44e2deeea49426eb2e06c5f4a8f74c8e915021680378318f47912a3e2953bb16))
- docs(kanade): document agent reliability and visibility controls ([ad84ba8bb6f5](https://github.com/Anthodev/herdr-kanade/commit/ad84ba8bb6f5a054459b3bc32931ffb90d38207d5865ec21f60b71d726ea6538))

Full changelog: [v0.3.0...v0.4.0](https://github.com/Anthodev/herdr-kanade/compare/v0.3.0...v0.4.0)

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
