# VSCodium

An optional Amble add-on that turns on the workspace's VSCodium surface: the VSCodium tab in the
workspace launcher and the existing file routing to the IDE. Installing and enabling the plugin
does not install VSCodium itself; the panel still explains when the desktop IDE is missing.

The plugin is an activation marker only. The panel, webview host, file routing and desktop bridge
already ship in the Amble client under `packages/app/src/panels/vscodium-*`,
`packages/app/src/features/plugin-inventory/extensions/vscodium-*` and `desktop/src/features/app-development/vscodium`. This
package holds no data, credentials or permissions. Moving the panel into the plugin needs a host
panel contribution API that does not exist yet.

## Install

1. In Amble, open Settings > Plugins and enable plugins on the selected computer.
2. Install the `vscodium-ide` package. Plugins run trusted, unsandboxed code, so review the source
   first.
3. Enable the plugin. The workspace launcher then offers VSCodium even before the IDE is installed.

The existing path is unchanged: an installed VSCodium desktop IDE still shows the surface without
this plugin. The plugin is additive until the package is published and the old detection can be
retired.

## Package

`app/extensions/vscodium-ide` is the source of the prepared package
`vscodium-ide-0.1.0-preview.1.zip`. It is not published and is not bundled with the installer.

## License

MIT. The icon is VSCodium's official mark; see [assets/LICENSE.txt](assets/LICENSE.txt) and the
extension icon notes in `packages/app/src/features/plugin-inventory/extensions/assets/README.md`.
