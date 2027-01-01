# Add-on download

`plugin.addon.install.request` installs one official add-on without the person fetching it
from GitHub. `index.ts` is the public entry; `session.ts` calls `installAddonDownload` after
the usual `daemon.manage` authorization and the `external-plugin` distribution check.

The client sends `{ id, version, url, checksumsUrl, sha256 }`, but the host trusts none of it:

- `url` must be exactly `https://github.com/AmbleCode/amble-plugins/releases/download/<tag>/<id>-<version>.zip`;
  `checksumsUrl` must be that release's `SHA256SUMS-extensions.txt` or `SHA256SUMS-<id>.txt`.
- The checksum file's single entry for the archive must equal the request digest, and the
  downloaded bytes must hash to it (`downloadVerifiedToFile`, 50 MiB cap).
- The ZIP is extracted with `extractVerifiedArchive` (entry, size and path checks; one `<id>/`
  root stripped) into `<home>/addons/<id>-<version>-<suffix>`. Its manifest id must equal `id`.
- A `package.json` in the package that states a version must state the requested one.
- `PluginService.installDirectory` then registers and enables it, so panels and agent tools
  appear natively. Any failure removes the extracted folder; the temporary ZIP is always removed.

**Updates (ADR-0408).** When a plugin with the same ID is already configured, the request is an
update and is decided before anything downloads. It is accepted only when the configured folder is
either this installer's own earlier release install (`<home>/addons/<id>-<version>-<8 hex>`) or the
copy of a bundled add-on that ships with the app, whose version comes from its `package.json`
(`PluginService.addonSource` reports it). No add-on ships with the app since 2026-12-02 (Amble
Design and Video Editor are downloaded on demand), so today only the first case applies; the rule
stays for any add-on that ships again. The requested version must be
strictly newer by SemVer than that copy; an equal or older version fails with `_CURRENT`, and a
plugin installed any other way (Git, npm, a local folder) fails with `_OTHER_SOURCE` and is left
alone. After the same checks as an install, `PluginService.replaceAddonDirectory` points the plugin
at the new folder, keeping its enabled state and settings; if the new copy fails to start, the
previous copy is started again and nothing is changed. An earlier release folder is then deleted; a
shipped copy never is.

At every start `registerBundledAddons` keeps a bundled add-on on the host's own release install while
that release is strictly newer than the shipped copy (or the shipped copy states no version). Once
the shipped copy is the same version or newer, the entry returns to it, the person's enabled choice
and settings stay, and the superseded release folder is deleted only if it is this installer's own
folder. Nothing ever downgrades. `listPlugins` reports `addonVersion` for these two kinds of entry.

**Install files.** A plugin is complete once installed: it may not ask the person for a second
download. Files too large or too platform-specific for the ZIP are declared in its manifest:

```json
"installFiles": [
  {
    "name": "panel.tar.gz",
    "platform": "linux",
    "arch": "x64",
    "url": "https://github.com/AmbleCode/amble-craft-anything/releases/download/<tag>/<asset>",
    "sha256": "<64 hex characters>",
    "bytes": 12345
  }
]
```

- `platform` (`darwin`, `linux`, `win32`) and `arch` (`arm64`, `x64`) are optional; without one the
  file is for every computer. Only this computer's files are downloaded.
- `url` must be a release asset of the add-on's own repository in `ADDON_REPOSITORIES`, over HTTPS.
  Third-party software is republished there first.
- `bytes` (at most 512 MiB per file, 1 GiB per install) and `sha256` must match exactly.
- The host saves each file as `<plugin directory>/installed-files/<name>` before registering the
  plugin. It does not unpack or run anything; the plugin does that from the local file.
- A bad declaration or a failed download fails the whole install or update, and the previous
  version stays. The manifest is covered by the ZIP's checksum.

Hosts older than this ignore `installFiles`, so a plugin keeps its own fallback for them. Git, npm
and folder installs do not use it.

Concurrent requests for one add-on share a single install. Extracted folders are not removed
when a plugin is later removed from Settings > Plugins. Failures use `AddonDownloadError` codes
(`ADDON_DOWNLOAD_REQUEST`, `_UNAVAILABLE`, `_CHECKSUM`, `_PACKAGE`, `_CURRENT`, `_OTHER_SOURCE`)
with plain-language messages.

Older hosts omit `features.pluginAddonDownload`; clients keep the manual download for them
(`COMPAT(pluginAddonDownload)`, remove after 2027-11-02).
