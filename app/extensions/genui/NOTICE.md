# Generative UI

Bundled with Amble from [anh-chu/paseo-plugin-genui](https://github.com/anh-chu/paseo-plugin-genui),
version 0.4.1, commit `65bf5f6d371a957cf7849054396d96470c1c894e`. Licence: Apache-2.0 (see `LICENSE`).

It is a port of [ComicBit/bb-plugin-genui](https://github.com/ComicBit/bb-plugin-genui) (Apache-2.0),
which wrote the DSL, component catalogue and gallery examples. The Excalifont font in `assets/fonts/`
is under the SIL Open Font License 1.1 (`assets/fonts/Excalifont-OFL.txt`).

## Changes from upstream

- Left out: tests, README and its screenshots, npm and TypeScript configuration.
- `paseo-plugin.json` is `amble-plugin.json`, with an Amble description.
- `OVERVIEW.md` is rewritten for Amble.
- Visible and agent-facing text names Amble.
- Removed the TypeScript demo files in `gallery/data/` (release payloads carry no TypeScript); the
  `Snippet` example reads a JavaScript sample instead.
- Renamed five demo `.log` files in `gallery/data/` to `.txt` (release payloads exclude `.log`
  files), replaced sample home paths in two of them with neutral ones, and updated their gallery
  references.
- Web requests identify as Amble.
- `render_ui` auto-approval also matches Amble's `mcp__amble__` and `amble.` (plus legacy `lyre`)
  tool prefixes.
- Removed the separate component gallery: its screen, sidebar item, workspace and Explorer panel,
  `/genui-gallery`, the command center entries, the sidebar setting, and the `genui.gallery_*`
  requests only that screen used (`client/gallery.tsx`, `shared/logic/gallery-search.ts`). The
  example files in `gallery/` stay: `genui.ui_examples` and `/genui-demo` read them.
- Split the cards into a core set and extra cards (`shared/card-sets.ts`), each behind a switch in
  Amble's Settings > Appearance (`coreCards`, on; `extraCards`, off). The switches limit the agent
  instructions, the examples, and what `render_ui` and `genui.check_ui` accept. The renderer still
  draws every card.
- Amble shows the settings screen in a drawer of its own, not on a plugin page, and its hints and
  errors no longer print code fences or call the feature a plugin.

## Updating

Copy the same set of files from a reviewed upstream commit, reapply the changes above, and update
this file, `package.json` and `legal/third-party-notices.txt`.
