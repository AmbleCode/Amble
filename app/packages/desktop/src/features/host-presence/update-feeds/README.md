# Update feeds

Chooses which public GitHub release feed the desktop updater reads (ADR-0407): `AmbleCode/Amble`
first, `AmbleCode/amble-releases` when the first is unreachable, private or has nothing newer.

- The two feeds are a frozen allowlist. Any other owner, repository, host or token refuses to start.
- Before a release is announced or downloaded, it must be strictly newer than the installed version
  and every file name, path and tag must be a single plain segment, so downloads stay in that feed's
  own release. electron-updater's SHA-512/size, Windows publisher and macOS signature checks are the
  same for both feeds.
- The call site is one wrapped loader in `features/auto-updater.ts`:
  `withAmbleUpdateFeeds(autoUpdater)` routes `checkForUpdates`, "error" listeners and
  `isUpdateSupported` assignments through this feature. `updater.test.ts` fails if any other
  desktop file sets `isUpdateSupported`, calls `setFeedURL` or loads electron-updater unwrapped.
- 0.2.3 and older read only `amble-releases`. Publish every release to both
  (`scripts/github-release-dual.sh`) until 2027-01-01, when dual publication ends and this
  fallback may be removed (ADR-0407). Installs still on 0.2.3 then get nothing newer unless they
  first updated to 0.2.4 or later.
