# Local video preview

Workspace and uploaded video playback uses the existing file-token authorization. The active
transport must be direct TCP (including encrypted LAN and private overlay) or the host's own
loopback/IPC connection before Amble requests a token. The desktop app's plain WebSocket
transport does not report a route, so a saved loopback or IPC connection supplies that
host-local signal. Relay preview stays blocked.

The route policy and viewer are separate from token issuance. A future relay media transport can
add another source implementation without weakening this direct-only gate or sending large files
through ordinary relay messages.

The file tab's `builtin:video` panel (`panel.tsx`) and chat video links share this source and
viewer. The panel says why a video cannot play and offers Download.

Updated hosts advertise `fileMediaTransport`. The client redeems the single-use token once into
a video-only session and reads bounded byte ranges through the existing authenticated connection.
The file's revision and issuer authority are checked on every read. A zero-byte heartbeat retains
paused sources; revocation and disconnect end them. Closing or hiding the viewer disposes its
bridge, timers, sockets and session. Switching the selected file aborts late work.

Electron's `features/file-previews/file-media` uses trusted IPC and a loopback range endpoint; phones use a
separate file-media bridge in the existing native preview module. Neither bridge owns remote
credentials or filesystem access. Native clients need rebuilding for these optional methods.
Cancellation uses `signal.aborted` and the existing abort event. React Native's installed
`abort-controller` has no `throwIfAborted()` method; download preparation, transfer, buffered
video and range playback must work with that controller. The store/source/transfer regressions
use the actual native polyfill, including cancelled late loopback startup. This JavaScript
compatibility fix does not change the native module or host protocol.
Secure browsers use `/amble-media-worker.js` scoped to `/__amble/media/` and a controlled same-origin
player iframe, allowing range responses from the encrypted connection without LAN HTTP access.
The worker neither caches file bytes nor registers a second host connection. It forwards to the
owning client for every request, including after a worker restart. Unsupported browsers explain
the requirement; codec support remains the player's platform support.

Older encrypted LAN hosts that advertise sequential file downloads but lack video ranges use
`buffered-source.ts`. It composes the existing file-download owner, verifies the complete
transfer's digest and then exposes a seekable source through the same platform bridge.
Playback starts after loading; the viewer owns the in-memory copy until close/hide or
disconnect. This fallback checks the live direct route before transferring or serving bytes,
and does not guess an HTTP endpoint for the encrypted listener. Remote connections still
require explicit Download, including uploaded videos on older hosts.

For hosts without connection file downloads, Web and Electron fetch the single-use download URL once, then play a revocable local blob URL.
This avoids the browser making a second media request with an already consumed token. The bytes
are held in client memory until the viewer closes. A relay route cannot issue the transfer.
Web and Electron use the browser video element with an explicit control bar (`controls.tsx`):
play/pause, elapsed/duration, seeking, mute and volume, and fullscreen. Unmounting the viewer pauses the
element and releases its source, so closing a chat media overlay stops playback. Native uses its
contained WebView video element and the platform controls; codec support is the operating system's
support. The initial formats are MP4/M4V, MOV, WebM and Ogg video.

`policy.ts` also classifies image output extensions (`isImageFilePath`) and audio recordings
(`isAudioFilePath`) so chat links can route images to the attachment lightbox, videos to this
viewer and audio files to the bounded audio player without a second extension table.

The native player owns an explicitly full-width flexible frame, including inside
centered chat modal content. Its WebView document does not determine the native
view width. Native page-load/HTTP and content-process failures replace the player
with the existing VIDEO_PLAYBACK_FAILED guidance. Each URI owns a separate native
player instance, so changing videos clears failure state and ignores stale events.
Native-component units exercise those failure callbacks. The chat browser layout
fixture models the native WebView wrapper and measures a visible player viewport;
it does not qualify UIKit layout, native codecs or physical-device playback.
