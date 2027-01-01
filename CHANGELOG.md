# Changelog

## [Unreleased]

### Features

- feat(spaces): launch terminals and agents from the space menu
- feat(spaces): show idle agent counts beside aligned branch names
- feat(quota): hide individual providers from the sidebar or layout settings
- feat(toast): adapt notifications to agent, terminal and tool icons

### Fixes

- fix(tabs): close tabs in one click and confirm before closing a space

## [0.1.0] - 2026-12-31

Kanade is a native Herdr App layout built around a single design language. Shells, coding agents, and files share the same compact row. An icon tells you what you’re looking at. A thin stroke of color tells you what needs attention.

Subtle shifts in background tone separate the workspace from the sidebars without drawing borders around each pane. Details unfold where you find them: sub-agents beneath their parent, a diff beneath its file. The result is a dense workspace that stays quiet until something needs you.

### Features

- feat(layout): initialize Herdr Kanade ([2a90c053704b](https://github.com/Anthodev/herdr-kanade/commit/2a90c053704be84b06dba865ce09d164054b0f8df79f0c46f35cee6e2dedc8eb))

### Fixes

- fix(files): distinguish missing folders from access errors across shells

### Changes

- Notes is included in the source for this first release but is not shown in the active layout, settings or Go to; its code and data stay on disk.
