# Studio native downloads

Public browser entry: `features/app-development/vscode-studio/downloads/index.ts`.
Public wire-only entry: `downloads/wire.ts` (no React, Node or private SDK).
Public extension entry: `vscode/src/studio-downloads/index.ts`.

## Actual APIs and producer

```ts
const openSave = createVSCodeStudioSaveProducer();
const bridge = createStudioDownloadBridge({
  identity, // exact panel session/channel/generation
  isTrusted, // actual extension workspace trust
  isConnected, // actual private selected/admitted host lifecycle
  openSave,
  postMessage: (message) => panel.webview.postMessage(message),
});
// Parent studio-shell routes this separate channel, not its transport dispatcher.
const listener = panel.webview.onDidReceiveMessage((raw) => bridge.receive(raw));
// Selection change/final teardown:
listener.dispose();
await bridge.dispose();
```

The default producer is implemented: VS Code `showSaveDialog`, user-selected
`file:` URI only, exclusive adjacent temporary file, incremental writes, file sync,
close, and same-directory atomic rename. Unsupported URI schemes fail explicitly.
OS filesystem failures return fixed codes without destination paths. No source
file read, URL fetch, headers, shell, command dispatch or execution exists here.
Remote extension-host/native destination placement needs installed qualification;
this does not claim a local-client save through arbitrary virtual filesystems.
A native dialog cannot be forcibly dismissed through this VS Code API; disposal
aborts its authority and prevents a late choice from creating/committing output.

Browser composition (parent `composition/index.ts`):

```ts
let downloads: StudioDownloadClient | null = null;
// Install ONCE for the entire real Studio panel, even while disconnected.
// This denies unavailable saves instead of falling back to browser anchors.
const retireBuildSave = installStudioBuildSavePort(() => downloads);
const fileSave = createStudioFileSavePort(() => downloads);
// On each admitted selected epoch (after actual server identity/connectivity):
downloads?.dispose();
downloads = createStudioDownloadClient({
  identity,
  postMessage: (message) => boot.api.postMessage(message),
  subscribe: boot.subscribe,
  isAvailable: () =>
    !disposed &&
    selected?.identity.channelId === identity.channelId &&
    selected.identity.generation === identity.generation &&
    Boolean(selectedServerId && store.getClient(selectedServerId)?.isConnected),
});
// Disconnect/epoch change: dispose old downloads, set downloads = null.
// Final panel teardown: also retireBuildSave(); retire file-save registration.
```

Cache ONE download client per selected identity; its request sequence cannot reset
while the same extension bridge lives. Always create a fresh identity/bridge for
selection changes. Parent retains registration, composition and packaging. The
build owner now exposes `installBuildSaveAdapter` and `BuildSaveAdapter` as its
explicit public `client-preview/build-download-transfer` subentry; existing
`prepareBuildSave` invokes it before its unchanged browser fallback.

## Exact ordinary file-download owner hunks (parent-owned)

`file-downloads/transfer.ts` can expose this generic platform sink registration,
reexported from existing `file-downloads/index.ts`:

```ts
export interface PlatformDownloadSavePort {
  prepare(size: number, name: string): Promise<DownloadSink>;
}
let platformSave: PlatformDownloadSavePort | undefined;
export function getPlatformDownloadSavePort() {
  return platformSave;
}
export function installPlatformDownloadSavePort(port: PlatformDownloadSavePort) {
  platformSave = port;
  return () => {
    if (platformSave === port) platformSave = undefined;
  };
}
```

Parent composition installs `installPlatformDownloadSavePort({prepare: fileSave})`
for the entire Studio lifetime; its disconnected getter rejects. Ordinary other
surfaces have no installed port and retain their existing behavior.

In `stores/download-store.ts`, import that public getter. Capture the port with
`const platformSave = getPlatformDownloadSavePort()` beside existing `desktop`.
Include `Boolean(platformSave)` in the existing supported `connectionTransfer`
platform predicate (retain `downloadClient.supportsFileDownloads()` guard). Pass
that captured port through `TransferContext` so selection/registration changes
cannot switch a partially downloaded file to another owner. Inside existing
`try`, before choosing a transfer path:

```ts
if (platformSave && !connectionTransfer) throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
```

In the existing `transferDownload.prepare(size)` callback, after the existing
desktop sink case and before native/browser fallback:

```ts
if (platformSave) return platformSave.prepare(size, resolvedName);
```

After verified transfer, retain browser `handed-off` only when
`isWeb && !desktop && !platformSave`; otherwise call existing `completeDownload`.
This uses actual authorized `fileDownload` RPCs on local/password/paired selected
transports when the host negotiates support. It does not send a file token to an
HTTP endpoint or invent an Electron facade. The existing transfer owner still
owns scoped token creation, contiguous source reads, source identity/hash and
source cleanup. Older hosts explicitly require the existing capability update;
this slice adds no unauthenticated/proxy/legacy HTTP workaround.

## Bounds, integrity and lifecycle

Fixed channel `amble.studio.download`, version 1; exact identity; monotonic safe
`request_N`; only `open`, `write`, `commit`, `abort`. Public open carries basename,
size and optional expected SHA-256; no path, credentials, source token or URL.
Native chooser alone selects the destination; extension-issued `save_N` grants
only that temporary output. Two saves/dialog reservations per bridge, 1 GiB per
file, one active write per save, 64 KiB bounded JSON-number-array wire frames.
The browser accepts at most the existing 192 KiB source chunk and splits it
sequentially, awaiting each acknowledgement. Its pending requests are capped
at eight (twelve including cleanup), with a bounded reply timeout. Native saves
expire after 30 seconds without progress, including stalled operations.

The extension computes SHA-256 itself and checks exact contiguous offsets,
size, final digest and any initial expected digest before commit. The native
producer independently checks write/size bounds. Existing build/file transfer
owners independently validate the source digest. Cancellation, integrity/disk
failure, trust/connectivity loss and epoch/final disposal abort uncommitted
output and preserve an existing destination. A filesystem commit that has already
linearized cannot be undone by a later cancellation. Abrupt process termination
may leave an adjacent temporary file; clean crash recovery is not claimed.

## Connect retention

The transferred `add-host-flow`, Library and Settings handlers call the actual
`StudioComposition.connect()` only in that context. Library keeps its selected
view/search and closes its existing mobile sidebar. Settings intents retain their
one-action-per-intent guard. Normal surfaces retain existing sheets/routes.
No browser auth entry, saved connection, pairing or endpoint is copied to public
Studio messages. Parent native chooser owns all admitted selection methods.

Scoped source-bound tests include rendered Library/sidebar hooks, executed actual
Settings callbacks/intent guard (not a full Settings renderer), real native file
fixtures through existing build and file transfer owners, malformed/replay/foreign
frames, bounds, integrity, trust, cancellation, timeout, atomic replacement and
disposal. Evidence is in `output/vscode-studio-20261006/studio-downloads`.
Combined architecture/types, parent registrations and installed dialog/native
save/connection acceptance remain parent gates. No installed full-client claim.
