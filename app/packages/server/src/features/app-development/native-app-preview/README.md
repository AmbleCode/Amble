# Native app preview

Public entry: `@getpaseo/server/native-app-preview`.

Flutter, runtime console, timeline and continuous connected updates have focused
coordinator verification in the [run receipt](../../../../../../output/capmac-development-workflows/validation-2026-10-24T05-59-15-475Z/receipt.json): native observations recorded
469 passing tests plus a resolved affected-file rerun of 3 tests, Flutter 94, and the
corrected shared browser batch 10 tests. Earlier failures remain in the receipt. Full
app/server type gates and installed Mac/SDK/device acceptance remain incomplete; see the
[development record](../../../../../../docs/implementation/capmac-development-workflows-20261024.md).

Tool probes that fail or time out retain discovered targets and report missing
prerequisites. Cancellation, command bounds and cleanup failures still abort.
Successful stop releases its originating workspace reservation after disposal.
The host resource signal also lets the control session discard disposed controls
after workspace/project mutation; only explicit inspection reopens them.
The client permits 120 seconds for inspect/start and retains 30 seconds otherwise.
See the [October 1 recovery record](../../../../../../docs/implementation/native-preview-tool-probes-20261001.md)
for the recovery regressions, installed-host Android lifecycle evidence, and
remaining desktop-viewer/phone acceptance.

This feature owns bounded Swift/iOS, Kotlin/Android and opt-in Flutter discovery, host
prerequisite inspection, build/launch adapters and simulator lifecycle composition. It is integrated
with the existing workspace host, control session and authenticated client-preview channel;
paired-client qualification remains a separate acceptance gate.
It composes with `app-preview`: ordinary preview inspection reports
native targets while retaining its existing web/static classification and workspace
lifecycle. The CLI entry is:

```sh
amble-foundation preview native-status /path/to/project --json
```

Discovery recognizes root or nested `android/settings.gradle(.kts)` projects and root or
nested `ios/*.xcodeproj`/`*.xcworkspace` projects. It prefers an Xcode workspace when both
forms exist, bounds directory reads, rejects linked native directories, and never evaluates
Gradle, Xcode, package-manager, or project scripts.

Toolchain inspection is injected through `NativeHostOperations`. Android checks a project
Gradle wrapper, Java and its compiler, SDK component inventory, ADB, the emulator, and an
emulator/AVD target. Component presence does not validate the selected project's
Gradle/JDK/SDK/system-image compatibility. iOS fails closed outside macOS and checks Xcode,
first-launch setup, `simctl`, and an explicitly available iPhone Simulator.
Physical devices deliberately do not satisfy simulator readiness. The bounded `devices`
native-preview action reports only installed iOS Simulator destinations on macOS and
Android AVDs/running emulators on any host, so the app can list connected computers'
targets without adding a port, token or physical-device path. Setup actions distinguish
vendor/OS decisions, such as accepting the Android SDK license or installing Xcode, from
Amble-managed installation work that has verified release pins.

watchOS discovery is offered through `nativeWatchPreview` and `includeWatchos`, on
by default; `LYRE_NATIVE_WATCH_PREVIEW=0` on the Mac turns it off. It reuses the Apple
adapter and frame owner, classifies the exact shared runnable's bounded project
metadata, and creates a disposable Watch/iPhone simulator pair. A Watch takes taps,
swipes and the Digital Crown through the same XCTest helper, built for the watch
simulator; it takes no typing or rotation, and if the helper cannot start the picture
still shows. Default inventory and Expo generation retain their previous contracts.
See [watch development and pending acceptance](../../../../../docs/watchos.md)
and [ADR-0080](../../../../../../docs/adr/0080-negotiated-watch-simulator-preview.md).

Experimental Wear OS discovery uses independent `nativeWearPreview` / `includeWearos`
negotiation under the same disabled-by-default host switch. It uses installed
matching-ABI Wear SDK images and small/large round or square AVD profiles through
the Android owner. Root watch-manifest features are inspected passively; Gradle
selection restrictions still apply. Watch target IDs bind module, variant, app,
image, ABI and shape. Missing images never fall back to a phone emulator. Initial
viewing is view-only and has no native or paired-client acceptance yet. See the
[Wear source and retained companion assignment](../../../../../../docs/implementation/wearos-remote-preview-20261017.md).

The Expo CLI is found as Node finds it, from the app folder upward, so a hoisted monorepo
install counts. It never comes from outside the app's repository (or package workspace).

Expo package metadata is inspected passively. Hosts advertising `nativeProjectSetup`
offer an explicit, workspace-authorized preparation action for a missing iOS or Android
folder. It runs only the project's installed Expo CLI, preserves existing native folders,
never uses `--clean`, owns cancellation, and requires a discoverable generated project
before reporting completion. Native launches and generation cannot overlap. Negotiated
Live/Bundled launches require an existing native project and leave generation to this
explicit action. Omitted legacy launch requests retain their previous prebuild and
iOS pod preparation path through the dated compatibility branch.
See the [repair and research record](../../../../../../docs/implementation/native-preview-fix-20261001.md)
for supported generated templates, compatibility, licenses and acceptance limits.

`android-adapter.ts` builds an explicit debug module through the project wrapper and reads
selected AGP output metadata. Every ADB operation uses the leased serial; the injected
target owner must create/boot, verify and release only its Amble-owned emulator. Flavor
metadata paths must be explicit. Split APKs and arbitrary module-directory mappings remain
unsupported. Negotiated Expo Live mode uses Debug and the owned loopback Metro;
Bundled mode includes JavaScript in the native app. Ordinary Android projects retain
Debug. `ios-adapter.ts` uses an explicit scheme, Debug
configuration (Release for bundled Expo), simulator UUID
and signing-disabled build. Its injected artifact gateway validates Xcode's application
output; its simulator lease owns install, launch and cleanup. These internal host APIs
require previously authorized project/target selection; they are not remote endpoints.
Live JavaScript/assets use Metro's update path. Native changes rebuild the selected
lease; Metro/Babel/environment changes restart the owned packager. Expo configuration
and dependency changes require explicit project preparation rather than compiling stale
native configuration. Existing native folders and dependencies are preserved. Requests
omitting the negotiated mode retain their previous behavior. The authored XCTest
sources are staged from packed resources into the digest-pinned physical cache before
Xcode runs; no native tool receives an ASAR working directory.

`runNativeCommand` uses the existing `utils/project-process.ts` process-tree owner,
with an explicit environment, cancellation, timeout and output limits. It awaits tree
cleanup even after normal command exit. Output is internal parser input, never a public
diagnostic. Workspace/session owners retain project identity and authorization.

Hosts advertise `nativePreviewLiveUpdates`, `nativeBuildDiagnostics`,
`nativeRuntimeConsole`, `nativeBuildTimeline` and `nativeFlutter` independently.
Compiler diagnostics remain fixed classifications with source locations admitted through
the project filesystem gateway. Runtime console and timeline fields require their own
top-level `includeRuntimeConsole` / `includeBuildTimeline` request opt-ins; diagnostics
permission does not enable either one. Omitted flags retain the previous response shape.

`runtime-console.ts` receives internal exact-app output and publishes at most 128 safe
records: fixed classifications, levels, host timestamps, occurrence counts and admitted
project-relative stack locations. Raw application text, arbitrary log messages, source
excerpts and private paths are not exposed. The UI states this detail limit. Android pins
the leased serial, application PID and process identity; iOS uses supported public
`simctl launch --console-pty` streams or reports console unavailable while retaining the
ordinary app launch. General device logs and helper/probe output are not an app console.

`build-timeline.ts` records actual driver step starts, ends, skips and failures using host
wall/monotonic clocks. It retains one bounded previous attempt, with target/revision
context; it does not infer progress percentages from log volume. Driver observations are
optional `NativeLaunchObservations`; platform and Flutter adapters feed the same owner.
`read_native_build_status` reads only its actual caller's authorized workspace snapshots.
Its optional observation flags expose the same safe data, start no preview and add no
process, observer or app keepalive.

Connected source sync composes the same native workspace owner through its mutation
reservation, so applying files cannot overlap an active build or project preparation.
`acquireSourceMutation(workspaceId, signal, {waitForIdleMs})` permits a bounded 1..90000 ms
wait for negotiated automatic sync. Omitted options retain immediate BUSY behavior.
The live transfer acquires this reservation before opening its pending journal, then
rechecks authority and target revisions. The existing native source watcher waits before
capturing its next batch; coalescing does not promise exactly one build per filesystem
transaction. Running Metro sees materialized JavaScript changes through its own owner.
The [connected-build guide](../connected-build/README.md) owns transfer/recovery details.
See the [implementation and validation record](../../../../../../docs/implementation/capmac-build-workflows-20261023.md)
for prior-cohort evidence. The
[development workflow record](../../../../../../docs/implementation/capmac-development-workflows-20261024.md)
tracks the six new workflows, passing focused checks and remaining acceptance limits.

## Flutter development

`createSystemNativePreviewDriver` composes `createFlutterPreviewDriver` around the
existing native/Expo driver. Only negotiated `nativeFlutter` requests carrying
`includeFlutter:true` expose Flutter targets or `framework:'flutter'`. Omitted requests
delegate to the existing inventory and launch paths. This addition supports Debug/live
Android and iOS development, not a new Flutter release/export pipeline.

`flutter-project.ts` and `inspectFlutterReadiness` inspect bounded project and installed
SDK/package/native preparation evidence without running Flutter during discovery.
Missing SDK, engine cache, packages, Pods or native configuration stays explicit setup;
launch does not run `pub get`, `precache`, `upgrade`, `create` or an SDK download.
The runner invokes the installed Dart/flutter_tools snapshot with `run --machine --debug
--no-pub`, binds machine acknowledgements to the exact leased device/app, and owns process
and stream cleanup. Flutter uses the existing emulator/simulator capture, input and grants.

The existing source watcher calls optional driver `classifyChange` and running
`applyChanges(batch,signal)` / `reload(mode,signal)` hooks. Dart/assets can hot reload;
incompatible changes can require restart, rebuild or explicit preparation. A failed reload
does not turn a healthy retained app into a successful new build. No second watcher or
peer-supplied VM URL is introduced.

Host-injected Flutter storage hooks retain normal configured caches on generic hosts.
Enrolled hosts supply admitted external build/cache/temp paths and the checked launcher
prefix; its workspace must canonically equal the selected source root. Flutter and its
input-helper build use that same storage/launcher owner. An invalid/unreadable enrollment or unavailable enrolled
volume is unavailable, with no internal fallback. Source implementation and fixtures do
not establish installed SDK, simulator or paired-client acceptance.

`interaction.ts` validates session/grant identity, independent monotonic input and frame
sequences, live authorization and lease cancellation. Its caller must supply a fresh,
unpredictable session ID per admission, authenticated device identity and live grant lookup.
It authorizes before parsing and aborts on authority loss. It does not send frames or inject
input. Admission, byte limits before parsing, decoding, backpressure and helper teardown
are composed by the existing workspace host/control session and client-preview channel.

`viewer-authorization.ts` is the authority for who may watch or drive a native target, and
it is per-frame. The app-only family resolves through
`client-preview/access.ts` `allowsNative`, which matches a preview grant device by exact
device id, workspace/script target, project, native target and level. The owner/developer
family (`remote:<principalId>`) does not exist in that store, so
`owner-native-authority.ts` decides it. An Owner's live pairing is admitted without a
grant. Every other host pairing needs an entry in a bounded `nativePreviewGrants` list on the owner pairing record naming the project, workspace,
native target and `view`/`control` level. The grant narrows workspace permission and
never replaces it — the live record must also be non-revoked, still hold
`workspace.read` and `workspace.write`, and still hold the project when the pairing is
project-scoped. Nothing is cached, so a revoked pairing, withdrawn permission, removed
membership or removed grant stops the next frame. See
[ADR-0038](../../../../../../docs/adr/0038-native-preview-requires-an-explicit-grant.md);
Viewers and retired Developer records are denied until that exact target is granted.
A refused grant request must be rejected before the pairing-store transaction opens: that
store treats an unrecognised denial code as corruption and blocks itself.
The paired native channel advertises v4 to report the host idle deadline and accept an
explicit Keep running request on the current target lease. View-only grants may keep
their shared app running without receiving input authority; stale sequence or revoked
grant requests are denied. v2/v3 clients continue using the original strict frame/input flow.

`local-viewer.ts` supplies a separate Electron local-owner native channel mounted
on the daemon's OS IPC listener, including the secondary owner IPC listener when
the desktop daemon uses TCP for ordinary control. Its fixed
`/api/native-preview/local-owner` path rejects TCP peers, browser Origins and
host identity mismatch before WebSocket admission. Bounded native-only requests
resolve only an exact running app through `workspace-host.localOwnerChannel`;
the app lease, target and project remain checked on every frame and input.
Stopping the app or replacing its owner closes the viewer. This channel does
not change paired-device admission or grant any other operation family.

`android-interaction.ts` performs bounded exact-emulator PNG capture and scoped ADB input.
`ios-capture.ts` performs exact-simulator PNG capture; `ios-capture-system.ts` uses an owned
temporary file because the tested Xcode 27 `simctl` writes a literal `-` file despite its
stdout help text. The system adapter uses no-follow, bounded file reads and cleanup.
While the input helper runs, `xctest-capture.ts` takes frames from it instead, through public
`XCUIScreen` screenshots over the same private directory and token. On the tested Mac that
is about 90 ms against about 400 ms for `simctl`. The helper writes upright pixels. A busy,
failing or absent helper, or a frame of the wrong size, uses the `simctl` screenshot, and the
simulator ownership check still runs before and after every frame. Those two checks are the
largest part of a frame; do not cache or overlap them without an explicit decision.
Direct framebuffer capture needs Apple private frameworks (CoreSimulator, SimulatorKit),
which move with Xcode. It is used only as an optional accelerator, through the bundled
[serve-sim](https://github.com/EvanBacon/serve-sim) addon (Apache-2.0, pinned by
`packages/desktop/scripts/vendor-serve-sim.cjs`, Apple silicon only, found through
`LYRE_SERVE_SIM_DIR`). Where it is present, `serve-sim.ts` gives the iPhone, iPad, Apple Watch and
CarPlay screens live H.264 over the same video channel Android uses (about 60 fps against one
`simctl` frame per 0.4 s; `serve-sim-video.ts` converts its AVCC output to Annex-B access
units), and sends touch, swipe, rotation, Home, the Watch's buttons and the Digital Crown as HID
events, so `live-touch.ts` is not used beside it. Text and the iPhone action button stay with the
XCTest helper, which also remains the screenshot fallback. CarPlay still attaches its car and takes
its touches through baguette; serve-sim captures that display by its size. serve-sim's own web
server and token are not used. A turned iPhone or iPad keeps sending its panel's own frame shape:
the host turns the touches and the desktop viewer turns the picture. A frame of any other size ends
the video source.

**iPhone Duo.** The vendor script also builds serve-sim's guest helper (`serve-sim-duo-hid`),
which `simctl spawn` runs inside the Simulator. With it the host advertises `nativePreviewFold`,
and the panel offers Fold and Unfold: a `fold` input, under the same control grant as a touch.
`duo.ts` copies the helper and signs it ad hoc before use when the packaged one carries the
hardened runtime. Touches name the panel by its size, the unfolded screen is turned by the inner
screen's own orientation (`primary-1`), and there is no XCTest fallback for folding. The Duo
still keeps screenshots: its live video stays off until seen working on a Simulator.

**Taking control.** Xcode's Device Hub can take a Simulator's input, after which HID events are
silently dropped. With the computer's `previewSimulatorControl` setting on (the default),
`simulator-control.ts` takes it back after boot, and again when a gesture finds it gone. That
restarts the Simulator's input daemon, which closes its apps (the preview launches its app again),
and Device Hub can no longer control that Simulator. With the setting off, input goes through
XCTest while Device Hub holds it, and the panel says control may be limited.

### Live video for preview viewers

The desktop app, the phone app and the web app show an Apple Simulator as live video. A viewer asks
with native preview version 5; a host that predates it refuses that open and the viewer opens again
as before. The host answers `video: true` only for a target that declares `liveVideo` (with serve-sim
present, every Apple screen but iPhone Duo's two).
Any other target is served exactly as a screenshot viewer.

The pictures travel on the preview channel the viewer already holds (`stream-delivery.ts`), over
whichever route that channel took: LAN first, then the overlay network, then the relay. A viewer on
the same computer uses the owner IPC socket (`local-viewer.ts`), and its video open keeps the larger
screenshot records and the idle notice. Every record passes the same live lease and grant check as
a screenshot. The viewer acknowledges what it has decoded, so a slow route makes the encoder wait
and then lowers the bitrate; a relayed route is batched to send fewer messages than screenshot
polling. If the stream stops, screenshots carry on in the same session.

Decoding uses what the viewer's system already has: WebCodecs in the desktop app and in a browser
on a secure page, and the same in the system WebView on phones (`live-player-page.ts`, which loads
nothing from any server; iOS 16.4 or later). A viewer that cannot decode keeps screenshots.

Android emulators have their own live video, described above.
`ios-selection.ts` selects shared Debug schemes from bounded gateway metadata; it does
not evaluate Xcode projects or replace build-time selection validation.

`android-managed-setup.ts` installs the pinned Google command-line-tools archive only after
the host owner reviews and explicitly accepts its exact terms. The setup controller uses
the existing session/workspace disposal path and additionally requires host-management
authority. It bounds downloads, verifies the published hash and archive entries, retains
prior versions, and stores tools under Amble-owned storage. `android-sdk-catalog.ts` records
Google's stable platform 36, build-tools 36.0.0, platform-tools 37.0.1, emulator 37.1.11,
and Google APIs system-image revision 7 metadata for Windows and macOS. The official XML
publishes SHA-1 for these archives. Complete archive SHA-256 values were independently
streamed and checked against the vendor byte counts and SHA-1 in
`docs/implementation/evidence/android-managed-2026-09-23/android-sdk-archive-hashes-2026-09-23.json`; ten Mac/Windows ZIP directories
were reviewed via bounded HTTP ranges in `docs/implementation/evidence/android-managed-2026-09-23/android-zip-directory-evidence-2026-09-23.json`.
`android-sdk-packages.ts` owns the fixture-tested install and installed-verification flow
through `tool-runtime/prepareFixedArtifact`. The existing authorized setup-inspect/status/
install/cancel actions carry package review, progress, cancellation and retry without a new
remote endpoint. The selected platform, build-tools, platform-tools, emulator and Google
APIs image archives have reviewed production pins for Windows x64 and macOS x64/arm64.
Exact ZIP entry roots, package revisions, relevant PE/Mach-O CPU headers and guest-image
ABIs were checked via bounded ranges in `docs/implementation/evidence/android-managed-2026-09-23/android-selected-entry-evidence-2026-09-23.json`.
Unspecified XML host CPU alone is never treated as universal. Windows ARM64 remains
unsupported. The runtime verifies extracted roots, required regular
files, exact package revision and managed receipts before using a package.
The ARM image carries a separate `android-sdk-arm-dbt-license` and cannot use the ordinary
SDK acceptance. Existing compatible system/Android Studio JDK and SDK installations remain
usable. No JDK or SDK binary is bundled. The owner accepted a narrow direct-download
Temurin 17 decision in `docs/architecture/adr-003-android-temurin-acquisition.md`.
The pinned official Win x64/Mac x64/Mac arm64 asset metadata, exact captured GPLv2 with
Classpath Exception text, fixture-tested JDK manager, setup RPC/UI and explicit Android
build `JAVA_HOME` are in source. Production JDK offers are enabled after Windows ZIP
entry review and full direct-vendor Mac tarball hash/entry review in
`docs/implementation/evidence/android-managed-2026-09-23/temurin17-archive-entry-evidence-2026-09-23.json`. The installed check requires
both `java` and `javac` in a verified fixed artifact. No archive is bundled or mirrored.
The Amble-owned native-app inactivity clock uses two hours on Local/direct and
thirty minutes on Relay, with a warning for its last 30 seconds. Authorized scoped
input and explicit Keep running reset that exact app's clock; frame polling does
not. Security leases and background cleanup retain their separate deadlines. See
`docs/handovers/native-app-completion-2026-09-22.md` for the managed prerequisite
and installed acceptance gaps.
Installer qualification and full prerequisite automation are tracked in the evidence record.
The original metadata-only capture is `docs/implementation/evidence/android-managed-2026-09-23/android-official-package-metadata-2026-09-22.json`;
the exact Google license captures are under `docs/implementation/evidence/android-managed-2026-09-23/android-license-metadata-2026-09-22/`.
Public XCTest preparation uses the user's
Xcode and does not ship WebDriverAgent or private headers. The foundation owns production simulator
leases and publishes native previews through the product UI. Screenshot component adapters
do not establish continuous video; full paired-client qualification remains open acceptance work.
A `ready` toolchain result means only the listed checks passed. Production build/run must
compose the existing workspace process/filesystem owners, and media/input must use
authenticated target-scoped client-preview admission with revocation and cleanup.
General desktop capture and unauthenticated URLs cannot substitute for that integration.

Source and acceptance status: [implementation record](../../../../../../docs/implementation/native-preview-20260920.md).

The candidate helper projects—scrcpy and Appium's UiAutomator2/XCUITest drivers—publish under
Apache-2.0. Their pinned release assets and full dependency trees still require a notice,
license and provenance audit before Amble bundles them. Android SDK components remain vendor
downloads behind Google's license acceptance, and Xcode/Simulator remain Apple-owned host
requirements. Do not bundle GPL/AGPL helpers into the commercial application without a
separate legal and architecture review.

## CarPlay

`carplay.ts` adds one optional "CarPlay" entry per iPhone scheme on an Apple silicon Mac
where the desktop app's bundled [baguette](https://github.com/tddworks/baguette)
(Apache-2.0, pinned by `packages/desktop/scripts/vendor-baguette.cjs`) is present.
The launch builds with ad-hoc "Sign to Run Locally" signing so CarPlay entitlements reach
the simulator, attaches a car with baguette, captures it with
`simctl io --display=external`, and sends one-finger taps and swipes through
`baguette input`. No typing, rotation or buttons.

baguette uses Apple private frameworks and patches the guest's CarPlay app. This is an
owner-approved exception (2026-12-19) for CarPlay only; the phone screen is unchanged, and
the Mac App Store edition does not carry it. The upstream archive's CarPlay accessory
identity is never packaged.

## Developer Expo projects

`createSystemNativePreviewDriver` composes `createExpoPreviewDriver` around the
existing native build and target owners. Passive inventory reads bounded package
metadata through the project filesystem gateway and requires an installed local
Expo CLI. Omitted legacy launch requests can generate only a missing native platform with
`expo prebuild --no-install`; they never clean or replace existing native folders.
Newly generated legacy iOS launches run the host's `pod install`. Negotiated Live/Bundled
launches require explicit preparation instead. Config evaluation,
plugins, CocoaPods and compilation run only inside authorized launch, with bounded
output and process-tree cancellation. No Expo login or Expo Go is required.

The standard Android `:app` Debug module remains behind the existing wrapper,
APK metadata and package validation. Computed Expo autolinking settings are not
passively evaluated. Metro owns the fixed React Native debug port 8081 and binds
to loopback; a busy port fails closed rather than reusing another project's server.
Only one Expo preview runs per host at once. Android reverses that port only on
the leased emulator before launch. Development clients receive the generated
`exp+{slug}` launch URL, with Android intent restricted to the built package and
iOS openurl restricted to the leased simulator. Metro teardown follows native
stop, build failure, cancellation and revocation; Metro exit aborts the native
lease. JavaScript edits use Metro's Fast Refresh, while supported native source
edits retain the existing rebuild owner.

An installed CLI requirement means preparation can be attempted, not that the
project builds successfully. Unsupported custom native modules/flavors, unresolvable shared
iOS schemes, incompatible SDK/JDK/Xcode/CocoaPods and custom disabled development
client schemes fail at preparation/build. Existing native folders are not
regenerated when Expo config/plugins change: those changes still need the project's
normal native generation workflow. Fixture tests establish lifecycle composition,
not installed Android/iOS Expo or paired browser acceptance. This is streamed
host simulator execution; device-local guest Expo runtime remains separate work.

## Native video source preparation (2026-09-30)

The public `createNativePreviewFramePump` accepts an independently admitted native
lease and `NativePreviewVideoChannelAdapter`. Its local `captureFrame` method resolves
only a lease created by that adapter and validates identity, dimensions, PNG encoding
and frame size before exposing bytes. The pump owns its dedicated lease, awaits both
capture and delivery, suppresses unchanged frames, and checks live authority before
and after asynchronous work. Its cancellation signal also reaches the delivery owner.
Viewing never resets the native inactivity deadline or grants input permission.

This is a screenshot fallback source with a **maximum scheduling rate of 10 fps**;
actual adb/simctl throughput may be lower. It is not a continuous native video encoder,
not wired to the shipping browser viewer yet, and does not prove paired-client latency.
Existing v2/v3/v4 PNG RPC delivery remains the production path.

`startAndroidNativeVideo` now implements an experimental continuous Android source through
exact-serial `adb exec-out screenrecord --output-format=h264 --bit-rate 4000000 --time-limit 180 -`.
It requires an admitted native session and a verified leased emulator, uses the existing
owned host process utility, drains bounded stderr without exposing it, and emits complete
bounded Annex-B NAL packets. Delivery is awaited with no frame queue, and live session
authority is checked on every delivery. A non-overlapping 100 ms guard also verifies emulator
ownership and aborts on revocation. Cancellation awaits host process-tree cleanup. The
guest recorder has an explicit 180-second lifetime because closing adb alone does not
prove that its remote guest process exited. The caller must restart/re-admit after expiry;
no unattended infinite restart loop is provided. Packet sequence is source-local; packets
do not claim to be complete frames or carry invented capture timestamps.

The
[AOSP screenrecord source](https://android.googlesource.com/platform/frameworks/av/+/refs/heads/main/cmds/screenrecord/screenrecord.cpp)
marks output-format as an unofficial option. The
[Android recording documentation](https://developer.android.com/tools/adb#screenrecord)
also reports no recording audio and unsupported rotation. The source now has
bounded access-unit assembly, keyframe handling and an exact native-session
WebCodecs bridge to the Electron canvas/WebRTC sender. Installed-image capability,
rotation/restart behavior and real emulator throughput remain qualification work.
The native video gate stays off; direct source tests are not installed emulator
or paired-browser evidence.

`android-video-access-units.ts` now assembles a bounded progressive 8-bit 4:2:0
subset (Baseline/Main/High without custom scaling matrices, B/field pictures, FMO
or redundant pictures). It parses SPS/PPS and the supported slice identity fields,
groups multiple slices, includes SPS/PPS in each IDR unit and supplies an AVC codec
string, dimensions, keyframe flag, source sequence and configuration generation.
Packet gaps or configuration changes discard pending predictions and wait for a
fresh IDR. Changed dimensions fail closed: rotation needs a new admitted source
with the resolved viewport, rather than silently cropping the old recording.
`startAndroidNativeVideoAccessUnits` composes this assembler with the owned source.
The channel adapter binds it to the exact admitted native session and leased emulator;
the local media engine sends each unit to the bound RTC peer for WebCodecs decoding.

The AU grouping follows the supported fields from
[H.264 section 7.4.1.2.4](https://www.itu.int/rec/dologin_pub.asp?id=T-REC-H.264-202408-I!!PDF-E&lang=e&type=items).
Microsecond timestamps are explicitly **host-arrival** assembly times; screenrecord's
raw Annex-B stream carries no preserved guest capture PTS. They increase monotonically
for WebCodecs input, but cannot establish capture latency or audio synchronization.
The byte-stream parser and assembler retain data until subsequent NAL/picture
boundaries; they never guess a completed picture from an adb pipe chunk or timeout.
A static producer that supplies no subsequent boundary can therefore delay the final
picture indefinitely. The terminal pending picture is dropped on source shutdown.
Installed encoder output and continuous/static-screen timing must be qualified before
this source advertises a low-latency readiness capability. The independent PNG route
remains available on encoded media loss.

On macOS, Apple's public
[ScreenCaptureKit content filter](https://developer.apple.com/documentation/screencapturekit/sccontentfilter)
can restrict continuous capture to one window. Native preview currently has no verified
mapping from its leased Simulator UUID to that exact window/PID and device-content
bounds. Such a source must fail closed when the association changes and must not select
all Simulator windows or a desktop display. User screen-recording permission and Mac
acceptance remain required; no iOS execution is introduced on Windows.

## Experimental exact native RTC admission

`NativeMediaSessions` resolves video requests only from an already admitted native
channel lease. The v1 request and successful acknowledgement bind project,
workspace, native target, authenticated device, native session, grant, generation
and grant level; the host additionally checks the current socket and principal.
Video owns a separate native capture lease and random source handle. It never
opens a web preview lease or permits native input through media signaling. The
original PNG/input channel remains usable when media is closed.

`NativeMediaEngineBridge` sends bounded, sequential PNG frames or Android access units to the local
`daemon.manage` engine and awaits each exact-source acknowledgement. Source
close, native lease loss, encoder replacement and RTC closure cancel pending
work. The existing RTC owner distinguishes native-bound peers from web peers
and refuses web media/data binding for native peers. Host native authorization
and original transport entitlement are rechecked during signaling and delivery.
The screenshot frame pump retains its maximum 10 fps scheduling ceiling.

Bootstrap composes the experimental service with `enabled: () => false`; no
shipping native-video capability is advertised. SDK `enableVideo` is a separate
explicit opt-in for qualification harnesses, rather than inferred pairing access.
Actual native browser media, input, reconnect, rotation and live revocation
qualification remain open. Explicit paid relay/TURN admission and accounting are
composed below, with physical off-network qualification still required.

### Experimental paid native video relay

Native video admission defaults to LAN. An explicitly selected `transport: "relay"`
creates a fresh RTC session with the original eight native binding fields. It
requires the host's current paid relay entitlement, configured TURN service,
trusted host credentials and a pooled client reservation under the canonical
host-authenticated identity. Browser-supplied credentials or account identifiers
are not accepted. Revocation closes only the media capture lease and encoder;
the original PNG/input lease retains its own lifecycle and authorization.

The SDK rejects transport downgrade, TURN-free relay responses and unsolicited
LAN credentials. Media requests have independent bounded operation ownership on
the SDK and host, so a pending video open cannot delay PNG capture or input.
Bootstrap still uses `enabled: () => false`; this source path has no advertised
native video capability. Focused fixtures qualify admission and lifecycle only.
Installed Android/iOS, physical device, browser remote pixels, reconnection and
continuous media acceptance remain required before enabling it.

`nativePreviewTabs` extends the existing control/session owner with an optional
preview identity. Resources are keyed by workspace and preview ID, bounded by
the existing eight-entry host limit. Requests without an ID keep the legacy
single selection. Stop retains a tab reservation; close releases it without
opening a new one. Sibling tabs and other client transports keep their owners.
Native viewer resolution matches the exact instance script name, with app-only
grants checked against that same name. Project preparation excludes all
instances of that project. iOS artifacts/scratch and Android AVD namespaces are
separate per instance, with incremental artifacts reused on subsequent starts.
Installed multi-simulator/device acceptance is tracked in the
[independent-screen record](../../../../../../docs/implementation/native-preview-tabs-20261001.md).

### Inactivity ownership

The originating admitted SessionDelivery source injects its route policy into the
existing resource owner. Current native viewer leases contribute through the
channel's existing lease map, fenced by the exact in-process running object and
live binding authorization/generation. Local/direct uses two hours, Relay uses
thirty minutes, and a current exact-runtime Local contributor selects the longer
shared-process period. Route changes adjust the timeout from the last interaction,
without renewing it. Unresolved reconnects retain the last confirmed route; an
unknown first route defaults to two hours without claiming Relay.
The channel removes its strong lease record during the existing idempotent stop
cleanup and retains a 256-record admission bound; no second contributor registry
or media/frame/credit owner is introduced. A queued idle stop is still cancelable,
through accepted input, while an already committed stop cannot be revived by a
newly arriving lease.
Explicit stop, workspace revocation, last-viewer cleanup and background limits
retain their original owners. The v4 numeric Keep running acknowledgment may be
zero when no inactivity deadline exists, preserving its existing nonnegative wire
shape without an SDK or protocol change.

### Remote iOS workflow and upstream record

Pointer input now streams press, moves and release through the existing native
touch schema; the XCTest helper turns one completed pointer sequence into a
bounded tap, drag or press-and-hold and discards held state when the viewer
session ends. Same-app reconnects re-admit the viewer with a fresh binding; when
a disconnected viewer's pending action terminated the helper, the host prepares
a fresh helper for the same leased simulator and bundle without rebuilding or
relaunching the app. Multi-byte Unicode is validated against the bounded
16 KiB input envelope before dispatch. Encoded video consumes pre-keyframe
deltas until a fresh keyframe and PNG capture remains independent.

The host's public XCTest API applies a drag when it completes. Owner decision
(2026-12-21): iPhone and iPad drags follow the pointer live through
`live-touch.ts`, a small helper compiled on first use with the user's own Xcode
(`live-touch-source.ts`, adapted from serve-sim, Apache-2.0). It reaches Apple's
private CoreSimulator and SimulatorKit frameworks, so it is off the path whenever it
cannot run: the first gesture after launch, a compile or start failure, a rotated
screen, a CarPlay or watch preview, and any simulator Xcode's Device Hub has taken
input over (`com.apple.coredevice.dtuhidd.active` is 1) all use XCTest as before.
The simulator ignores touches unless something is attached to its display, so the
helper registers empty screen callbacks; it never reads the framebuffer. `idb_companion`
was evaluated and is not bundled or launched. See
[remote-ios-simulator.md](../../../../../../docs/remote-ios-simulator.md) for the
pinned `serve-sim` and `sim-remote` references, licenses and remaining real-host
validation.
