# Remote app viewer

## Quick Access tiles — 2026-12-04

With `quickAccess`, `RemoteAppsSection` lays saved apps out as tiles in a wrapping
grid (`tile-grid.ts`, up to four per row) instead of rows. Each tile keeps its
label, Start/View/Not open state, detail, project scope line and test id; it is a
`PressHighlight`. Search shows only when there are saved apps or installed-app
discovery to search. Pass `onAddApps` to give an empty computer-wide list an
**Add apps** action; the caller wires it to the existing Edit apps flow. Project
pickers and the non-Quick-Access rows are unchanged.

## Dedicated whole-desktop trackpad — v0.1.8 source proposal

The existing desktop pointer controller exposes pad contact, click and bounded
scroll methods, sharing its cursor, move coalescer, mode and disposal owner with
video touch input. The authored native input page exposes equivalent guarded
commands. These are client-local presentation interfaces; they add no protocol,
host permission or app-viewer control. Direct input and video pinch/zoom remain
unchanged. Owning pointer/native-page checks are pending for the new source.

## iPhone availability — 2026-10-05

The owner-enabled iOS/iPadOS Quick Access list and native viewer retain LAN,
consent and source-specific host grants. The earlier blanket release lock is
superseded. Native clients can explicitly Start closed apps when the host
advertises readiness. The peer page mounts only after LAN and consent pass.
Saved targets, view-only input and revocation retain their owners. See the
[source checks and physical-device limits](../../../../../../../docs/implementation/iphone-feature-availability-20261005.md).

In-app viewer for a host `remote-app` source. A paired client opens the host's
opaque stream source from the preview picker and renders the WebRTC track. The
`web-service` preview path is untouched. Remote desktop is a native feature and
ships with the app ([ADR-0030](../../../../../../../docs/adr/0030-remote-desktop-native-packaging.md)).

## What exists

- `launcher.tsx` — the **Remote apps** section in the preview picker. It renders
  only when the host advertises `streamRemoteApp`, lists the device's granted
  sources, and reports an empty or failing list instead of a dead control.
  Quick Access rows display the host's bounded `iconPngDataUrl`; missing, rejected
  or undecodable images use a themed app/folder/terminal glyph. The icon slot
  retains its width beside long titles. The whole-desktop screen browser test
  decodes a real PNG and renders the real SVG fallback rather than null icon
  stubs. Saved apps remain listed when no capture window matches. Desktop/web
  clients offer **Start** when the host explicitly advertises `launchAvailable`
  for that owner. `use-app-launch.ts` sends only the opaque source ID, prevents
  duplicate clicks, and waits up to a minute for a fresh capturable window before
  opening its viewer. Failed, unknown and slow starts retain recovery feedback;
  changing computers or unmounting cancels polling and ignores late results.
  Older hosts and principals without launch authority retain the disabled row
  and local recovery note. Electron
  extracts window icons or installed executable icons into PNG before sending them; host paths
  and executable/ICO files are never loaded by the client.
- `desktop.tsx` — the **Remote desktop** entry beside it, gated on
  `streamWholeDesktop`. It probes `stream.desktop.status` once the host
  advertises the flag and reports unsupported, offline and
  host-reported reasons (`guacd-missing`, `server-disabled`, ...) instead of a
  dead control. The start action is injected by the whole-desktop owner on web
  and native. Generic whole-desktop status and entry work over local or relay
  connections and do not consult the individual-app LAN policy.
- `policy.ts` — specific-app store policy: iOS V1 refuses these streams,
  including direct viewer links. Its retained LAN policy and message apply
  only to individual-app mirrors (App Review 4.2.7(a)); the viewer drops
  STUN/TURN when that policy applies. The V1 blanket gate is a conservative
  release decision about host-initiated account management, not an Apple ban
  on all app-window streaming. Generic whole desktop has a separate owner.
  The module also carries consent copy and the Live label for 2.5.14.
  Android, browser and Electron retain their supported transports.
- `consent.ts` — per-host remembered acknowledgement of the first session (App
  Review 2.5.14), persisted like the image-send and third-party-AI consents.
- `viewing-store.ts` / `viewing-callout-source.tsx` — the live "Remote viewing"
  sidebar note (2.5.14). The native viewer registers while a session is `ready`;
  the source is mounted once in the app shell and shows a non-dismissible callout.
- `target.ts` — reads the `remoteApp` Studio-tab state (`serverId`, `sourceId`,
  `title`, `grant`). Anything malformed fails closed; a guessed source never
  opens.
- `viewer.web.tsx` — desktop/browser web viewer. Opens a session with
  `client.openStreamSession`, answers the capture page's offer, renders the
  track, and stops the session when the tab unmounts. Status is
  `connecting | ready | reconnecting | error`; `ready` carries the negotiated
  encoder and a quiet **Software encoding** note beside the status when the host
  negotiated down. The toolbar is shared with the whole-desktop viewer and keeps
  control mode, clipboard and details behind **Options**. The peer is created
  after admission with the host's `iceServers`.
  A host-advertised frame-rate ceiling exposes per-session Auto (30), 30, 60,
  and 120 fps choices up to that host maximum in both web and native viewers.
  Changing it reconnects only the saved-app session; older hosts omit the
  control and continue opening normally.
- `viewer.native.tsx` — Android/iOS viewer. A `react-native-webview` page owns
  the `RTCPeerConnection` (platform WebRTC; no third-party binary), and this
  module relays signaling, ICE configuration and control input over the page
  bridge.
- `native-peer.ts` — the authored page and its bounded `postMessage` protocol
  (`answer`, `candidate`, `input`, `ready`, `state`, `error`), validated with the
  protocol schemas before anything reaches the client. The peer is created
  lazily, so `__ambleRemoteAppIce` can be injected before the host offer.
- `pointer-input.ts` — web pointer and wheel capture. Pointer events are sent
  only when the host advertises `pointerSpace: "normalized"`; coordinates are
  0..16384 fractions of the rendered surface and the host maps them into the
  captured window's client rectangle.
- `wheel-steps.ts` — the wheel and trackpad rule both viewers share. A new
  gesture or a large delta moves at once; smaller deltas accumulate to one notch
  per 100 pixels. The wire still carries whole notches.
- `signals.ts` — web WebRTC helpers (`applyRemoteSignal`, `createWebRtcPeer`)
  plus the `RemotePeer` seam tests use to drive a fake peer. The optional
  `setConnectionStateHandler` is how a dropped transport reaches the viewer.
  Both viewers give system audio its own stream id in the offer they apply, so
  the receiver does not hold video back to match audio, then join the tracks
  into one stream for playback. The wire offer is unchanged. Their answer adds
  `a=x-amble-separate-audio`, which tells the host it can ask this viewer to
  show frames immediately in a session with audio.
  The same answer can carry an audio quality (`tuneOpusAnswer`). The host's
  Opus sender takes its stereo and bitrate limits from the viewer's answer, not
  from its own offer: with the answer untouched Electron 44 sends Opus coded as
  mono near 32 kbps. "Stereo", "High" and "Highest" add
  `stereo=1;sprop-stereo=1;maxaveragebitrate=` 64, 128 and 256 kbps to the
  Opus line of the answer; "Standard" (the default) adds nothing. It is a
  viewer-side choice per host, read when the offer is answered, so a change
  applies to the next connection, and a host from an earlier release honours it
  the same way. The stats overlay reads the inbound audio stream
  (`sanitizeInboundAudioStats`, `describeAudioMetrics`) and shows codec,
  bitrate and loss when the engine reports them. Surround (5.1/7.1) is not
  offered: Electron 44 offers only stereo Opus, so it cannot be carried.
- `viewer.tsx` — base fallback for platforms without a viewer implementation;
  fails closed with a fixed message.
- `status.ts` — the shared status union both viewers use.

Remote Desktop lists computer screens and saved streamable apps directly on
both the local Electron host and remote hosts. Project preview sets and scripts
stay in their workspace controls. `whole-desktop/surface.ts` retains saved
`open=host-app` intents and opens their exact source after a fresh host check;
stream IDs are never reinterpreted as project scripts or preview targets.
See `../whole-desktop/README.md` and ADR-0047.

## Targeted app size (2026-09-29)

Desktop/web **Options → Video quality** defaults to native app resolution and
automatic bitrate, with optional 720p/1080p/1440p/4K ceilings and 8/15/30/50 Mbps
ceilings. These reconnect only the view through the existing stream session
limits. App size remains a separate explicit resize of the real host window.
Native capture now requests explicit high-resolution ideals and `resizeMode: none`
when no dimensions are capped, retaining physical pixels on HiDPI sources. Text hints, maintain-resolution,
route-aware bitrate and freshness already share the desktop capture owner.
See the [launch and quality record](../../../../../../../docs/implementation/quick-access-launch-quality-20261002.md).

**Options → Display → App size** on web/Electron, and **App size** in the
Android viewer, open `app-size-picker.tsx`. The choices are 360p, 720p, 1080p,
4K, Safe Area, Full and Custom. `app-size-model.ts` resolves logical content
dimensions; fixed presets follow the viewer orientation. Safe Area uses the
available viewer pane and safe insets; Full uses the client display. Custom
accepts whole numbers from 160 through 7680 per side.

Only **Apply size** or **Restore original size** sends a request. The session
adapter in `app-size-session.ts` binds requests to the admitted source/session,
requires control and optional `windowResize` support, and discards stale
results. Confirmed size is the host's measured result, including native app or
monitor limits. The stream stays running. Fit/Fill, frame rate, audio, input,
reconnect and the iOS policy retain their existing owners. Old hosts and
view-only sessions show a reason sizing is unavailable. Custom drafts survive
closing the sheet and switching presets; a new session gets a fresh form.

This resizes the actual Windows host app window. Responsive content can reflow;
it does not make a desktop app implement a mobile layout. The
[implementation record](../../../../../../../docs/implementation/targeted-app-size-20260929.md)
tracks verification and the remaining installed-device checks.

## Lifecycle

- Desktop web reuses one Studio tab per host source (`open-preview.ts`); native
  pushes `/viewer` with the source params, which renders the full-screen viewer
  (`app/viewer.tsx`).
- A session is daemon-leased (five minutes on the relay door) and there is no
  renew RPC, so a reconnect is a fresh session. Both viewers show
  `reconnecting` and reopen after a bounded delay when the host runtime
  connection drops, the peer connection reports `failed`, a transient
  `disconnected` state exceeds its eight-second same-session grace, or a
  signal send is refused (the daemon retired the session).
- Unmount stops the session. A revoked device's session dies host-side and its
  later signals are refused.

## Reliability helpers (2026-10-01)

The feature public entry exports the sanitized stats/quality and bounded
playback freshness owners. The authored native page uses static JavaScript
generated from those same typed implementations and the trackpad owner;
Hermes bytecode is never converted back to function source at runtime.
`scripts/generate-native-page-helpers.mjs` compiles the selected declarations
without executing application code. Run `npm run native-peer:generate` in this
package after changing a typed owner, then review the generated strings.
The deterministic `native-peer:check` binds the full LF-normalized typed files,
generator and prepared compiler versions, and refuses missing, altered or stale
output. Normal app-dependency preparation and direct Metro/Expo startup both
run that check before producing bundles; neither silently regenerates output.
The page never forwards raw RTC reports, addresses or track IDs.
Freshness uses complete received-frame/decode progress when available, with a
byte-based fallback for older reports, an eight-second threshold, a
fifteen-second cooldown (including the final attempt) and two recovery attempts
per session. With the receive-frame counter, growing retransmission bytes without
complete frames do not trigger recovery. It reattaches the existing stream and
owns disposal; a single advancing frame does not reset
its budget. Physical keyboard helpers remember the press identity for release
and preserve auto-repeat. Pointer input coalesces moves while respecting
key/button/wheel barriers; pending touch taps commit only on normal lift or
deliberate drag travel. Cancellation does not click.

See the [LAN investigation](../../../../../../../docs/implementation/desktop-lan-reliability-20261002.md).

Whole-desktop owns its separate committed mobile text draft/capability path.
Clipboard and external gateway behavior keep their existing owners. See the
[research and evidence record](../../../../../../../docs/implementation/desktop-stream-quality-20260930.md#vibepollo-review-and-reliability-integration-2026-10-01).

## Verification (2026-09-21, stream-relay lane)

`viewer.browser.test.tsx` (10) drives the real Phase A mock engine through a fake
host-runtime client: session token, offer -> answer, track -> ready,
software-fallback badge, reconnect on peer drop and on runtime loss, input echo,
ICE-server peer creation, normalized pointer input, revocation, denial with
retry, and stop on unmount. `viewer.native.browser.test.tsx` (6) does the same
through a WebView stub for the native viewer: ICE-before-offer queueing,
answer/candidate relay, control input, ready badge, reconnect, page error.
`native-peer.test.ts` (7) covers the page and message validation,
`pointer-input.test.ts` (5) the normalized mapping and wheel conversion,
`launcher.browser.test.tsx` (2) the picker section, `target.test.ts` (3) the
tab-state reader, and `signals.test.ts` (5) the web helpers (37 remote-app
tests). The `open-preview.browser.test.tsx` remote-app case covers one tab per
host source, and `targets/open.test.tsx` covers the native route push. These are
mock-engine, fake-peer and WebView-stub tests, not capture, media or device
evidence. The ordered plan for the remaining work is
[plans/remote-desktop/remaining-work.md](../../../../../../../plans/remote-desktop/remaining-work.md).

## Shared saved-app presentation (2026-09-30)

`catalog/index.ts` exposes `StreamAppIcon` and `useStreamAppSources` to the existing
saved-app settings editor. The chooser uses those same owners internally. Icons
come from the authenticated stream-source list; absent or undecodable PNGs retain
a visible themed fallback. Settings continue to use daemon configuration for
saved rows, validation, editing and confirmed deletion even when icon metadata
is unavailable. Metadata polling owns its cleanup, ignores stale requests and
never opens capture. No application path is turned into a client image URL.

## Saved-app project associations (2026-10-03)

Add/Edit streamable app supports All projects (the default) or several selected
host projects. These are presentation associations, not stream grants. Project
preview pickers include globally available apps and matching assignments;
computer-wide Remote Desktop retains all granted apps. Main-protocol listing
receives live associations and principal-visible project IDs through the existing
control plane's injected dependencies. Missing source metadata on older hosts
retains existing lists. Missing saved projects remain visible and removable in
the editor; failed saves retain its draft. See
[the retention and validation record](../../../../../../../docs/implementation/stream-app-projects-20261003.md)
and ADR-0049.
