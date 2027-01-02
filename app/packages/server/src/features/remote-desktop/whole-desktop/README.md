# Whole desktop

## Live bitrate — 2026-10-23

`stream.desktop.bitrate.request` updates the ceiling of an already attached
native session through its existing registered engine. Only advertised sessions
accept it. The service retains current caller/source, physical transport, native
screen, viewing policy and revocation checks before dispatch and result delivery.
View-only media tuning retains the existing quality authority; it grants no
input permission. Viewer/app-only desktop access remains denied. Unknown results
never trigger a retry. See [the integration record](../../../../../../docs/implementation/starwire-features-20261023.md)
and the bitrate lane receipt for tests and installed-peer limits.

## Independent control permission - 2026-10-13

The existing remote access policy now includes optional `desktopControl` alongside
desktop viewing. Session injects fresh viewing and control callbacks through
`DesktopSessionController`. `WholeDesktopService.open` binds the requested grant
to live consent before enumeration, reservations or native/gateway startup. Its
existing admission, attach, input, signal and delivery checks retain that callback
through asynchronous work. `reconcileAccess` synchronously retires only sessions
whose admitted grant lost consent. Native teardown releases held input; gateway
teardown closes its input connection. View-only survives control-only withdrawal.

Control inherits viewing until separately saved, and never grants viewing or
Viewer access. Local authenticated owners retain recovery. Lock-screen consent,
native clipboard owner consent, physical sources, relay access and project
authority remain separate. The controller advertises the existing `desktop-view`
grant when control is denied. Config replies/pushes project the additive strict
key for older peers, whose requests still meet the host policy. Details and
source/installed limits: [ADR-0068](../../../../../../docs/adr/0068-separate-desktop-control-permission.md).

## Owner and Developer screen access only — 2026-10-12

Only authenticated Owners and authorized Developers may use native computer
screens. Viewers are denied even for view-only
sessions and when a legacy desktop grant or permissive threshold is saved.
App-only access remains limited to explicitly shared apps.

`WholeDesktopService.status` denies the Viewer role before screen enumeration;
`open` rejects it for every mode before capture or gateway admission. Session's
`desktopManageAllowed` also returns false for Viewer sessions, including a
fabricated local Viewer caller. This host boundary does not depend on visible
controls, a client-supplied grant or the connection route. Legacy Viewer admission
and grant enabling are denied by the existing remote-access and preview-management
owners; explicit false still removes obsolete desktop scope.

Legacy enum values, grant fields and admission messages remain parseable for
previous-release peers. They do not enable a Viewer stream on an updated host.
Restarting the host to apply the update ends its existing sessions; an older
installed host retains its old implementation until updated. No protocol field
removal or version bump is introduced. Current source validation and installed
release acceptance remain separate; see
[ADR-0031](../../../../../../docs/adr/0031-whole-desktop-connection-access.md).

## Explicit native plain-text clipboard — 2026-10-08

Optional `nativeClipboard` in owner availability and the admitted native session
is separate from the saved gateway `clipboard` flag. Nothing synchronizes
automatically. Each read/write request requires `authorized: true`, an attached
native screen session, the same physical source and fresh owner, policy, lock,
transport and engine checks. Writing additionally requires `desktop-control`.
Developers and app-only viewers gain no clipboard authority. Missing capability
keeps old hosts/clients disabled without changing their existing methods.

Text is limited to 65,536 UTF-8 bytes, rejects NUL and invalid Unicode, and
preserves ordinary clipboard text including tabs and CRLF. One operation per
session is outstanding; the engine proxy has a five-second deadline and never
retries. Stop/revoke/source loss suppresses late content. The private engine
response is accepted only from its currently registered authenticated transport.
No clipboard content is logged. Installed OS/paired-device and viewer acceptance
are separate from the deterministic backend checks.

## Automatic clipboard sync and PNG images (opt-in) — 2026-12-22

ADR 0450 tier 1. The viewer has a per-session, off-by-default switch, "Sync clipboard
automatically", with a separate "Include images" option. It adds no message types and no
permission: it reuses `stream.desktop.clipboard.read/write.request` with optional fields
(`sync`, `images` on reads; `png`, `auto` on writes) and the same owner-with-control checks,
re-run by the daemon and the host on every message. Old peers ignore the fields; the manual
Send and Copy buttons are unchanged.

What each layer enforces:

- **Capability.** `nativeClipboardSync` is advertised by a host only when its adapter can detect
  hidden items and carry PNG. Without it the daemon answers sync and PNG requests
  `STREAM_UNAVAILABLE` and the viewer hides the switch.
- **Control only.** Sync reads and PNG writes need `desktop-control`; view-only is refused by the
  viewer, the daemon, and the host engine.
- **Hidden items.** On the host (Electron) the read reports `concealed` without reading the
  content when the clipboard carries `ExcludeClipboardContentFromMonitorProcessing`, a zero
  `CanIncludeInClipboardHistory` or `CanUploadToCloudClipboard` (Windows), or
  `org.nspasteboard.ConcealedType` (macOS). A failed check counts as hidden.
- **Limits.** Text 64 KiB; PNG 8 MiB, at most 16,384 per side and 20 million pixels. A PNG is
  accepted only after its signature, header, every chunk length and checksum, and its end marker
  check out, without decoding pixels (`protocol/src/native-clipboard-image.ts`). Electron
  re-encodes host images before they leave. The daemon allows at most 40 automatic operations a
  minute per session; the viewer sends and receives at most 12 transfers a minute each way.
- **Loops.** Nothing moves when sync starts (the first pass only records both sides). Content a
  side received is remembered, with what that side then reports (images are re-encoded), so it is
  never sent back.
- **Stopping.** Sync stops, and the switch turns off, on view-only, lease or session change, a
  denied host answer, or repeated browser permission errors. It pauses (nothing is read) while
  the window is unfocused or hidden, or a manual action is running.

Platform rules (documented behaviour, not verified here): browsers allow `navigator.clipboard`
reads only to a secure, focused page with the user's permission, and Safari and Firefox prompt
on each read; Chromium keeps a persistent grant. Writing an image needs `image/png`
`ClipboardItem` support. Browsers do not expose the hidden-item marks, so the web viewer
receives only: this device sends nothing automatically until a bridge that can see those marks
exists. The mobile viewer is not wired yet.

Unproven: no real Windows or macOS clipboard, password-manager, or paired-device test has run;
only fakes. Electron's `clipboard.has` and `readBuffer` with platform format names are used as
documented but untried against a real password manager.

## Owner-only Windows administrator prompts — 2026-10-07

Only native owner admission emits private-engine `allowSecureDesktop` authority.
The public open request cannot grant it. Developer sessions and app streams
keep ordinary capture; Viewers cannot open a desktop session, and owner view
sessions still reject input. The candidate Windows service, blocked native caller
admission and installed limits are
recorded in [ADR-0062](../../../../../../docs/adr/0062-owner-windows-administrator-prompts.md).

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

Native availability advertises optional `systemAudio` support. Opening without
an explicit true value passes video-only capture to Electron, preserving older
viewers that cannot safely attach multiple tracks. Updated viewers opt in after
reading availability. This adds no grant: caller, source, relay entitlement,
lock, attachment and revocation checks keep their existing owners.

Public entry: `index.ts`. Bootstrap creates one `WholeDesktopService` per
host. `DesktopSessionController` handles the `stream.desktop.*` admission,
signal, input, attach and stop messages on the existing authenticated transport.

The default Windows/macOS path enumerates Electron screens through the
stream-relay bridge, opens a native WebRTC capture session and returns a
single-use join token. It needs no project, agent, stream-app entry, RDP server,
guacd or Docker. The existing stream engine owns capture and transport;
the trusted Electron owner bridge checks its registration periodically and
re-registers after a main-frame navigation releases it. Status includes an
optional `nativeHostState` so newer clients can distinguish a disconnected
native bridge from other unavailable states while older clients continue
to understand the existing availability reason.
Saved Quick Access app streams remain in the separate, explicitly granted
`stream.apps.*` path; they are not whole-desktop sources.
this feature owns whole-desktop authority, per-screen native developer reservations,
the single external-gateway developer slot, physical
transport binding, pending signals, revocation and teardown. App-only grants
cannot open or control a desktop. Only normalized, schema-bounded pointer
input reaches the selected screen. View-only sessions reject all input. A
native session that is not attached within 15 seconds retires its capture and
releases that screen's developer reservation; early signals have a bounded buffer and an
overflow or binding failure also retires the engine session.

`store.ts` retains host-private saved RDP/VNC gateway settings and passwords.
The Guacamole gateway code was removed (2026-11-16); saved gateway settings are not
rewritten and are not read. The app's gateway setup screen was removed on 2026-11-25.
COMPAT(desktopGatewayConfig): the config request and `store.ts` stay so a previous-release app
still gets an answer; retire them after 2027-05-25.
The retired desktop-scoped app Viewer path is denied for both native screens
and `mode: legacy` at the service boundary.
Reconfiguration stops active sessions.

Native media uses direct LAN ICE and, when provisioned, short-lived TURN
credentials from Amble's existing Calls relay. The control relay by itself
does not guarantee media connectivity off-LAN. A physical relay or hub socket must have a
current verified paid host tier before capture opens; the same check is retained
by the live session so lease expiry ends it. Free direct sessions receive no
Amble Calls TURN credentials. Source-owned transport admission remains at the
host, independent of the phone's UI. Capture, helper, disconnect, revocation or
permission failures end the affected session. See ADR-0031 and
`docs/architecture/whole-desktop-2026-09-22.md` for the authority and
installed-device evidence boundary.

The host's locked-session setting gates native screen capture at open and
throughout a live session. A reported lock with the setting off retires native
capture immediately. With the setting on, screen video may continue while
locked, but native remote input is denied. Electron independently checks its
local lock reporter before forwarding screen input to the OS.

## Locked screen reporting — 2026-12-30

The status reply carries optional `hostScreen: "locked"` to a connection that may
view this desktop, from the host's lock report (logind's `LockedHint` on Linux).
On Windows, where ordinary capture cannot show a locked screen, open native
sessions end and new ones are refused with `STREAM_UNAVAILABLE` until unlock.
After a failure the viewer asks for status, shows `STREAM_HOST_LOCKED` and
reconnects on unlock. UAC secure desktops are not detected, and a signed-out
computer has no running host to report it. Older viewers ignore the field; an
older host never sends it.

With the elevated input service installed and "Allow remote desktop while locked" on, a
Windows session stays open across a lock. A desktop viewer then shows and types into the lock
screen through that service only; ordinary input stays refused. See
`desktop/src/features/remote-desktop/elevated-input/README.md`.

## Native motion negotiation — 2026-10-05

Native availability copies optional video preferences from the registered engine.
Opening a screen forwards a preference only when that engine advertises it.
An old engine retains default capture without new fields. Measured screen cadence
passes through existing status descriptors. Grant, lock consent, per-screen
developer reservations, transport ownership and teardown retain their owners.
See [implementation and checks](../../../../../../docs/implementation/remote-desktop-improvements-20261005.md).

## Free remote viewing - October 20, 2026 receiving addendum

This dated account-time decision supersedes earlier unlimited-time or paid-only
remote-viewing descriptions in this historical guide. Free retains its existing
traffic/request limits and includes 30 minutes per account per UTC calendar month
shared across remote app previews and remote desktop on all devices. Concurrent
sessions add their time. Host sign-in is required when the validated backend
capability activates this allowance. Local/IPC and authenticated direct LAN remain
unlimited; paid plans remove the Free timer while keeping their other quotas.
Existing pairing, project/device grants, desktop permission, messaging and agent
work keep their current owners. This is a private receiving proposal, not proof
of distributed hosts, a published site or connected-device acceptance.

Superseded for remote desktop on 2026-11-05: Free does not include remote desktop away
from the local network, so the pool above covers remote app previews only. Direct LAN
desktop stays unlimited and Pro and above keep relayed desktop. See `Design.md`.

The injected account timer composes with the existing authorized whole-desktop lifecycle. Missing/unavailable startup discovery retains the legacy desktop paid gate; only a validated versioned capability activates the new allowance. An activated host never falls back: outages retain only funded prepaid time. No new desktop permission, provider or capture path is introduced. See ../remote-access-time/README.md and docs/adr/0083-free-shared-remote-viewing-time.md.

### Current Free receiving proposal - October 20, 2026

Earlier receiving149 status notes describe their historical inputs. The current
private proposal uses the actual receiving185/186 source with protocol beta.163,
retains the newer upstream bootstrap changes and includes the reviewed test-only
successor. The isolated common18 native check passed; its separate wrapper console
failure remains recorded. The local-proof negative control produced exactly six
expected assertion failures with ten preservation passes; corrected proof16,
route32 and Session5 pass. Each body released its lease and closed owned processes
and ports. These are loopback/mocked-backend checks, not current combined-source,
installed, mixed-peer, physical off-network or release acceptance.

The private receiving-current185 proposal binds exact preimages, selective hunks,
reference paths and evidence. Independent receiving review and affected combined
checks remain required. No additional database, provider, install, publication or
source application occurred. The earlier authorized additive Supabase migration
is the only live backend change from this lane; host/site distribution is pending.

## Display wake on a locked Mac — 2026-12-30

A locked Mac usually has its display off, which leaves nothing to capture. A screen
session the owner consented to run while locked (`allowLockedDesktop`) turns the
display on and holds it on with macOS `caffeinate` until the session ends
(`desktop/.../stream-relay/display-wake.ts`). Without consent nothing changes. It does
not wake a sleeping computer. Not yet accepted on an installed Mac.
