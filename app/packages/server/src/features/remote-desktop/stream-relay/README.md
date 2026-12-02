# Remote desktop stream relay

## Custom virtual-screen admission (2026-10-09)

RemoteStreamEngine uses `supportsVirtualDisplaySelection` for named, automatic,
custom-size and separately negotiated custom-refresh commands. Automatic support
does not admit a custom selection. Owner management and lease gates remain in
WholeDesktopService. See [refresh behavior and checks](../../../../../../docs/implementation/virtual-screen-custom-refresh-20261009.md).

## Owner-started saved apps (2026-10-02)

`stream.apps.launch.request` requires `daemon.manage` before dispatch, then a
live control grant for the exact configured source. Listing publishes optional
`launchAvailable` only with host support and that control grant. The engine
registry forwards the opaque source through `stream.engine.launch.request`;
`app-launch-requests.ts` owns deduplication, bounded correlation, timeout and
engine-disposal cleanup. Replies must come from the socket that registered the
engine. A started result means the OS accepted the launch, not that a window is
capturable. The client polls the existing list before opening a separate stream.
Old engines, developers, app-only viewers and desktop-only credentials gain no
launch authority. See the [implementation record](../../../../../../docs/implementation/quick-access-launch-quality-20261002.md).

## Optional committed text (2026-10-01)

The remote engine captures explicit `textInput` support for each opened control
session and preserves it in descriptors passed to the whole-desktop service.
Later registration updates cannot widen an existing session. Unsupported/view
sessions and invalid Unicode emit no engine command. The proxy normalizes valid
text through the shared semantic helper; the Electron engine and native adapter
retain their own authority and bounded-dispatch checks. Physical keys remain
separate and old-host input paths are unchanged. Protocol beta.73 retains the
concurrent beta.72 provider contract. See the
[integration record](../../../../../../docs/implementation/desktop-stream-quality-20260930.md#vibepollo-review-and-reliability-integration-2026-10-01).

## What exists

The control plane from [plans/remote-desktop/plan.md](../../../../../../plans/remote-desktop/plan.md)
is implemented and mounted; the host capture/encode path, WebRTC signaling and
the `remote-app` viewer live in the desktop and app packages, not here. This
package owns admission, grants, leases and the two doors.

- `@getpaseo/protocol/remote-desktop` owns the frozen `StreamEngine` contract
  (capture/encode/transport/input), the `stream.apps.list` and `stream.session.*`
  RPC schemas, the denial codes, and an in-memory `MockStreamEngine` used by tests.
- `@getpaseo/protocol/stream-relay` owns the `lyre.stream.*` admission envelope that
  travels inside the already-E2EE preview channel.
- `grants.ts` is the per-device, per-opaque-source grant table. View never implies
  control. The local owner and admitted remote owner principals control saved
  apps; project-scoped developer principals receive view. App-only preview
  credentials do not enter this owner grant list. There is no wildcard or
  whole-desktop fallback.
- `sessions.ts` issues five-minute, principal-bound stream leases with expiry and
  revocation that close their engine session.
- `host.ts` is the private relay door for paired viewers: it authenticates the device
  credential through `PreviewAccess`, checks grants, obtains bounded short-lived
  TURN servers when the Calls gateway is provisioned, rechecks the grant after
  that lookup, opens on the engine, and binds the lease. A failed TURN lookup
  leaves the existing configured-ICE and direct ICE behavior in place.
- `control-plane.ts` is the main-protocol door for paired developer clients: the same
  engine and grant table behind `stream.apps.list` / `stream.session.open|stop|input`.
  The daemon session supplies the authenticated principal; a missing principal cannot
  open. Sources without a grant are absent from the list, not denied in place.
  Optional `controlAvailable` is true only when that principal has a control
  grant and the exact saved window supports host input. Optional bounded PNG
  icon metadata comes from Electron's matched window source, never a remote
  path request or a title-based logo guess.
- `remote-engine.ts` is the daemon half of the host-engine bridge: a
  registration-cached `RemoteStreamEngine` (admission, session ids, transport
  tokens, engine commands) plus the stable `StreamEngineRegistry` the control
  plane holds. A local owner session registers via
  `stream.engine.register.request`; a paired remote session cannot, and with no
  engine every method fails closed. The registry also routes WebRTC signals:
  a viewer binds itself to its stream session, host signals relay from the
  engine session to that viewer, and viewer answers/candidates relay back to
  the engine (`stream.session.signal.request`, `stream.session.signal`,
  `stream.engine.signal`). See `app/docs`-style protocol `stream-engine.ts` for
  the wire shapes. Registration also carries the host's `pointerSpace`
  capability and configured `iceServers`; opened session descriptors publish
  both, so viewers know whether normalized pointer input is accepted and which
  STUN/TURN servers to use.
- `host.ts` also accepts `lyre.stream.signal` frames on an admitted preview
  socket (credential and lease revalidated per frame) and forwards engine host
  signals to the leased socket as `lyre.stream.signal`. `isStreamRelayFrame`
  lets composition claim only this door's first frames.

## Targeted app sizing (2026-09-29)

`stream.session.resize.request` uses the existing authenticated control-plane
door. `control-plane.ts` checks live session ownership and source control
grants before and after awaiting the host result. `remote-engine.ts` checks
the negotiated `windowResize` capability and uses `window-size-requests.ts`
for bounded, timed request/session correlation through the registered engine.
Engine replies are accepted only from the connection that owns registration;
disposal or revocation cancels pending requests. Screens, view-only sessions,
old hosts and sibling sessions fail closed. No new grant or relay permission
is introduced.

The additive protocol returns measured dimensions or a specific denial and
keeps capture alive. The
[implementation record](../../../../../../docs/implementation/targeted-app-size-20260929.md)
describes UI behavior, native ownership and verification.

## How the doors are composed

`WebSocketServer` accepts an optional `StreamControlPlane` (last constructor
parameter). When present, sessions answer the `stream.*` RPCs and `server_info`
advertises `features.streamRemoteApp`. When absent, `stream.apps.list` fails as an
`rpc_error` and every session RPC answers `STREAM_UNAVAILABLE`; no fallback path runs.

The daemon constructs the control plane, the engine registry and the private
relay door at the composition root (`bootstrap.ts`). `PrivatePreviewHost` takes
an optional `admitExternal` seam: the first frame on an authenticated preview
socket is offered to the relay door, and only `lyre.stream.*` frames are claimed
(`isStreamRelayFrame`); every other frame, malformed JSON and oversized input
keep the existing preview admission path. The relay door shares the control
plane's `StreamGrants`, `StreamEngineRegistry` and denial codes, binds viewer
signals through the same registry, and a device revocation from the owner
authority calls `revokeDevice` on both doors. The owner chose the Amble-native
engine (Electron `desktopCapturer` + WebCodecs) on 2026-09-20, and the desktop
registers that engine over its local owner session through the renderer bridge
(`app/packages/desktop/src/features/remote-desktop/stream-relay/README.md`); `server_info`
advertises `streamRemoteApp` once an engine is registered. A client already
connected when the engine registers does not see the feature flag until it
reconnects or asks again. Native whole-desktop uses Electron screen capture
and the Amble-owned WebRTC/input path. No GPL component is used.

Relay control frames are one-per-socket in practice: `open`, `connect`,
`status` and `close` are each a first frame on their own short-lived channel
(`openStreamLease` in the desktop transport closes its channel after the lease),
and the long-lived `connect` socket carries `lyre.stream.signal` both ways.

## Verification (2026-09-21, stream-relay lane)

Focused suites pass: protocol `remote-desktop`, `stream-engine` and
`stream-relay` (23 tests), server `stream-relay` (55 tests across grants,
leases, relay denial, control plane, remote engine, relay signaling, admission
routing and a real-socket two-client flow) and the session
`remote desktop stream control plane` group (7 tests, including engine->viewer
and viewer->engine signaling and stop release). Input revalidates the live
control grant, so revoking it stops injection through an already-open session.
`websocket-server.stream-remote-app.test.ts` covers the feature flag, and
`client-preview/stream-handoff.test.ts` (4 tests) covers the `lyre.stream.*`
handoff. `pnpm test:architecture` exits 0.

Not verified: any capture, encode, transport, viewer or packaged-app flow. The
real-socket flow uses the Phase A mock engine, and mock-engine tests are not
device evidence. The native (Android/iOS) viewer surface is not built, so the
relay door has no device consumer yet.

## Quick Access grant refresh (2026-09-30)

The shared `StreamGrants` table remembers which device grants belong to app-only
sharing. Refreshing those shares replaces only that set, including removing a
previous source when its scope changes. It preserves local-owner and paired
owner/developer grants. The prior refresh iterated every principal in the table
and cleared those grants immediately after bootstrap rebuilt them, causing saved
Quick Access apps to disappear from the authenticated list.

The combined control-plane regression in `paired-device-grants.test.ts` covers
owner/developer listing, view-only control denial, app-only sibling denial and
share removal. No grant policy, wire field or permission is added. See the
[implementation record](../../../../../../docs/implementation/quick-access-apps-20260930.md).

## Saved-app project associations (2026-10-03)

Add/Edit streamable app supports All projects (the default) or several selected
host projects. These are presentation associations, not stream grants. Project
preview pickers include globally available apps and matching assignments;
computer-wide Remote Desktop retains all granted apps. Main-protocol listing
receives live associations and principal-visible project IDs through the existing
control plane's injected dependencies. Missing source metadata on older hosts
retains existing lists. Missing saved projects remain visible and removable in
the editor; failed saves retain its draft. See
[the retention and validation record](../../../../../../docs/implementation/stream-app-projects-20261003.md)
and ADR-0049.
