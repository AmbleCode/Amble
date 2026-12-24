# Artifacts

Visible Artifacts library video cards use `use-video-thumbnail.ts` and the host's
optional `videoThumbnails` capability. `video-thumbnail-request.ts` serializes
poster RPCs per connection and retires unsent work for hidden cards. The host
caches the small PNG and rechecks the original file's authority and revision on
each request; the client never downloads or decodes a video to make its poster.
Disconnect, host/selection changes and late responses cannot retain an old poster.
One already-sent bounded host job may finish after its card hides; its result is
discarded. Older/unsupported hosts and failed extraction retain the existing
fallback, preview and Download actions. Playback keeps its existing route owner.

Artifact sheets, screenshot/image lightboxes and workspace artifact tabs close after
five minutes without interaction with that preview. Modified document tabs stay
open. Existing readers, download actions, Open in tab and authorization retain
their owners. See [retention and checks](../../../../../../docs/implementation/preview-idle-close-20261005.md).

Every artifact preview offers an **Open in tab** icon. PDFs, spreadsheets and supported documents/archives open
directly in full workspace file tabs; images first open their artifact viewer or
screenshot lightbox. The sheet-header or lightbox icon opens the same artifact
through the normal workspace tab operation. Other files and recordings retain
their preview and download actions in tabs; unsupported formats keep an explicit
external-app/Download fallback.

Opening a workspace tab immediately unmounts the conversation's Artifacts picker
and its preview. The picker must not depend on a delayed exit animation: the
retained web chat freezes after tab selection, which would strand that overlay.
Returning to the conversation can reopen and close the picker normally. See the
[dismissal regression record](../../../../../../docs/implementation/artifact-picker-dismissal-20261009.md).

Office documents, slides, Apple documents, EPUB and archives compose lazy feature-owned
content readers through `file-readers/index.ts`. Content/saved-preview limitations stay
visible, with Download and supported local external-app opening retained. These readers
own their bytes and pending reads, reauthorize on reconnect and clear on actual runtime
connection loss even if the client object remains. See
[formats and verification](../../../../../../docs/implementation/file-readers-20261008.md).

Spreadsheets now open in the shared `spreadsheet-preview` reader. XLSX/XLS/XLSM/XLSB/Numbers,
ODS, CSV and TSV use the original download-token authorization followed by an
8 MiB session read on local, LAN and relay routes. The open viewer owns its bytes;
workbooks are not retained in the global preview cache. Created and linked spreadsheets
remain in the existing artifact collector. Their reader downloads the original bytes
to the viewing device through browser download or native save/share, including over
relay. Other artifacts and unreadable/oversized spreadsheet fallbacks retain the
existing download store and its capability/route selection.

A view of files shared in the conversation and deliverables created by the agent. The
"Created by agent" section collects everything the agent created that is a document —
images, PDF and Office and OpenDocument files, spreadsheets, presentations, Markdown and
plain text, ebooks, archives and media — from completed writes and from assistant links.
The "Working files" section holds the source, configuration and logs a coding session
also creates, so nothing the agent made is hidden and the results stay on top. Repeated
references to the same path appear once. User uploads and screenshots keep their existing
sections. Unsent draft attachments are excluded.

Two signals decide collection, and they are not the same claim. A completed write is the
agent stating it created the file, so every write earns an entry in one tier or the other.
A link in a reply is the agent curating a result, so it only promotes a document; linking
`src/app.tsx` does not claim authorship of it. Editing an existing file alone adds nothing.
An already collected deliverable stays in the list when revised.

On a host that advertises `features.chatArtifacts`, the sheet and the pill show the host's
saved record ([chat artifacts](../../../../../server/src/features/agent-session/chat-artifacts/README.md)):
`use-host-artifacts.ts` reads and deletes it, `host-list.ts` maps it onto the sections below.
Originals open as before; a file that is gone opens from the host's copy. Entries can be
deleted from their row. `retention-settings.tsx` is the host's setting for archived chats.

On older hosts the loaded timeline owns the references, so the list covers only the history
the app has loaded, and the host filesystem owns the bytes. Shell-created files must be linked
in the reply to be discovered; commands and arbitrary terminal output are not file manifests.

A file removed by a person, deleted on disk or missing its host copy is shown as
"No longer available" in the sheet, viewer and previews. The host tool reports it as removed,
and published viewers and `show_page` cards use the same calm state instead of an alert. A
download or preview refused after deletion follows the same path, so no screen fails and a
later turn works normally.

Workspace output — terminal logs, test runs and working diffs — is deliberately not an
artifact. Those already have their own surfaces (terminal tabs, the diff pill, the workspace
scripts menu), and listing them here only duplicated those controls.

## Shape

Sent uploaded-file chips in the conversation open through `useSentUploadViewer` from
`index.ts`. PDFs and spreadsheets use the same full file tab as Artifacts when
the conversation supplies its existing file-open operation. Other formats, and
surfaces without tab navigation, use the existing upload preview sheet and its
Download action. The pill keeps upload authority; it never interprets an upload
as a project file. Opening is explicit, with no preview read before the click.
Text, review and integration attachment labels retain their current presentation.
The component is keyed by host and upload identity so a context change closes an
old sheet; the preview owner cancels obsolete reads.

- `projection.ts` is pure. `projectAgentArtifacts(sources)` returns the non-empty kinds in a
  fixed order (`generated`, `working`, `screenshot`, `recording`, `file`); empty kinds are
  omitted. It also owns `isWorkspaceArtifact`, the single test for "the workspace owns these
  bytes" that both the download and the viewer gate on.
- `generated.ts` discovers generated-file references and assigns the tier.
  `sources.ts` combines them with user attachments from the same stream window. Availability
  uses the same collector and caches by stream/item identity and agent working directory.
  Windows image and file links include Markdown-encoded drive paths (`C:%5C...`), as well
  as ordinary paths and file URIs. These resolve to the same artifact identity and authorized
  preview/download target, including when restored from chat history.
- `view.tsx` renders a search field and sort menu over each bucket as a heading, a count
  and a grid of tiles: four columns, two on a phone. A tile is a preview, the file name on up
  to two lines (the tooltip has it in full), and its type and time. Image artifacts resolve
  through the host download-token path and render as thumbnails; screenshots open the
  attachment lightbox, while other files, recordings and non-image documents show a file-type
  icon and open `upload-viewer.tsx`. The sheet header already names the surface, so the view
  renders no second title.
- `sort.ts` filters by name, orders each section (newest, oldest or name; the choice is
  remembered on the device) and shortens a long name before its extension.
- `row-details.ts` is pure. It builds the detail line only from what the conversation already
  carries: no host call. Shared uploads carry no time; missing parts are left out.
- `download.ts` sends both agent-created tiers through the existing workspace download-token
  API; uploads use the separate `uploadDownload` capability. A refusal never falls back between
  authorities. Provider images saved outside the workspace use the same read target as chat
  images, subject to host authorization. Listing a reference does not grant access to it.
- `use-upload-preview.ts` asks for the token over the live connection, then reads image,
  text, spreadsheet and audio previews over the authorized session read RPC on every route. A
  paired LAN/overlay listener reports `directTcp` but does not serve HTTP file downloads. Both
  Created by agent and Working files retain their workspace root for this read; images, audio
  and text get a byte bound (20 MiB, 32 MiB and 2 MiB respectively). A bounded audio copy is
  saved to the app cache or an object URL and played with `expo-audio`, so a recording also
  plays over relay. Video previews on updated direct hosts use bounded authorized ranges
  through `local-video-preview`; older hosts retain the HTTP path.
  `preview-cache.ts` shares one resolved preview per artifact, so a row and the viewer
  opened from it, and a reopened sheet, do not download the file again. Entries expire after
  a short window so a rewritten file is not served stale. Spreadsheet bytes remain owned
  by the open viewer and bypass this cache.
- `upload-viewer.tsx` opens a selected file through the preview hook above; its separate
  Download action delegates capability, route selection and transfers to the existing
  download store, including its original single-use token fallback.
  Images zoom in place, audio plays through `expo-audio`, text
  previews up to 512 KB, and Markdown renders through the shared `MarkdownRenderer` rather
  than as monospace source. Spreadsheets use the shared in-app reader and retain local
  external-app opening. PDFs compose the existing isolated PDF reader through its
  public `FilePdfPreview` entry. Supported Office/OpenDocument, Apple, ebook and archive
  formats compose `FileReaderPreview`. Unknown binaries retain Download/external-app
  guidance. Documents preserve `OpenOnHostAction`, which hands local workspace files to
  the desktop's existing `system-default` editor target. Generated video previews reuse `local-video-preview`
  and its direct-route gate. Every uploaded video uses its upload token with the
  same `LocalVideoViewer`; older LAN peers use the negotiated verified-download
  fallback. Remote connections show an explicit Download prompt before requesting
  a playback token. Images, audio and documents retain their preview owners.
  Image previews give the flexible zoomable viewport a fixed-height parent so it cannot
  collapse inside the content-sized sheet. Failed image decoding shows recovery text and
  keeps Download available; a disconnected host explains why the preview is unavailable.
- `upload-preview.ts` classifies by mime and extension, including media extensions when a
  host or picker declares only `application/octet-stream`. It is also the single place that
  answers the three questions the viewer keeps asking — is this textual, does it need bytes,
  does the host own it — so a new format is classified once.
  `upload-preview-source.ts` and its `.web.ts` variant fetch the bytes into a cache file or
  an object URL. An image that still fails to decode falls back to the file-type icon instead
  of an empty preview.
- `composer-pill.tsx` owns availability and the sheet, titled "Artifacts" for both user-shared
  and agent-created files. `AgentTracks` mounts it.
- `file-tab-request.ts` maps artifacts to a main workspace file target through
  the injected file-open operation. Selecting one closes Artifacts. `file-tab.tsx`
  composes the existing authorized preview/actions in the registered file panel,
  filling the tab without an attachment header or another navigation strip. Persisted
  references distinguish workspace and upload authority; they contain no tokens or
  document bytes. Tab previews bypass the shared thumbnail/sheet cache. Returning
  to a retained document tab reauthorizes the read, keeps selection/page/zoom when
  bytes are unchanged and removes the document on refusal or disconnection.
  `screenshot-tab.tsx` resolves a persisted agent/artifact identity from loaded
  canonical history and the local attachment store. No inline image data or
  invented host path is persisted. Unavailable history/storage gives recovery text.
  Media surfaces unmount when their tab is hidden, stopping playback and source work.
- `index.ts` is the public entry.

## Availability is honest

The pill renders when the transcript includes a shared or generated artifact.
`useAgentArtifactsAvailable` subscribes to one boolean computed from the stream,
so a workspace with running scripts or dirty diffs does not show the pill and typing in the
composer does not re-render it.

Without `server_info.features.uploadDownload`, the viewer explains that uploads require a
host update. Generated files use the existing workspace API independently of that capability.

## Landmines

- Upload downloads are scoped to the daemon's own uploads root (`$PASEO_HOME/uploads`). A
  token request for any other absolute path is refused with `Upload not found`; do not relax
  that check to arbitrary host paths.
- Image, text and spreadsheet previews read bytes through the same session read gateway chat images use, so it
  is authorized by the same `workspace.read` permission as the token request. It is
  single-shot; do not route streaming media through it.
- Recording classification is the mime-type prefix (`audio/`, `video/`). The app has no
  recorder, so a recording appears only when a file of that type is shared.
- Never make the sheet's list depend on `agentStreamTail`/`agentStreamHead` where the host
  keeps a record: the loaded window changes on reload, reconnect and provider switch. Stream
  reads remain for older hosts, where turns outside the loaded window are not listed.
- External URLs and inline data URLs are not imported into host storage. Fenced code examples,
  reads, pending/failed writes and ordinary source-code changes do not create artifact entries.
- A `Shell` command that creates a file produces no write tool call, so nothing discovers it.
  A shell-based agent has to link the file in its reply. Treating command output as a file
  manifest would collect every path a build or test merely mentions.
- The host-open action is Electron-only and local-daemon-only, because the editor bridge
  cannot reach a remote host. It renders nothing elsewhere rather than offering a button that
  cannot work; Download is the fallback everywhere. The existing file-open resolver can
  provide absolute paths outside the workspace for locally generated files. The action
  preserves that behavior, but shows a bounded failure message because the desktop
  bridge's raw error can contain an absolute host path.
- PDF reads use the existing reader bounds: 50 MiB web/desktop and 10 MiB native.
  Incomplete/oversized reads do not enter the renderer. PDF and spreadsheet buffers
  are held only by their open viewer. The PDF runtime and its sandbox/CSP retain
  their existing owner; this feature does not rebuild the embedded runtime.
- Message images carry device-local `AttachmentMetadata`. A screenshot sent from another
  device previews only when this device's attachment store can resolve it, the same
  constraint the chat lightbox already has. Canonical messages that carry inline base64
  images instead (replayed history) are collected from `inlineImages`, so their screenshots
  still appear after reload.

## Sidebar discovery

The separate `artifacts-library` feature composes the pure collector through
`collection/index.ts` across saved conversations. `AgentArtifactPreview` reuses the
existing readers for one selection; `AgentArtifactThumbnail` displays actual image,
PDF, spreadsheet and text content using fresh authorized, bounded reads. This leaves
the conversation pill, workspace tabs and their actions with their existing owners.
