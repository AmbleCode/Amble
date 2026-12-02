# Host installed applications

`index.ts` exposes `readHostAppsCatalog` and `supportsHostApps`, the owner-facing
catalog and capability behind **Remote desktop → Edit apps → Add streamable app →
App → Browse apps**. The existing `host.apps.list.request`/`.response` RPC is gated
on `daemon.manage` in both directions. `server_info.features.hostApps` now
advertises Windows, macOS and Linux. Older hosts retain manual target entry.
No protocol field, permission or capture behavior changes.

## Platform owners

- Windows retains the existing bounded PowerShell Start Menu shortcut pass,
  executable de-duplication and PNG icon extraction.
- `macos.ts` scans `~/Applications`, `/Applications`, `/System/Applications` and
  `/System/Library/CoreServices/Applications`, including subfolders. It treats
  `.app` bundles as leaves, resolves bundle links without following directory
  links, and reads binary/XML `Contents/Info.plist` through the system `plutil`.
  Names prefer `CFBundleDisplayName`, then `CFBundleName`, then the bundle name.
  Non-application and background-only bundles are omitted. No SDK is needed.
- `linux.ts` reads XDG user/system `applications` directories and the standard
  user/system Flatpak and Snap export directories. Desktop-file IDs determine
  precedence, including user `Hidden=true` tombstones. It reads the main group,
  localized names, visibility/environment rules and executable `TryExec` checks.
  Terminal-only, hidden and malformed entries are omitted. Launcher file links
  are supported; directory links are not traversed. `Exec` is never executed.
  Targets retain the `.desktop` launcher path so apps sharing a Flatpak/Snap
  wrapper remain distinct. The existing capture owner matches the saved name to
  an open window; this catalog does not launch applications.

Mac and Linux entries currently use the picker's existing generic app icon.
Discovery does not establish capture readiness or add per-app input support.
Applications outside these catalog locations remain manually configurable.

## Bounds and lifecycle

`discovery-files.ts` bounds Unix traversal to 8,000 entries and five nested
subfolder levels, metadata to 256 KiB, and output to the existing 200-app
protocol limit. Nonregular metadata is excluded. Long targets are omitted rather
than truncated; identities preserve case. A pass has a 25-second abort signal;
Mac metadata subprocesses also have two-second and output bounds. Missing roots
are skipped; operational failures return the existing unavailable reason.

Successful passes are cached for five minutes per platform and shared by
concurrent callers. Failed passes are not cached, and the picker now offers
Retry for the host's unavailable response as well as transport failures. The
catalog only fills the existing settings form; explicit Save retains its owner.

See [implementation and evidence](../../../../../../docs/implementation/host-app-discovery-20261002.md)
for behavior retention, checks and installed-device limits.
