# VS Code preview and desktop capabilities

These adapters compose the foundation's real viewing owners. They do not assert
that a host engine, paired record, media route or installed VS Code acceptance exists.
The selected host's negotiated capability source remains unchanged.

## Parent app hooks

The parent owns the existing `app-preview/index.tsx` and `browser-bridge.ts`.
Export the existing `RemoteStudioBridge` type through the public feature entry.
Add a narrow, lifetime-owned rendered bridge override to `getStudioPreviewBridge`
for an explicitly installed VS Code composition. The override must be disposed
on panel or connection epoch retirement. Preserve the current hosted-origin,
local-gateway and Electron branches for other surfaces; do not add a permissive
origin whitelist or trusted Electron facade.

Create `createStudioPreviewClient` once per selected identity with:

```ts
{
  identity: { sessionId, channelId, generation },
  postMessage: boot.api.postMessage,
  subscribe: boot.subscribe,
  selectedServerId: () => selectedHostId,
  isConnected: () => store.getClient(selectedHostId)?.isConnected === true,
}
```

The result implements the existing `RemoteStudioBridge` plus `dispose`. The real
browser pane recognizes `renderedFrame` and uses `HostedRenderedViewer`, including
its pointer/keyboard/text/scroll handlers. No generated app DOM, app URL, owner
credential or private preview lease reaches the webview. Opening returns
`about:blank` and an opaque viewer handle. Closing the viewer never stops an agent.
Existing app start/reload/stop/setup/share flows still belong to their feature owners.

## Parent extension hooks

Compose `createStudioPreviewCapabilityBridge` from the extension's public
`studio-capabilities/index.ts`. Route only `amble.studio.preview` messages to its
`receive`. Supply the same selected identity as the raw transport, live trust,
connectivity, selected host, postMessage, and an actual `openSession` service.
Opening the panel does not call the service. Only explicit preview Open does.

`openSession({serverId,target,initialPath,signal})` returns a `StudioRenderedLease`:
`frame`, `input`, `state`, `keepRunning`, `close`, and optional host-ended `signal`
and `frameDelayMs`. The parent owns the private credential reader and channel
factory. The service must check the live selected host, target, lease and source,
honor abort, and retain all private credentials/tokens/render IDs.

`services/index.ts` exposes `createStudioHostedRenderedSessionFactory` for
extension composition. Its runtime has no React, Electron or Node dependency.
Pass `openOwnerSession`, which must return the existing real
`HostedPreviewSession` through the pure `app-preview/transport` entry, and a host-derived
`persistentFrames` choice. The helper calls the existing `renderOpen`,
`renderFrame`, `renderInput`, `state`, `keepRunning`, `renderClose` and `close`
methods. It does not reimplement pairing, lease authority, cookies or idle policy.
Its session render ID remains private. Existing frame/persistent-channel and
lease checks continue to run in the real session and host.

## Local producer and remaining connection dependencies

The new server `studio-local-preview` route and Node `local-session` producer
are implemented and parent source hooks are composed. The real-session fixture
passes pixels/input/idle/close/source revocation through existing host owners.
Installed delivery remains unqualified. These older routes still cannot stand
in for the new authenticated local producer:

- `/api/client-preview/local` changes delivery only; `PrivatePreviewHost` still
  authenticates an app-only or remote owner/developer preview credential.
  A local daemon proof is not that credential.
- `/api/native-preview/local-owner` is a separate, exact-IPC/pinned native-app
  route. It intentionally does not accept the rendered web app request family.
- `Session.handlePreviewRtcOpen` requires a remote principal/source and
  `isRemote`. The ordinary local-owner/password daemon session does not satisfy it.
- `getStudioPreviewBridge` currently rejects a VS Code resource origin. The
  app-only hook above solves presentation, not missing host authority.

The new host-owned local rendered service follows the local-native boundary: exact selected OS
IPC, no browser Origin, pinned live server ID/public key, current local-owner
authority, fixed rendered operations and bounded frames. Reuse
`PrivatePreviewHost`/`PreviewSessions`/`RenderedPreviewSessions` and the existing
target/runtime resolver; check archive/configuration/source identity on every
operation and release the lease on disconnect/revocation. No port/URL supplied
by the webview may choose a source. A remote password connection needs its own
explicit host-authorized rendered seam or the real paired producer; it cannot
inherit local IPC authority. Advertise new availability only when that precise
host route is actually composed. Do not change `isRemote`, authenticate a local
proof as a remote pairing credential, automatically mint persisted invitations,
start another host/provider, or relax a denial to obtain preview output.

This worker owns neither the existing host routes nor protocol negotiation.
Old hosts without `server_info.studioLocalPreview` remain unavailable with
truthful recovery. Password/paired modes still require composition of the real
private owner preview credential/channel service outside the webview.

## Wire and lifecycle

`protocol/index.ts` is the UI-free public wire entry used by both sides.
Every envelope has channel `amble.studio.preview`, version 1 and the exact
`sessionId/channelId/generation`. Requests use increasing `request_N` IDs.
Only `open`, `frame`, `input`, `state`, `keepRunning`, `close` and `cancel` exist.
Targets and navigation/input reuse their existing strict protocol schemas.
No endpoint, HTTP verb/header, command, script, credential or generic IPC name
is representable.

The extension holds at most four opaque viewer handles and 32 pending operations.
Frames retain the existing 1 MiB JPEG maximum. Byte arrays cross the JSON-only
postMessage boundary without converting them to text or a public URL. Each
viewer has at most one frame and one operation of each non-input control kind
in flight. Input is ordered and queued within the overall pending-request bound,
so ordinary fast key-down/key-up and typing are preserved.
Close/cancel remain available under trust/connectivity loss and pressure.
Requests have a 60-second deadline matching preview startup. Disposal aborts
pending opens, closes all owned leases and removes timers/subscriptions; late
responses cannot populate another host/project. Host-ended signals retire input
immediately; connectivity withdrawal uses the existing one-second rendered
control cadence. The browser rejects pending work for an ended viewer.
Only fixed diagnostic codes and selected public state fields cross the boundary.
No private service object's extra fields or raw exception text are serialized.

## Whole desktop

`createStudioDesktopCapabilityAdapter` checks the selected host and composes the
existing `RemoteDesktopScreen`. It reads the actual client's handshake for
`streamWholeDesktop` and connection state. The reused screen/viewer already owns
screen/app selection, saved gateway setup, stream open/stop, raw DaemonClient
signaling, WebRTC media, audio, bounded input, quality/performance/recovery and
hidden-panel input release. No new desktop RPC or capture engine is added.
Its `getClient` must refer to the same installed HostRuntime used by the screen.
Native capture and OS permissions remain on the selected qualified host.
Screen/capture consent and project developer grants are separate authorities.

## Verification limits

Scoped adapter tests cover exact target/identity/input denial, replay, pixels,
idle/control actions, disposal, cancellation, revocation, late opens, private
field/error exclusion and composition of existing session/screen owners.
These are fixture/component checks, not installed media or full-client parity.
The parent owns combined types/architecture, actual app appearance, real local
producer, paired LAN/relay, WebRTC/CSP/audio, host role/project denial, revocation
and previous/current version acceptance. Evidence and attempts live under
`output/vscode-studio-20261006/studio-capabilities`.
