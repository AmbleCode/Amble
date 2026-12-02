# Native private preview

## Device access, connection drops, uploads and location (2026-11-25 source candidate)

[ADR-0019's 2026-11-25 addendum](../../../../../docs/adr/0019-client-local-browser-media.md#addendum-2026-11-25-connection-drops-file-uploads-and-location)
owns the rules and the accepted tradeoff. This is where they live.

| Concern                         | iPhone                                                  | Android                                                             |
| ------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------- |
| Up to 60 s through lost contact | `PreviewContactHold.swift`, `PreviewCoordinator`        | `PreviewContactHold.java`, `PreviewActivity`, `PreviewBroker`       |
| Owned departure (180 s)         | `PreviewDeparture.swift`; inactivity only               | `PreviewDeparture.java`; the stopped viewer is kept                 |
| File and photo inputs           | `PreviewFileUploads.swift`                              | `PreviewFileUploads.java`, `PreviewFilePolicy.java`                 |
| Camera capture target           | System camera controller                                | `PreviewCaptureProvider` over `res/xml/amble_preview_capture_paths` |
| Location                        | iOS 27+ Amble ask; iOS 18.4–26 WebKit's own prompt        | `PreviewLocationPermissions.java`, `PreviewLocationPolicy.java`      |

The app opts in with `allowContactHold` after opening and calls `accessDenied` when the
host refuses a status, lease or stream request. Native `hold` events make the app close
host streams and ask for fresh status; `resumeViewer` with that generation ends the hold.
A denial or revocation received during a hold closes the viewer. Both methods are
optional, and without the opt-in a native viewer keeps its earlier recovery behavior.

Refusals report `RUNTIME_CAPABILITY_DENIED` as a warning; failed transfers and expired
departures report it as an error. Android declares `ACCESS_COARSE_LOCATION` and
`ACCESS_FINE_LOCATION`, in every build variant, and no background location.

iPhone location is per preview on iOS 27 and later: `PreviewLocationPermissions` asks in
Amble's own wording, then the foreground OS permission, and `PreviewLocationPolicy` keeps
the answer only for that viewer without asking WebKit to retain it. Location counts as
device access for the indicator, Stop, lost-contact hold and discard rules; refusals report
`RUNTIME_CAPABILITY_DENIED`. The app ships `NSLocationWhenInUseUsageDescription`. On iOS
18.4 through 26 there is no public hook: WebKit shows its own per-site prompt. Amble cannot
enforce its own ask there and does not claim to block location.

`src/features/mobile-viewer/client-preview/native-media-policy.test.ts` runs the Java retention,
departure, file and location policies. `platform.native.test.ts` covers the app side.
`node tests/run-media.mjs` runs the Swift retention, departure and location policy cases on
macOS. Pickers, the camera app, permission prompts, uploads from the returned content URIs,
location and capture during a departure or hold need rebuilt apps on physical devices.

## Phone edge-to-edge presentation (2026-10-13 source candidate)

The expanded iPhone web viewer uses the full outer screen bounds when browser
navigation is hidden. It retains the page's existing viewport metadata and WebKit's
standard `viewport-fit` and CSS `env(safe-area-inset-*)` handling. A `cover` page owns
its inset-aware content; default viewport behavior remains fitted by WebKit. Amble's
floating controls, browser toolbar and camera/microphone Stop & close control stay
within the native safe area. Showing browser navigation reserves the toolbar's space.

Android expanded viewing keeps system bars visible by default. WebView 144 and
later receive the available system/cutout insets for app-owned layout; older,
unknown or unparseable WebView versions default to the fitted compatibility layout.
The native frame reserves fitted space and clears the already-reserved system/cutout
insets before forwarding the update. Android 29 subtracts stable bar/cutout space
and leaves the keyboard remainder; API 30+ retains separate keyboard insets.
Actual keyboard layout still requires device validation, including older Android.

Preview controls offers **Keep content within safe area** and **Let app fill screen**
in expanded viewing on both platforms, plus **Use light system icons** / **Use dark
system icons**. Android also retains **Hide system bars** / **Show system bars** for
the existing immersive presentation. These choices last only for the current viewer;
they are not saved app settings. Layout and icon changes reuse the loaded WebView
without navigation, reload or page rewriting. Existing history, drafts, lifecycle,
media cleanup and authorization retain their owners. No page bridge or host authority
is added, and desktop device presets are unchanged.

`ios/PreviewPresentation.swift` selects screen, safe-area, toolbar and dock edges;
Android's `PreviewPresentation.java` owns the WebView-version gate and fitted policy.
The controllers compose those policies with their existing chrome and inset owners.
`npm run test:presentation -- --android` runs 13 production Java policy cases;
`-- --ios` runs 16 production Swift policy cases. `node --test
tests/presentation-source.test.mjs` checks native wiring and retained presentation
owners; `test:ios` includes the iOS policy runner. The implementation owner reports
21 source checks, 13 Java policy cases and actual native Java compilation passing.
The Swift policy attempt is blocked on Windows without `swiftc`; rebuilt artifacts
and installed/physical acceptance remain pending. See the
[implementation and acceptance record](../../../../../docs/design/phone-preview-edge-to-edge-v018-20261013.md).

## Exact saved-app removal (2026-10-12 source candidate)

The optional `removeManualConnection` storage port removes only the exact manually
saved App-only record captured by the JavaScript owner. iOS compares the full record
on its serial credential queue before a Keychain update; Android compares every JSON
field under the existing synchronized store before its AtomicFile write. Account
records, changed credentials/targets and ambiguous IDs are denied. Persistence failure
preserves the existing bytes; the caller closes only the affected viewer after success.
No host revocation or owner credential-store operation is added.

Run `node tests/run-forget-connections.mjs --android --json-jar <existing-org-json-jar>`
or `--ios` on macOS/Xcode for production-method scope/CAS/persistence fixtures. These
do not qualify device Keychain/Keystore, rebuilt-module wiring or physical acceptance.

## Android TLS protocol restriction (source proposal, 2026-10-11)

The loopback certificate listener and each accepted socket explicitly enable only
supported TLS 1.3 and TLS 1.2 protocols. A runtime offering neither fails closed
with `PREVIEW_ACCESS_DENIED`; listener initialization closes its owned socket on
failure. Loopback binding, mutual client-certificate authentication, certificate
pins, stream authority and preview/revocation lifecycles retain their owners.

`npm run test:tls -- --java-home <existing-jdk> --bcprov <existing-jar>
--bcpkix <existing-jar> --bcutil <existing-jar> --output <fresh-owned-directory>`
compiles the production certificate listener and protocol helper for a bounded
real JVM handshake fixture. It covers modern protocols, missing/wrong client
certificates and old-protocol denial without network/provider access. JVM
security policy may independently refuse old protocols. This is not Android,
WebView pinning, R8, packaged or physical-device qualification. Those gates need
their actual inputs; the existing R8 fixture includes the new helper in its
compile/input map. See [backlog execution and remaining gates](../../../../../docs/implementation/v018-backlog-20261011.md).

## Device-local preview sign-in (source candidate)

Optional `authPrompt`, `authLaunch`, `authComplete` and scoped `authRetire`
operations compose the existing exact viewer and authorized host lease. A
same-origin main-frame marker requests a configured app-owned HTTPS helper.
Continue sign-in opens this device's browser; return carries only a Amble attempt
ID. The original app independently redeems its own verified provider result.
Older modules retain ordinary viewing without these operations.

Android uses an origin/main-frame WebMessageListener, gated by its runtime feature
check. iOS uses an isolated WKContentWorld reply handler. Each consumes only a
bounded one-use completion permit and provides no arbitrary page command,
credential access or general native API. Replies match the exact ticket and
the fixed script rechecks its document and deadline before dispatch.

The owned bounded authentication-browser departure retains only an ungranted
original document. Existing streams and media suspend, and fresh same-lease
authorization precedes interaction or completion. Device-access grants,
recovery, expiry, replacement and lost documents require a fresh attempt.
The source and focused checks are still in progress; rebuilt Android/iOS and
physical-device acceptance remain separate. See
[the implementation record](../../../../../docs/implementation/preview-authentication-20261006.md).

## LAN file video bridge

Optional `fileMediaOpen`, `fileMediaWrite`, `fileMediaCloseStream` and `fileMediaClose`
methods expose a separate fixed-source loopback stream to the app's video WebView.
`onFileMediaEvent` forwards bounded HTTP headers and closure events to the existing
authorized file source in `features/file-previews/local-video-preview`. The bridge receives no host
credentials, file paths or filesystem authority. It does not open an app preview or
change its viewer lifetime. Each source has at most four sockets and 64 KiB writes;
module disposal closes all owned listeners. The Android JVM regression exercises the
actual socket bridge. Rebuilt native phone and macOS/iOS acceptance remain separate.

## Linked pages

`openViewerAtPath` is an additive native entry for a developer's local webpage link.
The original `openViewer` signature remains available. JavaScript admits the exact
host service through the existing lease flow, then sends only a bounded origin-relative
path to the native viewer. `PreviewPage` validates it again and resolves it under the
gateway's private origin. Queries and fragments survive; absolute URLs, foreign origins,
control characters and oversized paths are denied. Existing origin locks, media rules,
status/revocation checks and Return to agent remain with their current owners.

`npm run test:page-navigation -- --android` runs the Java policy and `-- --ios` runs
the same cases in Swift on macOS. A rebuilt native client is required for deep links;
Java and mocked native bridge tests do not prove installed-device rendering.

## Developer presentation

Owner/developer viewers open in the expanded app preview by default. The owner removed
the in-preview Library app switcher on October 10, 2026; app selection remains in the
main Library and existing launcher. A bottom dock keeps App on the left and
Agent on the right in the restored presentation; it is hidden when expanded and for app-only viewers. Agent lives in the app, so the Agent
destination and the controls menu's Return to agent both leave the preview for the
standard running agent. The developer menu keeps Attach screenshot to AI draft, Workspace tools and Close;
Return to agent leaves the preview. It no longer offers Exit full screen. In the expanded view,
Show browser navigation reveals Back and Forward without reloading or replacing the WebView;
Hide browser navigation returns the space to the app.
The legacy bounded quick-access payload now carries an empty app list and only the
activity state for the exact workspace. Its existing bridge remains compatible with
older native modules; retired `open-project` actions no longer select another app.
Fullscreen keeps a visible native controls button. Normal presentation enables a
single-finger leftward swipe of at least 140 points/dp or 40% of the viewport width,
whichever is larger, from App to the standard running agent.
Short, vertical, multitouch and unavailable-page gestures do not switch workspaces.
The controls menu retains Return to agent as the accessible tap fallback.
See [the removal record](../../../../../docs/implementation/preview-app-switcher-removal-20261010.md)
for retained controls, source checks and device acceptance limits.

iOS departure actions wait for the controls sheet to finish dismissing before
capturing or leaving the preview. The optional viewport capture completes once
and has a two-second deadline, so a stalled WebKit snapshot cannot prevent
Workspace tools from opening. Capture uses the already displayed frame, settled
WebView bounds and a scale-aware allocation bound. Suspension, navigation,
replacement, backgrounding and changed viewport bounds reject stale snapshots.
`npm run test:workspace-controls` compiles the production controls/capture methods
with controlled native callbacks for ordering, displayed-frame capture, allocation
bounds, unavailable capture and stale results. It is also part of `test:ios`;
actual UIKit/WebKit behavior and installed iPhone acceptance remain separate.
See the [initial workspace-tools fix](../../../../../docs/implementation/preview-workspace-tools-20261010.md)
and [October 18 screenshot change and acceptance record](../../../../../docs/implementation/iphone-preview-screenshot-20261018.md).

Expanded developer previews also return to Agent with a leftward swipe from the
reserved rightmost 28 points/dp, using the existing destination callback. Existing
toolbar/chrome swipes use that owner too. Interior gestures remain with the page;
the reserved drag cancels page delivery once horizontal intent is established.
The gesture commits only at end and cancels on multiple touches, vertical intent,
width/lifecycle changes or replacement of the active document. The controls menu
retains settings and Return to agent, including the accessible tap fallback.
App-only recipients acquire no Agent destination. See
[source checks and platform limits](../../../../../docs/implementation/agent-view-switching-preview-20261005.md).

The immutable workspace-tools grant gates developer controls and outgoing workspace
events. Legacy internal `library` actions retain their existing identity-bound receiver
for compatibility; the current viewer emits no Library destination or app-switch action.
Generated pages get no gesture bridge or credential. Mode changes reuse the WebView;
departure follows the media cleanup and fresh-authorization rules below.

`npm run test:navigation` runs the same native policy cases in Swift and Java; use `-- --ios`
or `-- --android` with the corresponding toolchain. Device rendering/gestures and Android
package validation remain separate from policy tests.

## Viewer user-agent hint

Both viewers append `AmblePreview/1` to the WebView user agent. A generated page has no
bridge, so this is how it can tell it is running in the private preview and offer a
same-origin sign-in path instead of a provider button that cannot complete. The token
is a presentation hint: it is not authenticated, not a permission, and the origin lock
described below remains the enforcement boundary.

## iOS private viewer

`AmbleClientPreviewModule` registers discovery and the existing private-preview bridge.
`PreviewCoordinator` owns one native viewer, lease expiry, status watchdogs and disposal.
`PreviewViewController` presents an isolated, nonpersistent WKWebView with a compact
page-history toolbar when navigation is shown. Back and Forward walk the page's own history
and the controls menu sits between them. The controls menu, not the header, owns leaving
the preview (Return to agent, app-only Return to library, Close), plus Refresh, presentation,
Attach screenshot and Workspace tools. App-only viewers get no developer dock.
The selected App dock destination uses the filled accent
treatment, not a neutral fill. Generated content receives no Expo runtime,
general script message handler, owner credential or native file access. The fixed
authentication predicate above is the only added completion operation. File inputs ask for
Amble consent before a system picker. Camera/microphone use the native permission owner
described below.
Navigation stays at the exact preview origin;
external windows, link/image context previews and download navigations are blocked. A refused
navigation is reported as a diagnostic and keeps the current document. An opt-in
authentication handoff uses the configured system-browser helper described above;
arbitrary cross-origin Google redirects remain blocked in the viewer. This is not
a general JavaScript network sandbox.

Expanded viewing uses the full outer bounds by default, with the optional browser
toolbar reserving its own space. The compatibility layout and restored presentation
use the safe area, with a restored developer preview ending above its App/Agent dock.
iOS keeps the status bar visible; the page's viewport/CSS handling determines whether
its content extends behind system regions. Native controls retain their safe-area owners.

`PreviewGateway` binds an ephemeral IPv4 loopback port, requires the viewer's exact
client certificate and forwards each admitted stream through the shared authenticated
host transport. `PreviewIdentity` creates fresh RSA keys and certificates in memory with
public Security APIs; no TLS key is exported or stored. `PreviewTrust` pins the exact
certificate before checking validity, usage and the loopback server name. Stream counts,
frames and credits have the same bounds as Android. The page sees a local HTTPS origin.

Leaving or backgrounding hides the document, suspends media playback and closes its streams.
Picture-in-picture and AirPlay are disabled. Returning requires
fresh authorization for the same host lease before the viewer becomes interactive.
An ordinary developer switch to Agent retains a loaded document without a camera or
microphone grant. The bounded owned authentication departure above adds one
ungranted-document retention case. Other backgrounding or status recovery
invalidates retention; incomplete loads and other departures reload.
Media-granted documents are discarded on every suspension. A lost-contact hold and an
owned picker or prompt departure do not suspend them.
The dock follows the iOS keyboard layout guide. A bounded activity label, when supplied
for this exact host/workspace, opens Agent only when tapped. A native watchdog
bounds status loss and recovery; expiry and revocation close the document and gateway.
The paired web viewer also checks the host's separate app idle status after its legacy
lease status. A native 30-second countdown and Keep running action use the exact viewer
lease; the countdown timer only displays the host deadline. A confirmed stopped app
closes the stale document so the saved connection can start it again. Older hosts keep
their original strict status path. The Android and iOS UI wiring is source-only until
installed-device acceptance.
An ungranted viewer retains its nonpersistent store until Close; a viewer that granted
camera/microphone discards its document and store on suspension as described below.
App-only saved grants use device-local Keychain storage; owner credentials remain in the
existing remote-access store. These stores are not available to generated content.
The native store removes an account-derived connection only when both its `account:` ID
and pinned host ID match. The JavaScript restoration owner decides whether a host
answered successfully before requesting that removal.

The pod retains iOS 15.1; private viewing requires iOS 18.4's native upload-panel denial API.
Earlier versions receive a coded update instruction. `AmbleHostBrowser` owns DNS-SD discovery
independently of viewing. The named device probes in `tests/fixtures` cover capture/file
inputs, long presses and media suspension; they are not automated or assumed passed.
Their file-input denial expectations predate the 2026-11-25 consent flow.
Run `npm --prefix packages/app/modules/amble-client-preview run test:ios` from the foundation
root for native credit, certificate and live mutual-TLS denial checks on macOS. Shared
bridge tests run for iOS and Android. Physical iPhone and final candidate results are
recorded separately in the root `output/ios-viewer-20260913` directory. See ADR-0018 for
the transport boundary; [ADR-0019](../../../../../docs/adr/0019-client-local-browser-media.md)
amends its initial media denial. Broader release review remains separate.

### Device-local browser camera and microphone

The iOS viewer removes `SpeechRecognition` and `webkitSpeechRecognition` at
document start before page scripts run. WebKit can advertise recognition without
the hosted service or purpose string this preview needs; removing it lets apps
take their `getUserMedia`/`MediaRecorder` fallback and use this device's
microphone through the consent path below.

`PreviewMediaAuthorization` owns exact-origin/resource consent and stale-result rejection.
`PreviewMediaPermissions` owns native consent UI and AVFoundation permission checks;
`PreviewMediaSystemPrompt` holds an OS result until the app is active. Amble's existing
scanner/voice permission is not preview consent. WebKit may reuse a granted resource
within this preview instance; no per-JavaScript-call prompt is promised.

Native Stop & close remains visible after a grant, including fullscreen. The viewer stops
both native capture states and discards granted WebViews when leaving, backgrounding,
closing or failing, and when a lost-contact hold ends without fresh authorization. Native
Refresh creates a fresh document and store; document navigation after a grant closes the
viewer. Unsaved preview state is lost, as the consent notice explains. A later first-time
OS prompt for another resource is an owned departure and keeps the granted document.

Public web requests execute through the client's network. Private same-origin requests
still tunnel to the authorized host service; backend code uses the host network. Granted
app code can use captured media through its own web APIs. Amble does not automatically
record/upload it or send it to AI, and does not promise a general network sandbox.

Full guest Expo/native execution is not enabled. iPhone location is the per-preview path
described above: iOS 27 and later get Amble's ask; iOS 18.4 through 26 get WebKit's own
per-site prompt, which Amble cannot replace or claim to block. See the
[remaining client-runtime work](../../../../../docs/plan/native-project-previews.md#client-hardware-and-compatible-expo-runtime).

`npm run test:ios` includes pure Swift media/OS-activity tests and native wiring checks,
as well as real TLS/gateway tests. Source review/checks do not establish physical capture,
permission UI or teardown. Use the opt-in `tests/fixtures` procedure on the exact rebuilt
candidate; do not save camera frames, audio or device credentials in evidence.

## Android private viewer

Android's `PreviewActivity` owns the isolated WebView process, generated local origin,
ephemeral profile and viewer lifecycle. The existing broker links it to the authorized
host target. Generated app content receives no Expo runtime or general
JavaScript/native bridge. The fixed authentication predicate above consumes only
an exact one-use completion permit.

Release shrinking must consume `android/consumer-rules.pro`. `PreviewCertificates`
uses Bouncy Castle's SHA256withRSA signer and X.509 converter; that provider loads
its RSA/X509 mappings and implementations by class-name strings. Four scoped keep
rules retain those entry points. They preserve the existing algorithms, ephemeral
keys, certificate pins and mutual-TLS checks while allowing the rest of the app to
be optimized. Without them, the first R8 APK paired successfully but its viewer
certificate constructor failed with `NoSuchAlgorithmException` before rendering.

`tests/run-r8.mjs` accepts `--java-home`, `--r8` (the builder JAR containing the
release's R8 version), `--bcprov`, `--bcpkix`, `--bcutil` and a fresh `--output`
directory. It shrinks the actual certificate source twice: missing rules must fail
with the observed algorithm error, and the consumed rules must create valid
certificates and a loopback listener requiring client authentication. Reuse the
exact existing dependency JARs; do not download replacements for the regression.
This JVM regression is separate from the final APK's installed certificate probe
and physical pairing, preview, recovery and revocation acceptance. The dated root
release record owns those artifact-specific results.

Owner/developer viewers expose "Attach screenshot to AI draft" in native Preview
settings. This explicit action draws only the WebView viewport, bounds the JPEG,
and passes a private cache filename through the existing same-UID broker. The broker
checks viewer identity, workspace-tools authority, filename/containment and byte bounds,
then deletes the temporary file. The main app persists a normal unsent image attachment;
no screenshot enters diagnostics or is sent to a provider on capture. App-only grants
cannot issue this workspace action. Android Java compilation passes; physical capture
and composer verification are still pending for the rebuilt app.

Android's `captureViewer` bridge entry lets the authorized in-app tools ask for the
same capture without opening native settings. It posts a broker `CAPTURE` message to
the admitted viewer, which reuses the existing viewport draw, bounds and
workspace-tools checks before emitting the screenshot workspace event. The app then
attaches the image or opens its crop editor.

iOS presents the viewer as a full-screen modal, so it cannot be snapshotted once the
tools sheet replaces it. `PreviewViewController.captureViewport` instead takes a
`takeSnapshot` of the usable viewport (never native chrome), with
`afterScreenUpdates = false` to capture the displayed frame. Its explicit rectangle
uses settled WebView bounds; the snapshot width accounts for display scale to limit
the longest side to 2048 pixels before capture. Final JPEG encoding retains the
2048-pixel and 4 MB bounds. `PreviewCoordinator` captures while the viewer is still visible:
the "Attach screenshot to AI draft" menu action emits the screenshot workspace event,
and leaving for Workspace tools emits a `capture` event the sheet holds for Attach or
Crop. The capture completion rechecks the exact controller, viewer, foreground and
suspension state before reporting failure or leaving. The leave completion rechecks
that controller, viewer and departure generation before delivering an event, and
requires the app to remain active with the viewer suspended and hidden. A failed menu capture keeps
the viewer open for retry and reports `PREVIEW_SCREENSHOT_FAILED`; fixed local failure
stages exclude raw WebKit errors, URLs and image contents. Both paths reuse the same
workspace-tools grant; app-only viewers get neither. The
[October 18 record](../../../../../docs/implementation/iphone-preview-screenshot-20261018.md)
separates source findings from the unconfirmed installed-phone failure.

Android registers the same speech-recognition removal with
`WebViewCompat.addDocumentStartJavaScript` for the preview origin when
`DOCUMENT_START_SCRIPT` is supported; apps then reach the `getUserMedia` fallback
instead of a recognition service this WebView cannot provide. Older WebViews
retain their previous behavior.

`PreviewMediaPermissions` asks for unchecked camera/microphone consent for each request,
then requests only the selected OS permissions. Amble's scanner/voice permission state never
substitutes for preview consent. `PreviewMediaPolicy` admits only the exact viewer origin,
known resources and the current foreground request generation. Unknown, concurrent and
stale requests are denied. Consent is not persisted or transferred between viewers.

Once media or location has been granted, native chrome shows an access-enabled indicator and
Stop/close. Leaving or navigating/reloading that viewer, or a lost-contact hold ending
without fresh authorization, closes its dedicated process to release device access. The
consent notice explains this loss of unsaved page state. This is a deliberate limit: paused
WebView timers and cooperative JavaScript track cleanup do not prove that capture stopped.
For the same reason, capture is not claimed to stop during an owned picker departure.
Preview sessions without device grants retain their existing background and network recovery
behavior. Denials use the bounded `RUNTIME_CAPABILITY_DENIED` diagnostic; no raw origins,
media contents or resource text enter diagnostics.

JVM policy tests cover exact origin, resource subsets, concurrent requests and stale lifecycle
callbacks; protocol tests admit only the fixed diagnostic. Android compilation, consent UI,
OS denial, background/revocation capture indicators and physical microphone/camera behavior
require their own build/device evidence. No full media acceptance or JS network sandbox is
claimed. This Android path does not establish iOS acceptance or an unrestricted native-module bridge.

## Movable phone preview controls (2026-10-13 source candidate)

Touch and hold the floating **Preview controls** button, then drag it to move it.
A normal tap still opens the existing menu. iOS begins the hold after 0.35 seconds;
Android uses the system long-press timeout. Both give native haptic feedback when
dragging begins. The gesture starts on the button and does not capture app gestures
or trigger the existing edge navigation.

`PreviewFloatingControls.swift` and `PreviewFloatingControls.java` own the gesture
and normalized position for the current viewer. The controllers supply safe-area,
keyboard and presentation bounds. Rotation, inset changes and suspension cancel
an active gesture and clamp the retained position; the same viewer keeps it through
App/Agent restoration and browser-navigation toggles. A new viewer starts at the
upper right. Moving controls reuses the loaded WebView and retains menu actions,
media Stop & close, grants, authorization and the existing interaction clock.

`npm run test:floating-controls` exercises the production Android handler
with framework doubles; `node --test tests/floating-controls-source.test.mjs`
checks native composition and is included in `test:ios`. These do not qualify
UIKit, framework rendering or physical gestures. See the [retention, checks and remaining native acceptance
record](../../../../../docs/implementation/preview-controls-drag-20261013.md).
