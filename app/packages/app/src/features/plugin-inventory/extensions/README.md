# Plugin inventory support

The separate Extensions catalogue was removed in 0.2.7. Add-ons are plugins: a person finds,
installs and manages them in Settings > Plugins, and an old Extensions link opens that page.

The folder keeps what Plugins and the workspace still use:

- `built-catalog.json`, `registry.ts`: metadata for the add-ons Amble builds, checked by
  `scripts/check-built-extension-catalog.mjs` and read by the release scripts.
- `public-addons.ts`, `release-downloads.ts`, `transport*.ts`: published versions and downloads.
- `installed-state.ts`, `use-installed-extensions.ts`, `plugin-version.ts`: what is installed
  on the selected computer.
- `vscodium-*`: the VSCodium IDE panel, its download and removal controls and its availability.

Owner decision for 0.2.5 (2026-12-07): a computer's `pluginsEnabled` switch is on by default and
stops third-party plugins only; Amble's own add-ons keep running. The plugin gallery menu offers the
switch, and the plugin pages offer to turn it back on when a host reports it off.
See the [host contract](../../../../server/src/features/agent-tools/agent-extension-tools/README.md).
