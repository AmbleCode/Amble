# Preview setup and mobile development

## Preview size per workspace

A size chosen in the picker (a device, Responsive, Custom, a saved size or a rotation) is
saved for that workspace in the persisted browser store, apart from any one tab's browser
record. It returns when a preview browser appears: a new tab, a restart, or a rebuilt private
viewer. Each named view keeps its own choice until the view's size is edited. Automation
resizes and ordinary browser tabs are not saved. Only the desktop pane has the picker.

## Native builds across computers (2026-10-23 source)

The native preview tab and compact sheet retain local target, preparation, stop and
rebuild controls. Supporting hosts offer Live/Bundled mode for Expo and expandable
safe build issues. Source actions use the workspace's existing editor owner; connected
Mac issues reveal the Mac workspace rather than the source computer's file.

The main Native preview gathers targets from the connected computers themselves. A
connected Mac offers its iOS Simulator destinations and every connected computer offers
its Android targets/emulators; host-level discovery reads bounded simulator/emulator
inventories only, never physical devices. Choices carry the computer's name when more
than one computer has targets. Selecting a connected target starts it on that computer:
the existing connected-build path reviews excluded local/private files, syncs admitted
saved source to the matching connected workspace and composes that host's native preview
owner and authenticated viewer. There is no separate paired-Mac destination button or
picker. Missing projects, matching workspaces, dependencies, tools or grants keep their
normal setup owners, and the empty state names the missing piece: no native project,
no connected Mac for an iOS project, or no simulator/emulator available.

Connected-target build readiness, **Export signed IPA** and **Review Publish on Mac**
remain attached to the selected Mac target. The Publish handoff uses StorePublishSheet
with its `sourceLock="current-tree"` contract. This suppresses restoration of a saved
branch for that handoff, preserves ordinary Publish preferences and keeps normal release
review/confirmation. Sync receipts describe files, not compiled provenance.
See the [implementation and validation record](../../../../../../docs/implementation/capmac-build-workflows-20261023.md)
for retained behavior, evidence and real Mac/installed-device limits.

## Preview visible during service startup (2026-10-23 source)

Shared script launches on noncompact web/Electron open the preview before waiting
for the frontend or companion services. The preview opens as an ordinary tab in
the focused pane, like any other workspace element; no split is forced and the
conversation is not moved. Startup terminals open as background tabs in the
preview's pane, so a Mobile target remains selected while its services load.

`starting-preview.ts` reserves the real Studio tab and supplies transient loading
state to the browser panel. Readiness completes that same tab through its existing
local guest or authorized remote viewer. Cancellation or failure clears the
transient state and retains the existing start/recovery flow; completing startup
does not recreate a tab the person closed. Reload does not restore an abandoned
loading attempt. Compact/native viewing, per-client instances, process lifecycle
and host authorization retain their existing owners.

`script-launch.ts` supplies the shared launch hook, owned by WorkspaceScreen and
injected into toolbar and compact script controls so a header remount cannot
cancel startup. Standalone script buttons keep a local hook owner. The preview
picker lives with workspace overlays; its toolbar renders only a trigger. It
hides its sheet after loading views exist while keeping the launch controller
mounted and active. Success closes it normally; failure reveals the existing
errors and retry controls. Existing route visibility still gates the owner.

Final focused coverage records 103 unique unit passes and 44 browser passes.
Full-workspace desktop, compact and exact Mobile script-command checks verify
startup layout, terminal placement and readiness transition. The headless host
cannot deliver an Electron rendered guest; its Connection lost screenshot does
not establish successful app display. App/config types, Desktop types,
architecture and scoped formatting pass. Feature lint passes; aggregate lint
retains an unchanged existing workspace function complexity error. See the
[implementation record](../../../../../../docs/implementation/preview-opens-during-startup-20261023.md)
for the retention map, check status and acceptance limits.

## Shared wide-screen header (2026-10-17)

When Script has no leading status and enough pane width, its layout choices and
centered browser controls share one row. The choices stay left; equal reserved space
keeps the controls centered on the whole pane. Narrow panes, native/touch
layouts and split previews retain separate browser-control rows. Each stacked
row is centered, including every wrapped line of browser controls. Resizing keeps viewers,
controls and drafts mounted. On web, a leading status/live region stays mounted
to the right of Script/Both/Native, including before browser controls exist.
Measured space for the choices lets long status text wrap on the right; browser
controls retain their full-width row below. Removing status restores ordinary
shared/stacked geometry. Native presentation is unchanged. All 37 focused browser
checks pass; the earlier below-row placement evidence is superseded.
See the [implementation record](../../../../../../docs/implementation/preview-shared-row-20261017.md)
for current browser evidence and type/live-app verification limits.

## Toolbar icon sizing and alignment (2026-10-16)

Explicit browser navigation/tools and dimension-picker icons use the shared
`buttonIconSize` tokens, matching the existing action buttons. Desktop preview
icons use the 12px `xs` tier; the compact dimension picker retains its 44px
controls and matching 16px icons. The shared toolbar centers both controls and
wrapped lines within its height. Actions, wrapping and drafts retain their
existing owners. See the [validation record](../../../../../../docs/implementation/preview-toolbar-icons-20261016.md).

## Project-aware header (2026-10-16)

`capabilities/index.ts` combines configured service/desktop previews with the
existing authenticated viewer-app metadata, preserving saved built apps when no
development scripts exist. Reads use `useFetchQuery` with host/workspace keys,
negotiated feature support, connection and route visibility. No app starts or
invitation is created during detection. Other-workspace and late responses
cannot supply the current project's app state.

`WorkspacePreviewPicker` is a controlled sheet with no trigger of its own. The
workspace keeps this owner mounted and opens it from the Previews row of the
header's workspace menu, on wide and compact headers alike, when the workspace
has scripts. Its existing source, local build model, choices, validation and
launch owners remain intact. Hidden workspaces hide the sheet.
See the [header record](../../../../../../docs/implementation/contextual-header-20261016.md).

## Device-size catalog and custom templates (2026-10-11)

The desktop browser/app preview's existing dimension picker uses the public
`device-sizes/index.ts` catalog, grouped by device type and manufacturer, with
search and saved device-local custom templates. Viewports, rotation and inline
Custom fields retain their existing owners. New templates use CSS/logical pixels;
they do not emulate user agents, pixel density or fold hinges. Hosted rendered
and native saved-app resize operations retain their separate owners. See the
[retention and validation record](../../../../../../docs/implementation/preview-device-menu-20261011.md).

## Remote Start app and saved v0.1.6 tabs (2026-10-09)

The v0.1.6 Script start handler saved and loaded the host's service URL directly.
Current Script starts select the exact host/workspace/script private viewer on
remote clients. `stored-service-target.ts` also resolves old named-service Studio
tabs to that viewer after local daemon identity is known. It never interprets the
saved URL as permission or a port, starts a process, or replaces an existing private
target. Local Electron guests, ordinary browser tabs, unmanaged pages, pending
explicit starts and native/remote-app viewers retain their owners. The private
host still validates the registered service, project access, lease and revocation.
See [the fix record](../../../../../../docs/implementation/remote-preview-start-20261009.md)
for source checks and installed-client limits.

## Device-local preview sign-in (source candidate)

Configured apps can compose `preview-authentication` through its public entry
with the current Studio session. Continue sign-in opens the app-owned helper on
the viewing device and returns a signal to the original preview; the app owns
provider verification and session issuance. The surface retains the current
viewer and its process controls. This optional handoff requires supporting peers;
ordinary previous-peer viewing keeps its existing owners. Source verification is
in progress; see [the feature guide](../../../../../../docs/features/preview-authentication.md)
and [current record](../../../../../../docs/implementation/preview-authentication-20261006.md).

## Five-minute preview closure (2026-10-05)

Workspace browser/native tabs and standalone native sheets compose `preview-idle`
through its public entry. The application root keeps tab deadlines across navigation
and viewer eviction. Direct phone browser opens retain their bridge-owned clock.
Timeout delegates to normal tab/sheet/lease cleanup; both guests of a unified preview
are released. Agent work, app-process policy and host authority retain their owners.
See [retention and checks](../../../../../../docs/implementation/preview-idle-close-20261005.md).

## Stopped and interrupted Studio previews

Stopping an app is an ordinary state: the private Studio pane shows **App stopped**
with **Start app**, without a diagnostic code. A lost connection shows **Connection
lost** with **Reconnect**. Other failures keep their specific guidance and existing
retry; diagnostic codes remain available under the collapsed **Details** control.
The status surface owns presentation only. The viewer lease, exact saved target,
cleanup and restart remain with `RemoteStudioSession` and the host.

See the [retention and verification record](../../../../../../docs/implementation/preview-status-20261002.md)
for browser captures and the app-socket/status race regression. This change does
not update installed clients or deployed Studio.

## Guided feedback (2026-10-01)

Local Electron previews expose **Select to change** directly beside the existing
preview controls. It delegates to the existing element selector and annotation
draft owner; selecting or cancelling does not send a prompt. Private/remote
previews retain their support denial. A screenshot selection in progress also
labels this action Cancel selection, matching the existing handler.
Compact Electron Studio hides chrome outside the Preview controls sheet and
shows wrapping controls inside it. Phone/remote screenshot and crop flows keep
their own capability checks and project-scoped draft owner. Screenshot success
is shown only after a real draft attachment result. Share app, Check preview,
app start/stop and return navigation retain their existing owners and scope.
See [implementation/evidence](../../../../../../../docs/implementation/claude-guided-improvements-20261001.md).

## Local webpage links from chat

`links/index.ts` is the public link-routing hook. Localhost URLs open Studio on a
local Electron host, or resolve to one registered service in the selected remote
workspace before opening its authenticated viewer. Paths, queries and fragments
are preserved. Local unmanaged pages do not acquire lifecycle controls for an
unrelated app; linked remote Stop controls name the matched service. Public links
and file links retain their existing owners. Native links use the phone's existing
preview profile switch (enabled in the production EAS profile) and private viewer.
Deep links require the additive native `openViewerAtPath` method in a rebuilt client.
See [retention and evidence](../../../../../../docs/implementation/local-web-preview-links-20260929.md).

## Hosted normal Studio project preview (rendered route enabled)

`rendered/index.ts` is the explicit public entry for the existing bounded frame/input
transport and viewer. The v0.16 restricted recipient composes this owner with its
credential-admitted app session; app-only requests omit an owner target. Normal
Studio requests retain their explicit target and host authorization. Local builds
use the same private opener and reserved target, without an unmanaged service URL.

The current direction renders the project app in a separate, nonpersistent Electron
browser session on the selected host. The host captures bounded image frames and,
for a new peer with an admitted exact render/RTC binding, sends a WebRTC video
track. The Studio browser at `https://app.lyrestudio.net` displays them within its existing
preview pane and forwards pointer, wheel and keyboard input to that browser session.
`startProjectPreview` still owns the app service and `RemoteStudioSession` still
owns the viewer lifecycle. The host's private-preview owner admits each exact
workspace/script/viewer lease and terminates it on closure or revocation. The
encrypted preview transport uses browser-legal LAN WebRTC where available and
an explicitly paid TURN-backed RTC mode when the host advertises it. The
authenticated image relay remains the off-network fallback. App cookies and storage remain in the
host's isolated session rather than in the Studio browser.

The video source is an isolated candidate, not an installed performance result.
The viewer continues image polling until the video actually plays, and resumes
images after a video failure. Physical phone LAN and cellular latency, host CPU,
reconnection and TURN availability remain qualification gates. The optional
wire additions are carried in protocol `0.9.7-beta.74`; older hosts omit the video and
relay RTC features. See [ADR-0044](../../../../../../docs/adr/0044-paid-project-preview-webrtc-relay.md).

Persistent frame candidate (2026-10-01): a host advertising
`previewRenderedPersistentFrames` accepts repeated, exact-lease JPEG frame
requests on one authenticated preview channel. It rechecks project access and
the render lease on every request, permits one capture in flight with one bounded
queued request, and closes the channel on revocation or scope changes. The browser
uses a 33 ms post-frame pause only for that host; older hosts retain separate
channels and the 50 ms pause. This removes per-frame channel/IPC setup but still
uses Electron screenshots and JPEG encoding. Pointer and keyboard requests still
use their ordered, separate channels. Source tests do not establish a measured
frame rate or physical LAN/relay responsiveness. Publish the browser after a
compatible host is available; a browser-only deploy against the installed 0.1.5
host will continue on the older frame path.

The `d7ee9c4b0` source continuation verifies same-computer visible Chrome video,
keyboard/compact interaction, automatic reload recovery and revocation. The
viewer absorbs a same-position hover during an immediate press and omits an
already-queued release move, while preserving standalone hover, changed drag
endpoints and serialized release events. Host connection withdrawal stops local
media. Input remains uneven (518.5 ms median, 948.6 ms maximum in twelve samples);
this does not qualify fast input, a physical phone or deployed Studio. See the
[current source record](../../../../../../docs/implementation/paired-rendered-video-source-20261001.md#continuation-at-d7ee9c4b0).

Keyboard entry (2026-09-30): the rendered viewer no longer has a Keyboard
button or a separate toolbar row. A primary click/tap inside the displayed app
focuses its invisible native textarea synchronously in that gesture. The existing
ordered input channel delivers typing after the app click. Software text/deletion,
hardware control keys and completed IME composition keep the same bounded,
lease-authorized input owner. Escape releases focus and retains Studio's return
path; typing elsewhere is not captured. The installed phone app retains its
existing native web-view input owner.

The rendered browser still receives pixels rather than editable-field metadata,
so tapping the image focuses keyboard input even outside a text field. It does
not establish native field selection, autocorrect, clipboard or accessibility
parity. Focused Chromium tests cover direct focus, input ordering, composition,
deletion, blur, letterboxing and frame-loss denial, with real-theme captures at
1280 and 390 pixels. Actual iOS/Android keyboard appearance remains unverified;
the touch event fixture is not a physical-device check.

Source checks: eight viewer browser cases plus the Studio pane case, four host
cases, the real Chromium editing probe, desktop types and architecture pass.
The root verification attempt encountered unrelated mobile-navigation type
errors; subsequent app types passed before the final check encountered a new
unrelated `mobile-preview-startup-terminal.spec.ts` fixture with an unsupported
`SeedDaemonClient.listWorkspaceScripts` call. Continuing the repository tests stopped at
the upgrade-readiness CLI-exit timeout fixture, which passed in isolation. This
is not a clean end-to-end repository-gate receipt. Scoped keyboard lint is clean;
the host rendered-browser file retains six existing complexity/nested-ternary
and caught-error lint findings. No installed app or hosted site was updated.

The owner authorized enabling the rendered browser route on 2026-09-29. The
earlier paired LAN checks used disposable profiles; installed-host, physical-device,
off-network relay, and reconnect acceptance remain open. This source gate change
does not qualify those paths. The first rendered slice restricts guest web requests to the resolved
app's exact loopback origin, so apps requiring external CDNs, APIs or OAuth may
fail until those destinations have a separate safe admission design. Image
rendering also does not yet establish text selection, accessibility or clipboard
parity with a native web frame.

The published browser initially showed `PREVIEW_ACCESS_DENIED` against the
installed Windows v0.1.5.1 host. Its packaged preview host predates the rendered
request family, so it cannot serve this route even though account ownership is
valid. New hosts advertise `server_info.features.previewRendered`; the browser
checks it before requesting an owner offer or preview lease and reports that an
older host needs an update. Account and project admission remain host-owned. A
new browser bundle alone cannot make the old installed host render frames.

The older DOM/service-worker bridge remains disabled after a same-site cookie
isolation failure. A project-per-app `pages.dev` origin or sibling subdomains of
`betterwriting.app` would not safely isolate concurrent viewers with its current
broker. See [ADR-0042](../../../../../../docs/adr/0042-hosted-project-preview-webrtc-lan.md)
and the [boundary record](../../../../../../docs/implementation/hosted-project-preview-boundary-20260929.md).

| Existing behavior                                                               | Owner after composition                                         | Current evidence                                                                                |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Library/project selection, app script start/stop/restart and Agent independence | Existing `startProjectPreview`, commands and host script owners | Existing lifecycle tests; hosted live launch remains open                                       |
| Studio fullscreen, Back/Forward, return path and selected-viewer cleanup        | `RemoteStudioSession` and browser pane                          | Paired LAN frame/click/image removal; live navigation, reconnect and precise denial remain open |
| Owner/developer access, project isolation, keep-running and revocation          | Existing private-preview host with a per-viewer rendered bridge | Host denial tests, bridge tests; installed-host revocation remains open                         |
| App-only sharing                                                                | Existing client-preview owner, unchanged                        | Existing separate suite; it does not substitute for normal Studio preview                       |

| App-only sharing | Existing client-preview owner, unchanged | Existing separate suite |

The browser-only static-folder preview was removed on October 22 at the owner's
request. See the [removal record](../../../../../../docs/implementation/remove-folder-preview-20261022.md).

The focused rendered-viewer, host-engine and Electron smoke tests do not establish
a deployed preview. An isolated Windows managed host also passed an app-only
encrypted direct-wire check: exact lease, JPEG frame, click input, close and
post-revocation denial. That does not exercise the paired Studio browser,
off-network relay, installed host, reconnect or Mac/Linux. The former broker
and Worker route are not deployment prerequisites for the rendered path. Saved
projects, scripts, drafts and old paired connections stay with their existing owners.

A later isolated Windows paired-browser LAN run used separate Electron and web
Metro bundles in sequence. The Studio web pane displayed a 1280-pixel JPEG
and delivered a click to the test app over the authenticated RTC channel.
Owner revocation succeeded at the host, but that harness checked only two
exact status strings; the run did not verify image removal or denied reopening.
It does not qualify the installed host or off-network route.

A newer disposable paired-browser LAN run displayed the frame, delivered a
click, then removed the image and showed Disconnected with Retry after owner
revocation. Direct frame and reopen probes failed, but their exact denial
reason was not captured. A relay-only variant stopped at its memory guard
before browser evidence. Installed-host, relay, reconnect and physical-device
acceptance remain open; the owner subsequently authorized the public rendered route.

A later relay-only disposable run reached the paired browser, but its fresh
host profile had no server-verified paid lease. The host returned
`PREVIEW_PAID_REQUIRED` before any frame or input. That expected entitlement
denial leaves relay delivery unverified; it does not justify bypassing the
host's paid relay gate.

The website's LAN check opens the host-advertised RTC data channel before it
opens a rendered-preview lease. A failed initial RTC connection selects the
web preview route; an established lease remains on its original route. A
disposable Chromium run under a locally fulfilled HTTPS Studio origin displayed
the app frame, delivered a click and removed the image after revocation over
RTC. The same browser rejected a direct `ws://` socket to the LAN address with
`SecurityError`, so direct browser WebSocket availability depends on browser
policy. Neither probe is deployed-site or physical-device acceptance.

Studio shows the host-owned thirty-minute app idle deadline, offers Keep running during
its last 30 seconds, and returns a stopped shared service to Preview stopped / Start preview.
Manual Stop app still waits for confirmed supervised shutdown. Native Stop native app
remains separate; remote per-client Studio retains its own viewer and restart owner.
The idle deadline advances on accepted interaction or explicit Keep running, including
authorized paired viewer interaction, never on status polling. Installed qualification
is recorded in `docs/handovers/native-app-completion-2026-09-22.md`.
The paired native simulator viewer shows the same warning and Keep running action when
the host supplies a deadline. The action stays on the viewer's authenticated target
lease and does not grant input permission to a view-only device.

## Native preview composition

`native-project-setup.tsx` offers explicit preparation of missing Expo native projects
when the host advertises `nativeProjectSetup`. Dependency readiness, platform limits,
progress, cancellation and partial-folder recovery stay in the selected workspace's
native panel. Opening the panel never executes Expo config. Existing native folders
are preserved. Expo previews bundle JavaScript and require Stop/Start after changes.
Older hosts keep the original inspection request and controls. See the
[implementation record](../../../../../../../docs/implementation/native-preview-fix-20261001.md)
for verification and the remaining installed/physical-device checks.

Stopped-preview layout correction (2026-09-30): `PreviewStartPanel` centers the
web start state in its own scrollable area. Passive native inspection shows a
compact status instead of a disabled toolbar occupying the pane. Ready tools
without a native target produce no empty toolbar. Native companion controls use
their content height, capped at half the pane; native-only views and the native
sheet retain the full-height panel. Narrow native action rows wrap.

| Retained behavior                                                                              | Owner and verification                                                                                                |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Explicit web start, idle-stop explanation, missing-service state, errors and connection gating | Existing `startProjectPreview` and start-panel unit/browser tests                                                     |
| Native target selection, setup, start/cancel/stop, refresh and viewer lifecycle                | Existing native panel and its ten browser/five unit cases                                                             |
| Independent web and native controls in a shared pane                                           | Six new start-panel browser cases, including pending inspection, mixed targets, native-only and denied/offline states |

The dark-theme component captures at 1280, 390 and 320 pixels were inspected in
`output/preview-start-layout`. Forty focused unit tests and sixteen browser tests
pass; scoped foundation formatting/lint and desktop types pass. App types remain
blocked by an unrelated Orchestrate visual-test type error. Root `pnpm verify`
passes formatting and stops on nine unrelated `.tmp/w2-*.cjs` lint errors
(`output/preview-start-verify.log`). Browser fixtures use deterministic host
responses; this change has not been packaged or accepted on an installed client.
No module boundary, protocol, authorization or migration stage changes.

The isolated hosted-native continuation selects `getNativeSimulatorBridge` for
the native panel. Electron and localhost keep their existing bridge; hosted
developer viewing uses a native-only facade and the existing remote owner
resolver. It cannot open a saved app-only record or manage host/web features.
Saved app-only native shares instead use SharedApp's exact saved native owner.
This is independently reviewed source with focused unit/browser checks, outside
the accepted release candidate; live hosted and physical acceptance remain open.
See the [continuation record](../../../../../../docs/implementation/hosted-native-browser-source-20261001.md).

The native panel is a narrow companion to the existing web and service preview UI. It
uses `nativePreview.control` through the authorized host runtime to inspect, start, poll,
and stop a selected Android or iOS target. Requirements are filtered to the selected
platform; a missing Android target may be prepared by the host, while other missing
toolchain requirements remain actionable setup errors. Status polling is bounded and
cancellable, and a rebuild clears the old viewer before reopening a fresh authorized
simulator channel for the new generation. Project changes, unmount and revocation stop
polling and prevent stale responses from changing the next project's view.

Desktop native-only projects open the existing deferred Studio tab. Native
clients can also make the simulator their App destination; that launch reuses one
`native_preview` workspace tab so the retained reservation and the App/Agent dock stay
intact. The
`NativePreviewSheet` public export uses the existing adaptive sheet for native mobile
entry and unmounts its control panel when hidden. Its visibility is tied to the selected
host, workspace and project. Native-only previews hide the unrelated web-service start
prompt and expose Stop native app independently of
the viewer's stream controls.

The native target dropdown preserves the full scheme/device/runtime selection. Start,
Stop (Cancel during preparation), and Refresh share an icon-and-label action group that
wraps within narrow panes and enlarged interface text. The adaptive native sheet owns
its content gutter; its embedded panel does not add another inset. Errors lead with
safe recovery guidance and retain the diagnostic code on a separate, quieter line.
Busy failures from Start retain their safe code and explain Stop/wait/Refresh recovery.
See the [formatting and concurrency findings](../../../../../../../docs/implementation/native-preview-formatting-20261001.md).
Build and failure phases remain visible; the redundant launched/connected phase text is
omitted once the interactive viewer is available.
The live native viewer uses the shared preview rail: target, keyboard, rotation,
restart, screenshot, Stop app, project tests/settings, agent help and desktop
expand/restore. Compact controls keep touch targets and move project tools into More.
The existing Studio presentation expands the same retained viewer; it does not
restart the app. Its native toolbar owns the return controls and keeps Return to
agent in More, avoiding overlapping floating controls. The panel's Stop action
owns the app lifecycle; standalone viewers retain their stream-only Stop.
Keyboard focuses the existing platform text input (including the native
bottom-sheet keyboard owner), preserves its draft when hidden, and sends exact,
bounded text through the already-authorized native channel. Tap a field in the
app before sending. Rotation uses the native orientation acknowledgement.
Screenshot attaches the current app frame to the existing scoped AI draft without
sending a message. Project tests retain the declared package test-script owner;
the toolbar does not invent an XCTest or Gradle test runner.
The same toolbar serves native iOS and Android targets. Device rotation has the
regular preview's square rotation icon; the circular arrow rebuilds and restarts
the app. Every rail/menu action has a desktop tooltip, with accessible names and
labeled options retained on compact touch layouts. Reconnect only reconnects the
viewer, and setup Refresh checks readiness before launch. New input wakes idle
frame polling immediately without changing channel serialization or grants.
The embedded frame fits the remaining pane height when the keyboard opens.
See the [control retention and evidence](../../../../../../../docs/implementation/native-preview-controls-20261001.md).
Repeated preview headings, the visible selector label, and static explanatory copy are
omitted from the panel; accessible control names and actionable progress/errors remain.
The setup guide documents native rebuild/relaunch behavior and app-state limitations.

`native-setup.tsx` provides vendor guidance and `native-managed-setup.tsx` presents the
complete pinned Google terms before any command-line-tools installation. Declining does
not start a download. Host-management authorization is enforced by the server, separately
from project development access. Setup polling and cancellation are bounded and scoped
to the originating workspace. The readiness button refreshes inspection without building.

`SimulatorView` owns the target-scoped client channel, bounded capture and input lifecycle.
It retries only transient disconnect/timeout failures, with a bounded retry budget; denials
and grant revocation never replay queued input. When no native inventory is available, the
existing web preview and Agent/Studio surfaces remain unchanged. Browser checks cover the
panel's platform filtering, rebuild/reopen and stale lifecycle behavior; installed-client
paired acceptance is tracked separately.

## Saved preview sets

The desktop workspace header keeps a split Open app button beside the preview-set picker.
Its main action runs the selected workspace command; the arrow lists every command.
Choosing a name changes the main action without starting it. Service rows retain their
stop, restart, output and terminal controls. Selection is local to this mounted workspace;
removing the selected command disables launch until another is chosen. Host/workspace
changes cannot reuse another workspace's selection or pending menu action.

On iOS and Android the header uses an icon-only Play control instead of the Open app
label. Its existing chooser lists app services and starts the selected one. Each row also
carries the desktop menu's per-script "Ask agent to fix" wand, which closes the chooser and
routes `buildScriptFixPrompt` through `useAppDiagnosis`; the action is disabled while a
repair request is pending. Preparing, starting and opening show a spinner; errors retain the
retry affordance and accessible status. The header no longer includes the separate Previews
and tools action. Desktop controls and the underlying mobile tools panel remain available in
their existing contexts.

Mobile shared-service launches reveal the selected frontend's existing workspace terminal
as soon as the host supplies its terminal ID, before waiting for healthy services. This
includes a frontend that was already running. The readiness owner reports that terminal
once per ID; backend terminals and repeated polls do not steal focus. The header composes
the workspace's script-terminal callback, and the App dock reveals the same terminal tab.
Successful readiness still opens the fullscreen app automatically. Resume, per-client
instances and app-only viewers keep their existing paths; they do not attach to a shared
frontend terminal. See [retention and verification](../../../../../../docs/implementation/mobile-preview-startup-terminal-20260930.md).

When a host script snapshot reports that the selected service stopped during launch, the
mobile error names that script, its exit code when known, and the diagnostic code. The
chooser keeps the message selectable and retains its per-script agent repair entry point;
service output remains in Previews and tools. Recognized error codes may identify an occupied
port, while the port number comes only from the structured host script snapshot. Arbitrary
output and host errors are not displayed. Connection, access and missing
service failures use distinct guidance without being described as script exits. Changing
computers or disconnecting invalidates a pending launch response before it reaches the
new view.

`commands/index.tsx` owns selection and split-button presentation. The existing
`WorkspaceScriptsButton` remains the command/service lifecycle owner, delegating app
startup to `startProjectPreview`. No second command runner or permission path is added.

The Scripts menu also offers **Refresh scripts**. It reads current `amble.json` or `paseo.json` definitions
from the selected connected host through `listWorkspaceScripts` and applies that reply to
the existing workspace directory replica. Refresh does not start, stop or restart any
script. Denied, unavailable, wrong-workspace and superseded connection replies leave the
visible definitions unchanged. Running lifecycle and terminal links come from the host's
fresh snapshot; the menu shows a pending label and a scoped error if the read fails.

The workspace Scripts menu also offers **Remote desktop** on hosts where the workspace
tab is available. It reveals the existing Remote Desktop tab in the focused pane and
does not start a script or a desktop stream. The tab's own chooser and host permission
boundary remain responsible for any later capture action.

Header verification (2026-09-14): seven real-browser presentation/selection checks,
18 existing script-control regressions, app/desktop types, scoped lint/format and root
`pnpm verify` pass. The full-app spec `amble-header-command.spec.ts` remains unqualified:
its isolated browser stayed at Connecting before the workspace/header mounted. The
separate provenance audit reports 45 unreconciled files in the shared worktree, including
the already-modified workspace screen; this is not release-source acceptance. Evidence:
root `output/header-command-20260914-r0dwmT`. Installed clients were not rebuilt or replaced.

The workspace header's Previews menu row opens the Run and switch previews picker; the
Studio preview rail does not carry its own, so one place owns selection.
Mobile includes the picker in Previews and tools. Each named entry chooses either a browser
app service with a responsive/fixed screen size, or an existing desktop app command.
Desktop & Mobile is the initial set;
Edit set and New set save project display preferences on this device, scoped by host and
project. No command, credential, URL or local development pairing is stored in a set.
The editor uses the same size for its fields, selectors and actions: `sm` on desktop,
`md` on compact layouts. The Script/Both/Native layout switch uses the toolbar's `xs`
tier on desktop and retains `md` touch targets in compact layouts.

Sheet subtitles are caller-owned React nodes: use themed `Text`, not a bare string,
so native text rules and theme colors both apply. The picker header has a focused
browser regression for its visible secondary text and typography.

`targets/index.tsx` owns the picker and editor. Its bounded browser launch action delegates to
`startProjectPreview`, reuses each service, waits for health, and opens the set without
stopping other services. Cancel, workspace changes and unmount suppress later starts and
selection. Existing service controls retain restart, stop, command output and terminals.
`open-preview.ts` uses the workspace layout and browser stores to retain a distinct tab
per entry, including two sizes of the same app. Named tabs retain URL/history when
switching. Private viewers restore the saved dimensions after their lease is acquired.

Desktop targets delegate to the existing `startWorkspaceScript` command lifecycle after
rechecking type and running status. They never enter the browser opener. Local Electron
clients can launch them in the app's own window; phones and remote clients skip these
targets when running a set. The host still enforces normal command authorization.

AmbleCode's root `desktop` command launches the real Electron host with `--preview`; `mobile`
is the browser client used by Mobile. The launcher attaches to the executing host's
home (or the saved development selection when launched directly), requires existing
configuration, retains a separate Chromium profile and uses a separate Metro port. It
does not overwrite the normal launch selection. Browser guests keep their existing
restricted bridge. Unedited saved generated defaults upgrade to this pair; customized
sets remain unchanged and can select their view type in Edit set.

AmbleCode's isolated startup menu uses `backend-test` with `mobile-test` for the
shared web/phone renderer and `desktop-test` for the Electron presentation overlay
(Browser and Studio panes) on the same test host. The backend watches source
changes and reuses the disposable test home, retaining identity, pairings and
edited fixtures. The home contains Harbor Kitchen, Restaurant Demo, Phone Test App
and mock conversations, plus a Feature playground with representative review,
child-agent, Git and paused-schedule data. The existing local bootstrap connects
the browser to the test host without manual pairing. Scenario installation is
additive and later launches preserve edits and deletions. Details and validation:
[sample data](../../../../../../docs/implementation/mobile-test-fixtures-20261015.md).
Reset is an explicit `pnpm dev:validate:reset`
operation after stopping the watcher. `mobile-test` uses Metro port 8089; choose
viewport sizes without running the former duplicate `desktop-test-2`/`desktop-test-3`
services. `android-test` retains its separate native launch path, and the real
development Electron client remains available through `pnpm dev:validate:desktop`;
both open outside Studio. `landing` retains the site's own preview.
The Preview picker offers a `Test views` set for the available test browser services.
Choosing one starts `backend-test` when needed and opens the service in Studio;
starting a script from an agent or terminal only starts its process. Custom saved
sets are retained; use Edit set to retarget removed service names to `mobile-test`
or `desktop-test` while keeping their names and viewports. Other projects keep their
own script sets.

Phones run the browser services in the chosen set and present the Mobile entry when present
at the phone's natural size. An explicit service switch closes the previous developer viewer and obtains the
new target's normal host authorization; app-only viewers cannot be replaced this way.
Native rendering and service-switch acceptance still require a rebuilt physical-device run.

## Viewport screenshots for AI drafts

The existing Screenshot control attaches the app viewport on click/tap and enters
direct selection after a 500 ms hold, without an introductory dialog. Cancel and
Attach share one row; Attach becomes available after a selection. There is no
Select all action. Native preview toolbars share the
same action owner; the mobile tools Screenshot row also accepts a hold through
its existing Crop screenshot handler. Screenshot labels and hints are unchanged. A hold
does not also attach the full image. Cancelling leaves the draft alone, and
retiring a source or hiding its panel cancels pending crop work. See the
[retention and validation record](../../../../../../docs/implementation/screenshot-click-hold-20261016.md).

Studio's Screenshot action captures only its owned browser guest viewport through
the existing Electron capture boundary. Android's native Preview settings includes
"Attach screenshot to AI draft" for owner/developer viewers. It draws the WebView
viewport (excluding native chrome), bounds the image to 2048 pixels per dimension,
and transfers a bounded JPEG through a private temporary cache file. The broker
validates the filename, containment, byte limit, viewer identity and workspace-tools
permission, then deletes the temporary file. No page-facing bridge or screen-capture
permission is added. App-only viewers do not receive agent access through this action.

`attachViewportScreenshot` persists the image through the normal attachment store
and appends it to the selected agent/draft, preserving existing text and attachments.
It creates an unsent draft if no recipient is unambiguous. The composer owns preview,
removal and eventual Send; capture does not invoke a provider or send a message.
Attaching focuses the recipient's existing tab without moving it, adding a split
or resizing the layout. If a new draft is needed, it opens in the current pane.
This applies to desktop Script and Native previews and the compact capture flow.
Workspace changes cancel pending attachment/focus and remove an uncommitted image.
Native screenshot requests use the existing authorized workspace event boundary;
they are never diagnostic telemetry.

The mobile Previews and tools sheet exposes Screenshot, Crop screenshot and
Preview errors. On Android, Screenshot and Crop ask the admitted viewer for a live
capture through the platform bridge (`capturePreviewViewport`, which posts the
broker's `CAPTURE` command) and `canCapturePreviewViewport` hides both rows where no
capture path exists. On iOS the viewer is a modal that leaves for the sheet, so the
coordinator takes the snapshot while it is still visible and emits a `capture`
workspace request; `preview-capture.ts` holds that image for the same workspace and
the rows Attach or Crop it. `screenshot-mode.ts` records whether a live requester
wants a direct attach or the crop editor, and a capture started from native chrome
with no request still attaches directly.
`ScreenshotCropSheet` drags a selection in displayed-image coordinates, scales it with
the pure helpers in `screenshot-crop.ts`, crops through `expo-image-manipulator`
(native) or a canvas (web), then attaches the crop through the same
`attachViewportScreenshot` draft/attachment path. `PreviewErrorCodes` reads the bounded
local copy of warning/error diagnostics added in `client-preview`, explains each code
and appends the formatted list to the same agent draft with `attachAgentNote`. Both
notes and images remain unsent drafts; the composer owns Send.

Focused capture, draft, button and native boundary tests cover failure/retry, draft
preservation, cancellation and app-only denial. Android Java compilation passes.

## Project test runs

Studio's Tests action (`tests-button.tsx`) reads the workspace's `package.json` through
the authorized file gateway, detects the declared `test` script (`detect.ts` rejects a
missing, empty, placeholder or malformed script), and starts `npm test` in a new terminal
named `Tests` (`run.ts`). The daemon owns the process and the terminal lifecycle; the
created terminal is upserted into the workspace terminal list, where the existing controls
stream its output and stop it. The action stays disabled until the host connection and
workspace directory are known, and a daemon refusal surfaces as a fixed failure toast
instead of a dead terminal. Declared-test _result_ parsing and browser console capture for
web previews remain open.
Installed-app rebuild and physical screenshot/composer verification remain pending.
The iOS viewer uses the shared transport and now snapshots its own viewport for the
"Attach screenshot to AI draft" action and for the tools sheet; its capture bounds and
size match Android, but physical iPhone capture still needs rebuilt-device evidence.

Starting an app service from workspace controls uses `startProjectPreview`: it starts
the configured backend/api/server companion before the selected frontend, reuses running
services, and requires both services to be healthy before opening Studio. Newly started
service terminals remain background tabs. Failure leaves recovery available; Stop, restart,
workspace changes and unmount cancel pending opening and later starts without killing
unrelated running services. Opening
an already running service also retains its terminal without selecting it. Explicit
View terminal actions and non-service command scripts still select the terminal.
The existing workspace layout store owns background tab insertion and Studio focus;
no extra terminal process is created. Readiness polling expires after 60 seconds with
a diagnostic. Focused component and startup-helper tests cover this sequence; the updated
desktop and Android acceptance scripts still require an authorized assembled run.
`launch/index.ts` exposes the UI-free startup entry so workspace controls do not import
the toolbar that composes them. The root entry retains its existing exports.

The desktop Studio side pane uses the ordinary workspace tab row and its New tab
menu for agents, files, and app previews. The single Preview entry opens the
unified preview tab on the Script/Native/Both chooser without starting anything.
Web Open preview actions, including New workspace's Open preview action, use
`openDeferredPreview` on local and remote hosts. Opening, selecting a script, or
switching to Native does not start an app. Start preview and Start native preview
retain their explicit lifecycle owners, cancellation and retry. An explicit Script
start opens the local guest or the selected host's authorized private viewer as
appropriate. `launchWorkspacePreview` remains the start-then-open path for native
app launches and the header's Open app action. The header's Open app action keeps
reusing an existing panel. The redundant Agent/Files
header was removed; pane retention, draft state, and corner-preview space ownership are
unchanged.

`setup.tsx` is the public UI entry. Project settings mounts it for an empty script draft;
the settings form's host/project/revision key controls its lifetime. It only reads proposals
through the capability-gated client and returns script drafts on explicit acceptance.
The existing form owns conflict detection and saving. No process or transport is owned here.

Workspace creation no longer contains a preview branch. On native phones, `MobileDevelopmentIndicator`
is mounted in the workspace top bar. Its explicit action prepares the registered project when it
has no app service, starts the selected workspace service, waits for health, and opens the normal
developer app viewer with Library/Agent/App navigation. The native app opens in the full-screen
presentation by default; its controls can reveal Back and Forward page history without changing
the viewer or restarting the service. Existing services are reused and no process is started while the workspace is being
created.

Changing projects unmounts the proposal UI. Async reads never apply drafts automatically;
the user must act on the rendered proposal. Adding scripts elsewhere removes this empty-draft
setup surface, and the parent refuses to replace a nonempty script draft.

Verification: `pnpm foundation:test:preview-ui` from the repository root runs two focused
Playwright tests against an isolated real daemon. Provider execution and plugins are disabled.
The first cold Windows run needed longer Metro warmup; the runner allows five minutes while
retaining the real status and bundle checks. Chromium headless-shell revision 1208 was
installed using the foundation's pinned Playwright CLI. No manual browser-version override.

The tests prove draft preservation, no writes before Save, persisted service configuration,
and invalid-port error/retry UI. They do not cover native devices, stale-save conflicts during
preview setup, transport disconnects, every framework, or authenticated remote viewing.
Strings are currently English; localization remains part of release preparation.

## Launch readiness and cancellation

`startup.ts` sequences the existing workspace service owner. It validates the selected
preview service and any explicit port before starting companion services, checks every required service
for failure before waiting for health, and suppresses progress after cancellation. A removed
service requires configuration review. Host list/start errors use fixed recovery messages
instead of forwarding arbitrary host error text into the launch UI. Cancellation does not
stop shared services that have already started.

Configured services without a fixed port use the existing host allocation at startup.
Readiness waits for the allocated port before opening the viewer; a null port on a stopped
service is not missing configuration. Mobile Apps selection also retains these services.

The focused `startup.test.ts` regressions cover missing targets, backend warmup hiding a
frontend failure, cancellation during startup, and host-error disclosure. Physical preview
acceptance and the wider V1 queue are tracked in the root
`plans/foundation-functional-parity/v1-execution.md`.

### Backend sharing mode

A project declares how connected clients share its backend with `preview.backendMode` in
`amble.json` or `paseo.json`: `shared` (default) runs one app service every client attaches to
concurrently; `per-client` gets each viewer its own runtime instance. The host projects the
mode onto each service's `WorkspaceScriptPayload` (`backendMode`), omitting it for shared
projects. When the host advertises `previewPerClientInstances`, every open path routes a
`per-client` app to the authenticated private viewer instead of the shared service:
`launchWorkspacePreview` (header, new-workspace Build), the phone
`MobileDevelopmentIndicator`, the scripts menu (`onOpenPerClientPreview`), preview sets
(`targets/run.ts` + `targets/open.ts`), and the deferred Studio pane
(`desktop/browser/panel.tsx` opens the remote session after explicit Start preview). The host
starts or reuses that client's own instance and stops it when the last viewer for it goes
away. `startProjectPreview` still refuses a `per-client` service with
`PREVIEW_INSTANCE_UNSUPPORTED`, so any path that only knows how to start the one shared
service (custom-app step runner) fails closed rather than silently sharing a backend.
Project settings exposes the choice; `project-config-form.ts` owns the draft round-trip and
keeps unknown `preview` fields.

An instance runs the project's frontend and its `backend`/`api`/`server` companion as fresh
processes on ports allocated for that viewer, with `PASEO_SERVICE_<NAME>_PORT`/`_URL`
pointed at its own backend over loopback. Isolation is therefore real only for apps that
derive their API origin from the injected environment; an app with a hard-coded shared
backend URL still reaches the shared backend. The instance bypasses the workspace-scripts
runtime store and service proxy, so it never appears as a workspace service or in the
scripts list.

## Project apps and Remote Desktop

Project scripts and preview sets remain in the workspace Scripts and
Run and switch previews controls. Those controls keep the existing command
runner, shared/per-client preview opener, native command behavior, Studio tabs
and full-screen presentation lifecycle.

As of 2026-10-02, Remote Desktop opens computer screens and saved streamable apps
directly (ADR-0047). It no longer mounts `local-targeted/`, whose older chooser
source and model tests are retained without an active product entry. The
ADR-0040 shortcut that automatically presented an open project preview when
entering Remote Desktop is retired. Existing preview tabs, saved sets and
running scripts are not changed by the entry correction.

## Studio presentation

Corner Studio resolves its side pane inside its own workspace layout, using the
existing pane metadata. Hidden or absent side panes fall back to the source pane;
workspace and pane resizing refresh the portal bounds. The same tab and viewer
keep their existing docking, full-screen and draft owners. See the
[anchor repair record](../../../../../../docs/implementation/studio-corner-anchor-20261023.md)
for validation status and browser/installed evidence limits.

Hidden preview frames inherit retained-panel activity and hide their root portal
until ordinary pane bounds are positive. The frame clips its controls to its own
bounds, so an inactive or zero-sized preview cannot paint over the sidebar.
The guest, controls and drafts stay mounted; fullscreen and corner presentation
keep their existing behavior. See the
[overlap regression record](../../../../../../docs/implementation/preview-controls-overlap-20261006.md).

The public index composes workspace browser tabs, viewport controls and the Agent/Files
side panel. Code selection keeps the existing browser panel in a stable presentation
portal below the right panel; expansion restores its center bounds. Expanded previews fill
the available area when Responsive is selected; fixed device sizes scale to fit while
retaining their logical viewport.
Compact presentation follows the viewport, not the platform. At phone widths the shared
modal sheets (quick app launcher, Previews and tools, preview sets) present as bottom
sheets in a preview webview and in a plain browser, matching the phone build; changing
the device size across the 720-pixel compact breakpoint switches the presentation on the
fly. The Electron host renderer is the exception: its `webOverlay` sheets keep the
centered overlay card at any width, because resident preview guests paint above app
content and the card is the surface that covers them.
Desktop uses mouse actions and Escape; edge swipes belong only to the native mobile viewer. The browser store, retained panel host and resident guest own
state and lifecycle; presentation creates no additional viewer or agent.

Run `node scripts/verify-paseo-studio-layout.mjs` from the repository root after the
Electron export. The focused provider-free test checks real input, file navigation,
layout, hot reload and retained document/draft state.

The Amble toolbar omits the address input for Studio previews. The device-size list includes
Custom, which reveals width/height fields and Apply size in the same wrapping toolbar;
choosing a preset hides them. The regular browser header and expanded preview header keep
all controls in one row when their pane has enough room. Narrow panes wrap the controls
at their readable widths, preserving the custom draft as the pane resizes. Rotation is an
accessible icon beside the selector, disabled for Responsive. The fields and Apply size
use the compact 32-point row tier on desktop, with inline labels and 80-point inputs;
compact touch layouts retain stacked labels and 44-point controls. Ordinary browser tabs
keep a readable address input. See [the compact sizing record](../../../../../../docs/implementation/preview-size-compact-20261017.md)
and [the original layout verification](../../../../../../docs/implementation/preview-size-row-20261009.md).
Selection lives in the workspace header, not the preview rail, so a set cannot be chosen
from two places. Check preview sits in the rail's Browser tools menu and opens a read-only
verification sheet.
Existing named browser sessions retain their URL/history when revisited; native desktop

targets use the existing host command path. `dimensions.tsx` owns size-picker presentation
through the feature's public entry. The browser still supplies its preset catalog and owns
viewport persistence, guest layout and system safe areas. The same picker is available in
the expanded header; chrome grows only when the available width requires wrapping.
These are ordinary product controls, not development-only features;
browser layouts do not emulate native APIs. Installed-client acceptance remains separate
from the focused picker and controller browser regressions.
Desktop preview controls keep Back and Forward visible at narrow and expanded sizes,
using the current guest's navigation history and disabling each action when unavailable.
These controls live in the Electron preview header, including an always-visible header
when expanded. Native phone controls are unchanged.

Dimensions checks (2026-09-14): five focused browser cases cover 320/1024px layout,
custom selection/apply, invalid-input recovery, rotation and browser draft isolation.
The browser harness substitutes native icon components; these checks do not establish
installed-Electron or physical-device acceptance. Source/type/lint/root-gate receipts are
tracked in root `output/preview-dimensions-20260914-7aepi2`. Installed builds are unchanged.

Agent/Files use an underline selection in the dock; Checks is an icon action in the Studio/source
header. Services, command editing, repair and expansion reuse existing owners. `useAppDiagnosis` is the shared mobile/desktop
repair action and guards asynchronous completion against workspace changes. The toolbar diagnosis button only fills a message box and never sends it; "Ask agent to fix" a script still sends. The product-navigation
module owns mobile tools composition; native viewing and authorized resume remain in client-preview.

### Additional display sizes

The desktop Studio device picker includes iPhone Duo outer (466 × 678) and inner
(890 × 626) layouts alongside the existing iPhone presets. The owner's Duo request
refers to Apple's folding iPhone; these replace the mistaken Surface Duo presets.
Both Duo names visibly say “approx.”: the sizes are estimates from
[Apple's published physical resolutions](https://www.apple.com/iphone-duo/specs/)
(1398 × 2034 outer, 2670 × 1878 inner in landscape), divided by an assumed 3× scale.
Apple's logical viewport dimensions and scale were not verified as of 2026-09-12;
confirm them with official SDK/device evidence before removing the approximation.

Apple Watch 40mm (162 × 197) and 44mm (184 × 224) layouts remain. These use logical
points as CSS pixels, following
[Apple's Series 4 design guidance](https://developer.apple.com/videos/play/tech-talks/802/).
Selection, custom dimensions and rotation reuse the existing browser viewport owner.
Saved dimensions remain intact, including any sizes selected using the old Duo entries.

These are rectangular browser layout previews. The established iPhone presets reserve
their status-bar and home-indicator safe areas so ordinary app content is shown in the
usable viewport. They do not emulate watchOS or iOS behavior, fold transitions, every
reserved camera/folding region or native device APIs,
or install Amble on those devices. Apple's
[iPhone Duo design guidance](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo)
calls for adaptive layouts across displays and reserved regions. Native companion
support and device acceptance remain separate from these viewport presets.

### Workspace detail overlays

Desktop workspace hover cards use the shared web overlay root above resident
preview guests. Their project name, host and copyable directory remain visible
and clickable without hiding, reloading or replacing the app preview. The card
retains the existing pointer safe zone and closes when leaving it. Browser hit
testing covers an overlapping iframe; installed Electron acceptance is separate.

One **Preview** entry on web/Electron offers **Script**, **Both**, and **Native** in
stopped and running states. Before a person chooses, service scripts and declared
Expo/React Native dependencies determine the layout. Detection reads only
workspace package.json through the existing authorized file gateway; it never
executes app.config.js, and late reads cannot change another workspace. Script is
the loading fallback, while legacy native tabs fall back to Native. The optional
previewLayout field is written only for a user choice; old previewMode choices
still restore their single side. Every option remains available to override detection.

Both shows the independent Script and Native surfaces side by side on wide screens,
with each surface's existing toolbar. Compact Both uses a Script/Native sub-switch.
A side mounts on its first visible use and stays in a stable RetainedPanel across
layout and width changes. Hidden sides inherit inactivity from the enclosing tab;
native polling and input pause. Native identities and script guests are allocated
once and retained, including nativeSelected ownership on legacy hosts. The
presentation gate and close path still collectPreviewTabResources: closing a tab
releases its resources, while switching layout preserves apps and drafts.

The start screen's Script picker lists service scripts, running status and the
device-local default. Picking, Make default and Clear never start a script. The
validated default-script store uses the same host/project key as preview sets;
its storage name is amble-preview-default-script-v1. A removed default is explained
and falls back to ordinary service selection. Starting a script when no default
is saved saves its name for the project on this device. An explicitly named tab
service keeps its own selection; changing the device default does not transfer
that tab's lifecycle controls to another app.

A deferred Preview waits for explicit Start preview, including when its device
default resolves immediately. Native inspection and target selection also wait for
Start native preview. Restoring a stopped tab or switching sides never starts an app.
The existing optional component autoStart interface and saved autoStarted flags remain
compatible; workspace preview composition does not request automatic startup.
Remote/per-client Script targets open their authorized viewer only after Start and
retain their existing lifecycle owners. Cancel withdraws the Script startup attempt through isActive and leaves
already-started services with their existing owner; Start preview remains the retry.
Progress uses plain status words and failures lead with recovery guidance, followed
by the quieter diagnostic code. Empty projects link to existing Project settings
and can reveal Native when detected.

Phones keep their existing native viewer, native-only sheet and simulator-tab
behavior. Native clients do not perform this web layout detection or auto-start.
Hosts advertising nativePreviewTabs retain one opaque native identity per screen,
with independent target, lifecycle and viewer ownership. Closing a tab releases
only its reservation; legacy sheets retain the single-screen fallback. The host's
eight-resource limit and all project/device authorization remain unchanged. See the
[independent-screen record](../../../../../../../docs/implementation/native-preview-tabs-20261001.md)
for existing ownership and installed acceptance limits, and the
[current source handoff](../../../../../../docs/implementation/preview-autostart-20261002.md)
for that earlier feature's retention map and outstanding focused acceptance.
The [October 5 chooser record](../../../../../../docs/releases/history/2026-10-05-preview-chooser.md)
supersedes its automatic-start behavior and records current verification.

## Built apps in Previews

The picker composes Development and Built apps through `targets/sources.tsx`.
Built apps reuses the local-publish public panel and a retained model; its build,
history, recovery and destructive guards remain with that owner. Publishing
capability and permission gate management. Owners and approved developers can
test a ready selected build from Share app's Preview selected app action.
`viewing/index.ts` exposes the UI-free exact opener without importing the picker.
See the [selection record](../../../../../../docs/implementation/viewer-app-choice-20261003.md).

Built apps is the first, recommended category and the initial category when
supported and permitted. Development remains reachable beside it. Switching or
dismissing the picker preserves both owners' state and never runs a build.

## Guided review controls (v0.1.6 source)

Both Full and Simplified retain the same chooser through the Previews row in
the workspace header menu, without the Try app or selected-source/status toolbar
labels.
Screenshot, help, stop and expansion
retain their existing owners. Tests and Start commands share Development tools in
Guided; the toolbar owns the test action's pending request guard outside the
disclosure, retaining it when closed and across experience-mode changes.
Developer sees the controls directly. Native previews retain their separate toolbar
and lifecycle. Fresh browser/runtime verification is pending the resource window;
see the [Guided record](../../../../../../docs/implementation/guided-beginner-experience-v017-20261004.md).

## Retained preview countdown — 2026-10-07

The optional idle countdown stops ticking when either the session or an inherited
retained panel is hidden. Revealing it reads the current clock without reopening
the viewer. Lease/status polling, denial handling and revocation retain their
one-second cadence while hidden. Browser regressions cover both visibility owners
and hidden revocation; no measured performance improvement is claimed. See the
[audit repair record](../../../../../../docs/testing/audit-followup-repairs-20261007.md).

## Agent view focus (2026-10-16 source)

The opt-in `list_view_targets`/`focus_view` tools can reveal an existing Electron
workspace browser tab. Discovery returns its `browserId`; an agent may navigate
to HTTP(S) or scroll a reference from a fresh `browser_snapshot`, then reveal that
exact tab through the existing layout/router owners. The handler rechecks guest
workspace scope and suppresses late reveal after connection, route or tab changes.
Setup, start/stop, Share app, screenshots and drafts retain their existing owners.
Native app and hosted rendered previews are not targets in this feature. See the
[implementation and validation record](../../../../../../docs/implementation/agent-view-focus-20261016.md).

## Preview and service terminal tabs (2026-10-20 source)

Shared preview starts open the app as an ordinary tab in the focused pane on
noncompact web/Electron layouts. The frontend/companion terminals open as
background tabs in the preview's pane, and the website stays selected. Conversation
tabs are never moved out of that pane. Later terminals reuse that tab row instead
of creating another pane.
The internal `terminal-placement.ts` adapter opens/reuses/moves tabs through the
existing layout owner and preserves source selection and workspace focus.
Compact/native presentations are unchanged. See the
[split record](../../../../../../docs/implementation/preview-terminal-split-20261020.md).

`startProjectPreview` optionally reports new, running and late terminal IDs once
per shared startup; existing started-service and frontend-only callbacks retain
their contracts. Start app, preview targets, explicit launches and Guided commands
compose this adapter. Desktop commands retain their existing process owner.
Start preview first reports pending terminal IDs through the existing pane
context and workspace terminal owner so list refresh cannot prune the new tab.

Studio no longer forces an app/agent split; it opens like other workspace tabs.
Compact/native presentation, per-client private viewers and app-only scope retain
their owners. No protocol, process, permission or migration-stage changes occur.
The split-and-tab-row placement passes all 11 open-preview browser cases, scoped
lint/format and App/config types. Full-workspace Playwright geometry for the
restored split remains separate acceptance. See the current
[split record](../../../../../../docs/implementation/preview-terminal-split-20261020.md);
the earlier
[retention and validation record](../../../../../../docs/implementation/preview-terminal-placement-20261017.md)
documents the original tab-row behavior and its evidence.
