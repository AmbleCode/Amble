# Mobile viewer mode

## Inactivity policy and authorization (October 17 source candidate)

Supported private viewers consume the selected host's advertised inactivity
settings. General > Preview changes host cleanup policy; defaults remain LAN
two hours and Relay thirty minutes. Never disables only inactivity. Renewable
five-minute web authorization uses the existing authenticated status path and
requires the new optional expiry setter in rebuilt iOS/Android bridge modules.
Old native modules retain their original authorization deadline.

Native simulator policy observation is negotiated through developer server info
or an explicit new-enrollment capability. A visible viewer polls only its admitted
session; hidden/disposed/replaced/revoked sessions stop polling and late responses
cannot update another selection. Status does not count as activity. The optional
video wrapper forwards policy through the existing simulator owner.

Saved legacy app-only native connections have no safe advertisement migration in
this candidate. Their existing behavior and pairings stay intact; Never/current
policy is not claimed for that route, and denial never causes a weaker metadata
retry. Source qualification, rebuilt native modules and installed/mixed-peer
acceptance remain pending. See the
[contract and retention record](../../../../../../docs/implementation/preview-idle-settings-20261017.md).

## Recipient safety — October 16 source candidate

Shared-app About owns Report this app and Block/Unblock sender. All saved app-only
grants, including account-restored shares, use the pinned host key; old keyless
records use their saved ID. Developer remote opens keep their existing authority
and independent lifecycle. Blocking retires exact shared viewers and simulators,
denies invitations, icons, rendered/native/stream delivery and downloads, and skips
automatic identity-link/account-restore traffic. Closure failure retains the block
and offers retry. Library retains blocked-sender recovery after saved apps are forgotten.

The existing native/browser bridge is decorated by safety-bridge.ts; hosted browser
transports retain their separate stream-safety.ts lifecycle owner. Durable choices
use fresh reads, serialized writes and browser storage notifications/Web Locks.
A changed host key is a new identity; this device-local control is not a service ban
or semantic filtering of changing app content. Source tests and installed acceptance
remain separate in [the remediation record](../../../../../../docs/implementation/app-review-remediation-20261016.md).

## Phone web preview layout (2026-10-13 source candidate)

Native expanded iPhone web previews now use the full outer screen bounds when
browser navigation is hidden. The page keeps its existing viewport configuration:
`viewport-fit=cover` and CSS safe-area handling can extend backgrounds behind system
regions while protecting app content. Default viewport behavior stays with WebKit.
Amble's controls remain within the native safe area; showing Back/Forward reserves
the existing toolbar without reloading the app.

Android expanded previews show system bars by default. WebView 144 and later use
app-owned inset handling; older or unknown engines default to a fitted layout.
Preview controls offers **Keep content within safe area** / **Let app fill screen**
and a light/dark system-icon choice. Android also retains **Hide system bars** /
**Show system bars** for immersive viewing. These options affect only the current
native viewer and reuse its document; they do not rewrite projects or change desktop
device presets, authentication, native bridge authority or App-only permissions.
Return, Workspace tools, screenshot attachment and media cleanup keep their existing
owners and grant checks.

This is source implementation, not installed-phone qualification. Focused source and
Java checks are reported passing; Swift checking is blocked on Windows without
`swiftc`. Portrait/landscape, keyboard, cutout, system-icon contrast and compatibility
layout acceptance remain pending. See the
[native guide](../../../modules/amble-client-preview/README.md#phone-edge-to-edge-presentation-2026-10-13-source-candidate)
and [implementation record](../../../../../../docs/design/phone-preview-edge-to-edge-v018-20261013.md).

## Viewer app access only (2026-10-12)

Viewers may open and interact with explicitly shared apps and must never remotely
view or control computer screens. Only authenticated Owners and authorized
Developers may use whole desktop, including view-only sessions. A saved Viewer
desktop grant or legacy bridge eligibility response cannot create that authority.

`ReceivedAppsScreen` no longer composes `useViewerDesktops`, a desktop section,
desktop opening/error state or a desktop action in its app menus. It does not
query `desktopEligibility`, including on refresh or window focus. Native viewer
home also remains app-only. Browser/native app viewing, authorization leases,
activity, recovery, device-local forgetting and the app menu keep their existing
owners. Dormant `viewer-desktop.tsx` source and the `ViewerDesktopSection` public
export remain for historical compatibility, with no live product composition.
The host independently denies Viewer desktop admission and grant enabling while
retaining legacy wire readers and explicit obsolete-scope removal.

This current rule supersedes historical Viewer desktop-grant descriptions. The
`viewer-shell.browser.test.tsx` regression asserts that a legacy bridge returning
eligible desktop access is neither queried nor offered. Current source checks,
aggregate validation and installed release acceptance remain separate; see
[ADR-0031](../../../../../../docs/adr/0031-whole-desktop-connection-access.md).

## Forget a saved app on this device (2026-10-12 source candidate)

The optional `ClientPreviewBridge.forgetConnection(connectionId)` removes one
manually saved App-only connection through its existing storage owner. It never
revokes the host grant or removes Owner, Developer, account-derived or sibling app
records. Native stores compare the exact captured record before their atomic write;
stale/replaced/ambiguous records are denied. A storage failure retains the saved
record and current viewer. Success closes only the affected private/simulator viewer
and fences its pending open. The Library menu owns confirmation and list refresh.

Only real manual App-only metadata advertises `appOnly: true`. Older native modules
without the safe removal port omit Forget. Source checks and rebuilt-device limits
are recorded in [the preview fix handoff](../../../../../../docs/implementation/v018-preview-fixes-20261012.md).

## Device-local preview sign-in (source candidate)

The exact app-only session may expose an optional preview-authentication port.
Its continuation opens an app-owned helper on this device and returns only a
signal; the original app independently finishes its own session. It adds no
agent, source, terminal, Account or developer controls. Native methods are
optional so older installed modules retain ordinary viewing. Source checks are
in progress; rebuilt clients and physical-device acceptance remain separate.
See [the feature guide](../../../../../../docs/features/preview-authentication.md)
and [current record](../../../../../../docs/implementation/preview-authentication-20261006.md).

## Phone availability defaults — 2026-10-05

Project previews and received app shares default on, including local iPhone
builds without EAS environment variables. Release profiles still pin the
phone-preview flag to `1`; explicit `0` retains rollback. Invitations require
acceptance, and app-only grants, native transport and host authorization keep
their existing owners. See the
[iPhone availability record](../../../../../../docs/implementation/iphone-feature-availability-20261005.md).

## Two-hour preview inactivity (2026-10-14)

Private apps and shared simulators close after two hours without interaction on
Local/direct connections; Relay retains its thirty-minute limit. Route changes
adjust the period from the last interaction, without renewing it. Unresolved
same-owner reconnects retain the last confirmed route; unknown first routes use
two hours without claiming Relay.
The admitted transport owner still supplies route metadata; saved connection
labels do not establish it.

Native private browser opens own a UI-free clock in the existing bridge,
including direct project opens outside workspace tabs. Hidden viewers keep
their deadline, and resume checks it before reopening media. Closure uses the
existing lease, stream and model owners. Input and Keep running extend only the
current viewer. Authorization leases, revocation, last-viewer cleanup and
background limits retain their independent deadlines and owners. Local activity
does not extend those security limits. Saved connections and grants remain.

The earlier five-minute implementation remains historical in the
[retention and checks record](../../../../../../docs/implementation/preview-idle-close-20261005.md).
Current source qualification and installed mixed-route acceptance are distinct.

## Restricted viewer presentation (2026-10-03)

Every saved app opens by clicking or tapping its icon/name tile. A sole app now
uses the same left-aligned grid as multiple apps, with no separate Open button
or preview image. Icons fall back to stable initials. Keyboard activation,
pending-open guards and secondary menus retain the `SharedAppTile` owner.
Viewer issue history is a compact disclosure within the same content width;
new unresolved authorized issues reveal recovery, and collapsing retains filters.

Web/Electron `/viewer` delegates composition to `ReceivedAppsScreen`. An open app
fills the surface; its host-owned App menu replaces the browser/device toolbar.
Reload and supported page history stay in that menu. Optional page navigation
does not remount the app. Simulator shares use the same menu and fill the surface;
Keyboard and Rotate still require the existing control grant.

The October 12 decision retires Viewer desktop discovery, rows and menu actions.
`ReceivedAppsScreen` does not query saved grants for desktop eligibility or mount
a desktop viewer, even when an older bridge reports eligibility. Refresh apps
refreshes the app list only. Native viewer home remains app-only. App idle
deadlines, revocation and recovery retain their existing owners; terminal app
recovery unloads its content.

Projects and Add computer remain exclusive to mixed-role devices. Invitation
and connection management keep `/welcome?manage=1`; Add computer retains its
settings owner. Details and verification are recorded in
[the viewer UI record](../../../../../../docs/implementation/viewer-app-surface-20261003.md).

## Saved native app-only browser LAN connections (source candidate)

The web platform `native-channel.web.ts` composes the existing browser
subprotocol transport for native open and bounded requests. A saved app-only
native connection supplies its enrolled device ID; owner/developer connections
retain their own transport and cannot substitute that context. Each direct open
refreshes a timed full-grant proof, including reconnect and selected-route opens.
Signing is fenced by cancellation. Selected offers do not store the proof, and
relay sockets do not receive it. Native clients retain their original opener.

Protocol beta.75 and the host validate this proof only as the browser upgrade
barrier. Existing encrypted identity, exact native admission and control grants
remain mandatory. Invitation enrollment stays single use. Source tests and real
listener denial coverage pass. Later frozen `9264c67ca` qualified same-computer
exact-emulator PNG, browser input, saved reload and automatic viewer retirement.
Host media/socket retirement telemetry, physical clients and native video remain
unqualified; shipping native video stays disabled.
See the [native continuation record](../../../../../../docs/implementation/native-preview-finish-20261001.md).

## Local builds and restricted browser recipients (v0.16 source work)

`hosted/index.ts` is the explicit browser public entry; `downloads/index.ts`
exposes the checked build-file UI and byte-transfer adapter. These compose the
existing saved connection, credential and private lease owners. Host-authored
rendered/download hints are optional and do not grant access. Plain older links
retire those hints and retain the ordinary stream path.

Rendered app-only sessions omit an owner-nominated target and use the credential's
admitted app. The reused frame/input owner retains its byte limits, acknowledgements,
generation cleanup and revocation. This does not grant desktop or developer access.

Downloads have separate default-off team authority. The browser lists bounded pages,
checks exact release/file/chunk identities, and verifies SHA-256 before committing
a streamed save. The fallback buffers at most 16 MiB. Unsupported browser/native
save adapters show the limitation; artifacts are not installers through this feature.
Leaving the app/files scope must abort partial saves and close its lease independently
of ordinary app viewing. Installed and physical-device acceptance remains separate.
See the [implementation record](../../../../../../docs/implementation/local-build-publishing-20261001.md).

## Local webpage links (2026-09-29)

Assistant localhost links resolve the selected workspace's registered service and
open this feature's existing private viewer. An optional `initialPath` is presentation
data, separate from the exact host workspace/script target. It selects a page under
the admitted gateway origin, including query and fragment. An explicit linked page
replaces a developer viewer through the existing replacement flow; it cannot replace
an app-only viewer. Ordinary App/Agent resume keeps its existing retention behavior.

The production EAS profile explicitly enables the phone preview switch. As of the
October 5 owner request, builds without that profile flag also default on; only an
explicit `0` opts out. The dated gate discussion below retains its earlier
qualification limits. Deep links need the rebuilt native module's
additive `openViewerAtPath` method. Older modules keep root viewing and reject a deep
link before closing an existing viewer. This change has source and browser/bridge
tests, not installed-phone acceptance. See the
[implementation record](../../../../../../docs/implementation/local-web-preview-links-20260929.md).

## Phone preview source and device evidence (2026-09-29)

Current production source enables project and received shared-app previews when
`EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW=1`. The EAS production profile, direct Android
Gradle producer and Apple release workflows set that value. Without it, the native
routes report an unavailable state before opening a viewer or consuming an invitation.
The September 25 disabled-phone decision and the earlier producer mismatch are
historical, not the current source configuration. The flag's name is retained for
compatibility; its value alone does not qualify a signed binary or a live session.

On September 29 the user confirmed that both interactive project preview and
account discovery worked on their installed Samsung app. Carry those ordinary
working flows into regression checks. The exact installed APK identity was not
freshly queried, and this report does not establish shared-app viewing, every
transport, reconnect or live revocation on a release-signed candidate.

On an earlier Samsung private build (Android code 9003), one controlled
owner App attempt returned to Agent while the exact Windows `preview` service remained
running/healthy and served HTTP 200. The old phone build had no phase diagnostics, so its
failure phase remains unknown. A separate disposable app-only invitation enrolled and
created its exact host grant. Opening the saved card returned `PREVIEW_PAID_REQUIRED`:
the offer was relay-only and the host's effective relay live-preview entitlement was
unavailable. The grant was then revoked through owner management; the host recorded it
revoked, and a later open returned `PREVIEW_ACCESS_DENIED`. Live viewer rendering,
interaction, reconnection, and termination on revocation were not proven. The saved
card remained on the phone after Refresh, preserving local access history.

That older entitlement denial and the failed App attempt remain regression cases,
not a claim that the user's current installed preview fails. A reviewed candidate
still needs authenticated rendering, interaction, reconnect and revocation on the
supported LAN and eligible relay routes. Typed startup/enrollment diagnostics help
separate failures by phase.

Native iOS and Android use the same authenticated preview lifecycle and host grant checks.
The [native module](../../../modules/amble-client-preview/README.md) owns each platform’s
private viewer. iOS registration now includes viewing as well as host discovery; installed
phone evidence remains separate from source and unit checks.

## User library

Owner clarification (2026-10-08): pause Shared Apps as a separate navigation
destination and remove its Appearance switch. Shared with you remains in Library
and the quick launcher; See all expands its grid in place, with local search,
keyboard browsing, pins and About. No destination-only link is added. The
existing `/viewer?open=<connectionId>` route still opens the exact app, while
app-only startup and legacy connection/invitation links retain restricted viewing.
Saved sidebar preferences and all saved app connections remain intact. See
[the implementation record](../../../../../../docs/implementation/shared-apps-navigation-20261008.md).

User is the product role for someone who can use explicitly shared apps. It does
not imply a beta-testing requirement or grant development authority. The browser
adapter retains `lyre.browser.tester-connections.v1` and the `open-tester` gateway
operation for compatibility with existing saved connections and hosts. These are
internal compatibility names, not additional roles.

`AppLibrary` is the launcher for saved grants in native viewer home and the received-app
desktop/web screen. `app-library-layout.ts` picks the presentation from the number of saved
apps: an invitation prompt at 0, a tap-to-open grid at 1–7, and from 8 a Jump back in row,
search and the full grid. Columns follow the measured
width, not the platform. Search filters local public labels only; it does not query hosts or
Supabase. Each tile opens its exact connection ID and never claims online status, build
versions or install state. Pin/Unpin and About this app live in the tile menu (long-press, a
kebab shown on hover/focus and always on touch or compact, or a screen-reader action).

About this app opens `SharedAppAboutSheet` above the Library or viewer, with the
selected app's saved name/icon and the existing App-only access explanation. The
shared adaptive modal/sheet owns close, backdrop and keyboard dismissal; closing
leaves search, pins and the running app intact. The panel reads local identity
only and never opens an app, queries host state or changes access. All three
entries (`SharedWithYouSection`, `AppLibrary`, `AppViewerMenu`) use the same panel.
Browser behavior and themed wide/compact desktop appearance are covered by
`shared-app-about.browser.test.tsx`; native installed acceptance remains separate.

Ordering is pinned, then most recently opened on this device, then host order. Pins
(`amble-app-library-pins-v1`) and recents (`amble-app-library-recents-v1`, capped at 50) are
client-local display preferences keyed only by connection ID; an open is recorded only after
it succeeds. Neither store adds, removes or re-grants a connection. Empty-state guidance uses
the existing Add Host path; native retains automatic sole-app opening, full-screen viewing,
retry and disposal.

A device that also has owner/developer hosts reaches these apps through `SharedWithYouSection`
(`shared-with-you.tsx`) in the Library and the compact quick launcher. `useSavedSharedApps`
reads `connections()` on focus and nothing else. A tap routes to `/viewer?open=<connectionId>`,
so a shared app always opens in the app-only viewer, never a workspace. The `open` param is a
lookup key: an ID that is no longer saved shows a notice and opens nothing, and a known ID
replaces the sole-app auto-open for that visit. `/viewer` shows a back-to-projects control
only on such mixed devices. Design record: [viewer app home](../../../../../../docs/design/viewer-app-home.md).
See the [TestFlight UI study](../../../../../../docs/research/testflight-testing-ux-2026-09-12.md)
for the implemented patterns and the separate notes/feedback/versioning prerequisites.
Native account-derived card reconciliation and reconnect triggers are described in
[device restoration](../device-restore/README.md#running-a-restoration). Production
source enables the viewer; exact installed release qualification remains separate.

## Android LAN transport acceptance

App invitation acceptance now reports a fixed client-side phase and code for
validation, transport opening, host exchange, identity proof, response validation,
or local storage. It never includes the invitation code, relay address, or raw
error. Any failure after Accept remains an unknown-result operation: the client
checks saved apps and requires a fresh invitation instead of automatically
replaying a possibly consumed code. Developer App startup separately reports
whether resuming, starting the service, or opening the viewer failed. These are
source diagnostics, not by themselves a qualification of the installed Samsung APK.

Native direct preview uses a dedicated marker to override Android's automatic WebSocket
Origin while preserving browser rejection, pinned encryption and preview admission.
Physical Samsung testing verified authenticated Lens rendering, scrolling and live closure
when its owner pairing was revoked. See [pairing transport and evidence](../pair-device/README.md#direct-pairing).
This used fresh Metro JavaScript with the existing debug APK, not a release native build.

## Localhost user viewing

Native owner/developer workspace events include `library`, `agent`, `tools` and the
existing screenshot action. Each is bound to the admitted viewer and exact remote
workspace; app-only connections cannot emit these events. Normal workspace/fullscreen
presentation does not change the grant or create another service. See
[developer navigation](../product-navigation/README.md) for the shared shortcuts.

Plain `http://localhost` development clients accept user invitations through the
preview gateway. The browser bridge stores user credentials in origin-scoped
localStorage, checks storage before consuming a code, and exposes only labels and
connection IDs to the viewer UI. Clearing site data removes saved user connections.
The generated app runs at a separate random loopback origin and cannot read that storage.
No owner profile or host-management authority is created. User open requests omit
workspace/service selection: the host resolves the app from the granted credential.
The existing received-app screen owns iframe lifecycle and status polling. This
requires the Metro Node gateway.
When no bridge is present (a static hosted export, or a native build without the preview
module), `ReceivedAppsScreen` reports `PREVIEW_CLIENT_UNAVAILABLE` and points at the
desktop or mobile app rather than offering a viewer it cannot open.

### Hosted browser clients (in progress, ADR-0037)

The gateway is a loopback service on the computer running the app, so a hosted or remote
browser cannot enroll through it. That scope limit is being lifted, and two pieces exist:

- **LAN admission.** A browser cannot set request headers, so the pinned LAN listener's
  `Origin` refusal could never be satisfied by one. `PreviewDirectEndpointSchema` now
  carries an optional per-invitation `browserToken`; the host mints it onto the invitation
  record, so it is retired by enroll, cancel, replacement, and expiry, and the listener
  admits a browser that presents it as a `paseo.bearer.<token>` WebSocket subprotocol. A
  page that knows the host's address still cannot pass the upgrade, and the encrypted
  admission that follows is unchanged. Absent a token, or against a host that predates it,
  the browser is refused exactly as before.
- **Shared channel.** `openPreviewChannel` takes injected socket factories, so the native
  and browser clients share one routing, E2EE pinning, and relay-fallback implementation
  and cannot drift on admission. `openWebPreviewChannel` is the browser entry point.

A local headless Chromium probe under an HTTPS Studio origin opened a loopback
WebSocket but threw `SecurityError` for `ws://10.0.0.3`. The invitation bearer
solves host admission only when the browser permits the LAN socket; it cannot
override browser mixed-content or local-network policy. The browser still tries
the authenticated direct route where possible and falls back to the relay when
offered. A paid relay lease is required for that fallback. The normal Studio
rendered preview uses a separate LAN WebRTC path.

**Remote viewing: built.** An app-only share is a web-service grant whose viewer URL is a
loopback address, so on its own it renders only in a browser on the host's own machine. Remote
viewing is the WebRTC stream path, and that path now works for app-only shares:

- The share sheet offers the host's configured stream sources and sends the owner's explicit
  choice as `streamScope`. It is never inferred from the share's target, so a viewer cannot be
  bound to a stream the owner did not pick, and the host re-validates the id against its live
  configuration before granting.
- `syncAppOnlyStreamGrants` derives the per-device grant from the persisted device record on
  every sync, so it survives a daemon restart instead of accumulating in memory. A device with
  no scope, a scope whose source was removed, a revoked device, and a device dropped from the
  snapshot all lose access. `view` never implies `control`.
- The enrollment reply reports the granted `streamSourceId`, so a remote client learns its source
  from the host rather than from anything the invitation link claimed.
- `lyre.stream.input` carries control events on the app-only door. The grant comes from the
  lease, never the frame, so a `view` lease is refused and a client cannot upgrade itself by
  asking. Signal frames remain offer/answer/candidate only.
- `browser-channel.ts` is the remote browser's client. It is deliberately not a
  `ClientPreviewBridge`: that contract opens an iframe at a loopback URL, and a stream session is
  a different surface with a different lifecycle. `app-stream-viewer.tsx` answers the host's
  offer, renders the track, and sends pointer and keyboard input on a control lease.
- `/shared-app` is the public-origin surface: the saved-app library and the stream viewer, and
  nothing else. `/preview` enrolls through the channel when it is not on a loopback origin, and
  through the loopback gateway when it is.

Two honest limits remain:

1. **A share with no stream source is view-only inside Amble.** Its viewer URL is a loopback
   address with nowhere to resolve from a remote browser, so the library says so instead of
   opening a viewer that cannot work. The owner changes this by picking a source when sharing.
2. **Hosted-browser stream acceptance remains open.** The checks in this section are
   source and mock-engine evidence for the browser stream path; they do not prove
   live hosted-browser rendering, interaction, reconnect or revocation. The user's
   successful Samsung project preview used the separate native path and does not
   qualify the hosted-browser stream. Verify that path against an eligible live host.

A viewer still receives exactly one app. `selectViewerApps` resolves a share to a single script
per project, preferring `preview`, then `mobile`, `frontend`, `web`, `dev`, and the host resolves
it from the granted credential. Viewers cannot choose a script; developers choose their own.

Shared apps is no longer a Settings destination. Pair Device owns outgoing user
invitations and revocation, with checkbox selection and Create invitations. Every selected app
gets its own invitation link; the current host grants remain per app. Incoming
invitations belong to Add Host and open `/viewer` after enrollment. Old
`/settings/shared-apps` links redirect there for compatibility.

The explicit `/viewer` route opens the received-app list and private viewer without
fetching host-management data. Native `/viewer` retains
the app chooser and automatic sole-app opening. An explicit visit works even when
owner hosts are also saved; automatic startup selection still uses existing rules.

Electron `/viewer` remains an app-only surface. It does not check desktop scope,
list remote computers for screen access or open a Viewer desktop daemon client.
Legacy IPC/wire readers remain parseable, but the updated host rejects
`lyre.viewer.admit` regardless of saved `desktopAccess` scope. Existing app
credentials, saved connections and valid app shares retain their own lifecycle.

Native startup with no saved owner/developer hosts checks the existing private
app connections before routing to the Library or restored selected work. A viewer-only device opens `/viewer`:
one saved app opens automatically in the expanded private native viewer; multiple
grants show an app chooser. The fallback screen retains retry, refresh and Manage
connections. That action opens ordinary pairing with `manage=1`, suppressing the
automatic viewer redirect so another host can be added.

`ViewerHome` uses the existing preview lifecycle model with `viewerOnly` and
`expanded` options. It never requests host state or workspace access. Model
disposal closes the viewer and cleans polling, including late open responses.
Native preview transport retains permission checks, revocation and reconnection;
UI mode grants no authority. Saved owner/developer hosts retain normal workspace
startup even when temporarily offline. Viewer links accepted from pairing or
deep linking route a native viewer-only device directly here.

The model records preview open and live disconnect failures in error history only after
`connections()` has admitted the selected connection ID. Polling retains that bounded session
scope for the current viewer and stops attributing failures after close or generation changes.
Host transport IDs, caller-provided unmatched IDs and raw bridge error text never become viewer
history scope.

A lost transport or numeric channel close is not proof that an app was revoked.
Native suspension and the status watchdog keep the document hidden during recovery.
The host's separate idle-status reply supplies the owned app deadline without resetting
it. Desktop app-only viewing shows a 30-second warning and a scoped Keep running action;
the isolated Android/iOS viewer displays its own countdown and sends the same explicit
request. A confirmed app stop closes stale content and offers reopening through the saved
connection. Legacy lease status remains strict for older hosts.
If a restarted host has lost its temporary lease, recovery opens a new lease with
the same saved credential, pinned host and target, then checks its status before
resuming. A denied reopen or an authenticated revocation closes the viewer; recovery
never extends its original expiry or substitutes another credential. Android recovery
reloads the retained document at its current URL, so page JavaScript memory may reset.
Ordinary background/resume retains the document when authorization remains valid.
The [Android diagnostic qualification](../../../../../../output/android-recovery-release-20260913/checks.md)
records physical Android 11 background, host restart and revocation/denied-reopen evidence
for its exact engineering APK. Final release artifact acceptance remains separate.

The version label uses Expo's configured Amble version, legacy manifest metadata,
then `amble-version.json`; the imported package version is not a product version.
Current product metadata and generated Android versionName are `0.1.1`.

## Recovery presentation

`viewer-recovery-model.ts` classifies the code the viewer already surfaced into distinct
states: a temporary interruption, a confirmed revocation, expiry, denied access, an
unsupported runtime, an unavailable host/app, a launch failure, and an unknown failure.
`ViewerRecoveryNotice` renders that state inside `viewer-home` and the received-app viewer.
Only an interruption or a launch failure offers the existing target-scoped reopen, and only
when the exact admitted saved connection is known; a revocation or expiry offers the
existing invitation path instead and never repeated reconnect. `Back to your apps` stops
the retained viewer and returns to the saved app list without choosing another grant. The
classifier and notice perform no I/O and own no reconnect loop; they reuse `model.open` and
never extend expiry, substitute a credential or widen a grant.

Component/model tests cover mode selection, automatic opening, multiple apps,
retry, cleanup and absence of host-management calls. Physical-device startup,
back navigation and connection-mode changes still require a rebuilt APK retest.

## Native simulator video presentation (source candidate)

`SimulatorViewChannel.videoStream` is an optional, already admitted browser media
stream. `simulator-video.web.tsx` renders it without creating a peer or changing
native input authority. PNG capture continues until video actually plays, then
pauses. Track loss, playback failure or a three-second first-frame deadline
returns to PNG. The owning channel must dispose its media peer and tracks on
Stop, revocation, reconnect and selection changes; presentation only detaches
its element. The experimental channel can supply it through separate native
video admission when the injected `supportsVideo` gate is explicitly enabled;
shipping browser composition leaves that gate absent and advertises no native
video capability. Physical device and deployed/native source acceptance remain
open. Native phone viewers retain their existing owner.

### Required native media binding

The server must admit a distinct native media session, not reuse a web render
lease. Bind the authenticated transport principal to the exact native channel
`projectId`, `workspaceId`, `targetId`, `deviceId`, `sessionId`, `grantId`,
`generation` and requested `view`/`control` level. Resolve the owned emulator
serial or simulator UUID at the host. Remote workspace access and an RTC target
name alone grant no native capture. Recheck the existing native authorization
owner during source delivery; access withdrawal, target replacement, session
loss, idle expiry and peer closure must terminate source, encoder and transport.
Keep ordered native input on its existing channel and require its separate
control grant. An app-only viewer must not gain owner/developer RPC access.

A new versioned native-video request/ack must carry the admitted native binding
and the RTC session ID. The host checks both sessions belong to the same current
principal and exact native target before sending a trusted local engine bind.
The engine receives an opaque admitted source handle, never a client-supplied
serial, URL or desktop window ID. Advertise a native-video capability only after
this full path exists; v2/v3/v4 peers retain PNG. Browser `connect` returns PNG immediately; background media exposes `videoStream`
only after bind and negotiation succeed. Failed media leaves PNG usable.
Remote media additionally needs the selected route's existing entitlement,
relay/TURN admission, expiry and accounting owners.

### Encoded Android source dependencies

The experimental Android source now assembles bounded Annex-B H264 access units
with SPS/PPS configuration, IDR keyframe indication, configuration generation,
and monotonic host-arrival timestamps. The producer supplies neither frame
boundaries nor presentation timestamps, so a final frame can wait for another
NAL and the timestamps are not guest presentation time. Rotation and unsupported
codec features fail closed. Decode and end-to-end latency still need acceptance.

A Chromium sender now decodes complete Android units with WebCodecs, draws decoded
VideoFrames to a canvas, closes every frame, and attaches canvas captureStream to
an empty send-only WebRTC transceiver only after native admission. This is
standard RTC media and costs a decode/reencode step; it is not direct H264 RTP
forwarding and does not establish a measured latency improvement. The native
media sender can also use the admitted bounded PNG source: Electron main validates exact source,
sequence, PNG header and viewport, converts pixels, and awaits a canvas paint ACK.
The canvas then supplies actual WebRTC media, rather than PNGs over a data channel.
Native dimensions retain portrait orientation within a 1920 by 1080 pixel budget.
The browser's `native-video-viewer.ts` first negotiates host-only ICE over the exact
native socket control. Optional explicit remote retry closes the LAN attempt before
requesting a fresh paid relay admission. Only host-issued TURN credentials configure
the new peer, whose ICE policy permits direct connections with TURN as a fallback
after paid remote admission. See the [direct-first record](../../../../../../docs/implementation/direct-first-turn-20261004.md).
SDK media requests have an independent
bounded owner so they cannot delay PNG or native input. `simulatorVideoStream`
is an in-process browser accessor; MediaStream never
crosses Electron IPC. Failed negotiation retains PNG and its original control
owner. PNG returns immediately while media negotiates; an in-process subscription
promotes only the current viewer to video when ready. Abort, replacement and close
prevent late streams from reaching another view. Both native-video gates stay off
by default pending paired physical and paid relay qualification. iOS needs an exact
simulator UUID-to-media source mapping; capturing whichever Simulator window is
visible does not satisfy target isolation.
If media open times out, the client keeps PNG/input alive, suppresses relay retry
while the host admission is uncertain, and closes the exact session if its open
response arrives later. The host serializes overlapping media messages separately
from PNG/input so this cleanup cannot disconnect the native viewer.

Native browser diagnosis accepts an optional `NativePreviewDiagnosticObserver`
through `getClientPreviewBridge`, the browser factory, simulator owner and SDK.
Supply it before the browser singleton's first creation. Events retain only fixed
phase/outcome/code, HTTP operation name and native response classification; the
strict shared denial envelope supplies its fixed code. They contain no authority,
IDs, URLs, messages or content. Observation cannot change public errors or cleanup.
The continuation record documents the ignored first-call DI composition, separate
failed attempts and the actual same-computer beta.75 PNG/input/saved reload/viewer
revocation result. Source tests alone are not paired native acceptance. Video,
off-network, second physical client, Expo and iOS qualifications remain separate.

### Hosted native source continuation

The isolated successor source retains host-validated native metadata in the
public `browser-channel` client's existing storage and single/team enrollment.
SharedApp selects `HostedSharedNativeViewer` for that metadata and the existing
web stream owner otherwise. Native opens use only the exact saved app record;
fresh identity-link opens retain its full grant-bound proof context. An optional
observer must reach `getAppStreamClient` before its first creation. The separate
`getNativeSimulatorBridge` fallback supplies developer native viewing through the
existing remote owner resolver and rejects saved-app requests there.

Hosted native viewing uses SimulatorView's optional `fullscreen` presentation
to fit below Back and the controls on short screens. Default panel presentation,
input, PNG fallback, idle controls and viewer-only Stop remain with their owners.
Unknown-route polling is conservatively capped; request shape is not LAN evidence.
The localhost gateway remains selected on its existing origins. Focused source
and real-themed Chromium layout checks pass; live hosted E2EE/HTTPS, physical
devices and native video remain unqualified. This source is outside the accepted
release candidate. See the [continuation record](../../../../../../docs/implementation/hosted-native-browser-source-20261001.md).

## Host app icons (2026-10-03)

`app-icons` obtains optional raster metadata from the exact saved app connection
through the signed preview-link operation. `app-icon-cache` stores only bounded
display bytes for the library, opening cover, shared tiles and running app menu.
The developer Shared with you surface reads that cache without contacting hosts.
Old hosts, missing icons and failed lookups retain the normal app flow and image
or initials fallback. Icon refresh is tied to library connection refresh; it does
not restart an app. See the [implementation record](../../../../../../docs/implementation/app-icons-20261003.md).

## Native idle-home exit scope (2026-10-08)

ViewerHome's optional typed onHomeEligibilityChange callback reports presentation
eligibility only: false during initial decisions, opening, busy work, retained
browser viewing or SharedSimulator; true only at idle app-library home. It revokes
on selection and disposal. The route composes Android root exit confirmation
through product-navigation; this callback adds no host calls or permissions and
does not restart the model when its identity changes.

## Authenticated remote sharing adapter (2026-10-09)

The public `createRemotePreviewSharing` entry composes the daemon client's negotiated
app-access state and approval RPCs. One state snapshot supplies targets, host-authored
viewer selections, prepared-build metadata and explicit stream choices for the sheet.
The selected session owns transport and credentials. Host authorization and invitation
issuance remain in the server client-preview owner. Local IPC and native capability
owners are unchanged. See the remote Owner Permissions implementation record.

## Movable phone preview controls (2026-10-13 source candidate)

Hold the floating **Preview controls** button, then drag it away from app content.
Tapping still opens the same menu. The native viewer retains its normalized position
through App/Agent restoration and browser-navigation toggles, clamping it to the
safe area as the keyboard, insets or orientation change. Moving the button does not
reload the app or change host, protocol, media consent or App-only authority.

The native helper owns only this button's gesture and current-viewer position;
existing menu actions and edge navigation keep their owners. Source and Android
handler checks pass; rebuilt iOS/Android appearance and physical gestures remain
pending. See the [native guide](../../../modules/amble-client-preview/README.md#movable-phone-preview-controls-2026-10-13-source-candidate)
and [implementation record](../../../../../../docs/implementation/preview-controls-drag-20261013.md).
