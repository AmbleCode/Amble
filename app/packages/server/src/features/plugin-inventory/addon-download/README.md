# Add-on download

`plugin.addon.install.request` installs one official add-on without the person fetching it
from GitHub. `index.ts` is the public entry; `session.ts` calls `installAddonDownload` after
the usual `daemon.manage` authorization and the `external-plugin` distribution check.

The client sends `{ id, version, url, checksumsUrl, sha256 }`, but the host trusts none of it:

- `url` must be exactly `https://github.com/AmbleCode/amble-releases/releases/download/<tag>/<id>-<version>.zip`;
  `checksumsUrl` must be that release's `SHA256SUMS-extensions.txt` or `SHA256SUMS-<id>.txt`.
- The checksum file's single entry for the archive must equal the request digest, and the
  downloaded bytes must hash to it (`downloadVerifiedToFile`, 50 MiB cap).
- The ZIP is extracted with `extractVerifiedArchive` (entry, size and path checks; one `<id>/`
  root stripped) into `<home>/addons/<id>-<version>-<suffix>`. Its manifest id must equal `id`.
- `PluginService.installDirectory` then registers and enables it, so panels and agent tools
  appear natively. Any failure removes the extracted folder; the temporary ZIP is always removed.

Concurrent requests for one add-on share a single install. Extracted folders are not removed
when a plugin is later removed from Settings > Plugins. Failures use `AddonDownloadError` codes
(`ADDON_DOWNLOAD_REQUEST`, `_UNAVAILABLE`, `_CHECKSUM`, `_PACKAGE`) with plain-language messages.

Older hosts omit `features.pluginAddonDownload`; clients keep the manual download for them
(`COMPAT(pluginAddonDownload)`, remove after 2027-11-02).
