# File downloads to this device

Public entry: `index.ts`. `transfer/index.ts` owns connection transfers, integrity
checks and cancellation; `transfer.ts` retains the existing compatibility exports.
`desktop.ts` adapts the existing receiving-desktop save port.
`platform-save/index.ts` retains the registered native save owner for Studio.
The shared `stores/download-store.ts` composes these owners, legacy direct HTTP,
browser handoff and the native OS share sheet. Host file access remains authorized
by the existing token and transfer owners.

## Completed downloads

`components/download-toast.tsx` presents progress, cancellation, errors and the
latest retained download. `stores/download-toast-policy.ts` keeps completed and
failed notices until explicit dismissal. Cancelled transfers and browser handoff
notices retain their three-second lifetime. Dismissing the latest notice reveals
the next retained download; successful file actions do not dismiss a notice.

Web/Electron notices render through the shared overlay root and toast layer so
resident browser content cannot cover their status or actions. Unused overlay
space passes pointer input through to the page. Native placement is unchanged.
See the [browser-layer repair](../../../../../../docs/implementation/download-toast-layer-20261023.md)
for validation status and acceptance limits.

Only an acknowledged receiving-desktop save supplies `Download.localFileId`.
This is an opaque save ID, never the download's source `path` or a remote host
path. New desktop preloads optionally expose
`fileDownloadActions({ action: "open" | "reveal", id })`. The toast offers **Open**
and **Show in folder** only for a completed local save when that capability exists.
An older preload, browser handoff, native mobile share sheet or Studio save does
not acquire those actions. No generic URL opener or raw filesystem path is used.

Native phone downloads retain the completed cache URI and MIME type in
`Download.nativeFile`. Connection transfers, legacy direct HTTP and bounded
session fallback all call `completeNativeDownload` after their existing transfer
checks. It records completion before automatically calling
`runFileAction(id, "share")` through the existing Expo share-sheet owner. The
retained toast says **Ready to save or share** and offers **Save or share** to
reopen that sheet without requesting another token or downloading again. Cache
completion or closing the sheet does not prove a durable save in the OS Files app.

Native sheet presentation composes `features/file-previews/device-file-save`'s public
`shareNativeFile` queue. Different downloads and generated exports wait for the
current sheet to close. A queued download dismissed before presentation is
skipped; a sheet failure releases the queue and retains its existing retry.
See the [mobile reliability follow-up](../../../../../../docs/implementation/mobile-download-reliability-20261022.md).

`runFileAction` records pending/error state on the exact download. Available actions
are disabled while one is pending; its button exposes a busy state and spinner.
Failures retain the completion, show fixed recovery copy with
`DOWNLOAD_OPEN_FAILED`, `DOWNLOAD_REVEAL_FAILED` or `DOWNLOAD_SHARE_FAILED`, and
allow retry. A failed or cancelled phone sheet keeps the completed cache bytes.
Raw native errors are discarded. A late result cannot recreate a dismissed
notice or change a different download. The desktop save owner independently
checks the opaque ID, window ownership and local file identity. A completed save
is retained for the session, so a visible notice keeps working; the renderer
sends `release` when it drops a notice, and a save that was moved, replaced or
changed still fails honestly while its notice remains. Completed saves never
count against the concurrent-transfer limit.

## Retained workflow map

| Existing capability                                                              | Current entry point                                  | Evidence                                                               |
| -------------------------------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------- |
| Authorized direct and connection transfers; integrity, progress and cancellation | Existing store and transfer owners                   | `stores/download-store.test.ts`, `transfer.test.ts`                    |
| Desktop Save cancellation and old-host direct fallback                           | Existing desktop save adapter                        | Store tests                                                            |
| Browser handoff without claiming a saved local file                              | Existing browser download owner and toast            | Store and toast browser tests                                          |
| Phone cache download and OS save/share handoff; reopen without another transfer  | Native store completion plus toast **Save or share** | Store tests and mocked-native toast tests; physical acceptance pending |
| Download from a chat file link; relay update warning                             | Existing assistant-file-links owner                  | `assistant-file-links/download.browser.test.tsx`                       |
| Persistent completed download, explicit local actions and recovery               | Existing toast plus optional completed-save bridge   | Policy/store/toast tests; `e2e/browser/actionable-downloads.spec.ts`   |

The actual-app spec uses the real app layout, theme and store with a fake optional
desktop action bridge. It covers desktop, compact and narrow enlarged-text
presentation without opening real files. It must pass in the isolated source
preview before claiming actual-app visual acceptance. Browser and fake-native
checks do not establish installed Windows/macOS file association or reveal
behavior, physical phone sheets, Internet transfer or mixed-release acceptance.
The [October 22 implementation record](../../../../../../docs/implementation/mobile-completed-downloads-20261022.md)
tracks mobile completion evidence and pending physical iOS/Android save checks.

## Source and dependencies

`file-downloads/transfer/index.ts` is the platform-independent public transfer
entry for Node adapters and their tests. The existing feature index retains the
same exports for app consumers. Transfer behavior, validation and cancellation
stay with this owner; Node consumers do not load native archive-save adapters.

The completion/action additions were implemented independently through Amble's
existing owners. No hunks from the nominated fork were
copied. The existing imported foundation files retain their source notices; the
coordinator owns exact fork intake and shared legal/source manifests. No new
runtime dependency, shared protocol message or file-access grant is introduced
by this App slice.
