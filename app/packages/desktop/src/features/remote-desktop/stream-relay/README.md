# Desktop stream relay (Phase B, Amble-native)

## Video encoder, codec choice and host stats — 2026-12-22

ADR 0450, tier 1. Measured on one Windows 11 machine with an AMD GPU, Electron 44.11.6
(Chromium 152.0.7977.169), the Electron binary Amble ships, with a 3440x1440 screen. The
scripts and raw results are in `LyreEngineering/evidence/moonlight-gap/encode-experiment/`.
Only Windows was measured; macOS and Linux are not covered. These are single runs of about six
seconds on an idle desktop (so frame rates were low, 4-10 fps): they show which encoder and
codec Chromium chose, not how fast any of them is.

**What encodes today.** The capture page sends Chromium WebRTC video. On this machine
`app.getGPUFeatureStatus().video_encode` is `enabled` with no flag from Amble (`main.ts`
appends none that touch video), and a real screen capture (`getDisplayMedia`) encoded H.264 with
`encoderImplementation: "MediaFoundationVideoEncodeAccelerator (AMDh264Encoder)"` and
`powerEfficientEncoder: true`. So H.264, the host's choice in Motion mode, is already a GPU
encode here. VP8, VP9 and AV1 were software (`libvpx`, `libvpx`, `libaom`). The host still
advertised `encoders: ["software"]`; that list is what a viewer may request, so it is left
alone and the measured kind is reported separately as `measuredEncoder`.

**Two facts that change how this is read.**

1. `encoderImplementation` and `powerEfficientEncoder` appear in `outbound-rtp` only while the
   page is capturing (`getDisplayMedia`). A canvas `captureStream` page, with or without
   cross-origin isolation, got neither field. The old diagnostic mapped only the string
   `ExternalEncoder`, so the real name above was logged as `unknown`.
2. `RTCRtpSender.getCapabilities("video")` listed VP8, H.264, AV1 and VP9 and never H.265, yet the
   offer contained H.265 and, when the answerer put it first, the sender encoded it with
   `MediaFoundationVideoEncodeAccelerator (AMDh265Encoder)`. The receiver capabilities list H.265
   (decode). So the sender capabilities do not predict HEVC encode, and an offer lists H.265 on
   decode support alone. This is why HEVC is not preferred (below).

**Codec choice.** The answerer's codec order decided what the sender encoded (default order VP8;
answerer AV1 first gave AV1, H.265 first gave H.265, VP9 first gave VP9). The optional setting
"Prefer AV1 when both sides support it" (Remote Desktop, Video quality; off by default; read at the
next connection) therefore reorders the viewer's answer only when the host's offer contains AV1 and
this device can decode it, and otherwise changes nothing (`codec-preference.ts`). On this machine AV1
was a software encode (libaom) and decoded in hardware (`D3D11VideoDecoder`), so turning it on
trades the host's GPU H.264 encode for processor time on the host. The overlay shows which encoder
is in use. No claim is made that AV1 looks better or is faster here: it was not measured.

**Host stats.** A control session's host sends `host-stats` messages (kind, codec, encode ms,
fps, size, limitation reason; see `@amble/protocol/desktop-host-stats`) on the existing input
channel every 5 seconds. The viewer's overlay shows them, and a "computer is too busy" warning
appears after three samples where the host reports its encoder is CPU limited. View-only sessions
have no input channel and show none. The kind is classified on the host and the implementation
string is never sent.

**Not validated, so not changed.** macOS (VideoToolbox) and Linux (VA-API) hardware encode;
whether any host that decodes H.265 but cannot encode it still lists it in its offer; AV1 hardware
encode (not present on this GPU); HEVC preference. The experiment for the owner: on each
platform run `main2.js` with `EXP_DISPLAY=1 EXP_ISO=0` (and `main3.js` for the answerer order),
read `encoderImplementation` and `powerEfficientEncoder` per codec, and for the HEVC question run it
on a machine whose GPU decodes but cannot encode H.265 and check whether `framesEncoded` stays above zero
when the answerer prefers it. Do not add Chromium feature flags until that shows a gap.

## Direct desktop input — 2026-11-26

A control session may receive input on the `amble-input-v1` data channel of its
media peer ([ADR-0336](../../../../../../../docs/adr/0336-direct-desktop-input-over-the-media-peer.md)).
The capture page forwards bounded strings, the main process admits only wire-schema
events from that window at no more than 1,000 a second, and `direct-input.ts`
applies them only while the daemon's latest confirmation holds. Every event then
passes the same engine checks as a relayed one. A withdrawal releases held keys
and buttons. Saved app windows keep the daemon path.

## Playout delay and input logging — 2026-11-26

`playout-delay.ts` sets the `WebRTC-ForceSendPlayoutDelay` field trial before
Chromium starts, so viewers show frames as they arrive instead of buffering them.
It covers all video this app sends. `AMBLE_REMOTE_PLAYOUT_MAX_MS=off` restores
receiver buffering and `1`-`500` changes the maximum; a trial already given on
the command line wins.

A session carrying system audio asks for this only when the viewer's answer has
`a=x-amble-separate-audio`. A viewer from an earlier release keeps audio on the
picture's sync group, where the request added about 20 ms in loopback runs, so
the capture page drops the extension from its answer and that viewer buffers as
before. Keep the line in step with the viewer's `SEPARATE_AUDIO_DECLARATION`.

Input forwards are not logged: the file transport writes
synchronously, once per event. See the
[measurements](../../../../../../../docs/implementation/remote-desktop-latency-20261126.md).

## Live bitrate ceiling — 2026-10-23

An optional `liveBitrateUpdate` capability connects the admitted native session
to the existing capture peer's sender. The capture page serializes explicit and
route-driven `setParameters` updates, preserving the tighter direct/relay ceiling
and ordinary congestion control. Capability absence retains earlier capture
behavior. Session/source/lock checks and revocation fence dispatch and results;
an uncertain completion is reported without an automatic retry. The update keeps
the existing media, audio and input lifecycle. No new codec, driver or external
capture component is added. See the [integration and validation record](../../../../../../../docs/implementation/starwire-features-20261023.md).

## Static desktop startup and native cursor sizing — 2026-10-15

The generated cursor track retains its initial frame until its sender connects,
repaints on reconnect and refreshes once per second only while idle. The capture
page owns timer/frame disposal. Windows' mouse-absent fallback reads the system
arrow resource and hotspot through a bounded, abortable read-only probe; its
private position sample carries physical screen width so capture scaling does
not apply display DPI twice. Raw capture, quality, audio and authority retain
their owners. Source, measured native/decoded size, regression evidence and
installed delivery limits are in the
[implementation record](../../../../../../../docs/implementation/remote-cursor-fix-20261015.md).

For stability work, use the [research and validation guide](../../../../../../../docs/remote-desktop-stability.md)
before changing capture, transport, playback or input recovery. From the repository
root, `pnpm test:remote-desktop` runs the existing feature owners' suites;
`pnpm test:remote-desktop desktop` selects this host pipeline. Source tests and
installed-device acceptance retain separate evidence.

## Quiet macOS audio startup — v0.1.8 source proposal

`system-audio.ts` now accepts the bundled helper's fixed `ready` token after
ScreenCaptureKit `startCapture` succeeds, even before the first PCM packet.
It retains the startup deadline until that token, exact display/source and sender
admission, audio opt-in, OS consent, packet/sample validation, one in-flight ACK
deadline, bounded latest backlog and disposal. A quiet start can therefore
negotiate audio and deliver sound that begins later. A process or PCM without
the token is insufficient. An advertised track failing later retires the capture
through its existing owner. This replaces the prior first-PCM readiness condition
below; it does not assert that captured content is audible. Source tests and
installed audible stereo/consent/reconnect/revocation acceptance remain pending.

## Virtual-screen binding during display changes — 2026-10-17

Creating a virtual display can overlap Electron display-added and metrics events.
The host waits for the latest screen mapping before confirming and registering
the created lease. The host rechecks the refresh generation after asynchronous
session retirement, before removing an unavailable display, and before publishing
its mapping. Capture and input
continue to use the helper's exact OS display identity and current bounds, even
when the virtual display is the only screen or changes position/order. Screen
numbers and titles are not ownership proof. Missing or mismatched displays keep
the existing denial and owned-resource cleanup paths.

See [retention, attempts and validation limits](../../../../../../../docs/implementation/virtual-screen-binding-20261017.md).

## Virtual-screen readiness refresh — 2026-10-10

The existing serialized host `update` re-probes virtual-screen readiness while
the adapter is idle. This includes the renderer reporter's ten-second liveness
refresh, so a failed startup probe can recover without restarting Amble. Updated
readiness and supported modes travel through the existing engine registration;
the chooser's status refresh reads that published availability.

A failed refresh clears obsolete creation modes and fails closed. Active screens
and in-flight create/remove operations retain their existing lease, cleanup and
removal owners. A late probe cannot replace a newer host or capability changed by
creation/removal. No protocol, IPC, driver, permission or renderer change is
required. See [retention and validation](../../../../../../../docs/implementation/virtual-screen-readiness-refresh-20261010.md).

## Explicit native clipboard — 2026-10-08

The composition injects a narrow Electron plain-text clipboard adapter into the
policy engine. The authenticated daemon command maps to the exact local capture
session. Capability is captured when the session opens; later registration cannot
enable an existing unsupported session. The engine requires explicit request
authorization, a live capture handle and current native-screen identity. The
composition checks lock and display mapping on every operation; macOS also
requires current Screen Recording permission and Accessibility for a write.
View-only sessions may explicitly read after owner admission but cannot write.

Validation runs before OS dispatch and again on read results. Invalid Unicode,
NUL and text beyond 64 KiB UTF-8 are denied. CRLF and tabs remain unchanged.
There are no timers or automatic synchronization in the adapter, no retries and
no content logs. Stop/revoke/policy loss suppresses pending results. The adapter
uses the ordinary clipboard only; it adds no secure-desktop access or OS setup.

## Protected window notice — 2026-12-08

Windows withholds injected input from programs running above Amble, including
passkey and other Windows Security prompts. After a press, key, text or wheel
event the Windows helper compares the target window's integrity level with its
own and reports changes. The host forwards them on the direct input channel, and
the viewer says the window must be answered at the computer. Sessions without
that channel show nothing.

A refusal that a protected window explains keeps control; a partly accepted batch
or any unexplained failure still ends it. A key or button release that was
refused, or sent while a protected window was in the way, is repeated with the
next command after that window is gone. Until then, and if the helper exits
first, Windows may still consider it held.

## Owner-only Windows administrator prompts — 2026-10-07

The host derives optional secure-desktop authority only for native owner
connections. The capture factory implements a candidate service path during UAC,
keeping Electron capture for ordinary work and the same WebRTC sender.
Developer/viewer/app streams cannot enter that path; view-only owners still
cannot inject input. Privileged delivery is blocked: current Electron can run
arbitrary Node scripts, so a signed parent image is insufficient admission proof.
The helper is excluded from packaging/installation, and its native guard rejects
that runtime. All current hosts retain ordinary capture. Windows login/lock
access remains denied. See the
[service owner](windows-secure-desktop/README.md) and
[qualification record](../../../../../../../docs/implementation/owner-windows-uac-20261007.md).

## Capture registration ownership — 2026-10-05

Trusted IPC reserves one renderer before asynchronous startup. Other windows
cannot replace its live engine during health polling. The owner can restore an
inactive engine; navigation/destruction releases it for the next window.
Serialized start/stop prevents old teardown from stopping the replacement.
Local-daemon and sender checks remain ahead of dispatch. See the
[iPhone availability record](../../../../../../../docs/implementation/iphone-feature-availability-20261005.md).

## Windows remote cursor visibility — 2026-10-05

Windows screen capture can omit the cursor when the host has no physical mouse.
The capture window detects that case with a bounded, read-only Windows probe and
composes a standard arrow at the actual host pointer position into the video.
The client’s local-pointer preference remains independent. Older clients receive
the cursor in their existing video track; no protocol or grant change is needed.

`windows-cursor.ts` maps only the selected OS display, including negative origins
and display scaling. A pointer outside that screen or a removed display hides the
fallback. App-window and portal capture, macOS and Windows hosts with a physical
mouse retain their existing capture path. Probe failure retains ordinary capture.

Raw-frame processing bounds source buffering and closes owned frames; a canvas
video path handles hosts without those browser APIs. Static-screen pointer changes
produce frames, while the sender retains the selected FPS/bitrate ceiling and
detail/motion preference. Cursor polling, tracks and frame readers stop with the
capture window. See the [fix and verification record](../../../../../../../docs/implementation/remote-desktop-cursor-visibility-20261005.md).

## Optional motion capture — 2026-10-05

The engine advertises `videoPreferences: ["detail", "motion"]`. Detail retains
text hints, resolution priority and automatic 30 fps. Motion targets automatic
60 fps within the host ceiling, uses motion hints and frame-rate priority, and
prefers supported H.264 while retaining repair and fallback codecs. Explicit
quality limits keep their owner. Capture logs sample bounded real codec,
implementation class, power efficiency, encode cost and limitation reason;
missing evidence stays unknown. The historical `software` descriptor is not a
hardware measurement. OS display cadence is copied into screen descriptors.
Existing input, consent, revocation and disposal remain; timers stop on disposal.
See [implementation and checks](../../../../../../../docs/implementation/remote-desktop-improvements-20261005.md).

## Locked Mac desktop consent — 2026-10-02

`features.lockedHost.desktopEnabled` is a separate, default-off local-owner
setting on macOS. It owns native capture while locked and authorizes each
control event through the daemon's optional `allowLockedDesktop` engine flag.
Electron still denies locked input without that per-event flag or on Windows.
The old agent setting is preserved and never implicitly grants lock-screen
control. Settings offers the desktop switch only when local-owner HTTP
advertises support; the strict legacy remote `lockedHost` state is unchanged.
Disabling consent reconciles active capture. The sole-display fallback permits
explicitly consented control while preserving source and topology checks.

This supersedes the historical unconditional Mac input refusal described
below. Native permission and installed lock/password acceptance remain open;
see `docs/implementation/locked-desktop-control-20261002.md`.

## Saved app starting (2026-10-02)

The authenticated engine bridge accepts an optional saved-source launch command.
The source registry resolves its opaque ID to the current host configuration,
reuses an open window and suppresses duplicate starts for sixty seconds.
`app-launcher.ts` opens saved absolute paths with Electron, resolves simple
Windows GUI aliases through an unambiguous installed shortcut, or spawns a
simple executable name without a shell. Unity project directories use the
project's recorded editor version in the standard Unity Hub installation.
Commands containing arguments/shell syntax and raw capture handles are not
advertised as launchable. Host lock, changed configuration and host disposal
deny a launch before OS dispatch; no remote command or path is accepted.
The launched app has its own lifetime: disconnecting a viewer does not quit it.

Uncapped capture explicitly requests high-resolution ideals and `resizeMode: none`
to keep the source's physical pixels. Without ideals, Electron window capture
defaulted to 720p even with scaling disabled. Explicit dimensions use matching
ideal/max constraints and allow aspect-preserving scaling. Existing
text hints, maintain-resolution, bitrate routing and input ownership remain.
See the [implementation evidence](../../../../../../../docs/implementation/quick-access-launch-quality-20261002.md).

## Reliability input and geometry (2026-10-01)

Native sinks own physical-key/button session ownership and balanced teardown.
Keyboard repeats remain output while ownership stays deduplicated. Windows
UTF-16 uses unsigned WORD values; committed text bypasses physical key mapping,
with LF as Return and bounded insertion without automatic retry. macOS uses the
bundled Quartz helper. Only supported Windows/macOS adapters advertise optional
`textInput`; Linux portal input explicitly rejects that new event.

Screen topology invalidation suspends host input before asynchronous enumeration.
The registry retains stable opaque IDs while resolving no uncertain target;
capture revalidates the same display and finite bounds before rebinding. Saved
app windows keep their separate binding. Trusted capture peer-state messages
suspend/release input on disconnect and retire on failure. Host engine checks
grant/revocation/lock and captured text capability, bounds text dispatches, and
never treats a queued write as proof of application insertion. See the
[research and evidence record](../../../../../../../docs/implementation/desktop-stream-quality-20260930.md#vibepollo-review-and-reliability-integration-2026-10-01).

## macOS system audio (0.1.5)

As of the 2026-10-02 compatibility fix, capture also requires the viewer's
explicit `systemAudio` opt-in. The default is video-only on Windows and macOS.
The flag travels through the existing engine and capture pipeline; both the
Windows loopback media callback and the macOS audio IPC enforce it. A viewer
that omits the flag cannot inadvertently receive a second media track. App-only
and portal sources retain their existing audio restrictions.

The authenticated whole-screen capture window can start the bundled Amble
ScreenCaptureKit audio helper after resolving an exact display. App/window
sources, portal sources, other platforms and other IPC senders cannot start it.
`system-audio.ts` owns the helper, readiness, bounded stereo Float32 framing,
one outstanding IPC packet and one latest backlog packet, matching ACKs and
shutdown. `system-audio-worklet.ts` holds at most 200 ms of samples, producing
one stereo WebAudio destination track in the existing capture page/WebRTC peer.
PCM never enters the daemon protocol, files or logs. No microphone is registered.

macOS owns consent. An unavailable/denied startup leaves the video session
without audio. Helper loss, invalid framing or missing ACK after readiness
retires the whole capture through the existing ended callback, so reconnect is
the recovery. Stop, revoke, source replacement and window close dispose the
helper and suppress late frames. The Mac producer compiles arm64/x64/universal
slices, verifies an ad-hoc signature before release signing, and copies only
`amble-audio`; conversion test binaries and source are excluded from the runtime.

See [native/audio evidence](../../../../../../../docs/releases/history/2026-09-29-desktop-system-audio.md)
for local real-helper and Electron loopback proof, retained exploration, and
remaining installed/paired release gates.

### Audio quality and what limits it (measured, Electron 44 / Chromium 152)

The capture page sends one stereo audio track and nothing in this folder sets
its encoder, so the viewer's answer decides it (see the viewer's
`tuneOpusAnswer`). Measured with Electron loopback trials:

- Chromium offers only stereo Opus (`opus/48000/2`). It does not offer the
  multichannel Opus codec, and a six-channel Web Audio destination reaches
  WebRTC as a two-channel track, so 5.1 and 7.1 cannot be carried here.
- Windows loopback (`getDisplayMedia` audio) arrives as a one-channel track,
  so a stereo tier raises quality but keeps a mono picture of the sound until
  that is changed. macOS (worklet destination) is two-channel.
- Linux has no system audio capture in this code and none was proven, so none is offered.

## Optional virtual screen (conditional 0.1.4.1 update)

The owner-only daemon command reaches the trusted local Electron engine. On
directly distributed macOS builds, a bundled Amble child process creates one
`CGVirtualDisplay` using a bounded 720p, 1080p, or 1440p 60 Hz mode. The child
holds the display for its lifetime and exits when its Electron owner closes
stdin, so a host crash does not leave a Amble-created OS display behind. This
uses Apple's private API, with MIT-licensed declarations;
see `virtual-display/DeskPad-LICENSE.txt`.

Creation succeeds only when the exact CoreGraphics display ID maps to an
Electron screen source. The remote client receives a separate, generation-bound
opaque screen ID; the OS display ID and child handle stay local. Registration
must be acknowledged by the daemon before Create reports success. Remove checks
the current private owned handle, retires viewers of that source, and never
calls any physical-display removal API. A viewer Disconnect leaves the virtual
screen intact while its creator connection remains; owner detach, local engine
loss, explicit Remove, and shutdown dispose the child. Existing physical-screen
capture and grants are unchanged.

The Mac capability remains in setup-required state until the bundled helper is
executable and macOS reports Screen Recording permission granted. A private API
failure or missing helper is reported as unavailable rather than offering a
Create action that cannot be completed.

Windows reports setup required until a signed IddCx driver with atomic
owner-conditional removal is qualified. The exploratory controller in
`virtual-display/windows-helper.cpp` is not packaged or enabled; its pinned
driver offers only index-based removal, which cannot safely recover every
failed creation. Linux has a Hyprland-specific adapter, but remains unavailable
until exact Electron capture and input paths are qualified. Neither
platform runs a global display-count command or installs a driver from a client
request. Source tests verify lifecycle and exact mapping; packaged builds and
real create/capture/input/reconnect/remove tests are still required before a
platform can be called release-ready.

## Whole-desktop native path (2026-09-22)

Keyboard control sends physical key events for letters, digits, Space and
navigation keys. Windows uses virtual keys (with the extended-key flag for
arrows); the bundled macOS helper uses hardware key codes for US keyboard
positions. This lets Unity and other games poll held WASD/arrow state. Other
single-character input keeps the existing text path. The game window still
needs focus, and installed Windows/macOS Unity play-mode acceptance is pending.

Automatic requests up to 30 fps for screen and saved-app capture. The track uses
the `text` content hint and the sender uses `maintain-resolution`, preserving text
and fine edges instead of downscaling the desktop under congestion. WebRTC may
reduce frame rate to retain detail. The sender has a 50 Mbps
ceiling on direct routes and an 8 Mbps ceiling when the selected ICE candidate
uses TURN relay. Route checks run every five seconds in Automatic. Chromium's
congestion controller can send less at either ceiling. The relay video ceiling
is about 3.6 GB per hour before protocol overhead; actual use depends on motion.
The former 12 Mbps starting cap and two-second application bitrate loop were
removed because they could restrict a strong LAN and compete with WebRTC's
own bandwidth estimate. Explicit bitrate and frame-rate ceilings still apply.
If a browser rejects the optional resolution preference, the sender retries the
bitrate cap without that preference. An explicit cap still fails closed if both
attempts fail; Automatic can continue with browser defaults. The real Chromium
synthetic-pixel check exercises the authored page through actual WebRTC encoding
and decoding; see the [quality record](../../../../../../../docs/implementation/desktop-stream-quality-20260930.md).
Installed LAN/relay and physical-phone quality and latency still need measurements.

The same registered engine now lists host screens separately from configured
app sources. `host-ipc.ts` resolves Electron screen sources and selected display
bounds; `source-registry.ts` keeps their opaque IDs out of app-source admission.
The daemon's whole-desktop service opens a screen through the existing bridge,
WebRTC capture window and signal transport. Early offer/answer/candidates are
bounded and buffered across registration and input readiness. No project,
coding agent, guacd, RDP/VNC server or stream-app configuration is required.

`input-windows.ts` maps normalized pointer coordinates to the selected screen
and uses the existing `SendInput` helper. Windows UIPI blocks injection into
higher-integrity windows. `input-macos.ts` spawns the bundled Amble-owned Quartz
helper (`input-macos.swift`), requests genuine Accessibility permission, maps
the selected screen and retires control if the helper exits. macOS Screen
Recording permission is governed by the OS capture path. The helper is compiled
and packaged by the macOS build, with no runtime SDK or separate installer.
Linux physical screens are not advertised: Electron source mapping and a
session-bound physical-screen input path are not qualified there. The existing
GNOME Wayland ScreenCast/RemoteDesktop portal bridge is scoped to an optional
virtual display; it cannot be exposed as a physical screen by changing its
source type alone. The [Linux physical-screen implementation record](../../../../../../../docs/implementation/linux-native-desktop-host-20260929.md)
names the consent, selection, lifecycle and installed acceptance work. A Linux
viewer can use the WebRTC viewer against an authorized Windows/macOS host.
Installed Windows/macOS and relay media/input acceptance remain to be run on
the user's builds.

## Targeted app sizing (2026-09-29)

Windows target sources advertise optional `windowResize` capability. The
engine and command sink route bounded resize/restore requests only to an
existing control session. `capture-window.ts` binds the exact captured HWND
to `window-size-windows.ts`; it never accepts a remote window identifier.
Whole-desktop sources and unsupported platforms do not advertise sizing.

The controller owns one hidden PowerShell/native helper, bounded request
queues and one sizing owner per window. The helper checks process/thread/start
identity and a private window-generation marker, converts logical client
dimensions for window DPI, honors app minimum and monitor work-area limits,
and reports measured results. It rejects impossible minimum/work-area
combinations before resizing. Session disposal restores original placement
only while the same window still matches Amble's last applied placement, so a
later local move or resize is retained. Capture and WebRTC keep running.

See the [implementation record](../../../../../../../docs/implementation/targeted-app-size-20260929.md)
for denial/lifecycle coverage, real hidden-window evidence and remaining
installed-device acceptance.

## What exists

- `engine.ts` — `DesktopStreamEngine` implements the Phase A `StreamEngineHost`
  contract in the Electron main process. It owns session policy only: pairing,
  opaque-source admission, encoder negotiation, view/control enforcement, and
  device/session teardown. Capture, encode and input run through an injected
  `StreamCapturePipeline`, so policy is unit-tested without Electron and the
  media half stays replaceable. An opened session carries a host-minted opaque
  transport token immediately; capture starts asynchronously and a failed or
  ended capture retires the session instead of faking media. `onSessionRetired`
  reports every teardown the daemon did not initiate (self-ended capture,
  failed start, host close) so the daemon session retires too. Requested
  per-session caps are clamped host-side to the advertised maxima (and the
  protocol bitrate ceiling) before they reach the capture page.
- `capture-window.ts` — capture-window orchestration behind the engine's
  pipeline seam: resolves the opaque source host-side, boots an injected
  `CaptureWindowFactory`, applies the host-clamped limits and ICE servers, binds
  the exact resolved Windows HWND for normalized pointer input, waits for a bounded
  `capture.ready`/`capture.failed` signal (15s default), forwards input through
  an injected `CaptureInputSink`, and closes the window on stop, revoke or
  self-ended capture. Electron stays out of the engine and daemon.
- `electron-capture-window.ts` — the Electron `CaptureWindowFactory`: a hidden
  window runs the authored capture page (`getDisplayMedia` against the selected
  host source + `RTCPeerConnection` offer) with the session's width/height caps
  in the `getUserMedia` constraints, its bitrate cap on the video sender, and
  the host's STUN/TURN servers on the peer connection. No remote content loads
  there. Whole-desktop capture enumerates screen sources only. A macOS
  view-only request may rebind to the sole screen source only
  when the selected display remains the sole current OS display; control and
  multi-display requests retain exact display-id matching. Display-request
  diagnostics record the screen-source count and whether this fallback ran.
  Windows whole-screen sessions request Electron's system loopback audio and
  attach its track to the same peer. A loopback failure retries video-only.
  macOS selected-screen sessions start the bundled ScreenCaptureKit audio helper
  with the exact selected display id. Its bounded PCM frames become a Web Audio
  track on the same peer; the helper ends with the session. Missing OS consent or
  capture failure leaves video available. Window sources and portal frames remain
  video-only. The viewer derives audio availability from the received track.
- `input-windows.ts` — Windows-first OS input injection (`SendInput` through one
  long-lived PowerShell helper) behind `CaptureInputSink`. Absolute screen
  coordinates keep the original path; normalized pointer events (0..16384) are
  mapped into the client rectangle of the exact HWND bound by `startSession`, and an
  unbound session is denied rather than injected at a guessed location. Other
  platforms deny explicitly until their helper exists.
- `source-registry.ts` — maps configured `remoteDesktop.streamApps` entries to
  `desktopCapturer` source ids; the opaque id is all the engine or daemon sees.
  Unresolved apps remain listed as unavailable and fail closed when opened.
- `capture-targets.ts` — pure matching of a configured app to a live capture
  source (exact id, then exact label/window title, then target basename inside a
  title). Anything else is null.
- `engine-bridge.ts` — desktop-side bridge client (option (a)): registers the
  engine over the daemon session, answers `stream.engine.open/stop/input`, and
  reports self-ended captures. Pure protocol glue; the Electron main process
  implements `EngineCommandSink` where capture and input live.
- `engine-command-sink.ts` — `EngineCommandSink` over `DesktopStreamEngine`: maps
  daemon session ids (`engine-N`) to local ids (`desktop-N`), answers with the
  daemon id, and resolves a retired local session back to its daemon session for
  `stream.engine.ended`.
- `desktop-stream-host.ts` — one composition call: engine + capture pipeline +
  input sink + command sink + (optional) bridge. `main.ts` never assembles the
  pieces itself.
- `host-service.ts` — lifecycle owner for one local daemon session: refreshes the
  source registry from configured apps, builds the host, validates and routes
  forwarded daemon commands, re-registers on config change, and on stop empties
  the daemon-side registration before closing so a racing open fails closed.
- `host-ipc.ts` — the Electron glue: trusted-sender check, local-daemon server id
  check, one session per window, `amble:stream-relay:*` commands, and the
  `amble:event:stream-relay-message` outbound event. A destroyed or reloaded
  window releases ownership and stops the host.
- `desktop-screens.ts` — matches Electron screen capture sources to displays.
  An exact display id is preferred; a missing id maps only when there is one
  screen source and one display. Discovery logs report permission and counts,
  without screen names, source ids, or window titles.
- `transport.ts` — viewer-side `amble.stream.*` lease helpers over the existing
  E2EE preview channel.
- `index.ts` — feature entry point.

## How the bridge is wired

The renderer owns the authenticated daemon session, so the engine registers over
that session rather than opening a second connection:

1. The app mounts `StreamRelayReporter` (`packages/app/src/features/remote-desktop/stream-relay`)
   once at the composition root for the desktop-managed daemon.
2. It reads `remoteDesktop.streamApps` from the daemon config and calls
   `streamRelay.start` with the daemon's server id.
3. Main verifies the sender and the server id, then constructs the host through
   `createStreamRelayHostService`; the bridge sends
   `stream.engine.register.request` back through the renderer to the daemon.
4. Daemon commands (`stream.engine.open/stop/input/signal`) arrive as session
   messages, are forwarded to main, validated, and run against the engine.
   Engine messages (open/input responses, ended, host signals) travel the other
   way.
5. A daemon config change re-registers the source list; app quit closes capture
   before the daemon stops.

The reporter replaces the bridge on local daemon connection epoch changes and
waits for the previous host stop before starting a replacement. This prevents
a late old start/stop from retiring the new host after a reconnect.

## WebRTC signaling

The capture page creates the host offer and sends it over
`amble:capture.signal`; main validates it with `StreamSignalSchema` and forwards
it through the bridge as `stream.engine.signal`. The daemon routes host signals
to the viewer that opened the session and viewer answers/candidates back to the
registered engine (`DesktopStreamEngine.signalSession` -> capture window). The
same message shape carries both directions. The viewer half lives in
`packages/app/src/features/remote-desktop/remote-app`; the paired-device relay door
(`amble.stream.signal`) is implemented daemon-side but has no native viewer yet.

## Not implemented

- The native (Android/iOS) decoder surface for `remote-app`; the base viewer
  fails closed there. Electron/web renders the WebRTC track in the Studio tab.
- Linux physical screens and committed text (see Linux host status). macOS input source and package
  hook are implemented; installed permission/control evidence is pending.
- Extension scaffold (`amble.remote-desktop` manifest; discovery/catalog entries
  are deferred pending an owner packaging decision — see
  `plans/remote-desktop/todo.md`). Setup, disable and uninstall steps are in
  [docs/remote-desktop-setup.md](../../../../../../../docs/remote-desktop-setup.md).
  The settings section is visible when the host advertises
  `features.streamRemoteApp`, i.e. the engine is registered, and shows the
  stream-app list only.
- Daemon-side `features.streamRemoteApp` is computed when a connection sends
  `server_info`; a client already connected when the engine registers does not
  see the flag until it reconnects or asks again.

The ordered backlog for the open items (device qualification, non-Windows input,
app-only viewer path, Unity/file discovery, whole-desktop) is
[plans/remote-desktop/remaining-work.md](../../../../../../../plans/remote-desktop/remaining-work.md).

## Owner decisions applied (2026-09-20)

- Host pipeline is Amble-native: Electron `desktopCapturer` + WebRTC.
  Whole-desktop uses a screen source in this pipeline. No GPL component is used.
- Bridge option (a): the desktop registers as the engine provider over an
  authenticated local owner session. The daemon admits only local owner
  registration and proxies commands to the registered engine.

## Verification (2026-09-21, stream-relay lane)

`engine.test.ts` (15), `capture-window.test.ts` (10), `engine-bridge.test.ts`
(5), `engine-command-sink.test.ts` (5), `input-windows.test.ts` (6),
`capture-targets.test.ts` (5), `host-service.test.ts` (3), `host-ipc.test.ts`
(4) and `desktop-stream-host.test.ts` (1) pass (55 desktop stream-relay tests);
the app-side `features/remote-desktop/stream-relay/bridge.test.ts` (6) and
`features/remote-desktop/remote-app` unit + browser suites pass. Desktop and app typechecks,
Oxlint and Oxfmt pass for these files. No Electron runtime, media transport or
device evidence exists yet; the tests use injected capture pipelines, fake
peers and mocked Electron.

## Saved-app icons (2026-09-30)

`app-icons.ts` resolves an absolute target or a simple command on PATH. On Windows,
a command without a PATH entry can use an unambiguous Start Menu shortcut whose
normalized name matches the command. Shortcut discovery is bounded and skips
symbolic links. This resolves icon metadata only; no shortcut is launched and
capture matching is unchanged. `windows-app-icon.ts` prefers the executable's
embedded icon because Electron's file-icon API can return a generic EXE icon
(for example, the installed Unity editor). Its fixed, hidden PowerShell helper
receives the path as data, has a five-second deadline and bounded output, and
falls back to Electron on failure. Only PNG data crosses to clients.

The local native check extracted and decoded the actual GitHub Desktop and Unity
logos. This is icon evidence, not installed remote-stream acceptance; see the
[implementation record](../../../../../../../docs/implementation/quick-access-apps-20260930.md).

## Linux host status (2026-12-22, unproven on a real desktop)

Nothing in this section has run on a Linux desktop. The author's machine is Windows. Every
result below comes from unit tests with fake child processes and pipes (TypeScript), plus the
existing Python and C helper tests that the earlier portal work ran in WSL, which has no
compositor or portal. A passing test here is not evidence that a Wayland or X11 session works.
Licence rule for all Linux work: Moonlight, Sunshine and Apollo (GPLv3) are read for behaviour
only; nothing is copied or translated. Sources are the freedesktop ScreenCast and RemoteDesktop
portal documents, the libei/EIS documents, the W3C UI Events `code` table and the Linux input
ABI numbers. The only libraries are PipeWire and libei (both MIT, used by separate helper
processes; see `virtual-display/portal-helpers-NOTICE.md`). No new dependency was added.

| Piece                                                                         | State                                                                                                                                                                                                       | Where                                                     |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Virtual screen through the ScreenCast `VIRTUAL` source (GNOME/KDE on Wayland) | Built, gated. Off unless the host is qualified or `AMBLE_GNOMME_PORTAL_VIRTUAL_DISPLAY=1` (spelling as in the code). Automatic mode only. Not accepted on a real GNOME or KDE session.                       | `virtual-display/linux-gnome.ts`, `linux-gnome-portal.py` |
| Hyprland virtual screen                                                       | Built, unavailable in production (exact capture and input not qualified).                                                                                                                                   | `virtual-display/linux-hyprland.ts`                       |
| Frames from PipeWire into WebRTC                                              | Built: bounded RGBA frame pipe, first-frame timeout, ACK per renderer generation. Throughput on real hardware unmeasured.                                                                                   | `linux-portal-media.c`, `linux-portal-frame*.ts`          |
| Pointer and keyboard through the RemoteDesktop portal and EIS                 | Built for the portal virtual screen: one control session bound to one lease, 12-byte `LEI1` commands to a libei helper, readiness rechecked per event, held keys released on unbind. Never uinput or XTest. | `linux-portal-input.ts`, `linux-portal-eis.c`             |
| Physical screens                                                              | Missing. Helper layer exists (`monitor` argument, `sourceType: "monitor"`) but nothing opens or registers a physical portal screen, and no capability is advertised. ADR-0154 stays deferred.               | see Decisions                                             |
| Committed text (`textInput`)                                                  | Missing on purpose: EIS carries keys, not text, so text needs a layout-aware keysym path. Linux rejects the event.                                                                                          | `encodePortalInput`                                       |
| System audio                                                                  | Missing (`canCaptureSystemAudio` is Windows and macOS only).                                                                                                                                                | `system-audio.ts`                                         |
| Direct input over the media peer, native clipboard, agent input, stills       | Not advertised on Linux.                                                                                                                                                                                    | `desktop-stream-host.ts`                                  |
| Live bitrate                                                                  | Added in this change for the portal virtual screen only.                                                                                                                                                    | below                                                     |

### What this change adds

- Physical key codes. `linux-portal-keys.ts` maps `KeyboardEvent.code` to evdev numbers (letters,
  digits, F1-F24, numpad, left and right modifiers, navigation, `IntlBackslash`, `ContextMenu`).
  A placed code wins over the layout-dependent key name; an unplaced code falls back to the name
  table and is never guessed. A key-up that omits the code releases the key its key-down pressed,
  so a right Shift cannot stay down. Before this, only a small US-layout name table existed.
- Live bitrate for the portal screen. The capture page already changes the sender ceiling for
  Electron screens. The same path now serves a portal screen, but only while its lease is the live
  one: `WindowCapturePipeline.supportsLiveBitrate` requires `authorizePortalLease`, `updateBitrate`
  rechecks the lease before and after the change, and the Linux owner answers `supportsLiveBitrate`
  only for its live source. The host advertises `liveBitrateUpdate` on Linux only when a portal
  pipeline that implements the check is present; Windows and macOS are unchanged. The 8 Mbps relay
  cap and 50 Mbps direct cap still apply (they live in the capture page, not here).
- Tests: key table and key-up pairing (`linux-portal-input.test.ts`), lease authorization and
  revocation for bitrate (`capture-window.test.ts`), live-owner routing (`linux-gnome.test.ts`),
  host capability and routing (`desktop-stream-host.test.ts`).

### Decisions needed

1. Physical screens. Recommended: the ADR-0154 wiring plan, GNOME on Wayland first. It needs an
   additive `physicalPortal` capability and `stream.desktop.physical.open|close` messages in
   `packages/protocol`, owner-only routing in `packages/server` (including the pinned
   authorization matrix) and a "Share this screen" action in the app. That is a cross-package
   change that cannot be accepted without a real GNOME session, so it was not started here and no
   inert half-option was shipped. Rejected alternatives stay as in ADR-0154: switching the virtual
   bridge to `MONITOR` (wrong ownership), X11 capture with XTest (no consent, global injection), a
   bundled VNC or RDP server (GPL candidates).
2. X11 hosts. Recommended: stay unavailable. X11 has no per-session consent and its only input
   path is global injection, which ADR-0154 forbids. Wayland through the portals is the one path.
3. Compositors beyond GNOME and KDE. Recommended: unavailable until each has its own adapter and
   acceptance run (Hyprland has one, not qualified).
4. uinput. Recommended: never. It needs root or a udev rule and bypasses the portal consent.
5. Text input. Recommended: keep rejected until a keysym-based path is designed; typing ASCII
   through a fixed US key table would send the wrong characters on other layouts.
6. Restore tokens. Recommended: do not use them, so portal consent never becomes a standing grant.

### Acceptance still required on a real Linux desktop

GNOME Wayland packaged build: consent prompt, changing pixels, click, drag, scroll, every key row
above (including right-hand modifiers and numpad), view-only denial, reconnect, revoke, a live
bitrate change on a direct and a relayed connection, then the same on KDE Plasma Wayland.
Until then the virtual screen stays behind its qualification flag and nothing is advertised by
default.
