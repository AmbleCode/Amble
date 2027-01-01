<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Whole desktop

## Session experience: wake, resume, link, command, strings — 2026-12-22

ADR 0450 tier 1. Behaviour is otherwise unchanged. Code is in `session-experience/`. Nothing here
adds a network capability or a permission.

**What is wired**

- **Wake this computer.** On the remote desktop screen, when the computer is not connected and a wake
  route exists (the build allows wake, this client can send a LAN packet, and the cached host wake grant
  is allowed with at least one target), the chooser shows **Wake this computer**. It calls the existing
  host-wake trigger (`useHostWakeAction`), then waits up to 90 s for the screen's own connection state
  (`wake-connect.ts`), with a short status: sending, waiting, connected, or did not connect. A typed
  denial (sign in, not set up, unavailable, send failed) shows its own message. Nothing is sent until the
  person taps. Plain browsers cannot send UDP, so the action is hidden there; native apps and the desktop
  app can. No saved grant, no action.
- **Resume.** The last screen opened on each computer is remembered as a pointer (`resume-intent.ts`) and
  offered as **Resume** above the chooser while it is fresh and still listed by the host. A tap runs the
  ordinary open path, so consent, view/control grants and the control lease are checked again; nothing
  takes control by itself. Memory only, like `native-session-store`: lasts 5 minutes on iOS, Android and
  the desktop app, 2 minutes in a browser tab, forgotten on restart, at most 16 computers. It is a
  new session, not a continuation of the old one; the 8 s ICE grace in the web viewer and the
  retained-session behaviour of `resume.native.ts` are unchanged (`resume.ts` still returns false on web).
- **Deep link.** `amble://h/<computer>/remote-desktop` and `amble://h/<computer>/remote-desktop/<screen>`
  (`lyre://` and the other accepted schemes work the same). Parsed strictly in
  `protocol/src/internal-link.ts`: no query or fragment, plain ids only (`A-Z a-z 0-9 . _ : ~ @ -`, up
  to 200 characters), at most one screen. It opens the existing `/remote-desktop` route with `serverId`
  and, if named, `screenId` and no `open` parameter, so the screen shows the computer's chooser and
  offers the screen for one tap. It never starts a session, takes control or grants anything. Mobile
  enters through `+native-intent.tsx`; the desktop app through its existing internal link path.
- **CLI.** `amble remote-desktop list` shows saved computers; `amble remote-desktop open <computer>
[--screen <id>]` launches Amble Desktop on that link and prints what it did, including that nothing was
  started. The app does every permission check; the CLI only builds the link.
- **Strings.** The viewers' status, errors, warnings, stats, consent prompt, wake and resume text are
  in `i18n/resources/remote-desktop-session.ts` for all ten locales (namespace `remoteDesktopSession`).

**Not done or not proven**

- Not device-tested: native wake sends, a real sleep and wake, and the runtime reconnecting soon enough
  inside the 90 s wait (it has its own retry timing).
- Resume does not continue a media session and is not stored across restarts or between browser tabs.
- The CLI cannot list a computer's screens (that needs the host's live availability); pass `--screen`
  from the app's screen id if known.
- Still English: the Display, Video quality, Bitrate, Audio and Interaction menus and their labels,
  the phone's Back / Return to Agent button text, and the LAN-only and iPhone notices in `policy.ts`.
  Those are shared with settings screens other work is changing.
- The Windows-only `amble://` handler registration (installer) is the app's existing one; it was not
  re-verified on an installed build.

## App row, one-surface keyboard and pointer speed — 2026-12-24

Three switches under **Settings > Remote Desktop**, each kept on this device only and saying
"Applies to this device". They change nothing on the computer and add no host permission, input
kind or request type.

- **Show app row** (`app-row/`). Quick Access apps in the order the computer lists them, along the
  top of the live viewer; one tap sends the existing app launch (`launchStreamApp`) for that saved
  app. There is no list of running windows. The saved value is empty until the person decides, and
  empty follows the apps: on when there are Quick Access apps, nothing at all when there are none.
  Turning it off removes the row and stops the app listing it needed.
- **One-surface keyboard** (`one-surface/`), off by default. Esc, Tab, arrows, digits, letters,
  Shift, Ctrl, Alt, Meta, Space, Enter, Backspace and **More** on one surface. A tap types the key
  under the finger; sliding past a small slop (above the pointer's own tap limit, so a slide is
  never also a click) moves the pointer with the trackpad's own contacts and its sensitivity range.
  A touch is a tap or a slide, never both, and a second finger cancels it. Keys go through the same
  Keyboard tools controller and admission as the key bar, so sticky modifiers, view-only sessions
  and lost control behave the same. While it is on, the page is in trackpad mode (the saved
  pointer choice is untouched), and the surface replaces the trackpad pad and the key bar; off,
  both are exactly as before. Hardware keyboards are not involved.
- **Faster pointer on quick slides** (`one-surface/accelerate.ts`), off by default. Each step of a
  slide is scaled by its speed, from 1x at slow speeds to a cap of 3x, for the trackpad and for the
  one-surface keyboard. The curve is original code written from the idea of speed-based scaling.

## Docked key bar — 2026-12-06

On phone and small-tablet widths, and on touch-first devices, the viewer docks the terminal's
two-row key bar under the video whenever keyboard control is granted and the session is not view
only. **Show keyboard tools** in Desktop options (Options > Interaction on a narrow web or
Electron window) turns it off and on for that computer on this device; the choice is saved apart
from the other viewing choices. On wide layouts with a mouse the bar stays an opt-in through the
earlier "Show keyboard tools" choice, as before. The bar holds
Esc, Tab, Ctrl, Up, Shift and a keyboard key above Alt, Paste, Left, Down, Right and
Enter. It draws with the terminal's shared key bar component
(`components/virtual-key-bar.tsx`) and starts from its row model
(`terminal/runtime/terminal-virtual-keyboard.ts`), so both feel the same. Tablet widths use the
terminal's single row.

- **Same path as the sheet.** Every press goes through `createKeyboardToolsController`, bound to
  the same admission (`keyboardToolsAdmitted`: connected, Control granted, desktop ready, same
  session) as **Keyboard tools**. View only, a missing grant, a lost connection or a replaced
  session leave every key disabled with the reason beside it, and send nothing. The bar is not
  shown in full screen, so it never covers the video or the exit edges, and it sits in the page
  flow below the video, never over its input area. No new input channel or write path exists.
- **Sticky modifiers.** Ctrl, Alt, Shift and Meta apply to the next key only; the controller
  consumes and releases them. A screen reader hears the modifier as selected, and a polite
  region reads the pending chord.
- **Meta.** The terminal has no Meta key and a remote desktop needs one, so the bar adds a
  visible **Meta** key (the Windows key, or Command on a Mac) after Shift on the first row; below
  360 px, or with large text, Meta and **More** move to a third row so no key is cramped.
  A visible key was chosen over a long-press on Alt because long-press is not discoverable and is
  awkward for screen readers.
- **More.** The last key opens the existing **Keyboard tools** sheet for function keys, Home, End,
  Delete, Backspace, Meta shortcuts, Select all, Copy and the rest. While the sheet is open the
  bar is not drawn, so a half-chosen modifier is released and only one surface owns input.
- **Paste.** Named "Paste on the computer": it sends the computer's paste shortcut so the
  computer pastes its own clipboard, not this device's. The shortcut is Command+V when the host
  is reported as macOS, Ctrl+V otherwise, or the modifiers already chosen (for example Meta). Moving the device's clipboard to the computer
  stays the explicit **Send device clipboard** option.
- **Keyboard key (phone).** Raises or lowers the system keyboard through the existing draft
  field, whose text is still sent only by **Type**. The web viewer has no such field, so it omits
  the key.
- **Hardware keyboard.** After a bar key is sent, the web viewer returns focus to the video so
  the hardware keyboard keeps its existing capture path; the bar and keyboard capture never both
  send one press.

Strings are in `i18n/resources/desktop-key-bar.ts` for every locale.

## Chooser layout — 2026-12-04

The "Open a screen or app" chooser (`source-chooser.tsx`) is one settings-style
column in Amble's tokens and primitives:

- **Header.** The computer's platform mark, its name, a Connected/Not connected
  badge and the page's job as a subtitle. Callers pass `connected`; omitting it
  hides the badge.
- **Screens.** A wrapping grid of cards (`remote-app/tile-grid.ts`): up to three
  per row, one column on narrow phones. The host shares no picture before capture
  starts, and the chooser never starts capture, so each card draws the screen's
  shape with its resolution instead of a live preview. **View** is the one action;
  a lone screen's View is the page's primary button, labelled "View whole
  desktop" for assistive technology. The drawing is a larger pointer target for
  the same action and is hidden from assistive technology. The host status
  (loading, denied, reconnecting) and the saved gateway sit in an empty-state
  card in one stable slot, so a refresh never remounts the status request.
- **Virtual screen.** A compact card with the Preview badge, a one-line work in
  progress summary and **Learn more** for the longer explanation. A ready host
  offers **Add virtual screen**, which opens the existing resolution and custom
  controls with Cancel; with no other screen to view they start open. Windows
  setup guidance is one actionable line. The card stays mounted, hidden, while a
  status refresh is in flight, so choices, custom drafts and unapplied display
  settings survive the refresh.
- **Quick Access apps.** Saved apps are tiles in the same grid pattern (up to
  four per row). Search shows when there are saved apps or installed-app
  discovery to search. An empty computer-wide list shows an empty state whose
  **Add apps** opens the existing Edit apps flow (`onAddApps`).
- **Footer.** The disconnect note is a quiet info line.

Labels are sentence case. Every action, grant and host check is unchanged; this
is a presentation change.

## Direct input — 2026-11-26

When the host advertises `directInput`, a controlling viewer asks for it at open and
`remote-app/input-route.ts` sends events on the media peer. The daemon path is used
for older hosts, while the channel is closed, and until a relayed press has been
released. See [ADR-0336](../../../../../../../docs/adr/0336-direct-desktop-input-over-the-media-peer.md).

## Phone tools and streaming controls — 2026-10-23

The phone viewer keeps **Keyboard tools** off by default. Enable **Desktop options > Show keyboard tools** to display its launcher beside the
retained text and scroll controls. This choice is remembered per computer on this device. The existing
adaptive sheet presents navigation/function keys, local
one-shot modifiers and explicit Ctrl or Meta/Command editing shortcuts. Only the
current ready Control session may send fresh keys; owned releases remain bound
to the original session. Type/Clear drafts and explicit clipboard transfer keep
their existing owners. Paste shortcuts use the computer's clipboard.

Interaction offers Slower/Normal/Faster trackpad sensitivity. It changes only
relative cursor travel, applies without reopening capture and remembers the
choice per computer on this device. Direct touch, pinch, scroll and drag/release
retain their owners. Normal retains the earlier speed.

**Compact performance overlay** is a separate opt-in beside the existing full
details. It reuses measured decode rate, bandwidth, round trip and loss, keeps
missing measurements unavailable and remains visible in phone fullscreen. It
does not add a sampler or describe RTT as input latency. Video quality explains
the selected tradeoffs without predicting benchmark results.

Bitrate changes apply within an admitted native session only when that session
advertises `liveBitrateUpdate`. Confirmed updates save the preference without
changing the capture request identity. Older hosts retain the existing reconnect
path. Failed or unknown updates retain the selected value and offer recovery;
they are never resent automatically. Host route ceilings, media authorization,
source binding and revocation retain their owners.

Public entries: `keyboard-tools/index.ts`, `trackpad-sensitivity/index.ts`,
`performance-overlay/index.ts`, `quality-effects/index.ts` and
`live-bitrate/index.ts`. See the [retention and validation record](../../../../../../../docs/implementation/starwire-features-20261023.md)
for source checks and physical/installed acceptance limits.

The web/Electron header offers **Take control** and **View only** through the
existing interaction/session owner. New viewers start in Control (see
[Control start](#control-start--2026-11-26)); the host's control policy can
disable Take control. Options > Interaction retains
the same choices and permission guidance.

Virtual screen creation defaults to this requesting device's physical pixel
resolution when the host advertises a matching preset or custom size. Otherwise
it uses the host's automatic size or closest supported preset. Explicit choices
and custom drafts survive status refreshes. Creation still requires the existing
action and host authorization. See the [retention and validation record](../../../../../../../docs/implementation/desktop-header-resolution-20261022.md).

## Editable keyboard shortcuts — 2026-10-17

Settings > Keyboard shortcuts offers the existing Rebind, sequence capture,
Clear/Bind, Reset and Reset all controls for Close remote desktop and Exit full
screen. Both rows and shortcut help use the shared registry and saved device-local
overrides. The feature-local keyboard adapter resolves those bindings before
native/gateway input, with focused active-view guards and existing held-input
release and session cleanup. Global shortcuts do not consume viewer-owned
sequences. Browser/OS Escape can still leave fullscreen independently of Amble's
binding. See the [retention and validation record](../../../../../../../docs/implementation/editable-desktop-shortcuts-20261017.md).

## Input options - 2026-10-17

Web Preview options > Interaction and phone Desktop options offer **Swap left
and right mouse buttons** and **Reverse mouse scrolling direction**. Web also
offers **Capture keyboard and mouse clicks (fullscreen only)** through the
browser Keyboard Lock API and fullscreen browser click-capture guards. Capture requires the active, connected Control
viewer to own fullscreen and focus in a visible document; browser permission
and OS restrictions still apply. Missing Keyboard Lock support still permits mouse-click capture in fullscreen. Esc exits fullscreen and Ctrl+Alt+Shift+Q
retains viewer disconnect. Phone does not advertise native OS keyboard capture; stationary touch long-press in direct mode sends a right-click on release.

The three new choices default off and persist per computer on this client
device through the existing viewing-preferences owner. Mouse mapping applies
without reconnecting; held buttons keep their original mapping through release.
The existing Trackpad choice now reads **Use touchscreen as a virtual trackpad**
and retains its input/pad owners. View only, Control, host grants,
quality, audio and session lifecycles retain their owners. See the
[implementation, retention and validation record](../../../../../../../docs/implementation/remote-desktop-input-options-20261017.md).

## Full-screen viewing — 2026-10-13

Desktop/browser retains the existing **Full screen** action and **Esc** return.
Phone adds **Full screen** to the viewing-controls row below the header. Native
fullscreen hides the header, screen choices, optional status/performance details
and keyboard controls while retaining the same WebView, text draft and session.
OS safe-area padding remains; an explicitly selected Trackpad keeps its input pad.

Swipe inward from either 24dp side edge to restore controls on both platforms.
The transparent edge overlays compose the public `mobile-panels` gesture owner;
interior pointer, drag, scroll and pinch gestures keep their remote-input owners.
A three-second hint explains the exit gesture without a floating exit button.
Fullscreen entry and exit do not stop capture, reconnect, change control or save
new viewing preferences. Existing quality, audio, source and host grant owners
remain in force. Browser, gesture/session, types, scoped style and architecture
checks pass. Installed/device acceptance remains separate, as recorded in the
[implementation record](../../../../../../../docs/implementation/remote-desktop-fullscreen-20261013.md).

## Wide desktop toolbar — 2026-10-13

The browser viewer places native desktop screen selection in the existing toolbar
before zoom controls. Screen selection, zoom, Fullscreen, Options and Disconnect
share one wrapping action group: one row when width permits, wrapping in compact
panes. The title/status, screen-selection callbacks, fullscreen hiding, host
authority and session lifecycles retain their existing owners. The native viewer
is unchanged.

Browser layout checks passed at 1280, 320 and 390 pixels with a long computer
title and two screens. Broader verification and installed acceptance remain
tracked in the [implementation record](../../../../../../../docs/implementation/remote-desktop-toolbar-20261013.md).

## First-use video quality - 2026-10-13

On the first native desktop connection to a computer with no saved video quality
on this client device, Amble requests native resolution, the selected screen's
measured refresh rate rounded and capped at 120 fps, and the host's bitrate
ceiling up to 50 Mbps. Motion is selected when the host supports it. The existing
viewer connects immediately and observes the first fifteen seconds after connected,
decoded playback starts. The first five are connection ramp-up and are ignored.
Three consecutive network or decode-pressure samples may lower the limits and
reconnect that screen once. Network pressure keeps up to 60 fps and at least
4 Mbps (or the lower starting ceiling); only a slow decoder goes below 60 fps.
Capable streams retain their initial quality. The connected quality checkpoint
is saved for later opens; failed startup does not consume first use. A lowered
profile is kept only until the app restarts, so a bad first connection does not
lower later runs (changed November 26, 2026). Selections saved earlier, including
ones an older build lowered, stay as saved.

Existing saved choices, manual edits and other live views keep their owners.
Older hosts without the required quality capability retain their defaults. View only, Control, source selection, audio and
session cleanup retain their existing owners; calibration adds no authority or
protocol changes. This is source for the next build, with validation and installed
acceptance tracked in the [implementation record](../../../../../../../docs/implementation/desktop-first-quality-20261013.md).

## Remembered viewing preferences - 2026-10-13

Reopening a computer restores this client device's Fit/Fill, zoom (1-4),
Direct/Trackpad and performance details. Web also remembers connection warnings,
local cursor and mute-when-inactive; native remembers Mute stream audio. The
existing per-host video-quality defaults remain saved. Each live view seeds its
choices once, so another view's edits do not change its presentation or capture.
Viewing changes stay local; video-quality changes retain their existing
reconnect behavior. The View only or Control choice is not saved, and browser
Play host audio still needs an explicit gesture. Session, control, consent and credentials
are never persisted. See [retention and validation](../../../../../../../docs/implementation/remote-desktop-preferences-20261013.md).

## Independent control permission - 2026-10-13

Permissions and Remote desktop settings offer separate viewing and control
thresholds and off switches. Control requires both policies. Owner/Developer
defaults inherit the prior viewing access until control is explicitly restricted.
Native and web viewers read the host's status grant before opening. A view-only
connection continues viewing with Take control disabled and its reason shown.
An updated host rejects forged control requests and retires an active control
session when consent changes; reconnect selects the newly available viewing mode.
View-only streams survive control withdrawal. Older-host settings explain the
required update without issuing unsupported edits. Existing app-only surfaces,
source selection, input owners, Stop, Agent return and retained lifecycles keep
their owners. See [the implementation record](../../../../../../../docs/implementation/desktop-control-permission-20261013.md).

## Owner and Developer screen access only — 2026-10-12

Only authenticated Owners and authorized Developers may remotely view or control
computer screens, including native capture and view-only sessions. The saved
external RDP/VNC gateway was removed (2026-11-25). Viewers retain their explicitly shared app surface and never
gain computer screen access. Here, a desktop viewer is the media/input component,
not permission for the Viewer device role.

Computer > Permissions and Remote desktop settings offer Owner and Developer
only and do not compose Viewer desktop grant controls. A saved Viewer threshold
displays effective Developer access without writing on read. The host rejects
legacy Viewer desktop admission and grant enabling even if saved desktop scope
is present; explicit removal remains available through its existing management
owner. Saved fields and message schemas remain parseable, with no protocol field
removal or version bump. App-only viewing and existing Owner/Developer lifecycles
retain their owners. This current rule supersedes historical Viewer desktop grant
descriptions; see
[ADR-0031](../../../../../../../docs/adr/0031-whole-desktop-connection-access.md).

## Dedicated trackpad and audio recovery — v0.1.8 source proposal

Trackpad mode presents `trackpad.tsx` below the native desktop on web and phone.
It composes the existing normalized cursor owner rather than opening another
session. Slide one finger to move, tap or choose Click, choose Right-click, or
Hold to drag. Two-finger movement on the pad scrolls; lifting to one finger does
not resume cursor movement until the gesture ends. Pinch/zoom remains on the
desktop image. Click/drag actions moved from the Interaction menu to this pad;
the menu still selects Direct touch or Trackpad. View-only has no pad, and stale,
inactive, disconnected or revoked viewers cannot admit new input. Existing input
owners release held buttons when suspended or replaced.

Web playback starts muted. Play host audio still requires an explicit gesture,
including when the viewer runs on a Mac. Rejected playback now explains retry
without reconnecting the video; a late rejection cannot mute a newer audio choice.
Capture readiness, real PCM, negotiated tracks and audible speaker output are
distinct evidence. See the [implementation and validation record](../../../../../../../docs/implementation/remote-trackpad-mac-audio-20261011.md).
These source proposals still require affected checks and installed acceptance.

## Android system Back from a retained desktop

While native fullscreen is active, Android system Back first restores the
desktop controls and keeps viewing. A subsequent Back uses the retained-session
return below. Fullscreen Back yields to a presented sheet and does not consume
events from a hidden or background viewer.

The root-owned native session returns through the same guarded `SessionView.onBack`
used by its header. Android system Back hides only the current visible generation
while Amble is foregrounded. It retains the media session, input/view selection and
captured Agent target; the existing permission/tab checks still select the Agent
or ordinary Back/Library fallback. Hidden, retired and background sessions yield
the event, and other platforms do not register an Android listener.

The subscription stays stable across session updates and yields whenever the
isolated sheet owner's public Back contract reports a presented sheet. That
contract follows the existing sheet adapter's subscription/removal lifetime;
it preserves sheet priority even if a desktop session mounts or is replaced
after the sheet was presented, without changing the sheet's stack or tracker.
Cleanup removes the subscription and fences callbacks from an unmounted or
StrictMode-retired owner. This return capability does not diagnose or repair the
separately observed disappearing header
or Android system bars. Actual device return/reconnect remains a separate check.

## Native viewer controls — 2026-10-12

The native header keeps the desktop title and computer name on the left, with
**Agent**, **Stop** and **Desktop options** grouped on the right in one row.
Long titles and computer names truncate; accessibility retains the full names.
**Stop** is an outline button with the existing screen-stop icon and accessible
name **Stop desktop**.
It uses the existing confirmation: **Keep viewing** preserves the session;
confirming ends only the current screen-sharing session through its existing
owner. Stop remains available before **Start viewing** and during connection
recovery. **Agent** retains the **Return to Agent** accessible name and hides
and retains the desktop session. **Back** before a desktop session has opened discards the
viewer instead, so the next visit shows the screen chooser. Control, zoom and **Full screen** share a separate
row after consent. Controls retain their 44px touch targets;
**Desktop options** retains the secondary viewing actions without a duplicate
Stop entry. See [retention and validation](../../../../../../../docs/implementation/native-desktop-header-20261012.md).

## Control start — 2026-11-26

The owner asked for Control to be the default, replacing the
[October 10 View start](../../../../../../docs/implementation/remote-desktop-view-default-20261010.md).
New phone, browser and Electron whole-desktop viewers request control. When the
host's status allows viewing only, the viewer opens in View only with Take
control disabled. **View only** releases held input and stays selected for that
panel through reconnects and quality changes; a different computer or panel
starts in Control again. The choice is not saved. Host authorization, Viewer
restrictions and session ownership are unchanged, and the saved-app stream
viewers keep their own grants.

## View-only start — 2026-10-10 (superseded)

New browser and Electron native-stream or saved-gateway viewers open in **View
only**. Choose **Take control** in the header or **Control** in Preview options → Interaction to request
the existing control grant. View does not send pointer, keyboard, committed text
or clipboard writes. Returning to View releases the viewer's held input through
its existing cleanup. A different computer or panel starts a fresh View choice;
reconnection, quality changes and retaining the same panel preserve that panel's
explicit selection. Replacement waits for the retiring viewer's pending open
and owned stop before opening its View session. The phone viewer already starts
in View and is unchanged.
Host authorization, Viewer restrictions, source choice, audio and capture/session
ownership retain their existing owners. See the
[source checks and installed limits](../../../../../../../docs/implementation/remote-desktop-view-default-20261010.md).

## Custom resolution and refresh button — 2026-10-09

The Virtual screen resolution row always offers **Custom resolution / refresh
rate** while creation is ready. It opens width, height and refresh-rate fields;
unsupported hosts explain their limits and cannot submit an unsupported request.
New native helpers separately negotiate bounded 30–240 Hz refresh. Older hosts,
helpers and service frames retain custom 60 Hz and named/automatic behavior.
Display settings seeds the measured refresh and preserves all three drafts.
The stream FPS ceiling remains in the viewer's video-quality owner. See
[retention, native compatibility and validation](../../../../../../../docs/implementation/virtual-screen-custom-refresh-20261009.md).

## Custom device resolutions — 2026-10-08

Hosts advertising `virtualDisplay.customMode` offer editable width and height
at creation and in Display settings. Portrait phone/tablet dimensions are valid;
presets remain shortcuts. Raw edits, editor snapshots, field errors and hidden
drafts belong to the custom-resolution model. Protocol, host and native helpers
validate the same limits. Older helpers retain presets and Linux automatic mode
retains its compositor owner. See
[configuration effects, compatibility and checks](../../../../../../../docs/implementation/virtual-screen-custom-resolution-20261008.md).

## Virtual screen display controls — 2026-10-08

An active owned screen offers **Display settings** in the chooser and web/native
viewers, with only host-advertised resolution, orientation and refresh modes.
Applying a change confirms removal/replacement and opens the exact new screen,
retaining viewer choices and drafts. Current fixed Mac/Windows modes remain
landscape at 60 Hz. Host authority, confirmed Remove and standard viewer controls
retain their owners. See [retention, checks and platform limits](../../../../../../../docs/implementation/virtual-screen-controls-20261008.md).

## Native startup error preservation — 2026-10-05

The native viewer retains its local page/video/connection error after requesting
host stop. The matching stop acknowledgment cannot replace recovery with a
revocation alert; disposed and already stopped handlers cannot end a replacement.
Genuine host revocation still stops input and notifies once. See the
[Mac diagnosis, retained behavior and device limits](../../../../../../../docs/implementation/iphone-mac-desktop-startup-20261005.md).

## iPhone availability and recovery — 2026-10-05

iPhone and Android use the existing paired-host desktop RPCs. Capture
disconnection, missing screens, access denial and non-native gateways have
distinct recovery messages. Failure text uses a themed stage for light-mode
contrast; Reconnect remains in Desktop options. Windows capture registration
prevents competing windows from repeatedly replacing the phone's engine.
iOS LAN Quick Access also supports explicit host-advertised Start. See the
[retention and verification record](../../../../../../../docs/implementation/iphone-feature-availability-20261005.md).

## Five-minute preview closure (2026-10-05)

Standalone desktop previews and native root-owned sessions compose `preview-idle`.
Workspace tabs use the root tab lifetime. Five minutes without viewer interaction
closes through the existing Stop/unmount owner, releasing capture, transport and
input. Hidden native sessions retain their deadline. Native forwarded input and
zoom count as interaction; frames and status refresh do not. Existing consent,
revocation, background limits and independent app/agent lifecycles are preserved.
See [retention and checks](../../../../../../../docs/implementation/preview-idle-close-20261005.md).

## Input readiness during route handoff (2026-10-04)

Native browser input attaches only after playback resolves and the replacement
video decodes a frame. A disconnected media peer cannot restore live input;
retiring handlers retain their balanced key/button releases. Peers without a
connection-state callback retain the existing decoded-playback fallback. The
route integration fixture follows the shipped transport-token attachment
exchange before signaling. The
[Actions repair record](../../../../../../../docs/releases/history/2026-10-04-v016-actions-release.md)
retains browser checks and installed-device limits.

## LAN playback recovery (2026-10-02)

Playback freshness prefers complete received frames over byte growth, which can
include retransmissions. Older stats reports retain the byte-based fallback.
Every reattachment, including the final one, gets its full recovery cooldown;
hidden or disconnected viewers cannot exhaust recovery while their guard is
closed. Browser input resumes only after decoded frames advance on connected
media. Fixed media diagnostics are serialized so installed Electron logs retain
their phase and reason. The session budget, peer grace, host authorization and
manual Reconnect remain unchanged. See the
[LAN investigation](../../../../../../../docs/implementation/desktop-lan-reliability-20261002.md)
for source evidence and installed-device limits.

## Older viewer audio compatibility (2026-10-02)

Web and native viewers request `systemAudio: true` only when native availability
advertises it. Older hosts receive the existing request shape. Updated hosts
send video only to clients that omit the flag, avoiding the older web viewer's
duplicate-track playback race. Audio remains automatic for updated peers, with
the existing mute and volume controls. See the
[routing and compatibility record](../../../../../../../docs/implementation/direct-network-desktop-20261002.md).

## Reliability and mobile committed text (2026-10-01)

The native viewer's **Type** action waits for the local editor's final editing
snapshot. Text is a separate bounded Unicode event; optional session `textInput`
support is required, with absence treated as unsupported. The draft remains
after dispatch because queue acceptance cannot prove remote insertion. Physical
key controls remain available on older hosts. Page and editor generations reject
callbacks from retired screens/sessions; inactive viewers refuse new input while
allowing balanced releases of their own held keys/buttons.

**Options → Performance details** shows measured inbound counters, decoded rate,
round trip, decode/buffer means and route/codec where available. These are client
measurements, not end-to-end frame age. Playback recovery refreshes the same
received stream at most twice per session. A transient peer disconnect retains
the session for eight seconds with input suspended; failure or expiry uses the
existing reconnect action. See the [implementation and license record](../../../../../../../docs/implementation/desktop-stream-quality-20260930.md#vibepollo-review-and-reliability-integration-2026-10-01)
for source/component checks and remaining installed-device acceptance.

The retained Auto option uses a 30 fps capture ceiling, or 60 fps for Motion when
supported. First-use native desktop quality now follows the policy above; saved
choices and older-host defaults remain intact. Both the desktop/browser viewer
and the phone viewer offer Auto, 30, 60 and 120 fps when the host advertises
frame-rate caps; choosing one reconnects only that screen's session. Actual
output can be lower than the requested cap. Automatic bitrate allows up to
50 Mbps on direct media routes and 8 Mbps on TURN relay routes while WebRTC
adapts to congestion. Saved native-app streams retain their existing capture defaults.
The host prioritizes sharp text and captured resolution; congestion can reduce
frame rate before resolution. This host-side policy serves both browser and
phone viewers without a client update. See the
[quality record](../../../../../../../docs/implementation/desktop-stream-quality-20260930.md)
for real Chromium evidence and installed-device limits.

`index.ts` exposes the computer desktop launcher, chooser, settings and
protected route. The viewer needs no repository or coding agent.
Settings shows **Remote desktop** when the selected host advertises either
`streamWholeDesktop` for native capture or `streamRemoteApp` for saved per-app
streams. Native status and gateway setup keep their own `streamWholeDesktop`
gate; the saved-app editor keeps its `streamRemoteApp` gate.

The workspace Remote Desktop tab and host-only route share a start view. Opening
the tab does not start capture: a whole-desktop action sits above the host's
saved Quick Access apps, whose searchable list uses the existing stream-app
source and app grant. Saved apps without a capturable window remain visible with
their actual icon when the host can extract it and a disabled View action. The
host refreshes capture matching while connected, and the chooser refreshes its
list without losing the search. Edit apps returns to the host's existing target editor.
With no saved apps, Quick Access search remains available when installed-app
discovery is offered; otherwise the list shows its Add apps empty state. For a connected Owner
with installed-app discovery and contextual-launch capabilities, the same search
also lists matching applications from the selected computer's installed catalog.
Selecting an installed result asks for a project or worktree, then reuses the
existing project-tools Add/Open review. **Open a project in an application…**
retains the saved/manual chooser in Quick Access; the desktop workspace toolbar
entry is removed and mobile Workspace tools remains available. Search and
selection launch nothing; explicit Add saves without launching. Saved Start/View,
Edit apps, profiles, preferences and host authority retain their existing owners.
Focused checks for this October 16 follow-up pass; current visual evidence and
the unrelated whole-source provenance failures are recorded in the
[project-tools record](../../../../../../../docs/implementation/project-tools-20261015.md);
it does not establish installed-app or physical-device acceptance.
Selecting a screen or app starts only that source; leaving its viewer stops
only its session. When the host advertises multiple screens, desktop/browser
shows a labeled screen switcher above the live view, and Android shows the
screen choices above its view. Switching stops the current session and opens
the chosen screen through the same host authorization path. The phone App destination remembers a target per host
(project preview, whole desktop or saved app) in client-local preferences.
Changing that preference does not open a session. An App tap checks the saved
screen or app against fresh host data and fails closed if it disappeared.
Quick Access streams and project previews retain their separate owners.
Separate viewers may stream different screens concurrently. The host reserves
each native screen separately for developer capture; stopping one viewer does
not stop another display's capture. A moved workspace tab carries its selected
screen to the destination window, checks it against fresh host status and
reopens it after a brief reconnect. Other display streams continue.

An owner can create one virtual screen when the authenticated host advertises a
ready virtual-display adapter and bounded resolution modes. A host may instead
advertise **Automatic** size; this asks the compositor to choose a screen and
shows its measured size only after creation. Fixed modes remain unchanged on
Mac and Windows, and older clients cannot request Automatic. The virtual-screen
setup section retains macOS setup guidance, shows Windows setup-required guidance,
and is shown for any host that reports a ready adapter or an active virtual screen.
Unsupported Windows and unqualified Linux adapters remain hidden when no virtual
screen is active. Creation does not silently install a driver. An owned active screen retains
confirmed Remove even if its adapter loses readiness. The
chooser keeps physical screens and saved apps visible, shows setup or unsupported
states from the host, and never infers support from the operating system. Creation is an
explicit action; the UI opens the returned exact screen only after a fresh host
status confirms it as a virtual capture source. Back or Disconnect stops the
viewer stream, while the screen remains for the current owner connection.
Only the creating owner connection sees Remove, which requires a separate
confirmation. The host owns authorization,
display lifetime, and removal of affected streams. Older hosts omit the
capability, so this action is absent. Browser fixtures prove chooser behavior,
not OS display creation or installed capture.

## Viewer disconnect shortcut

Desktop/browser viewers accept **Ctrl+Alt+Shift+Q** (Control+Option+Shift+Q on
macOS) to close the focused viewer through Disconnect. The active viewer consumes
Q before native or gateway input forwarding and blurs to release held keys before
its session transport closes. Hidden viewers and other Amble surfaces cannot
disconnect this viewer. **Esc** retains its full-screen exit and connected session.
Both fixed shortcuts appear in the shared **Remote desktop** section of Keyboard
shortcuts Settings and help, including translated notes and key search. See the
[integration record](../../../../../../../docs/implementation/remote-desktop-disconnect-shortcut-20261009.md).

## Unlimited default managed-worker concurrency (2026-10-09, ADR-0065)

The optional `multitaskUnlimitedConcurrency` capability gates Settings' new
concurrency control. Optional `orchestration.maxConcurrentWorkers` is a positive
safe integer or null (unlimited). With no new field, the host honors an explicit
legacy `maxWorkers`; with neither field it has no configured cap. Legacy
`maxWorkers` retains its 1–10 wire shape so old clients decode new host responses.
An old client's explicit limit patch updates the effective new setting too.
New clients send only legacy limits to older hosts. Retain this fallback through
at least 2027-04-09 and while supported peers require it. Existing grants,
pairings and provider permission flows are unchanged. Saved task-mode framing
still parses exactly. Installed mixed-release acceptance remains a release gate.

## Immutable stash reads and reviewed recovery (2026-10-09, protocol beta.128)

Optional `gitToolsStashDetails`, `gitToolsStashRecoveryCandidates` and
`gitToolsStashRecovery` are independent of each other and require the retained
generic Git tools capability. Missing or false flags prevent new SDK requests
before transport. Existing stash and repository methods remain usable without
these additions. Declaring a schema does not advertise a host implementation.

Reads select immutable stash OIDs, with actual parent/component bases and explicit
absent untracked content. Membership reports an observed index, absence or
ambiguity; clients cannot invent index zero. Bounded candidate pages report actual
coverage and work counts. Reviewed recovery sends host-issued opaque identity and
scan guards, confirmation and the existing HEAD/state guards. Its returned ref
effect identifies the recovered object; it does not apply content or restore the
index. Unknown delivery requires inspection and never automatic retry.

Old clients omit the new requests and ignore the optional result projection and
capability fields. New clients retain their old-host repository workflows. Pairing,
saved connections, source/project authorization and the shared-message composer
fields and guards remain unchanged. Retain missing-feature fallback through at
least 2027-04-09 and while supported peers require it. Source checks, host effects,
generated artifact identity and installed mixed-release acceptance remain separate
gates; this contract record does not mark the host family or release complete.

## Shared queue composer editing (2026-10-08, protocol beta.127)

The optional `sharedPendingQueueComposerEdit` capability admits held composer
drafts through the existing edit RPC. New fields retain the original device,
editing device and host timestamp, and prevent automatic dispatch during editing.
Clearing a draft uses the existing cancel RPC; explicit sends retain current
workspace/inference and image authority. Optional `activeTurnBehavior` carries
the ordinary composer's Send and steer choice; old calls retain the interrupt
default. Old clients omit these fields. New
clients retain old-host edit fallbacks and never send a hold to an unsupported
host. Pairing, saved connections and ordinary queue publication are unchanged.
Local protocol/SDK/host/browser evidence and installed acceptance limits are in
[the implementation record](../../docs/implementation/shared-message-edit-20261008.md).

## Cached video posters (2026-10-08, protocol beta.123)

Optional `server_info.features.videoThumbnails` gates an optional
`file_download_token_request.thumbnail` flag. Opted-in requests return a bounded
optional PNG `payload.thumbnail` in the original response envelope, with a null
token; ordinary old-client requests keep token issuance unchanged. New clients
send no thumbnail request to old or unsupported hosts and retain their existing
icon, preview and download actions. Windows/macOS native extraction is host-owned;
Linux does not advertise availability. Workspace/upload scopes and incoming and
outgoing `workspace.read` authority remain unchanged, including for relay.
An app-only preview grant does not permit this file operation. Pairings, transport,
and direct-only video playback are unchanged. Retain absent-feature behavior
through at least 2027-04-08 and while supported peers need it. Source tests establish
additive compatibility; installed mixed-release acceptance remains a release gate.

## Combined authentication switching (2026-10-07, protocol beta.119)

Optional `server_info.features.providerConnectionSwitching` permits a combined
sign-in/API-key list for the same native adapter and model service. New clients
retain separate pools when the flag is absent. Old clients never create the new
`connections:<agent>[:<service>]` membership; a new host preserves original pools
until that explicit membership exists. New list saves mirror original per-method
membership, so an older host still honors selected connections within its own pool.
An older client's edits to original membership are reconciled by the new host.
Pairing, transport, project grants and provider credential ownership are unchanged.
Keep this absent-feature and legacy-membership fallback through at least 2027-04-07
and while supported peers need it. Source contract and host/browser fixtures cover
the fallback; installed previous-release combinations remain release acceptance.

## Project config filenames (2026-10-06)

Project config accepts amble.json, which takes precedence over paseo.json without
merging. New files remain paseo.json for older hosts. Existing config RPCs, fields,
revisions and schemas stay unchanged in both old/new client directions. Old hosts
ignore amble.json; keep paseo.json for repositories used by those hosts. With both
files, old hosts use paseo.json and new hosts use amble.json, so edits can diverge.
Since 0.2.10 a new file is amble.json, and opening a project renames paseo.json to
amble.json (see [rename compatibility](../../../../../../docs/rename-compatibility.md)).
The v0.2.0 default flip and read support through at least 2027-06-30 are proposed
pending owner approval. Installed mixed-release acceptance remains a release gate.
See [ADR-0059](../../docs/adr/0059-amble-json-project-config.md).

## Temporary host chat snapshots (2026-10-07, protocol beta.113)

`fetch_agent_timeline_request.preferCached` and response payload `cached` /
`cachedAt` are optional additions. Missing or false opt-in keeps the authoritative
history path. A new client requests a cached cold tail; an older host strips the
option and returns its ordinary authoritative page, requiring no second request.
An older client never opts in, so a new host never sends it display-only history.
New clients immediately refresh a cached page with explicit `preferCached: false`.
Existing pairing, transport, project grants and outgoing authorization remain.

Retain missing-option/absent-marker fallback through at least 2027-04-07 and while
supported peers need it. Contract/SDK/route tests and a controlled old-peer browser
case establish source compatibility; installed previous-release interoperability
remains release acceptance. Snapshot markers confer no provider or cursor authority.

## Integrated v0.1.6 source (2026-10-05, protocol beta.100)

The owner's release takeover includes the completed feature union in Amble 0.1.6.
Protocol `0.9.7-beta.100` aligns all consumers and preserves optional Teams,
Context, owner transfer, native remote models and web CLI account contracts.
Existing pairings, grants, token publishing and absent-capability behavior remain.

Teams preview.3 and Context require `>=0.1.6 <0.2.0` plus their actual host storage
capabilities. A current client advertises `plugin_requirement_capabilities`;
without it, Session omits the new executable catalog entries and refuses their
RPCs even when the older client reports 0.1.6. Ordinary plugins retain their
existing path. Older hosts lacking the storage contract reject admission.
Published Teams preview.2 keeps its original >=0.1.7 requirement; preview.3 needs
a separately verified archive publication. Product labels alone grant nothing.

Web account setup additionally requires Owner, current workspace authority and
`publish.manage`. Old requests retain token-only inspection/execution; new clients
retain token setup when the host omits `storePublishWebConnections`. Keep these
compatibility paths through at least 2027-04-04 and while supported peers need them.
Source fixtures cover old/current capability combinations; installed previous
release interoperability remains a candidate acceptance gate.

## Historical combined Context, Teams and owner account transfer (2026-10-04, protocol beta.99)

The integration adds accepted Context reads and shared plugin compatibility to
the earlier Teams/account union in `0.9.7-beta.99`, with all consumers and lock
metadata aligned. Retain optional `ambleTeams`, `ownerAccountTransfer` and
`integrationsContext`, SDK Stop and both `teams-storage-v1` / `context-links-v1`.
Owner-only reads, physical Owner account transfer and client product gates keep
their host checks. Existing messages, pairings, grants and absence fallbacks
remain. Installed and mixed-release qualification remain separate gates.

## Earlier combined Teams and owner account transfer (2026-10-04, protocol beta.98)

The integration combines the two independently developed beta.97 additions in
`0.9.7-beta.98`, with exact consumers and lock metadata aligned. Optional Teams
product/capability gates and owner account transfer are both retained. Existing
message shapes, permission checks and old-peer fallbacks remain unchanged.
Integrated and installed mixed-release qualification retain their own gates;
the individual branch checks do not qualify the combined host.

## Owner account transfer (2026-10-04, protocol beta.97)

Optional `server_info.features.ownerAccountTransfer` is advertised only for a
composed, live Owner session. New clients retain ordinary native account setup
when absent and do not send transfer RPCs to old hosts. Old clients strip the
optional flag and keep existing account/model paths. New bounded, strict
`owner.accounts.transfer.request/response` messages use `daemon.manage`; the host
also denies Developer and app-only sessions before payload validation and checks
live authority and exact physical socket transport at the feature boundary.
No old message or pairing shape is removed. Retain existing login/remote-model
fallback through at least 2027-04-04 and until the supported peer floor includes
this feature. Source contract tests cover additive fallback; installed previous
release combinations remain release acceptance, not inferred from those tests.

## Reviewed linked context (2026-10-04, protocol beta.98; isolated v0.1.7 work)

Optional `features.integrationsContext` advertises the owner-only
`integrations.context.read.request` / `.response` pair. New clients refuse to send
the request when the flag is absent. Older clients strip the optional capability
and continue existing integration connection and agent tool workflows. Keep the
absent-capability path through at least 2027-04-04 and while supported older hosts
remain. Pairing, transport and the `integrations_get_context` policy are unchanged.

Requests and replies require `daemon.manage`; revocation suppresses pending replies.
The renderer projection contains a timestamped document or fixed safe error copy.
It retains at most 40,000 characters of exact formatted text and marks additional
clipping partial. Provider implementations and credential management retain authority.

Plugin requirements optionally declare a Amble product range and bounded capability
IDs separately from the foundation SDK range. Host admission, client catalog
projection, invocation, authoring and app evaluation check the appropriate runtime.
Context requires Amble 0.1.7 and `context-links-v1`; an old/unknown app version receives
no Context bundle. Other existing plugins keep their foundation compatibility path.
Private plugin storage is an optional injected host directory, never a client path.
Owner downgrade removes executable catalog contributions and their query caches.
Native store clients continue refusing executable catalogs.

See the [Context implementation record](../../docs/implementation/amble-context-20261004.md)
for source and fixture evidence. Installed mixed-release qualification is separate.

## Shared model failure details (2026-10-05, integrated protocol beta.106)

`remote.models.completed.payload` and `remote.models.reply` add an optional
`failure` sibling with bounded `message` and optional `diagnostic` strings.
The source scrubs secrets and source-host paths before sharing the provider's
actual request error. The existing strict `result` union and error codes are
unchanged. Old outer parsers strip `failure`, so new source/old client and new
client/old execution host retain code-only behavior. New clients and hosts accept
old responses without details. Successful results ignore failure details.

Keep the absent-field fallback through at least 2027-04-05 and while supported
peers require it. No pairing, route, principal, project or model permission is
expanded. Parser tests cover both directions and request-owned delivery tests
retain isolation. Installed mixed-release acceptance remains release work.

## Shared model failure details (2026-10-05, integrated protocol beta.106)

`remote.models.completed.payload` and `remote.models.reply` add an optional
`failure` sibling with bounded `message` and optional `diagnostic` strings.
The source scrubs secrets and source-host paths before sharing the provider's
actual request error. The existing strict `result` union and error codes are
unchanged. Old outer parsers strip `failure`, so new source/old client and new
client/old execution host retain code-only behavior. New clients and hosts accept
old responses without details. Successful results ignore failure details.

Keep the absent-field fallback through at least 2027-04-05 and while supported
peers require it. No pairing, route, principal, project or model permission is
expanded. Parser tests cover both directions and request-owned delivery tests
retain isolation. Installed mixed-release acceptance remains release work.

## Guided app build progress (v0.1.6, reserved protocol beta.101)

`server_info.features.appBuildProgress` is optional. Updated hosts expose the
self-scoped agent tool and store `lyre.app-build.v1` using existing agent labels;
no new RPC, access level, pairing method, or provider mode is introduced. Older
clients ignore the feature and retain normal agent/preview workflows. New clients
connected to older hosts explain chat-only stage reviews and send ordinary prompt
guidance without assuming saved checkpoints are available. Unknown record versions
and malformed records do not render progress or enable Continue.

The Continue request uses the existing message ID/deduplication surface. Existing
authorization, revocation and provider-tool policy remain authoritative; a checkpoint
and its AI-reported evidence grant no access. Keep the feature gate and fallback
through at least 2027-10-04, and until all supported hosts implement progress.
Installed mixed-version acceptance remains a release gate, separate from the
prepared schema and feature checks. The owner retargeted this work to v0.1.6;
compose it additively over the full beta.100 union without replacing other contracts.

## Developer model lending eligibility (2026-10-04, protocol beta.96)

The existing lending get response adds optional, bounded `eligibility` entries
with provider ID, boolean approval and a safe explanation. Older clients strip
this field from the non-strict response; updated hosts still enforce current
eligibility for grants, catalogue visibility and Developer use. New clients
hide explicitly restricted sources; uncertain sources remain selectable. An old
host's absent field retains normal selection, grant cleanup, limits and
activity. Keep this fallback through at least 2027-04-04 and until all supported
peers handle eligibility.

The owner-requested terms restriction takes effect immediately on host update:
old ineligible grants remain visible/removable but no longer authorize use.
Identified Codex/Claude native accounts and OpenAI/Anthropic native account
services are excluded by access type. Explicit API profiles and unknown
authentication or model-license provenance remain available under the owner's
clarified policy. Owner use, pairing, project authority and transport are unchanged.
Downgrading the host restores old enforcement, so preserved files alone do not
secure a downgrade. See [ADR-0053](../../docs/adr/0053-model-lending-provider-eligibility.md).
Source compatibility checks do not establish installed mixed-release acceptance.

## Host wake access levels (2026-10-04, protocol beta.94)

Optional `features.remoteAccess.wake` holds `{ enabled, minimumRole }`, accepting
Owner or Developer. `server_info.features.hostWakePolicy` gates Overview controls.
New clients include `includeHostWakePolicy: true` on config get/set only when
the host advertises it. New hosts omit only the wake key unless requested,
keeping old clients' strict remote-access parser valid. Config pushes use
`host_wake_policy` in hello, downgrading each recipient independently, including
simultaneous old/new sources. Old-client partial edits preserve the wake rule.

Absent rules retain device flags, including default-off behavior. Explicit rules
replace them for grant issuance using live paired roles. Developer grant sync is
an owner-approved exception; administration stays denied and App-only users are
excluded. Old hosts and downgrades retain legacy controls and saved flags.
The grant RPC shape and packet transport are unchanged. Keep both paths through
at least 2027-04-04 and while any supported peer needs them. See
[ADR-0052](../../docs/adr/0052-host-wake-access-level.md).

Source tests cover old-parser projections, opt-in get/set, per-source pushes,
persisted partial edits, denial and revocation. Installed mixed-release pairing
qualification and physical sleep/wake remain release acceptance work.

## Expanded daily voice reporting (2026-10-04, protocol beta.93)

The optional `ambleVoiceDaily` sibling keeps its version-1 shape and expands the
finite ceiling to 14,400,000 ms (four hours). Pro reports 3,600,000 ms. The strict
`ambleVoice` capability and voice service JSON responses retain their existing
fields and paid `remainingMs: null` representation. Host HTTP header parsing now
accepts the eight-digit ceiling before strict schema validation.

New clients accept older hosts' absent or smaller daily allowance and retain the
strict-v1 fallback. Older daily parsers reject an above-two-hour sibling with
`safeParse`, ignore it and continue using strict-v1 voice. They cannot display the
larger finite countdown; the account-serialized service ledger still enforces
exhaustion before provider dispatch. Keep this fallback through at least
2027-04-04 and until all supported hosts/clients implement the larger bound.
Source parser, renderer, HTTP and SQL checks cover these paths; installed mixed
v0.1.3/v0.1.4 qualification in both directions remains a release gate.

## Publishing inspection intent (2026-10-03, protocol beta.92)

Optional `server_info.features.storePublishStaticInspection` advertises that
default readiness and release-tool discovery do not execute project config.
Dynamic configuration requires an `allowProjectCode: true` request;
`configurationExecutionRequired` explains when static data is insufficient.
The owner chose opening Publish or Release tools as that request's trigger, with
no extra button. Visible setup refresh can also evaluate configuration; hidden
prefetch stays static. The flag is not a saved background permission.

New clients skip hidden inspection of a host that omits the capability, since its
old implementation may run project code; opening the screen permits the check.
Old clients can continue static inspection on updated hosts, but dynamic-only
projects need an updated client to convey the opening intent. This security
exception retires default background execution; it does not bypass `publish.manage`
or the project filesystem boundary. Keep absent-capability handling through at
least 2027-04-03 and until all supported hosts implement it.

The relay resume header is independent of this protocol version. Old relays
ignore it. An updated relay persists the first admitted upgraded host's digest
and requires it after disconnect/restart; rolling that identity back to a daemon
without the header will fail admission. Unenrolled legacy IDs retain the older
connection path. Deploy relay before updated hosts and reconnect all legacy
sockets when upgrading an already active host. See
[ADR-0051](../../docs/adr/0051-security-consent-and-relay-continuity.md) for
continuity, first-enrollment limitations and recovery. Source compatibility
checks do not replace installed mixed-release acceptance in both directions.

## App icon metadata (2026-10-03, protocol beta.90)

`lyre.preview.link` accepts optional `includeAppIcon: true` after the existing
device identity proof. Only this opt-in returns `{ linked: true, appIcon }`;
ordinary links keep the exact old reply. The host resolves the current grant's
project icon and rechecks authority after reading it. No caller-selected target,
filesystem path or external image URL is accepted or returned.

`preview-app-icon` bounds raster metadata to 60,000 base64 characters within a
64 KiB reply. Each client parses the explicit response schema; ordinary identity
link validation and transport bounds remain unchanged. A pre-beta.90 host can
reject the new flag without affecting pairing or app use: clients retain the
cached icon/initials fallback. Keep this fallback through at least 2027-04-03 and
until all supported hosts implement the operation. Mixed-version installed
acceptance remains a release check. See the [implementation record](../../docs/implementation/app-icons-20261003.md).

## Locked Mac desktop consent (2026-10-02, protocol beta.82)

Optional `allowLockedDesktop` on engine open/input commands is set by the
host's whole-desktop service, never by the viewer. Each input is authorized
anew. Absence means locked-input refusal; older engines strip the additive
field and retain that refusal. Updated desktop settings expose the option
only when local-owner HTTP supplies `desktopEnabled`. The strict legacy
`server_info.features.lockedHost` shape is unchanged. Existing client desktop
messages and pairing paths are unchanged. Keep these absence defaults through
at least 2027-04-02 and until every supported host includes the capability.
Schema and browser checks are source evidence; installed mixed-peer and Mac
lock/password acceptance remain separate.

# Protocol Compatibility

## Reviewed profile configuration (2026-10-03, protocol beta.86)

Optional `server_info.features.sharedAgentProfilesCas` advertises host-validated
profile import through the existing config request/response envelopes. New clients
require both that capability and owner-only revision metadata. Without either,
import is unavailable; ordinary profile editing and clipboard export remain.
Old clients retain their existing config patches. Pairing, transport and grants
are unchanged. Keep this absence behavior through at least 2027-04-03 and until
all supported hosts implement the operation.

The `sharedAgentProfilesImport` marker must be the only config patch key. The host
requires `daemon.manage` before feature validation, accepts only bounded portable
profile fields, and synchronously compares the full current profile revision
before applying the reviewed array. A stale revision fails and requires another
review. Local advanced fields survive for retained profile IDs. No provider
credentials, executable configuration or automatic agent launch are imported.
Source schema, session, service and browser checks are recorded in
[shared configuration](../../docs/implementation/shared-configuration-20261003.md);
installed mixed-release and physical-device acceptance remain release checks.

## Local Files import (2026-10-02, introduced beta.84; composed beta.85)

Files import was added during beta.84 assembly and is retained in the composed
`0.9.7-beta.85` union alongside the earlier beta.83 contracts. Clients offer file
drops only for a local daemon advertising optional `server_info.features.localFileImport`.
An older host that omits the capability receives no `fs.file.import.request`;
older clients retain their existing file creation and writing workflows.

The host independently denies imports from remote, paired-principal, Developer
and viewer-desktop sessions. Existing `workspace.write`, project filesystem and
peer-claim checks apply, with mutation authority rechecked before publication.
Individual files are limited to 8 MiB decoded and 11,184,812 base64 characters;
the host validates decoded bytes and rejects malformed content, unsafe names,
traversal and symlink destinations. Directory drops are unsupported.

`expectedRevision: null` permits creation only. An existing destination returns
`exists` with its revision; replacement requires explicit client confirmation and
that reviewed revision. A changed destination returns `conflict`. Replies correlate
by `requestId` and distinguish `imported`, `exists`, `conflict` and `error`.
Pairing, grants and existing file operations keep their authority. Source checks
do not establish installed old/new peer acceptance in either direction or native
OS drag/filesystem support. See the
[local Files import record](../../docs/implementation/local-file-import-20261002.md).

## Workspace notification preferences (2026-10-02, protocol beta.85)

The composed `0.9.7-beta.85` adds optional `workspaceNotificationMutes` to
`client_heartbeat` and `register_push_token`, with optional
`server_info.features.workspaceNotificationPreferences`. The receiving device's
preferences are scoped by host and workspace; the wire map uses host-local
workspace IDs. It permits at most 2,000 IDs of 1-512 characters, with nonnegative
safe-integer epoch-millisecond deadlines or `null` for indefinite mute.

Old clients omit the map and retain existing notification-mode behavior. Within
an admitted client source, omission preserves a previously supplied map; `{}`
clears its workspace overrides. An absent map, missing workspace or expired
deadline adds no suppression. Global notification modes, admitted identities,
grants, revocation, attention state and click/navigation behavior remain in force.
Older hosts ignore the optional field and cannot filter background pushes by
workspace. Clients retain their local-alert filter there and explain the needed
host update. A disconnected host cannot receive changed preferences until
reconnection; its stored push lease uses the last received map. The menu states
that reconnect requirement without claiming background push preferences changed.

Existing pairing and transport contracts remain unchanged. Source-level optional
field and delivery checks do not qualify installed mixed-release peers in either
direction or physical-device notification delivery. See the
[workspace notification record](../../docs/implementation/workspace-notifications-20261002.md).

## Additional context integrations (beta.77)

`integrations.connection.list.request` accepts optional `includeAdditionalProviders`.
Hosts return Discord/Linear provider IDs only when that field is true; an old
client receives the original Slack/Teams list. New clients send the opt-in, which
old hosts strip through their existing object parser. The returned provider list
gates the new setup rows and mutations, so an old host receives no new-provider
save/remove operation from the UI. Existing schemas, credential files and
`daemon.read`/`daemon.manage` authority remain. Parser/session/hook fixtures cover
both source-level directions; installed mixed-release peers remain release
acceptance. See the [integration record](../../docs/implementation/provider-integrations-20261002.md).

## Desktop command discovery (2026-10-02, protocol beta.81)

Optional `scripts` on `publish.desktop.inspect.response` selects project-declared
build and release commands. A selected workflow retains `status: manual` and
directs older clients to Custom; it never makes the raw Electron Builder upload
endpoint ready. Existing `publish.script.list/run` messages and `publish.manage`
authority are unchanged. New clients use the existing Electron Builder flow when
the field is absent. Keep this compatibility path through at least 2027-01-02.
Contract and host/component tests cover both payload shapes; installed
mixed-release acceptance remains a release gate.

## Scheduled task intent (2026-10-02, protocol beta.80)

Optional `taskMode` on schedule create/update, stored schedules and summaries uses
the existing Agent/Plan/Debug/Multitask/Ask enum. `messages` retains its existing
exports; the shared enum now lives in `task-mode.ts` to avoid a schedule/message
schema cycle. Provider `modeId` and authorization are unchanged.

New forms also frame the saved prompt with the existing task-mode helper. Older
hosts ignore the optional metadata and execute that guidance. Updated forms infer
the mode from recognized framing when an older host returns no metadata. Older
clients omit the field; plain schedules retain their previous execution, while
updates to schedules that already carry a mode preserve it. New hosts forward the
field to each run's history. Keep the optional field and framing fallback through
at least 2027-04-02, and do not retire them before supported peers handle the field.
Schema, legacy form hydration and mock-host checks are source evidence; installed
mixed-release acceptance remains a release gate. See
[schedule mode implementation](../../docs/implementation/schedule-modes-20261002.md).

## Saved-app remote starting (2026-10-02, protocol beta.79)

Optional source `launchAvailable` gates the new `stream.apps.launch.*` method.
It is absent on older hosts; new desktop/web clients retain the previous closed
app recovery row there. Old clients ignore the field and keep listing/viewing
open apps. The optional `StreamEngineHost.launchSource` and new engine bridge
messages require an advertising local desktop engine. Absence never implies
support. Keep this fallback through at least 2027-10-02 and until the supported
host floor includes beta.79. Requests contain only a validated opaque source ID;
owner RPC authority and per-source control grants both apply. This preserves
beta.78's audio opt-in and all existing stream and pairing contracts. Source
compatibility tests do not replace installed mixed-release acceptance.

## Desktop audio opt-in (2026-10-02, protocol beta.78)

Optional `systemAudio` on desktop availability and the desktop open request
negotiates multi-track playback. New clients send true only to advertising
native hosts. Missing/false requests produce video only on updated hosts; old
clients ignore availability's extra field. New clients retain the prior request
shape on older hosts and keep their existing playback guard. The optional engine
field carries that decision to Electron without changing admission or grants.
Keep video-only absence through at least 2027-04-02 and until the supported client
floor handles multiple tracks. This preserves beta.77's concurrent additions.
Source and browser coverage is recorded in
[direct network desktop](../../docs/implementation/direct-network-desktop-20261002.md);
installed mixed-release acceptance remains separate.

## Cross-host workspace provisioning (beta.77)

The local cross-host bridge accepts additive `create_workspace`, bounded optional
workspaceOptions, caller-supplied requestId, and optional result createdWorkspaceId.
It retains beta.76 contracts and every older agent operation. An existing approved
project workspace anchors creation; the target allocates a fresh managed worktree
through its existing workspace RPC. Request correlation and target idempotency share
the same UUID. App-only access, source/target project policy and revocation retain
their existing authority. The local daemon, Main and renderer must be updated together
to expose the operation; older local responders reject it before dispatch. Existing
pairings, transport negotiation and target agent/workspace methods are unchanged.
Source schema/denial/replay tests do not establish installed mixed-release acceptance.

## Automatic provider history intake (composed beta.87)

Hosts advertise optional `automaticSessionImport`. New clients gate app-choice
intake once on this capability and pass optional `preserveArchived` to the existing
recent-provider-session and import RPCs. Listing deduplicates archived Amble handles;
import also refuses archive restoration after discovery. Old requests keep their
existing explicit restore behavior. There are no new message discriminators,
required fields, transforms or permission changes. Older hosts retain individual
session discovery/import and Amble history while automatic intake requests an update.
Mixed-release installed acceptance remains separate from schema/source tests.

## Native project setup addition (beta.67)

Protocol `0.9.7-beta.67` adds the optional `nativeProjectSetup` host feature.
New clients request Expo inspection metadata and use project preparation actions
only when that feature is advertised. Hosts omit the metadata from legacy
inspection responses unless the caller explicitly requests it, preserving the
strict older native-control schema. Existing native preview and host SDK setup
actions retain their contracts. See the native preview repair record in
`docs/implementation/native-preview-fix-20261001.md` for source verification and
outstanding installed-peer acceptance.

## Local build publishing (0.9.7-beta.74)

Hosts with an injected local publishing manager advertise optional `localPublish`.
New clients gate `publish.local.request/response` on that capability and correlate
workspace, operation and receipt. Existing store publication and preview methods
remain available to older peers. Management requires existing `publish.manage`;
Developer and app-only access cannot configure, build or inspect host releases.
The strict additive schema carries structured commands, workspace revisions and
bounded status, with fixed diagnostics rather than process output or host paths.
Local replies also receive a strict Zod check because the installed generated
object validator omits unknown-key rejection. Existing message parsing is retained.

Published apps use independent `amble-local-publish:{appId}` targets in the existing
private preview lane. Every reserved target fails closed if absent or retired.
The transport and lease limits remain unchanged. Optional rendered/download hints
are host-derived metadata; downloads require a separate explicit live grant.
Plain identity-link replies stay exactly `{linked:true}`. Only a request with
`includePreviewCapabilities:true` receives new hints. Strict account restore and
legacy team rows remain unchanged; new team metadata is explicitly requested.
The new owner team-create request accepts an explicit literal-true download choice.
It permits a missing desktop source only when every target structurally names a
published build, which the host then validates against its live configuration.
Development and mixed teams retain the source requirement. New options are sent
only after host capability negotiation; saved strict Team rows receive no new field.
Artifact manifests are paged at 32 entries, and chunks carry at most 32 KiB of raw
bytes, preserving the existing 64 KiB response limit. These source contracts do
not establish installed mixed-release or physical-device acceptance.

## Native desktop committed text (0.9.7-beta.73)

This additive contract retains beta.72 provider/account changes. Physical key
events accept optional bounded `code`; older key-name events remain valid and
older hosts retain their existing key behavior. `textInput` is optional on host
capabilities and opened native sessions. Absence means unsupported, not inferred
support from `nativeInput` or a version number. Support is captured at opening
and does not widen when registration changes.

Only an explicitly supported control session may send `{kind:"text",text}`.
The client keeps its local draft and uses the final editing snapshot; it sends
no preedit or per-character key fallback to older hosts. Native service, daemon
proxy, engine and sink preserve their existing connection/source/grant/lock
checks and validate the whole bounded Unicode request. Schemas stay structural;
the explicit semantic normalizer validates then canonicalizes CRLF/CR to LF.
Old clients do not receive a new top-level message or input discriminator.
Source tests cover legacy capability absence and existing keys; installed
previous-release peers in both directions remain release acceptance.

## Claude CLI accounts (0.9.7-beta.71)

Hosts advertise optional `providerClaudeAccounts` separately from Codex's
`providerCliAccounts`. The additive optional provider on save-account accepts only
Codex/Claude; absence preserves Codex semantics. Account lists may include both,
while legacy key lists remain unchanged. New clients filter accounts per provider
and gate Claude controls on its capability. `cliAccountSource` adds optional Claude
metadata; provider/authentication pools remain distinct. Account paths/credentials
stay host-owned. Beta.71 retains beta.70 shared-queue and beta.69 key/account behavior.
Installed previous-release host/client combinations remain release acceptance.

## Shared queued-message Send now (beta.70)

The additive `shared.queue.send.request/response` pair references a host-owned queued
request by source, agent, item and expected text. It uses the existing bounded retirement
snapshot and never sends attachment bytes to the selecting client. Hosts advertise
optional `sharedPendingQueueSend`; new clients require it before sending this RPC and
explain a disabled Send icon on older hosts. Older clients retain the unchanged publish,
edit, cancel, stage and snapshot messages. Saved pairings, connection paths and protocol
handshakes are unchanged. Beta.70 preserves all beta.69 contracts. Source schema and UI
checks are recorded in `docs/implementation/mobile-workspace-queue-20260930.md`; installed
previous-release connections in both directions remain release acceptance.

## Codex CLI accounts (0.9.7-beta.69)

The optional `providerCliAccounts` handshake feature gates new list-accounts,
save-account, edit-account and remove-account operations on the existing owner-only
provider.keys RPC. Existing key operations, response bounds and old-client lists
are unchanged. Optional `cliAccountSource` and opaque `cliAccountKey` snapshot
fields identify native Codex account pools separately from directKeySource.
New clients do not send account operations to old hosts; old clients ignore account
metadata and can still use profiles through their previous custom-provider workflow.

Manual/automatic switching reuses the existing agent config RPC and scoped host
authorization. Account homes and rollout paths never enter the account RPC or
snapshot metadata. Native credentials remain with Codex. The existing admin config
projection retains its owner-visible profile settings; no credential is copied.
This is source-level/additive contract validation. Installed previous-release peers
must still be checked before shipping a combined release.

## Combined Amble 0.1.5 contract (beta.67)

The combined foundation protocol is `0.9.7-beta.67`. It retains the Mac beta.61
contracts and the subsequent optional rendered-preview, targeted-window,
CLI discovery, Automatic key-order and release-tool additions. Exact workspace
consumers and the npm lock agree. New clients use existing capability/catalog
gates before sending these additions; older peers keep their existing flows.
This version alignment is source integration. Installed 0.1.4/0.1.5 connections
in both directions remain release acceptance.

Beta.67 adds optional `scriptDiscovery` to successful `read_project_config_response`
payloads: the full bounded script catalog and suggested names. Raw `config` and
revision semantics are unchanged. New clients retain manual Add when an older host
omits the field; older readers ignore it. Discovery stays behind the existing
known-project read boundary and grants no execution permission. Protocol tests
cover both field-presence directions; installed peer acceptance remains separate.

The app and the daemon are separate products that ship separately. A user updates the app from an app store or a desktop auto-update; they update the daemon when they feel like it. Every combination happens in the wild: new app against an old daemon, old app against a new daemon, and both sides months apart.

In development both sides are always the same version, which is why this is the constraint contributors miss most often.

Three rules follow from it.

## The support window: the previous release, both directions

The verified floor is the previous shipped release, in both directions. A daemon one release behind still pairs, connects and serves existing functionality to the current client; a client one release behind does the same against the current daemon. Paired daemons hold to the same floor with each other.

Verify the floor on every release: connect the previous version to the candidate in both directions, reusing a saved connection or pairing, and exercise workspace and chat continuity plus one real workflow. The floor is not a ceiling; the protocol contract below keeps peers further apart parsing and working, and the feature contract covers what only newer peers can do. See [qa.md](qa.md) for the evidence bar.

## The protocol contract: always compatible

A schema change must not break parsing in either direction. An old app still parses messages from a new daemon. A new daemon still parses messages from an old app.

`hello` carries an optional credential. The daemon accepts a client protocol version from its minimum through newer client versions, selects the lower of client and daemon maximum, and reports it as optional `server_info.protocolVersion`. A `hello.rejected` frame precedes an auth close only when the client sent `hello.auth` or advertised `hello_rejection`; older clients receive the existing WebSocket close code and reason. This avoids sending them a new top-level message their validator does not recognize.

- New fields are `.optional()` with a sensible default.
- Never flip optional to required, remove a field, or narrow a type. `string` to `enum` and nullable to non-null are both narrowing.
- A field you stop sending stays accepted. You stop writing it, you don't stop reading it.
- Wire schemas are pure structural declarations. No `.transform()`, `.catch()`, or `.preprocess()` on WebSocket message schemas â€” normalization happens in an explicit pass after validation. The reason is in [protocol-validation.md](protocol-validation.md): inbound validators are generated, and the generator only compiles pure schemas.
- Plain `z.union()` is forbidden when every branch shares a literal tag. Use `z.discriminatedUnion()`.
- `.default()` belongs on primitive leaves only, never on item schemas inside large arrays or big inbound containers.

Two questions to ask before you commit a schema change:

1. Does a six-month-old app still parse this message?
2. Does a six-month-old daemon still send something this app accepts?

If you can't answer both with yes, the change isn't done.

Schemas live in `packages/protocol/src/messages.ts`. New RPC names follow [rpc-namespacing.md](rpc-namespacing.md).

## The feature contract: per feature, gated once

Local webpage deep links add optional `initialPath` to rendered-preview open and
local engine-open requests (`0.9.7-beta.63`). It is a bounded same-origin path, not
a client-selected URL or port. Hosts advertise `previewRenderedNavigation` only
with the rendered engine. New hosted clients require that capability before
requesting a deep link; ordinary root-page opens omit the new field. Old clients
continue to open the root on new hosts, and root previews on old hosts are unchanged.
Proxy-based viewers apply the same path locally under their admitted private origin.
Phone clients keep the original native `openViewer` entry point and use the additive
`openViewerAtPath` only for a deep link. A missing method is detected before host
requests or replacement of an existing viewer. The path stays out of the host's
strict workspace/script target; saved connections and root viewing are unchanged.

Saved native-app streams may advertise `maxFrameRate` in `stream.apps.list.response`.
Only then does a new viewer send the optional `maxFrameRate` in
`stream.session.open.request`. Older hosts omit the field and continue receiving
the existing request; older clients omit the request field and continue to open
the host's 30 fps default. The host validates the bound and clamps the request
before capture. This setting changes only a session's media cap and does not
change app grants or desktop-control authority.

Features don't have to work across versions. A new feature usually needs a new daemon capability, and old daemons don't have it.

The app checks for the capability and either runs the feature or tells the user to update the host.

- **No fallback paths.** Don't build a degraded version of the feature for old daemons. Don't fan out across legacy RPCs to simulate a capability that isn't there. The user updates or doesn't get the feature.
- **No defensive branches spread through the feature.** Detection happens in one place, and everything downstream reads a clean shape.
- Capability flags live in `features` on the `server_info` message (`packages/protocol/src/messages.ts`, the `server_info` schema).

Existing functionality keeps working across versions because of the protocol contract. Gating a new feature never substitutes for that.

Browser owner LAN reconnect adds no required wire field: a new browser learns the
existing optional authenticated LAN offer, while the upgrade proof travels in a
WebSocket subprotocol. Older hosts reject that browser upgrade and the client
uses its saved relay. Older clients ignore the optional route and keep their
existing connection. The browser keeps the route in a separate cache so a
previous browser release can still read its saved pairing after downgrade.

### Earned usage resets (2026-09-29)

`server_info.features.usageResets` is optional. The client sends
`usage.reset.read.request` and `usage.reset.consume.request` only when that flag
is true and the session has `daemon.manage`. New hosts send the corresponding
responses only to a caller of those RPCs. Older clients ignore the optional flag
and continue ordinary usage reporting; new clients hide direct redemption when
an older host omits it. Existing report formats and pairing are unchanged. The
host independently requires `daemon.manage` and verifies the report's account
before any provider mutation. Mocked contract and UI tests cover the missing
capability and denial cases; installed previous-release pairing acceptance
remains part of the release gate.

## Client capability ownership

The client package advertises the protocol behavior it implements. Add each new capability to
its exhaustive defaults and implement the associated subscription or decoding behavior there.
The app, CLI, and plugins inherit those defaults; they supply only host resources such as browser
automation, or explicit overrides. A schema accepting a message does not establish support for
its delivery semantics.

On capable daemons, connecting creates no timeline or event demand. Client subscriptions own their network membership,
release it on unsubscribe, and restore it after reconnect. Raw message observers inspect traffic
without requesting streams. Application caches and which agents are visible remain caller-owned.

## Owned observations

`owned_subscriptions` and `server_info.features.ownedSubscriptions` negotiate the source-owned
contract described in [architecture](architecture.md#websocket-protocol). The client selects delivery
behavior once at its connection boundary. App workflows use the same observation interface on both.

With an older daemon, the client uses the existing connection and legacy RPCs. Directory subscriptions
remain shared and last-query-wins. Local handle IDs identify listeners; they do not promise independent
server filters. Timeline and event membership retain their existing shared behavior. Releasing a handle
detaches its listener and uses the old unsubscribe operation where one exists. Broadcast-only hosts keep
broadcasting; readiness there means local attachment, not a daemon acknowledgement. No extra sockets
or multiplexing emulation are introduced.

Preserve established workflows when changing delivery internals. Independent filters and quiet
connections require a capable daemon; opening the app, reading history and using terminals do not.
Pre-registry workspace grouping and legacy event normalization belong inside the client boundary.

Old clients keep their existing wire shapes and slot behavior at the daemon's source boundary.
The adapter keys legacy slots by physical socket, so an old connection cannot replace a modern
sibling's observation even when both use the same logical client ID. Optional wire IDs stay accepted
for parsing compatibility; modern requests cannot select their subscription ID.

## Connection methods: add alongside, retire on schedule

Changing how a client reaches a daemon (discovery, pairing invitations, direct LAN, desktop socket/pipe/SSH, relay, or a handshake version) can strand a device that is already paired. A saved connection is user data. An update must not require re-pairing, re-entering a credential, or losing a trusted host because the transport moved underneath it.

- Ship the new method alongside the old one. The new side detects what the peer supports once at the connection boundary, the same way features gate on `server_info.features.*`, and uses the old method for old peers.
- Keep reading the old forms. Saved host records, invitation payloads, relay handshake messages and stored credentials from earlier versions stay accepted. You stop writing an old form when the writer moves, not when the reader does.
- Retire the old method in its own dated change. Tag it like any other shim and name the version it can go and the floor that must be met first:

  ```ts
  // COMPAT(relay-v1-handshake): added in v0.3.0, remove after 2027-03-20 once daemon floor >= v0.3.0.
  ```

  Six months is the usual minimum. Removal deletes the shim and the tag together.

- An insecure or broken method may be retired before that floor. That is an ADR decision, and it ships with an explicit migration path and a diagnostic code for the peers it rejects, never a silent connection failure.

A test that proves an older peer still connects stays as long as the compatibility does, and is deleted in the same change as the shim.

## Targeted app sizing: protocol 0.9.7-beta.62

`StreamSource` and opened stream sessions may advertise `windowResize: true`.
Only a control viewer with that negotiated session capability sends the new
`stream.session.resize` request. Older hosts omit it and keep existing viewing
and input behavior; older clients ignore it. The registered local engine uses
the corresponding `stream.engine.resize` pair. Dimensions are bounded logical
pixels and the response contains the host's measured result. Missing support
is an explicit denial, never a fallback to changing a physical screen.

`COMPAT(appWindowSize)` keeps capability omission valid. Reconsider it only
after 2027-09-29 and once the supported host floor includes beta.62; installed
previous-release combinations remain part of release acceptance.

## Every shim is tagged and dated

A shim that exists for old-app or old-daemon support carries a comment naming it, the version it arrived in, and when it can go:

```ts
// COMPAT(workspaceFileEditing): added in v0.2.0, remove after 2027-01-18 once daemon floor >= v0.2.0.
```

`rg "COMPAT\("` is the full cleanup backlog, so:

- One tag per shim, at the site that has to be deleted.
- Give it a name, a version, and a removal condition or date. Six months out is the usual default.
- Never bury compatibility in an untagged `??` fallback or an optional-chain tunnel. Untagged back-compat never gets removed, because nobody can find it.

When a tag's condition is met, delete the shim and the tag in the same change.

## QA

Tests don't fully cover compatibility. If you touched `packages/protocol`, say in the pull request why an older app still parses your message and why an older daemon still satisfies your app. See [qa.md](qa.md).

### Public service links (2026-09-25)

ADR-0033 retires unauthenticated public aliases as a security exception to the previous-release workflow floor. A v0.1.3 client still parses the unchanged script payload and can use its local URL and existing private preview path with a new host; a copied bare public URL gets `PUBLIC_LINK_UNAUTHORIZED`. The new client keeps its tagged legacy `proxyUrl` classification for a v0.1.3 host and uses its existing connection and preview workflows. Public-link controls are local-owner-only and report `PUBLIC_LINK_HOST_UNSUPPORTED` when the older host lacks the owner route. The owner must review the migration notice and issue new links. Installed-peer matrix acceptance remains a release gate.

### Managed CLI installation on a selected host (2026-09-23)

2026-10-03: protocol beta.88 adds optional `autoUpdateProviderClis` to mutable
daemon config and its existing patch request. Updated hosts explicitly return
false unless enabled; clients offer the Overview toggle only with this field,
`providerInstallation` and `daemon.manage`. The field has no parsing default, so
an old host cannot appear to support the new behavior. Existing requests, session
job ownership and provider overrides remain compatible. Automatic host jobs use
the existing bounded status/cancel shapes and owner authorization. Turning off
automatic updates does not disable manual updates. Source fixtures cover omitted
fields, boolean validation and authorization; installed previous-release matrix
acceptance remains a release check.

`provider.install.status/start/cancel` and the optional `providerInstallation`
server-info feature bit are additive. New clients offer the fixed-recipe install
action only when the selected host advertises the bit and grants
`daemon.manage`; older hosts continue to pair, connect and launch already
installed CLIs through their existing profile path. An old client continues to
use its local same-machine installer, if present, and ignores the new host bit.
No existing RPC or saved provider override is retired. Installed old/new peer
matrix evidence remains a release requirement.

### Optional virtual displays (2026-09-25)

`stream.desktop.status.response.availability.virtualDisplay` and the screen
`kind: "virtual"` marker are optional additions in protocol beta.47. A new
client offers Create only after the selected host advertises a ready capability
and an advertised mode; it never sends the new owner-management RPCs to an older
host. Existing physical-screen open, saved gateway, and per-app stream messages
are unchanged. Old clients can ignore the added status fields and continue their
existing desktop workflow. The host still enforces owner management, creator
connection ownership, and desktop grants; a UI capability check is not authority.
Installed old/new peer verification remains required before release.

### Workspace script execution diagnostics (2026-09-23)

`WorkspaceScriptPayload.executionId` and
`server_info.features.workspaceScriptExecutions` are optional additions. A
new client sends `workspace.script.execution.list/get` only when the host
advertises the feature; an old host still supplies the existing script status
and output tail. An old client ignores the new status field and never receives
unsolicited execution-detail responses. The read RPCs require `workspace.read`
and check the requested workspace, script, and execution identity at the host.

### Connected-computer orchestration (2026-09-23)

The shipped v0.1.3 Windows source at commit
`422de7b754ec3508a29832574d321642af315419` already has the
`peer.connection.list` RPC, its optional `peerServerId` filter, the
`features.peerCoordination` opt-in, and the cross-host task sheet. The current
client uses that existing RPC to check accepted connection records on both
computers before planning or dispatching a task. No replacement connection
method, wire shape, saved pairing, or host authorization rule is introduced.
An opted-in v0.1.3 host can participate when both computers have accepted and
the client has the existing access to each. If the feature is off, the UI
directs the owner to enable it; if either host cannot answer, the task stays
unavailable without clearing saved target or planner choices. An older client
keeps using its original task flow against a current host because the host RPC
and its feature gate remain unchanged. Source and browser tests cover these
contracts; installed v0.1.3/new-client and old-client/new-host acceptance is
still required before release.

### Absent provider runtime (2026-09-26)

`ProviderSnapshotEntry.notInstalled` is an optional addition to an existing
entry; every other field, RPC and saved provider preference is unchanged. A host
sets it only for a provider whose own runtime it owns and has not installed, and
only when that provider's catalogue could not be loaded. An old client ignores
the field and keeps listing that provider with the failure it shows today, so a
previous release still pairs, connects and launches every provider it already
could. A new client leaves the entry out of model pickers and keeps the
provider's own setup surface, which is where install and retry already live. A
runtime that is installed but unreachable keeps the field absent and reports its
status instead, so an existing error and retry path is never removed. The host
republishes the provider's catalogue when the install state changes, so no
client reload is needed for the provider to return.

### Account-deletion retention policy (v0.1.5 source, protocol beta.54)

`AccountDeletionPolicySchema.replayDays` now accepts zero as well as the
previous positive values; the website parser does the same. The request and
progress phases are unchanged, so a new client can review either the older
service's positive-day policy or the proposed zero-day policy. This is a parser
broadening, not proof of the reverse direction: the installed prior native
client requires `replayDays >= 1` before it displays review, and a zero-day
prepare response would break its existing in-app deletion path. The staged
service source uses a distinct legacy policy version and an actual one-day
raw-reference hold while the job is still pending, purged before completion,
for clients without a v2 marker. New native and website transports send
`Accept: application/json, application/vnd.lyre.deletion-policy-v2+json` on
authenticated prepare and request, and bind request to the reviewed policy
version. An old service can ignore that Accept value and return its older
positive-day policy; the widened client parser accepts it. The retained
prior-release parser source accepts the staged truthful legacy `0/1/1` review
and rejects the unmarked `0/0/1` response as expected. These are source-level
checks, not installed-peer acceptance. The old Edge source has no explicit
OPTIONS/CORS response; the new Accept marker does not add a custom-header
preflight, but old website cross-origin behavior remains unproven because its
Authorization and JSON request already require preflight. An external web form
alone does not make the old in-app path compatible. Hold the service cutover
until both peer directions and the actual device route are verified.

### Provider MCP capability serialization (v0.1.5 source, protocol beta.55)

`ProviderSnapshotEntry.supportsMcpServers` is an optional boolean retained in
both full and compact provider snapshots. True and false preserve the provider
adapter's capability; absence remains unknown for older hosts. Older clients
ignore the additive field. MCP registry access still requires `daemon.manage`;
this schema repair adds no RPC or authority. Focused parsing and persistence
tests and independent source review passed; installed mixed-version acceptance
remains a separate release gate.

### Local endpoint presentation identity (protocol beta.57)

`ProviderSnapshotEntry.localEndpointKey` is optional in full and compact snapshots.
The host derives it only for saved `local-*` providers from the normalized saved
connection address and publishes a truncated SHA-256 digest, never the address.
Older clients ignore the extra field and keep their existing provider rows. New
clients keep separate rows for older hosts that omit it. Model selection and
saved provider IDs remain unchanged. Installed mixed-version acceptance remains
a release gate.

## Project CLI executable discovery (2026-09-30)

`cliToolDiscovery` is optional. New clients send `cli-agents.find-tools.request`
only to advertising hosts; absent flags retain manual terminal-profile creation,
launch and work linking. Older clients ignore the extra flag and continue using
unchanged CLI work requests. Lookup returns bounded command/name/status results;
it adds no profile fields, pairing migration, workspace authority or launch
arguments. Both request and response require computer-owner `daemon.manage`.
Mixed-version evidence here is contract/browser coverage, not installed-release
pairing acceptance. See the project CLI implementation record.

### Independent native preview screens (2026-10-01, protocol beta.68)

`nativePreviewTabs` is optional. Only advertising hosts receive a control
`previewId` or the new `close` action. Each device-local workspace preview tab
has its own bounded ID; a response echoes it and the developer reply boundary
matches workspace and instance before delivery. Requests without an ID retain
legacy single-preview selection, with no added response field. New clients keep
that flow for older hosts; older clients keep their request/response shapes on
new hosts. No pairing or connection migration is introduced. App-only native
grants still bind the exact workspace/script name and native target; a grant to
one tab does not authorize another instance. Host-owned fixtures cover legacy
requests, scoped cleanup, denial and reply correlation. Installed old/new peers
and simultaneous physical-device delivery remain release acceptance work. The
Windows coordinator must reconcile Mac beta.68 with PC beta.73 before packaging.

## Configured Gemini native accounts (0.9.7-beta.76)

Clients advertise `gemini_native_accounts` to accept the new Gemini source identity
in provider snapshots. Hosts strip that source/home metadata when absent; ordinary
Gemini ACP providers remain visible. Compact snapshot hashes separate the negotiated
catalogs. This addition does not advertise Gemini in the legacy managed native
provider array or change account-list requests. Existing Codex/Claude and expanded
Copilot/OMP/OpenCode groups and API-key workflows retain their gates. Configured
Gemini CLI owns authentication; exact native history transfer has separate source
and native-reader/writer qualification. Live login/inference, installed and mixed
release acceptance are tracked in the provider turnover implementation record.

## Automatic switching membership (0.9.7-beta.77)

Hosts optionally advertise `providerKeySelection` when they enforce the bounded
`lyre.keys.selection` agent label, mapping switching sources to selected profile
IDs. Clients without the feature keep the existing automatic/order workflow;
new clients with older hosts do not expose membership editing or send draft
selection metadata. Missing metadata keeps the legacy eligible pool. Explicit
empty membership means no candidates; malformed metadata fails closed. IDs can
only narrow enabled same-service host candidates and never grant authority.
Native login homes remain deduplicated after filtering. Existing clients may
continue individual model selection and priority updates; the new host retains
membership metadata and enforcement. No pairing, transport or handshake changes
are introduced. Source compatibility checks are not installed mixed-release
acceptance evidence.

## Negotiated context provider intersection (0.9.7-beta.78)

`acceptedProviders?: string[]` on `integrations.connection.list.request` declares
which provider IDs the client can parse. The bounded list accepts unknown future
IDs; hosts return only the intersection with their supported providers. Current
clients advertise Slack, Teams, Discord, Linear, GitHub and Notion, and retain
`includeAdditionalProviders: true` for beta.77 hosts that strip the new field.
The boolean alone returns exactly the four beta.77 providers. No opt-in returns
exactly Slack/Teams. An explicit empty accepted list returns an empty list.

This compatibility path remains through at least 2027-04-02 and until the client
floor is raised. New clients hide unsupported provider setup and reject its
save/remove before dispatch. New provider IDs do not appear unsolicited in old
client list responses. Existing connection grants, token storage and
`daemon.read`/`daemon.manage` gates are unchanged. Protocol parser, actual client
wire, host session denial and browser tests cover these three generations;
installed mixed-release acceptance remains a release gate. See the
[follow-up record](../../docs/implementation/provider-integrations-more-20261002.md).

## Modern usage sources with retained usage contracts (2026-10-02 candidate)

The new internal usage-source model has explicit adapters to the retained wire
reports, including windows, headline, error and summary fields. Previously capable
hosts/clients continue to exchange their existing shapes; legacy provider.usage.list
and agent.resolve_usage_report paths remain. Host-owned rows compose with modern
plugin projections, with host precedence only for matching host rows; same-named
plugin accounts are not collapsed. Optional legacy discovery/identify and active
session references have a dated compatibility adapter. Provider options remain
JSON-only at agent and schedule boundaries; this adds no authority.

The isolated and Main beta.82 additions are composed as 0.9.7-beta.83, with exact
workspace consumer and lock references. The union retains desktop consent and
discovery, Gemini negotiation, provider intersection and the usage wire adapter.
Integrated compatibility checks and installed mixed-release acceptance remain
required; the version assignment alone is not acceptance.
Protocol/client fixtures, installed legacy plugin mock-daemon cases and modern
usage daemon cases pass for the isolated source. Those fixtures do not establish
both directions between installed released peers. Preserve the final Main session
callbacks, provider filtering, saved usage and live policy during integration.

## Viewer source versions (0.9.7-beta.91)

Hosts advertise `viewerAppSelection` for the workspace-scoped app choice and
`viewerAppBuildVersions` for the expanded version/script catalog. New clients send
`includeBuildVersions: true` only with the latter capability. Older requests still
receive the original closed target shape, with no unsolicited version metadata;
new clients keep the original operation on beta.90 hosts and do not dispatch it
to hosts lacking selection. Exact saved releases extend the existing reserved
script identity rather than pairing storage. Canonical grants remain unchanged.

Current viewers re-admit their saved pairing after a choice change or healthy
replacement of Always use latest. Older viewers can reopen the same pairing;
automatic switching requires the new recovery envelope. Fixed releases stay on
their saved snapshot, and Stop/revocation retain denial behavior. An older host
ignores the separate choice file. No discovery, handshake or connection migration
is introduced. Both installed old/new release combinations remain qualification
work; fixtures establish only source compatibility.

## Connection file downloads (0.9.7-beta.95)

Optional `fileDownloadTransport` advertises `file.download.request/response`.
Clients request single-use tokens through the existing authorized workspace,
upload or queue owner, then redeem bounded sequential chunks over the active
connection. Old hosts receive no new RPC. New desktop clients retain an explicit
main-process HTTP save for reachable direct old hosts; relay with an old host
shows an update requirement and never uses a saved LAN address. Old clients keep
the existing token/HTTP API unchanged through at least 2027-04-04 and until the
supported peer floor is raised. No handshake, pairing or navigation policy changes.

Receiving desktop updates provide the native save bridge. Sending host updates
provide relay transfer and SHA-256. Browser/phone direct behavior is retained.
Source-level mixed-capability checks are not installed mixed-release acceptance.
See [implementation and evidence](../../docs/implementation/remote-file-downloads-20261004.md).

## Optional versioned extensions (0.9.7-beta.97)

Manifest/catalog requirements may include a Amble product range and named host
capabilities alongside the existing foundation SDK range. Missing/unknown product
versions and missing capabilities deny only extensions that declare them. Ordinary
plugins keep the earlier SDK behavior. Product checks never use the SDK's stable-core
prerelease fallback. Installation/loading/update enforce host requirements before
compilation or execution; a session filters outgoing code and rejects invocation
for incompatible clients. Existing owner-only authorization remains ahead of both.

Amble Teams requires host/client 0.1.7 through 0.1.x and `teams-storage-v1`.
The optional `ambleTeams` server-info field controls its curated card; UI hiding
is not a permission boundary. Old clients receive no Teams bundle. Old strict
manifest readers reject the unknown requirement fields; the extension also fails
before disk access when no host data directory is injected. Legacy pairing,
handshake, discovery, ordinary plugins and conversations retain their owners.
Source/fake-provider combinations do not qualify installed mixed-release peers.

## Web publishing CLI accounts (v0.1.7 source change)

Hosts advertise optional `storePublishWebConnections`. An opted-in
`includeCliConnection: true` inspection may return account, destination and setup
facts. Requests without the flag retain token-only readiness; old clients receive
their original provider status. New clients with old hosts retain their original
token setup, since those hosts ignore the flag and omit connection facts. Setup
actions are dispatched only when the host reports `connectionSupported`.

`publish.web.setup` accepts only confirmed login, link and cancel actions. New
clients explicitly send `useCliConnection: true` when using the CLI account.
Absent that field, the run operation retains token execution. Expired native
accounts fail closed rather than switching identity. Failed setup and deployment
may supply optional diagnostics, ignored by older clients. Preserve the token
contracts through at least 2027-04-04 and until supported peers no longer need
them. No pairing, transport or handshake version changes are introduced.

Contract and host fixtures establish source compatibility. Installed old/new peer
combinations, provider login/link/update and independent security review remain
release acceptance work. See [implementation and evidence](../../docs/implementation/web-cli-publishing-20261004.md).

## Automatic context handoff configuration (foundation beta.102)

The optional `autoContextHandoff` boolean is additive to mutable daemon config
and its existing owner-only patch. Hosts supporting the feature advertise an
explicit boolean (default false). A new client hides the control when an old host
omits it and never sends this field to that host. Existing clients keep their
unchanged config, conversation, pairing and transport workflows with a newer host.
No RPC, permission or native session-resume contract changes.

The successor starts with a bounded handoff summary; original canonical history
and native persistence remain with the predecessor. Link metadata uses existing
agent labels. Current authorization, runtime admission and cancellation retain
their owners. See [ADR-0058](../../docs/adr/0058-automatic-context-handoff.md)
and the [implementation/check record](../../docs/implementation/automatic-context-handoff-20261005.md).
Source inspection alone does not qualify mixed-release installed peers.

## Remote desktop motion (2026-10-05, protocol beta.108)

Optional `videoPreferences` on engine capabilities/native desktop availability
gates `videoPreference` on desktop/engine open messages. Absence retains the prior
detail policy. Clients omit the preference for old hosts; the daemon omits it for
old engine bridges. Old clients still open detail streams; their parsers strip
the optional capability and measured screen `refreshHz`. No grant, handshake,
pairing or signaling union changes. Retain absence behavior until at least
2027-04-05 and while supported older peers need it. Source stripping/gating and
browser downgrade checks are separate from installed mixed-release acceptance.
See [the scoped record](../../docs/implementation/remote-desktop-improvements-20261005.md).

## Multitask dispatch (2026-10-05, protocol beta.109)

Optional `orchestration.maxWorkers` accepts 1â€“10 without defaulting unrelated
configuration patches. Absence keeps the saved helper selection and uses the
host's ten-active-managed-child dispatch default. Optional
`server_info.features.multitaskDispatch` gates the worker-limit settings control;
older hosts show update guidance and retain their existing model controls.
Older clients can omit the cap and ignore the new capability. No handshake,
pairing, discovery, grant or connection path changes.

The optional MCP `send_agent_prompt.activeTurnBehavior` retains interruption when
omitted or explicitly set to `interrupt`. A caller requests native-only safe
follow-up with `steer` only when the tool advertises it; older tool schemas retain
their behavior. Preserve these absence contracts until at least 2027-04-05 and
while supported older peers need them. Config/parser and browser downgrade cases
establish source behavior; installed mixed-release and live-provider concurrency
remain separate release acceptance. See the
[implementation record](../../docs/implementation/multitask-improvements-20261005.md).

## LAN video range sessions (introduced in foundation beta.111)

`fileMediaTransport` is an optional server feature. Clients check it before sending
the additive `file.download` media mode and bounded read length. Existing download
commands, one-time tokens, SHA-256 completion, pairing and HTTP remain unchanged.
Video sessions retain token issuer, socket and file revision checks. Media capability
does not grant a new filesystem permission. Older hosts keep their original preview
path; native receiver bridges are optional and explain an update requirement when absent.
The combined foundation beta.112 retains this additive contract alongside other feature work.

## Project XLSX editing (protocol beta.112)

The optional workspaceSpreadsheetEditing capability enables the existing fs.file.write.request with optional contentEncoding xlsx-base64. Clients refuse this encoding before host support is advertised, avoiding interpretation as a legacy text save. The request requires the current revision and retains workspace.write authorization. Developer access is limited to XLSX documents within approved projects, with the existing secret/link/revocation rules and an 8 MiB bound; text search and checkpoints retain their text-only policy. Older peers keep existing file workflows and read-only spreadsheet viewing. Installed mixed-version qualification remains separate from the schema/client regression evidence.

## October 7 consolidated optional contract (protocol beta.117)

The union retains Main beta.116 and adds the audit worktree's optional temporary-history snapshot messages. All foundation consumers use beta.117. Missing cache opt-in preserves the authoritative old-peer path; existing pairing, grants and previous-release workflows retain their owners. Source tests do not replace mixed-version installed-release acceptance.

## Owner-only Windows UAC capture — 2026-10-07

The private daemon-to-engine open command adds optional `allowSecureDesktop`.
Only authenticated owner native desktop admission emits true. Public viewer
requests add no field; desktop-view grants continue to deny input. Missing or
stripped authority keeps the ordinary capture path. An older daemon cannot grant
secure capture to a newer helper, and an older engine retains ordinary capture.
Per-app, developer and viewer paths never inherit this authority. Native service
transport is local-only, versioned independently as LWI1/LWC1/LWF1. See ADR-0062;
this additive field introduces a new capability, not a pairing/connection change.
Privileged delivery is blocked at native caller admission and excluded from
packaging. Signed installed UAC and mixed-engine acceptance remain pending.

## Native Git local refs and tracking (protocol beta.129)

The optional gitToolsRefsDetails, gitToolsReflogDetails and gitToolsBranchTracking features are independent. The SDK refuses each new family before transport when its flag is absent; existing snapshot, history, branch and shared-message workflows remain available through their current owners. Refs pages preserve actual ref-object and nullable peeled-commit identities, explicit missing upstream and unknown protection. Reflog selectors are display-only; selected identities and cursors remain host-issued and source-bound.

Tracking Set/Clear carry the reviewed full refs, selected object IDs and opaque refsToken alongside the existing HEAD/state guards. The host binds current local configuration, refs and occupancy before dispatch; a ref observation is not authority. Unknown results require inspection and never trigger an automatic retry. Dedicated new full-ref validation accepts valid Unicode/plus names while the existing short-operand contract stays unchanged. These additive families preserve queue edit/clear, activeTurnBehavior and legacy omission semantics.

Focused schema, SDK and canonical outbound-envelope source checks establish these behaviors. Matching producer and emitted-wire evidence is recorded in the Native Git release ledger. Installed previous/current host-client combinations in both directions, host-to-host and Android/iOS device acceptance remain separate release gates.

## Registered Git worktrees (protocol beta.130)

Optional `gitToolsWorktreesDetails` and `gitToolsWorktreeLocks` are independent. An absent flag prevents the corresponding new read or effect before transport; older peers retain their existing workspace creation, archive, recovery and navigation workflows. Details contain only independently admitted registered workspace identities and bounded Git facts. They omit private paths and mark omitted external observations. Two registered workspaces can represent the same physical worktree without losing either workspace identity.

Lock/unlock carry a host-issued worktree identity and selection token alongside the existing HEAD/state guards; unlock requires explicit confirmation. The SDK rejects malformed requests, mismatched source replies, conflicting outcomes and changed source HEAD without retrying. The host remains responsible for live target registration, canonical metadata/backpointer, common-repository lease and final source/target authority. No Git observation creates a grant, and no raw global prune operation is added.

The qualified normal protocol/client checkpoint is `output/git-native-tools-20261008/root/worktrees-contract-artifacts-ready01.json`. Source and emitted-wire tests retain refs, stash, replay and shared-message contracts. Host effects/advertisement, installed previous/current peers in both directions, and Android/iOS device acceptance remain separate required gates.

## Parent-recorded submodules (protocol beta.131)

The optional gitToolsSubmodulesDetails and gitToolsSubmoduleCheckout gates are independent. Older peers retain existing Git workflows; the SDK refuses each unsupported new family before sending. Read pages expose bounded parent-recorded gitlink/index-stage facts, opaque selections and truthful nullable child observations without URLs or private metadata. A missing matching definition has null name, configured branch and update mode together.

Local checkout requests carry the exact selected recorded or index commit, opaque module/token and existing HEAD/state guards with explicit confirmation. A successful SDK result requires the selected module in the authoritative returned page, unchanged parent HEAD, present clean child at the target object and coherent recorded/index basis. No request implies fetch, recursion, tracked-tip update or path discovery. Unknown outcomes never retry automatically. Host metadata/path/lifetime/lease and final-delivery admission remain separate qualification.

Current source validation and independent review are recorded in the release ledger; matching normal generation/emitted-wire qualification remains required before consumer acceptance. Installed previous/current combinations in both directions and Android/iOS device checks remain release gates.

The beta.131 normal protocol/client outputs are now qualified at output/git-native-tools-20261008/root/submodule-contract-artifacts-ready01.json (851 artifacts, identity a8f5f0b15ce64bdfcb7b8d36dfe81a861eef15fc2a2b10393c870fe78098296f). Actual emitted canonical-envelope and SDK checks preserve worktree/refs/stash compatibility and reject malformed submodule facts without retry. This qualifies additive contracts, not host submodule admission/effects or installed peer combinations.

Beta132 adds optional gitToolsLfsDetails and the bounded lfsDetails read/SDK wrapper. Older peers omit the bit and receive the existing update-required refusal before dispatch; no existing family changes or tool/network effect is inferred. The host still owns complete current/index attribute and object/file admission. Qualified current packet: output/git-native-tools-20261008/root/lfs-contract-artifacts-ready01.json (851 artifacts8ddcb2be950695f5a34a2f86786afd73de33e31f3cb69683cbcb0f58348ed628). Actual compiled full-envelope/SDK negative and prior Git regressions pass. Windows/Android current-previous real interop remains required; shared iOS counterpart remains, while physical Mac/iPhone follow-up is explicitly owner-deferred.

## Repository-local settings and Owner remote publication (protocol beta.133)

Optional gitToolsRepositorySettings and gitToolsRepositorySettingsWrite independently gate the five fixed local setting keys. Read facts distinguish unset, valid and unavailable local/worktree values; includes are reported without following them. Writes carry a selected token, typed value or explicit local removal and existing HEAD/state guards. Worktree overrides remain visible; no effective/global configuration or policy authority is inferred.

Optional gitToolsRemotePublication gates the Owner network preview and exact tagPublish/remoteBranchDelete operations. Preview records the actual tag object and advertised remote identity. Completion distinguishes selectedRemoteOid (reviewed pre-effect) from remoteOid (observed post-effect, null after deletion), and omits preview tokens/expiry/eligibility. Existing generic support, strict full-ref namespaces, canonical input copies, selected object/source/HEAD checks and no automatic retry remain. Older peers omit these bits and receive update-required refusal before any new dispatch.

The original normal protocol/client checkpoint is output/git-native-tools-20261008/root/settings-remote-contract-artifacts-ready01.json,851 artifacts611028a7c8176e7063b4ac2aee7cd99711916ef4051e803f8f1bab2f51a15b8e. Canonical5/SDK8/source types,130 affected Git/shared cases and actual emitted envelope/SDK regressions pass. This does not qualify host settings/network effects, advertise availability or establish Windows/Android current-previous interop. Receiving research beta133 is a distinct source graph requiring its own integration and generated identity; original AOT/dist are not receiving inputs.

## Current Git stabilization boundary (2026-10-09)

The owner moved unfinished advanced Git parity to v0.1.8 (docs/plan/git-stability-v018-20261009.md). Retain existing daily operations and qualified read/local families. Optional repository-settings, new remote tag publication/deletion and project-policy contracts remain parseable for compatibility, but the stable host rejects their direct requests before repository, process or network admission and does not advertise them. New replay runtime Start/Continue/Skip/KeepEmpty/Edit is similarly unavailable. A client-visible flag is not a substitute for host enforcement.

Existing replay plan inspection/save/discard and guarded Abort retain their established recovery owner without requiring the unfinished new worker/editor assembly. Packaged daemon startup must use its ordinary production worker; the unfinished W1 selector/assembly is not an enabled stable-runtime dependency. Older peers retain existing workflows; missing optional features still cause a client refusal before dispatch, with no automatic mutation retry.

The retained source has143 affected canonical/SDK checks passing at output/git-native-tools-20261008/root/project-policy-contract-compatibility01.json. Exact stable host denial/selector tests and receiving-generated artifacts remain separately required; the old host17/SDK72 runtime is historical input-bound evidence, not proof of later source or receiving output. Windows app/installer signature expectation remains exactly NotSigned, Android upgrades retain the same signer, and applicable current/previous-peer/device checks stay with the release owner.

## Composed Remote Desktop and stable Git contracts (receiving beta.134, 2026-10-09)

This receiving graph combines the Remote Desktop prerequisite/custom-display and
clipboard source with the stable Git subset and the already received research
contracts. Root generates protocol/client outputs from this composition as
`0.9.7-beta.134`. Original Git and Remote Desktop producer receipts describe their
own inputs; they do not qualify the receiving graph or installed mixed-release
peers. Existing shared-queue, protected rewind, research, Reader, pairing and saved
connection contracts remain in place.

### Explicit native desktop clipboard and custom displays

Optional `nativeClipboard` availability/session capability admits separately named
read/write requests through the existing authenticated desktop/engine transport.
Only a current Owner with live host-management permission may use it; writes also
require control. Requests carry explicit authorization. There is no initial
clipboard synchronization or automatic retry. Plain text is bounded to 65,536
UTF-8 bytes; NUL and isolated surrogates are refused. Session, registered physical
source, lock, capability removal and outgoing-data authority remain checked.
Old peers retain missing-capability behavior, native video/input and saved gateway
clipboard. New client controls send only for an admitted capability. A dispatched
write whose result is lost remains unknown, requiring inspection before retry.

Optional virtual-display `customMode` advertises the host/helper's actual size and
pixel bounds. Clients offer a custom selection only when that capability exists
and the selection meets its bounds; absence retains supported named/automatic
choices and does not infer custom support from the operating system. Older clients
continue to use their existing supported choices. "Use this device size" updates
the local draft only: Create/Apply and replacement confirmation still own the
effect. Display ownership, current source admission and removal remain unchanged.
Quality, trackpad and diagnostics presentation add no host privilege or grant.

Retain missing-capability behavior through at least 2027-04-09 and while supported
peers require it. Browser/native-stub evidence does not establish installed
Windows/VDD, Android or physical iOS acceptance. The retained iOS source is not a
device pass. See the
[Remote Desktop implementation record](../../docs/implementation/remote-desktop-research-improvements-20261009.md)
and [Windows virtual-display service decision](../../docs/adr/0063-windows-virtual-display-service.md).

### Stable Git capabilities and unavailable expansion

The optional `gitTools` capability and operation-specific optional flags gate new
Git clients. Missing flags grant nothing. Existing daily status/diff, stage,
unstage, commit, branch, pull/push, history and workspace workflows retain their
owners and older-peer behavior. Qualified immutable stash, refs/reflog/tracking,
registered-worktree, recorded/index submodule and local LFS facts retain their
specific authority, identity and capability guards. Plan inspection/save/discard
and guarded recovery do not advertise managed replay execution.

Both Git RPC directions require the existing workspace authority. Developer
requests additionally retain approved project/workspace and current/historical
source-path admission; replies retain source/request/workspace correlation.
Current-principal withdrawal, stale generations and post-effect delivery failure
do not permit blind retries or expand source access.

The host checks live authority first, then refuses these twelve deferred kinds
before parsing/resolution or effects: `repositorySettings`, `repositorySettingSet`,
`remotePublicationPreview`, `tagPublish`, `remoteBranchDelete`, `projectGitPolicy`,
`projectGitPolicySet`, `replayStart`, `replayContinue`, `replaySkip`, `replayKeepEmpty`
and `replayEditCommit`. Denied authority remains a denial; an authorized request
for these unavailable operations receives the correlated unsupported result.
Settings/publication/replay-execution capabilities remain unavailable and project
policy is unadvertised. The supervisor continues to select the ordinary daemon
worker in packaged and development layouts. Retained W1 source or private runtime
evidence cannot select or qualify a new packaged replay worker.

Canonical Git and clipboard response handling validates each complete selected
session envelope; it does not enable a global fallback or weaken other families.
Root's matching generated-wire/SDK, live-authority/withdrawal, S7 final-write,
cleanup and ordinary-worker checks remain receiving gates. Source and historical
producer passes do not replace them. Retain absent-feature fallback through at
least 2027-04-09 and while supported peers need it. Applicable current/previous
installed combinations remain release acceptance work; see the
[stable Git scope decision](../../docs/plan/git-stability-v018-20261009.md).

## Unlimited default managed-worker concurrency (2026-10-09, ADR-0065)

The optional `multitaskUnlimitedConcurrency` capability gates Settings' new
concurrency control. Optional `orchestration.maxConcurrentWorkers` is a positive
safe integer or null (unlimited). With no new field, the host honors an explicit
legacy `maxWorkers`; with neither field it has no configured cap. Legacy
`maxWorkers` retains its 1–10 wire shape so old clients decode new host responses.
An old client's explicit limit patch updates the effective new setting too.
New clients send only legacy limits to older hosts. Retain this fallback through
at least 2027-04-09 and while supported peers require it. Existing grants,
pairings and provider permission flows are unchanged. Saved task-mode framing
still parses exactly. Installed mixed-release acceptance remains a release gate.

### Current receiving successor beta.135

The composed graph now uses `0.9.7-beta.135` for the optional concurrency schemas above, preserving the beta.134 Git/clipboard and research contracts. Its protocol and client outputs were generated in the receiving checkout. Peer and artifact acceptance remain separately required; source generation is not installed acceptance.

## Agent region focus (2026-10-16 source)

Web and native viewers expose registered native-screen targets through the public
`view-focus` entry only while their current visible, active, connected live session
remains eligible.
The opt-in `focus_view` tool frames normalized captured-image regions using the
existing local zoom/pan owner, accounting for Fit/Fill and bounding zoom to 1–4.
Omitting `region` resets zoom/pan using the full image and retains Fit/Fill.
Native WebView focus requires a current-page acknowledgement within three seconds;
page generation, disposal and unavailable media fence stale results.

This presentation action starts no capture, opens no viewer and injects no host
input. Existing grants, source selection, control, revocation, Stop, Reconnect,
App/Agent return and preference owners remain in force. Saved gateway viewers are
excluded. See the [view-focus guide](../view-focus/README.md) and
[implementation/validation record](../../../../../../../docs/implementation/agent-view-focus-20261016.md).

## Captured mouse, pen and touch (ADR 0450 tier 1)

Wired, all default OFF and shown in the existing input options only when the host advertises the mode:

- Protocol: `pointer-relative`, `pen` and `touch` input events (strict, bounded; relative deltas within +/-2048, pressure 0..1024, touch ids 0..9). The host lists `pointerModes` (`relative`, `pen`, `touch`) in its capabilities and in desktop availability, and only with direct input. An old host does not list them, so the viewer keeps sending absolute pointer events. Old peers ignore the unknown field.
- Viewer: captured mouse uses the browser Pointer Lock API. It releases on Esc, on Ctrl+Alt+Shift+M, on blur, on a hidden tab, on view-only and on losing the control lease. Pen and touch use Pointer Events; touch is forwarded only in direct-touch mode (trackpad mode is unchanged) and pinch zoom is off while it is.
- Host, Windows: relative motion through `SendInput` (`MOUSEEVENTF_MOVE`, no absolute flag). Pen and touch through `CreateSyntheticPointerDevice` / `InjectSyntheticPointerInput` (Windows 10 1809, build 17763, or later; older builds advertise relative only). Whole-desktop sessions only. Contacts are cancelled when the session ends or the lease is lost.
- Host, macOS: relative motion through `CGEvent` deltas. Pen and touch are off and refused; they are not advertised.
- Limits: the host allows 500 motion events per second per session (presses and lifts are never counted); the viewer sends at most 200 relative and 240 pen/touch motion events per second. Permission is re-checked on every event.

Unproven (not run here): no real pen or touch hardware; no real Windows `SendInput`, pen or touch injection (the helper is tested against a stubbed OS class, and the native struct sizes are checked only against my own reading of the documented layout); the Swift helper was not compiled or run; Pointer Lock `unadjustedMovement` and movement aggregation were not tried in real browsers; Windows pointer acceleration settings still apply to relative motion; the phone/native viewer is unchanged; browser (`*.browser.test.tsx`) tests were not run; the app node tests ran through a custom vitest config because the app package config needs built workspace packages.
