# Watch live voice runtime

Optional host component for watch live calls. It is **absent by default** and does nothing until
the owner installs it; the watch reports `runtime` as the reason live calls are unavailable.

- No release is published: `WATCH_LIVE_RUNTIME_RELEASES` is empty, so `installable` is false.
- A release is compiled into the host, never supplied by a client. The URL must be an asset of
  `AmbleCode/amble-watch-live-runtime` under the pinned release base, with a SHA-256 and byte
  count.
- `installWatchLiveRuntime` refuses unless `ownerOptIn === true`. The install downloads through
  the existing `tool-runtime` verified-download owner, extracts with its bounded archive owner,
  checks the package manifest, and only then replaces the old directory.
- `removeWatchLiveRuntime` deletes it; watch calls fall back to the unavailable reason.
- The runtime serves the person's own provider. Amble adds no hosted inference cost, and the
  watch still holds no provider key or host credential.

Tests use a fake fetcher and a real temporary directory; nothing is published or downloaded by
the test suite.
