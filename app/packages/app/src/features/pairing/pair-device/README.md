# Nearby host discovery

## Local and Remote (2026-12-31)

Full Access in Add a device, the Add connection sheet and Ways to connect are split into two groups.
Local: the local QR, Nearby with its six-digit code, and a direct address. Remote: the relay link
(a paid plan on the computer), the person's own VPN, account computers and SSH.

The local QR is ADR-0015's full owner invitation (`lyre://owner-lan#invite=`). It is made only after
"Show local QR", only on the computer itself, and local network access is still turned on by its own
button. Phones read it from the in-app scanners, the phone camera and pasted links, all through
`upsertConnectionFromOfferUrl`, which asks before enrolling. It carries `#invite=`, so readers check
`isLocalPairingLink` before treating a link as a shared app. Releases before 0.2.10 cannot read it;
they use Nearby.

## One device list (2026-12-13)

The Devices page draws a single list. `ConnectedDevicesView` owns the live sessions and hands them
down through `device-list-context.ts`; `AccessManagement` draws them with the paired records. A
session joins a record only when the host admitted it as that record's principal and it is not
routed through another computer. An offline record always keeps its row, so it can still be changed
or revoked. When records cannot be managed or loaded, the page lists the sessions alone and says
nothing about who is paired. Rows open for access, pairing facts and actions; batch actions sit
behind **Select**. The group headings of the earlier list are now a badge on each row.

## Paired-device rows (2026-10-31)

Device rows omit the repeated access badges and per-device wake switches at the
owner's request. The Viewers, Full Access devices and Developer devices headings
retain access context. Selection, device details, This device, individual and batch
revocation, reviewed permission changes, invitations and team management retain
their existing owners. Overview retains Allow remote wake on supporting hosts.
Saved per-device wake flags, grants and host enforcement are untouched; the legacy
per-device wake editor is no longer offered in this client. See the
[settings simplification record](../../../../../../docs/implementation/settings-simplification-20261031.md).

## Inline walkthrough connection and nearby rows (2026-10-18)

`NearbyHostRow`, exported by `index.tsx`, presents discovery results in both
`JoinHostPairing` and the ordinary Add connection nearby search. Each compact
rectangular row contains the computer name, address and existing platform mark.
The server's optional mDNS `platform` hint is carried through desktop/native
discovery and validated as macOS, Windows or Linux before display. Missing or
unsupported hints use a neutral computer icon; names are not used to guess an OS.
Discovery metadata remains untrusted and does not change pairing or identity checks.

The walkthrough composes `AddHostModal` with `inline` on native and installed
desktop clients. This mode shows only the manual Host/Port form, Continue,
Cancel and validation feedback. It suppresses the modal shell and its nearby
subscription/scan, keeping discovery with the already visible `JoinHostPairing`
owner. A valid submitted endpoint continues through the existing six-digit
pairing owner. Ordinary Add connection retains nearby search, refresh, manual
address disclosure and its existing modal presentation. Browser clients retain
the account-computer picker. See the
[retention and validation record](../../../../../../docs/implementation/walkthrough-connections-access-20261018.md).

## Account computer picker header (2026-10-17)

The hosted-browser Connect picker in `browser-account-computers.tsx` composes
`AccountComputerPickerHeader` and `AccountComputerTile` through the public `@/features/account-billing/account` entry;
`account/computer-picker/index.tsx` is its internal implementation. It shows
centered **Select Computers To Pair With** with an icon refresh button on the
right, named **Refresh
computers** for assistive technology. The previous normal description and bottom
refresh button are removed. The shared header is presentation only.

`BrowserAccountComputers` retains its directory refresh, two-second visible
polling, hidden/enrollment pause and account-generation fencing. Checkbox selection
does not enroll a host. One **Pair and continue** action admits the selected new
computers through the existing host-authorized enrollment, then completes once.
With no new selection, **Continue** closes the sheet. Saved rows remain disabled.
Partial success remains saved and retry enrolls only computers still needing pairing.
Closing the picker or retiring the account stops further admissions and ignores
late completion. Signed-out, empty, unavailable and failed discovery/admission feedback
retain their existing copy and recovery routes. Refresh never pairs a computer.
The account selector in first-launch and Settings uses the same header through
its own discovery owner and now shows selection checkboxes. First-launch's
combined Pair and continue action belongs to that owner. Welcome, Library,
Settings connection management and the retained setup connection action all compose
the same AddHostModal browser picker. Its wrapper no longer repeats Your computers
or the normal explanatory paragraph. QR/link and native nearby-code flows retain
their own owners. See the latest follow-up in the
[implementation record](../../../../../../docs/implementation/first-launch-account-20261017.md).

## Contextual project sharing (2026-10-16)

Workspace headers and More use Share project for projects without app previews.
The optional `projectOnly` presentation in `useShareAppSheet` uses the existing
local Owner's scoped Developer invitation bridge and registered parent project;
it requires neither an app target nor an app-host read. It states source, agent,
terminal and host execution scope before explicit creation. An unsupported or
unauthorized connection omits the entry. It does not add remote project-sharing
RPCs or document-only collaboration.

App projects retain their viewer/developer selector, build selection, stream
choice and App-only invitation owner. Changing the presentation retires the open
form and stale callbacks while preserving the same unknown-result retry guard.
Opening either presentation creates no invitation. See the
[header record](../../../../../../docs/implementation/contextual-header-20261016.md).

## Viewer app access only (2026-10-12)

Viewers may open and interact with explicitly shared apps, but must never remotely
view or control computer screens. Only Owners and authorized Developers may use
whole desktop, including view-only mode. Device pairing and app invitations do
not create that authority.

The local device-management section and remote-management fallback no longer
mount `ViewerDesktopGrants`; Computer > Permissions and Remote desktop settings
also omit it. Dormant grant UI source and legacy wire readers remain for
compatibility, with no reachable grant-enabling control. The host denies attempts
to enable `desktopAccess` and rejects legacy Viewer desktop admission even when
an old saved grant is present. Explicit false can still clean up that scope
through existing host-owned management paths without removing the app share.
Invitation choices, app-only sharing, device lists and revocation keep their
existing owners. This rule supersedes older Viewer desktop-grant descriptions
below; see
[ADR-0031](../../../../../../docs/adr/0031-whole-desktop-connection-access.md).

## Share app permissions (2026-10-12)

Computer > Permissions adds a default-Owner Share app rule. Owners and verified
same-account connections may allow Developer invitations for approved projects;
developers cannot change the rule, invite developers, grant desktop streams or
administer paired devices. The host exposes `app.share` for this limited action,
without adding `access.manage`. Metadata is scoped to approved apps. The existing
share sheet retires on withdrawal, while owner device revocation stays reachable.
Existing Owner invitations and older-client parsing retain their compatibility.
Connections without sharing permission render neither the Share app toolbar
button nor its More menu entry, including selection-only developer connections.

## App access screen and when Share app appears (2026-12-08)

`remote-app-access.tsx` groups the host's records by project
(`app-access-model.ts`). Each project card (`app-access-list.tsx`) lists the devices
holding access, the app each one can open and Revoke beside it, with one Share
action. A project with no devices is a single header row. One invitation covers one
app, so a project with several apps asks which one before the ordinary share sheet
opens. Grants whose app is no longer listed stay in a separate card so they can
always be revoked. A device row shows Not responding or Unavailable from the
workspace's script records and the host's `available` flag. The host reports no
connection state for these devices and does not yet record `lastSeenAt`.

The workspace Share app button, its More menu entry and the agent workflow target
appear only while the computer is connected and the workspace reports at least one
`service` script, which is the host's own rule for sharing choices
(`hasShareableService`). Nothing renders before those records arrive. This gates the
offer only: an open invitation sheet is not closed by a disconnect. App access
offers Share only for apps the host marks available.

## Discovery responsiveness: 2026-10-03

Electron queries every IPv4 adapter when it finishes binding, including at startup.
An open picker retries multicast queries every two seconds and streams replies
immediately; closing it stops active queries while retaining the passive cache.
The six-second final collection window and existing pairing checks are unchanged.
Native pairing accepts cached hints only from the last second, shares an ongoing
scan, and never caches an empty result. Saved-route reconnection retains its
30-second positive cache and host identity checks.

The browser's account-computer picker now refreshes every two seconds while open.
It pauses during enrollment and when hidden. Automatic reads only update metadata;
the person still selects a computer before host-authorized pairing. See the
[implementation and validation record](../../../../../../docs/implementation/computer-discovery-20261003.md).

## Exact build sharing and optional downloads (v0.16 source work)

Share app resolves the host-authored workspace/script identity. A Local panel
supplies its exact reserved app target; the workspace header offers a choice when
several targets exist. Opening or changing this choice never creates an invitation.
Existing explicit create, QR/link/copy, recovery and device/revocation owners remain.

Team forms show a separate, default-off build-download choice only for admitted
ready builds on a supporting host. All-build teams can omit a desktop stream;
development or mixed teams retain their existing required stream choice. Optional
owner metadata and preferences use negotiated bridge options; plain old calls stay
unchanged. The host validates eligibility and authority, and retains download
preferences outside strict legacy Team rows. No source or installation access is
implied by membership. See the [implementation record](../../../../../../docs/implementation/local-build-publishing-20261001.md).

The Add connection sheet presents connection methods directly, without separate “My computer”
and “I have an invitation” intents. Nearby Search, QR Code and Direct Link use their existing
owners where the device supports them. Native and Electron clients also show a separate
six-digit direct access code field, which validates the entered value before opening the
existing code pairing sheet with that value filled in. That sheet still needs a reachable
host; the code alone does not locate one. Electron keeps SSH under a collapsed Advanced
connection disclosure. Browser account computers remain available through the first method;
browser code pairing and Electron QR scanning are not offered because those runtimes lack
the required enrollment and scanning path. The existing manual host address remains in
Nearby Search.

Pasting a relay invitation into Direct Link and pressing Pair confirms a new computer;
there is no second host-review dialog for that submission. Links opened externally and
QR scans retain their review. A pasted link that changes a saved computer's public key,
relay or TLS setting also retains review, with cancellation preserving the saved connection
and input. Parsing, invitation-code validation, host enrollment and identity checks retain
their existing owners. `host-confirmation.test.ts`, `host-runtime.test.ts` and the
`pair-link-modal` suites cover these paths; this does not establish installed-device acceptance.

Validation (2026-10-02): 179 focused unit tests and two Chromium cases pass, including
inspected 390px and 1200px form captures. The first compact screenshot timed out; the
unchanged browser cases passed on retry. App/desktop types and scoped lint/format pass.
Repository verification passes root format/lint, then fails on unrelated Kokoro vendor
lint/format and desktop runtime formatting in the combined worktree.

## Reconnecting outside the local network

Owner/developer connections work through the enabled host relay without Pro. Only
remote app preview admission requires Pro. After one connection to an updated host,
an existing Nearby pairing securely caches that host's relay route and can reconnect
on cellular or another Wi-Fi network. Original pins and device/project permissions
remain in force. Disabled relay settings are respected.

Pairing no longer exposes a relay activation step. Relay is host configuration and is
on by default; nearby discovery and six-digit code pairing never require it, so
removing the button leaves explicitly disabled hosts disabled. Developer pairing
still creates an invitation link/QR, and the Nearby path still issues the code.

The shared [owner routing guide](../../../../client/src/owner-routing/README.md)
documents the authenticated metadata, fallback deadline, persistence and test limits.
This update requires both host and client software; it does not update installed apps.

Pair Device manages devices and apps granted access by the local host: issuing
invitations, listing paired entries and revoking access. Incoming invitation entry
belongs to Add Host; the duplicate acceptance form has been removed from Pair Device.
The owner QR and single Copy pairing link button encode the same invitation; the
raw invitation JSON is no longer presented as a second copy choice. Links expire
after five minutes and are single-use.
Outgoing sharing starts with one **Add a device** button. The dialog lists Owner — full
access, Developer, then User, so the broadest grant is the first thing a person
reaches for. Developer requires one or more registered projects and uses the scoped
developer invitation; Owner retains the existing full-access invitation and warning. An
older host without the developer projects endpoint shows only Owner and User. Developer
invitations are shareable links, like Owner and User: pasting
`https://app.lyrestudio.net/developer#developer=…` into a browser address bar opens the
accept screen on the live site, where the recipient sees the selected project count and
the host-account execution authority and connects on their own press. The code, project
scope and host offer live in the fragment. Only Owner gets the full-access QR. Both
choices ask for the device name; the invitation carries it and it labels the grant in
the paired-device list, so grants from the same device model stay distinguishable. A
client-reported device name is the fallback only where no host names the device: Nearby
code pairing and account admission. Choosing User opens the app-selection step, then
Create invitations produces every per-app link. Opening the dialog alone does not issue
an invitation or choose access. Recipients paste these into Add Host. The separate
Settings sharing/acceptance panel has been removed.
User choices use project identity and app names, with one prepared preview per app.
The primary checkout is preferred; a prepared worktree is used when needed, matching
the Apps launcher. Invitations still authorize that resolved preview service, not
arbitrary branches or every service in the project. Existing grants are unchanged.

The overview groups app-user grants separately from development devices, and groups
paired owner/developer entries by role with a role badge. It shows pairing issuer,
pairing time and last seen when the host recorded them; older hosts omit these facts
without placeholders. It displays app titles from existing host metadata. Counts represent access
grants, not unique users or current sessions. Creation reports invitations ready to
share, not successful enrollment. User sheets stay open for copying multiple links;
developer pairing retains automatic completion. Existing host guards, revoke methods,
single-use five-minute invitations and connection settings are preserved.

## Sharing an app as a user or a developer

The workspace **Share app** sheet offers a **Share as** choice between Viewer and
Developer. Viewer is the default and is the app-only flow above: one link, one app,
no source. Developer asks for the developer's name and mints the existing scoped
developer invitation for this app's project. The Share app sheet has no project picker;
multi-project developer invitations remain in **Manage devices and apps → Add a device**.

Developer authority is project-wide, not app-wide, and the sheet says so before the
press: the scope line names source, agents and terminals, and the host's
`DEVELOPER_EXECUTION_DISCLOSURE` appears with it. The project is resolved through the
selected host's workspace metadata and must match a registered project ID exactly,
including a worktree's parent project. Missing metadata or an unavailable project
blocks creation with recovery guidance; project names and workspace IDs are never
used to guess authority. `approveDeveloper` receives only that project ID and
`confirmHostExecution`. Switching Viewer/Developer preserves the recipient name.

The two modes never share a result. A viewer invitation is presented as a QR, a link
and Copy link. A developer invitation uses the same validated HTTPS developer link
as Add a device, with Copy link and no full-access Owner QR. The recipient opens it
on their own device; older raw JSON invitations remain accepted by the parser.
Switching modes retires the pending result so one authority's output is never shown
under the other's heading. Opening the sheet still mints nothing, and the same
single-use five-minute window and unknown-result handling apply to both.

The option is additive and version-gated: without both `remoteOwner.approveDeveloper`
and the registered-project list the sheet is exactly the app-only sheet it was, so an
older host never offers a grant it cannot scope.

## Invitation and selector repairs (2026-10-06)

Developer, User and Teams now compose the same checkbox row in `project-choice.tsx`,
including the selected host's existing project icon and initial fallback. Worktree
app choices use their parent project's icon; the exact submitted grant IDs are
unchanged. Role switches clear obsolete invitation status while retaining drafts.

The desktop preload now exposes `clientPreview.streamSources` through the existing
trusted-owner IPC and local preview owner router. Its display-only `/stream-sources`
response contains IDs and optional labels, without source paths. This fixes the
false host-update error caused by the missing bridge. Explicit stream selection,
host eligibility, build-only Teams, expiry and revocation rules are unchanged.
See the [retention and verification record](../../../../../../docs/implementation/invitation-access-20261006.md).

## Managing several grants

The access list has per-grant checkboxes, Select all, Revoke selected and Change
permissions. A review identifies the exact grants before any mutation. Selection uses
the grant family and ID, so identical device names and IDs from different credential
families remain independent. Other grants held by the same device are unchanged.

Permission changes replace grants through the existing approval and revocation APIs:
old access is revoked first, then the host issues full-host or selected-app invitations.
Each recipient must accept its replacement link. This does not edit a saved credential's
role in place or claim that an invitation is enrollment. A maximum of 32 replacement
invitations can be requested at once; host limits still apply. Restricted developer
project scopes retain their current grants until explicitly revoked or replaced.

The internal `batch-access` runner retires all selected grants before issuing replacements,
keeps successful links visible after partial failure, and never retries uncertain writes.
Unconfirmed revocation cannot issue replacement authority. A changed host/unmount stops
later queued operations and UI publication; an already-sent request may still complete.
Refresh failures do not erase completed results. No real grants are mutated by fixtures.

### Access review presentation (2026-10-02)

The shared local/remote review now leads with the revocation consequence and a
selected-grant count. `access-review-grants.tsx` renders each snapshot entry in the
existing settings card, with a device-platform icon, device name, scope and short ID.
Platform marks use explicit OS names or recognizable Apple device names in the
saved label; grants do not currently expose separate OS telemetry. Ambiguous labels
use a neutral device icon. The marks never affect permission or device identity.
Repeated names remain separate grants. The existing adaptive sheet owns the single
scrolling body and fixed action footer; phone-width actions fill the available width.
Completed and uncertain results replace the review list and retain the existing
per-grant details and recovery. No host, transport or permission contracts change.

| Retained behavior                                                            | Entry point and verification                                                                         |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Single and bulk review; exact grant-family selection                         | Existing Revoke/Select all actions; section, remote-management and batch-access unit suites          |
| Cancel preserves selection; opening review performs no mutation              | Fixed Cancel footer; access-review browser cases                                                     |
| Owner, Developer and app-only scope; repeated names                          | Distinct review rows and short IDs; 13-grant mixed-scope browser fixture                             |
| Permission replacement, invitation copy and partial failure                  | Existing replacement choices and result owner; section and batch-access suites                       |
| Current-device exclusion, changed-list guard, busy guard and host retirement | Existing management model and host adapter; section/remote-management denial cases                   |
| Long lists, long names and enlarged text                                     | Real themed modal, scrolling and footer at 320/390/1100px; dark/light and 135% text browser captures |

Validation: 51 focused unit cases and 20 browser cases passed across the affected
local/remote/review suites. The final six review cases survived the interrupted
session and were recovered from Vitest's result cache; screenshots are in
`output/access-review-20261002/`. Scoped native lint and format checks pass, and
desktop type checking passed before interruption. The browser harness uses the real
modal shell at compact widths; installed native bottom-sheet acceptance is separate.
The resumed app type check is blocked by concurrent syntax errors in
`components/model-browser.tsx`, outside this change's ownership.
Architecture checking is blocked by concurrent imports of the automatic-provider
internal entry from the model selector and model sheet. The repository verification
gate reached foundation style and stopped on shared-worktree lint/format findings;
its review-README format finding was corrected and checked separately. The final
remote-management fixture adjustment also passes all 10 of that suite's cases.
These shared gate failures are not a passing repository or installed-device claim.

The OS-icon follow-up passes 21 platform/icon unit cases, all six updated browser
cases and scoped lint/format. `os-*.png` in the same evidence directory shows the
real Windows, Android, Apple and Linux marks plus the neutral fallback. Existing
revocation checks remain valid because only icon presentation changed. The current
app type check reports unrelated native Google sign-in dependency and local-model
fixture errors. The concurrent repository gate in
`output/usage-overview/repository-verify.log` was reused to avoid duplicate work;
it stopped on unrelated foundation style findings, with none in this follow-up.

## Local network settings

On the Devices page these controls sit in the **Access** card under **Ways to connect**, a row
that follows Paseo's (`devices/ways-to-connect.tsx`, Apache-2.0). Closed, it names the ways that
are on: `Relay · Local · Tailscale` (or `VPN`), or `Off`. Open, **Local** holds nearby host
access, app viewing, networks, ports and Save; **Remote** holds the Relay switch, the VPN controls
and the self-hosted link. Opening the row writes nothing, and unsaved choices survive closing it.
The row lives in `devices/ways-to-connect-row.tsx`; `host-network.tsx` decides whether this
connection can reach the computer's network settings. The "Your own VPN" sheet still shows the
same controls as `ConnectionSettingsPanel`.

The network hooks refresh when their panel/app becomes visible and every 15 seconds
while visible, scheduling the next read after the previous one finishes. Remote
reconnection uses the selected-host page's existing visibility gate. Hidden panels
and backgrounded apps stop polling and retire late responses. Explicit operations
pause reads; combined Save/Restart invalidates prior status requests.

Reported status and eligible addresses update independently from edited network
values. Untouched fields follow saved configuration; edited toggles, addresses and
ports survive automatic/manual refresh, tab switches and overlay-only saving.
An unavailable saved address names its interface/address and offers **Choose network
address**, which reveals the existing selector without choosing or saving a replacement.
Save validation and explicit Restart retain their existing owners. Scope, retention
and evidence: [network status implementation](../../../../../../docs/implementation/network-settings-status-20261013.md).

The controls always show `OwnerLanAccessCard` above the disclosure: a
**Nearby host access** switch, its current interface, and an honest state line
(`Not advertising — <reason>`). Owner LAN discovery is on by default and the daemon picks
an eligible non-loopback address, preferring a physical LAN adapter over a virtual one.
Turning the switch off and saving writes an explicit `{ enabled: false }`, which stays off
across updates; turning it on again writes an explicit selection. The interface radio
lives under Advanced connection settings, and a locked listener reports that it is
controlled by host launch settings.

App-viewing and manual network, port and verification controls stay behind **Advanced
connection settings**, collapsed by default. Normal pairing uses the full invitation QR,
which already carries host verification. The separate verification QR is a fallback for
manually entering a host address. Collapsing the advanced controls preserves drafts and
does not save settings, restart the host or change device access.

When a tailnet-compatible overlay adapter is present (a `tailscale`, `utun`, `wireguard`
or `wg<N>` interface holding a `100.64.0.0/10` address), the card reports
`Overlay network detected: <interface> · <address>`. The Owner may instead choose any private
VPN adapter (see Choosing the VPN adapter below). Either way the overlay is reported separately:
it is never a nearby network choice and does not change host verification. A chosen adapter is
removed from nearby eligibility.

App viewing keeps its own switch, with live readiness in a status badge.
When both editable listeners use the same network and offer the same choices, Advanced
connection settings shows one network picker that updates both drafts. Choose separate
networks reveals the individual pickers; different saved selections, unavailable or locked
listeners keep their separate controls and scoped labels. Ports live directly in the
advanced card; the separate ports disclosure is removed. Network choices are compact
radio rows with keyboard navigation, interface names and separate address lines.
Host status reports live state, with unsaved switch changes explained separately.
Save and explicit Restart sit below both cards, with scoped listener messages and
interruption warnings. Refresh remains available in the section header. Validation
opens the advanced card before the first write when a hidden network or port is invalid.
The Opus 5.5 design and retention record is
[documented here](../../../../../../docs/implementation/connection-settings-dedup-20261003.md).
The two listeners keep distinct permissions; enabling one never enables the other. Both
drafts are validated before writes begin. Saving is sequential and preserves each
listener's result, including partial failure; locked or unavailable listeners are not
written. Restart is a separate explicit action and runs once, then refreshes both states.
The host pin panel remains available only while host LAN is active. This UI does not
repair an unavailable listener, enable a network, or grant device access.

The September 30 layout follow-up centers the verification QR actions and the
Save/Restart action group, aligns the overlay row with the host row, and wraps long
network labels with centered text. The verification panel uses the existing compact
QR presentation with consistent card padding. The controls retain their current
owners, drafts and authorization. See the
[layout implementation record](../../../../../../docs/implementation/nearby-host-layout-20260930.md)
for the retention map, browser evidence and validation limits.

September 13 bulk-access and combined-network checks are recorded once at repository
root in `output/access-management-20260913/checks.md`.

The 2026-09-13 terminology update calls app-only recipients **users**, since they
can use shared apps beyond testing. It changes display text and local view names,
not grants or owner/developer authority. Focused compatibility, invitation, revocation
and responsive-layout evidence is recorded at the repository root in
`output/user-role-20260913/checks.md`; installed candidates are qualified separately.

Enrollment leaves the encrypted socket open for the client to save the returned
credential and close it. A 30-second host deadline bounds abandoned exchanges.
Closing immediately after relay send can discard delivery even though enrollment
has already created the principal. The real Chromium transport verifier is
`scripts/verify-browser-owner-pairing.mjs`; optional `LYRE_PAIRING_TEST_PIPE` runs
temporary enrollment/reconnection against a local host and revokes its test grant.

## Pairing your own client device in onboarding

`OwnPhonePairing` and `JoinHostPairing` are the compact public setup entry points.
They pair the owner's phone or another computer without showing user/developer management. Existing
Settings access controls retain their separate purpose. A saved viewer profile is
not upgraded by onboarding, and a user/developer invitation cannot become an owner
invitation through its QR/link reader.

Nearby is selected first on LAN-capable clients, followed by QR code and Link.
The browser begins with QR code and Link.
`ConnectionMethods` hides what the device cannot run: Electron has no scanner,
and a plain browser has no LAN discovery. The browser offers QR and Link; camera
permission and scanning mount only in the QR tab.
Browser QR pairing uses the relay-capable Owner invitation from Pair Device;
the local-network QR shown by desktop onboarding still belongs to native LAN
clients. Browser QR and link entry reject LAN-only pins and invitations before
opening code entry and explain how to get a relay invitation.
In Settings, Nearby Search, Direct Link, and the six-digit code flow open after the
connection-method sheet finishes dismissing. Returning to methods waits for the child
sheet to dismiss.
Remote SSH uses the same handoff on desktop; QR scanning navigates after the methods sheet
has closed. This keeps presenters from racing. On iOS, selecting a nearby host shows code entry
inside the Direct sheet; its Back action returns to the nearby list without starting
another native modal. Other platforms retain their existing pairing dialog.
Native camera devices and browsers with camera access join by scanning; the host
side still shows its QR on desktop. Selecting a computer uses the Direct pairing notification described below. The native
host dialog issues and displays the code on request, even after desktop onboarding has
closed. Discovery alone does not reveal a code. The client waits for acknowledgement
before focused six-digit entry; it never opens the camera. The sixth digit starts SRP
verification of the exact host pin and permissions before encrypted enrollment.
The generic native dialog currently identifies a local-network request, without the
optional client name/platform shown by the older invitation-panel notification.

Camera permissions, scanning and QR generation mount only inside the QR tab. Link copies
the invitation. The host's invitation panel remains available for these explicit methods.
Discovery is only a route hint. Changed pins, wrong/expired codes and old hosts fail
closed; unsupported hosts require an update. See ADR-0016 for the exchange and gates.

QR and Link transfer the existing full invitation and enroll immediately. Pin-only
links still allow verified manual entry. These paths retain ADR-0015 and do not use the
Nearby exchange. Code issuance and proof success alone never complete onboarding.

LAN enablement retains its explicit restart notice and interface selection. Preparing
an invitation never enables a listener or relay. The connection component stays mounted
across the authorized LAN restart. Polling reads the same trusted local host and advances
only after a newly enrolled principal has the full owner permissions; existing principals
and new restricted grants cannot complete it. This observes a new owner pairing, not a
receipt identifying which outstanding invitation was redeemed. Polling ends at completion,
expiry or unmount. Expired codes require renewal; errors retain recovery actions.

Client enrollment saves through the existing runtime before advancing setup, without a
second Connect or Continue action. Leaving retires pending scans, debounced link input
and completion callbacks, while committed credentials remain with the runtime. The host
can choose “Set up phone later”; optional AI/account steps stay separate. Existing Settings
access management and saved viewer permissions are unchanged.

## Direct pairing

Outside the walkthrough's inline mode described above, the native and Electron
Add connection search lists nearby hosts and keeps manual address entry collapsed. Selecting
one opens the public `DirectPairingDialog` above the list: six numeric digits, automatic
verification on the sixth digit, and an explicit retry. There is no QR scanner, identity
link or inline code field in this flow. Manual entry accepts the private IPv4 address
and port used by owner LAN, then opens the same dialog. Unsupported TLS/password/raw URI
controls have been removed from this code-only form; QR/link invitation entry remains
separate. No general raw TCP enrollment fallback exists.

Close, Cancel, tapping the backdrop and native back dismiss only the code dialog. It owns
one selected host's request/proof lifetime; dismissal aborts notification/verification and
retires late callbacks. A replacement host never inherits the code or old proof. The card
has a fixed close header and bounded scrolling for small screens, keyboard and larger text.
Once enrollment has entered the existing runtime, it may still persist the committed host
credential after dismissal; that result must not reopen the dialog or navigate a new flow.
Unsaved-file, enrollment-busy, update-required and unsupported-client failures retain fixed
actionable diagnostics; no raw transport error or credential is displayed.

Selection sends only an acknowledgement request to `/api/direct-pairing/request`. The
shared client requester validates a private IPv4 HTTP endpoint and a 256-byte streamed
acknowledgement, with a ten-second deadline, cancellation and notification rate limits.
iOS/Android use Expo's streaming native fetch for notification and code verification;
its native bridge requires a serialized URL string. Every exchange cancels its request
on completion or rejection, including responses rejected before body consumption.
Electron uses the trusted `requestDirect` main-process IPC handler. Browser pages cannot
use this LAN request adapter.

Desktop polls the IPC-only `/direct-notices` drain, which returns request IDs/expiry but
creates no invitation. For each current notice, the same trusted main owner calls
`/nearby-code` and displays its six-digit code in the native host dialog. The legacy
`/direct-requests` pin/code drain remains for older clients; the new flow never invokes
both issuance paths. TCP callers, including paired owners, cannot drain either queue
or prepare codes. Request expiry, serialized host dialogs and shutdown cleanup remain.

The native SRP crypto adapter presents every digest input as a bounded byte typed
array for Expo's iOS bridge. This includes the suite's ArrayBuffer self-check and
preserves a caller's view offset and length. The SHA-512 suite and legacy proof
bytes, secure randomness, pin/permission proof and wrong-code rejection remain
unchanged. See the [repair record](../../../../../../docs/implementation/ios-owner-pairing-digest-20261011.md);
installed successor pairing and phone desktop acceptance remain separate.

The mobile code proves the exact host pin and permissions through the existing ADR-0016
Nearby SRP exchange before the existing pinned encrypted owner enrollment and protected
persistence. Discovery and notifications never establish identity or grant access. The
host must run this updated notifier/server, with its owner LAN listener already enabled;
no relay or cloud account is required, and this flow never enables a listener. Wrong,
expired or replaced codes and unsupported hosts fail closed. ADR-0016's independent
cryptographic and physical-device gates remain separate from this UI/integration review.

React Native Android automatically sends an HTTP Origin on WebSocket upgrades.
Pinned native LAN sockets override it with `lyre://native` and a route-specific
`X-Amble-Native-Transport` marker (`owner-lan-v1` or `preview-lan-v1`). Each listener
accepts only its own marker with that exact Origin, while retaining existing no-Origin
clients. Browser WebSockets cannot set these headers. The marker grants no authority:
pin verification, E2EE v2, identity proof, permissions and revocation still apply.
Notification POST origin rejection is unchanged.

Physical Samsung SM-A505G verification on 2026-09-10 captured the automatic Android
Origin, reproduced rejection, then verified discovery, notification acknowledgement,
host pin/code enrollment, persisted reconnect, authenticated Lens preview and live
revocation. The existing app-only profile was retained. This used the existing debug
APK with fresh Metro JavaScript and a rebuilt isolated host; it is not release APK,
iOS, off-network or deployed-relay acceptance. See the
[repair evidence](../../../../../../../output/investor-demo-v2/pairing-fix-evidence.md).

Codes expire after five minutes, are single-use and share bounded host admission.
Identity proof and the 20-pairing count use the canonical pairing owner described in
server `features/pairing/client-identity/README.md`. Physical accountless LAN, cloud-outage,
installed migration checks remain separate from the local verification above.

The management section resolves the built-in host identity from trusted desktop status
before mounting local IPC controls. A selected remote host uses the saved owner
connection and the host-authorized `lyre.owner.manage` channel. An active owner
credential plus a live login for that host's currently bound account can list
owner, developer and app-user grants, issue a five-minute owner pairing code, or
revoke a selected grant. The desktop main process chooses the stored credential;
the renderer cannot supply the credential or account bearer. Remote-only clients without this desktop bridge
and unresolved local identity show guidance instead. The unscoped local page uses
the resolved local identity. Changing selection unmounts the management owner and retires
its pending UI results. **Refresh devices and apps** also updates this installation's
saved owner/developer and app-viewer pairings before reloading the local list. Opening
the page or polling an invitation only reads the host state; it does not update saved
pairings. The refresh action stays available without local management authority, where
it updates only the client's saved connections. Pairing updates retain the existing
identity proof, reapproval and permission boundaries. Each credential family is attempted
even if the other fails, and partial failure is shown without claiming all pairings
updated. Changing the selected host retires the old list reload and its UI results.

Local management is the presentation baseline for both owner views. The shared
`access-overview.tsx` composes the invitation card, Add a device entry, refresh toolbar
and owner invitation form. Both views compose `AccessManagement` for grouped grants,
role badges, pairing facts, selection and explicit revocation review. The remote adapter
uses the existing selected-host management channel for each grant; developer grants
retain its owner-principal revocation family. The current remote device cannot be selected
or revoked. Unsupported permission replacement and wake actions are omitted through
the existing component's optional operations, without creating host authority.

Each Team drawer opening owns its member/ban reads and delayed actions. Closing,
reopening (including the same Team), replacing host loaders or unmounting retires
that opening. Late reads and mutation reloads cannot populate another drawer;
delayed Unban requires a ban from the current drawer and preserves its Team or
explicit host-wide scope. Actions retain the host owner's busy and generation
guards. An already-sent mutation may complete, but deleting one Team cannot close
a subsequently opened Team, and retired results do not refresh its UI.

Remote management remains a smaller owner workflow: app-user invitations, Teams, wake
and connection settings remain host-local, with a named-host recovery path. Both explicit
refresh buttons update this installation's saved pairings before reloading the selected
host; opening either page only reads its grants. Existing local controls still use their
original owners. An older host rejects the management command and needs an update;
its existing pairing and connection path remains available.

Each device row separates identity and its role badge from pairing facts. Wake and
Revoke stay together in a trailing action group on desktop and below the details
on compact layouts. Subsequent rows have a quiet separator. The shared invitation
controls and remote sheet subtitle use the existing theme's text colors.

The role badge uses the shared badge's `md` size, matching the small Revoke button's
height, typography, padding and radius. The action group centers its wrapped lines
within the identity row. Selection, role labels, pairing facts, wake controls,
current-device protection and revocation review retain the same entry points.
October 7 verification: 43 unit and 24 browser cases pass, with inspected dark/light
desktop and compact captures; app/desktop types, scoped style and architecture pass.
Attempt history and source-bound evidence are in
`output/device-badge-sizing-20261007/` and the release test ledger. These are browser
fixture checks, not installed-device acceptance.

Older hosts' local owner-device rows retain **Allow wake from this device** as a
shared Switch, using `remoteOwner.setWake` with default-off values and the busy
guard. Modern `hostWakePolicy` hosts hide these per-device controls: Overview's
existing options card offers the owner-managed enable switch and Owner/Developer
minimum level. Old RPCs and saved flags remain for compatibility; an explicit host
rule overrides them. App-only access is excluded. Remote device management still
omits the legacy setter; authorized remote Owners edit the modern rule in Overview.

### Owner view retention map (2026-09-30)

| Existing behavior                                                  | Current entry point                                                  | Verification                                                                               |
| ------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Local Owner, Developer, User and Team invitations                  | Existing Add a device sheet; shared Owner form                       | Local section unit/browser suites                                                          |
| Remote owner pairing, QR, code and link copy                       | Add a device sheet with the same Owner form                          | Remote management unit/browser suites                                                      |
| Remote role groups, issuer, pairing and last-seen facts            | Shared access list; absent facts stay absent                         | Remote management unit/browser suites                                                      |
| Remote per-grant removal confirmation                              | Shared Revoke access review; selection also supports multiple grants | Guarded grant-family and host-switch unit cases                                            |
| Remote current-device protection                                   | This device row, excluded from selection and removal                 | Remote management denial case                                                              |
| Host selection, drafts, pending operations and safe error feedback | Existing keyed host owner and generation-scoped requests             | Remote management unit cases                                                               |
| Local permission replacement, Teams, wake and connection settings  | Unchanged local owners; remote explains where to open them           | Local section suites; remote capability assertions                                         |
| Readable device rows and themed invitation text                    | Shared row structure and invitation components                       | Six-device local captures at 390/1100px; remote captures at 320/390/1100px, dark and light |

Source validation for this change: 39 focused unit tests and 14 browser tests pass,
as do architecture, app and desktop type checks. Scoped lint has no errors and two
existing warnings. Browser evidence includes long names, empty/denied states,
selection, review, draft survival and the real desktop invitation dialog. The browser
harness stubs native bottom sheets, so compact native sheet and installed desktop/mobile
acceptance remain release gates. Repository-wide `pnpm verify` stopped at formatting
because the unrelated `.tmp/targeted-app-size-lint-{baseline,final}.json` files have an
invalid encoding; those files were preserved for their owner.

The standalone migration button and its explanation have been removed. Refresh sits
beside the paired-device list with a loading indicator and wraps on phone layouts.
The focused UI checks cover explicit refresh, partial failure, reapproval, duplicate
clicks, stale host selection and local-management denial; browser cases cover 320/390px
phones and desktop. These checks use fixtures, not live credentials or device migrations.
September 12 validation: 13 focused unit cases and five Chromium cases passed; app
types and scoped lint/format passed. The browser runner also emitted Expo Router JSX
dependency-optimizer warnings, so this is not a clean full-browser-suite claim.

## Pasted user invitations

The shared `PairLinkModal` used by Add a Host and the welcome screen accepts
`lyre://preview#invite=...` links through the client-preview public entry point.
It validates the app-viewer payload, enrolls through the existing preview bridge
and opens Shared Apps. It does not create a host profile or probe owner RPC access.
Malformed, unavailable and failed enrollment states remain visible in the form;
raw bridge errors and invitation credentials are not displayed. Localhost browser
users use the [browser viewer adapter](../client-preview/README.md#localhost-user-viewing).
Ordinary `#offer=`
host links retain their existing enrollment path. Tests use synthetic invitations;
live invitation redemption and physical device testing are separate evidence.

## Browser owner pairing

The plain web client (including `http://localhost:8081`) enrolls owner invitations
without Electron. The remote-access client selects the browser WebSocket adapter,
reuses the encrypted relay channel and shared owner/developer admission validation,
and stores only the returned device credential, identity and permissions in
origin-scoped browser storage. It checks storage availability before consuming a code.
Reloads authenticate with that credential before exposing RPC; missing or revoked
credentials fail closed. Removing the host deletes its browser credential. Clearing
site data or using a different origin requires pairing again.

Electron retains main-process enrollment/storage and Android retains SecureStore.
Browser owner pairing and user preview enrollment use separate credential stores.
Regression tests cover browser enrollment, reload/admission, blocked storage,
permission mismatch, forgetting credentials and desktop adapter selection, alongside
the existing native grant tests. Live host enrollment requires separate verification.

The host registry accepts the null hostname and platform values it persists after
normalization. Loading an unfamiliar registry entry retains its raw value for later
writes instead of deleting the full saved-host list. A missing registry can be
reconstructed from protected owner pairing metadata without exposing credentials or
creating a new grant. An explicit empty registry is not reconstructed, preserving
intentional removal and the re-enrollment retirement boundary.

## Local network search

On native and Electron, Direct Connection automatically scans when opened. Nearby computers and scan status
remain visible while the separate pairing dialog is open. "Not listed? Enter the address
of a Amble server" reveals address/port fields only; Continue opens the same code popup.
The fallback is available during scanning and after empty/blocked results. Discovery
lists advertised Amble services, not arbitrary LAN devices. Refresh retires stale discovery
results; closing the parent retires both discovery and pairing UI work.

The public entry point is `index.tsx`. Platform adapters use the native
AmbleClientPreview module or the desktop network bridge. Discovery metadata is
untrusted and filtered to bounded private IPv4 endpoints by `host-discovery-base.ts`.
Ordinary browsers cannot browse mDNS. The browser Direct connection sheet instead
lists recently advertised computers from the signed-in account directory and
uses the existing host-verified account admission after an explicit selection.
Signed-out, empty and unavailable directory states point to QR or Link. The
browser does not present a LAN address/code form that it cannot complete.
After a browser owner connection receives a new authenticated LAN endpoint from a
capable host, it probes that pinned route while retaining the working relay. A
successful encrypted probe triggers normal session reconnection so the cached LAN
route is used immediately. Blocked or unreachable LAN keeps relay usable, and
repeated status announcements do not cause repeated probes. Later connections
continue to try the pinned LAN route with a bounded upgrade proof. The host still
enforces encrypted admission. The host picker reports the selected route, not the
device's physical location. See the [browser transport guide](../remote-access/client/README.md#hosted-browser-local-route).

Electron's remote-access discovery socket must bind UDP 5353 with address reuse:
the daemon advertiser rejects questions from other source ports and sends responses
to multicast port 5353. An ephemeral socket cannot discover these hosts.
`subscribeNearbyHosts` streams each parsed host to the open screen, so computers
appear before the six-second deadline; the final scan result still replaces the list.
Electron main also keeps a passive browser open for the app's lifetime and replays
its cache to the next search, which is what makes reopening the screen feel instant.
Cached hosts expire after the advertised 120-second DNS TTL, and the browser follows
interface changes. Closing a screen stops its active scan and subscription but leaves
the passive browser running; the app closes it on quit. Hosts must advertise on the
local network, which is on by default and can be turned off in Pair Device's
connection settings.

The socket regression tests cover the port contract, streaming, the warm cache, TTL
expiry and blocked sockets; the app component tests cover automatic search, streamed
results, selection, empty results and retry. Native browsers emit each resolved host
as it arrives; they still stop the search when the screen closes. Native clients keep
a 30-second cache in `remote-access/client/native-discovery.ts` shared with
saved-route reconnection, so a scan started for a connection serves the pairing
screen and vice versa; it holds at most 32 untrusted address hints, and an explicit
refresh passes `force` to start a new scan. The desktop path gets the same sharing
from Electron main's passive browser. Physical LAN/device discovery requires
separate runtime verification.

After any authenticated owner or developer session, a capable host also reports
its live owner-LAN endpoint in forward-compatible `server_info`. The client pins
that route to the saved host identity and tries it on reconnect, so blocked mDNS
does not force two reachable computers to remain on the encrypted relay. This is
route learning only: project-scoped developer permissions remain project-scoped,
and app-only viewers do not receive owner/developer transport authority.

## Choosing the app for viewers

Share app opens a dropdown (or compact More submenu) led by **Share app…**, with
a person-plus icon and invitation description, followed by App for viewers and
Preview selected app. Share app… opens the existing invitation sheet; opening,
selecting and previewing do not create invitations. Selecting changes existing
viewers too. The sheet resolves the host's saved choice before approval. When
invitations are unavailable here, the dropdown names the hosting desktop where
they can be created. The action explains its temporary disabled state while a
selection or preview is pending. See the
[dropdown restoration record](../../../../../../docs/implementation/share-app-dropdown-20261005.md).

`ViewerAppMenu` uses the optional workspace-scoped SDK control for owners and
approved developers, or the exact local host's trusted desktop bridge. It never
falls back to this computer's bridge for a different host. Invitation and build
management keep their existing authority. See the
[implementation record](../../../../../../docs/implementation/viewer-app-choice-20261003.md).

Built apps appears first in a themed group, offering Always use latest and dated
saved builds. Development preview uses a searchable dropdown of configured service
scripts, matching script names and their app titles. `ViewerScriptPicker` composes
the shared SelectField/Combobox owners; unavailable scripts remain visibly disabled.
Version metadata is capability-gated; old hosts retain their original choices.
The exact selected source is still previewed through the existing app-preview
opener, and invitation creation remains a separate explicit action.

## Remote Owner app invitations and paired-device settings (2026-10-10)

Share app supports an authenticated remote Owner when the selected host advertises
`previewAccessManagement` and the session has `access.manage`. The client-preview
public sharing adapter uses that host's daemon client; it never falls back to local
approval. A read does not issue an invitation. Developer invitations stay with the
local project's existing scoped owner. Remote app state, explicit app-only create
and named revoke are available in Computer > Paired Devices. Owner device
invitation creation and revocation on browser/phone reuse the existing encrypted
`lyre.owner.manage` API: a saved Owner credential and owning-account sign-in are
both required. Electron keeps its Main-only bearer adapter. Account/credential
changes retire late results; opening a dialog never issues an invitation.
Viewer desktop-grant controls were retired by the October 12 decision above.
The selected-host account manager retains owner-authorized removal of legacy
desktop scope, and app sharing remains available through its existing owner.
The page reuses the original section and injected selected-host services for
updated Owner connections, retaining invitation choices, the combined list,
selection/bulk review, pairing metadata, Teams and Local network controls.
Optional protocol beta.138 `pairedDeviceManagement` supports live Owner reads,
developer issuance, Teams and network editing with `access.manage` plus
`daemon.manage`, including denial of developer/app-only connections and async
revalidation. Owner issuance has no operation in that RPC. Both LAN drafts are
validated before writes; an unknown disconnect outcome requires reconnect/refresh
without replay. Hidden/offline panels retain drafts and pause initial reads.
Local advanced grants, Teams and connection settings remain reachable in that tab.
The existing `pair-device` route opens this separate destination on desktop and
compact clients. Its public `search/index.ts` supplies the App access anchor;
search for paired devices selects the same destination. Permissions retains host
access policies, locked-host/web-access/wake controls and feature permission links.
Older remote hosts show update guidance while existing local/paired flows remain,
through at least 2027-04-10. See the current
[Settings retention record](../../../../../../docs/implementation/settings-paired-access-20261010.md)
for source-mode checks and separate compiled/installed acceptance.
See [the retention record](../../../../../../docs/implementation/remote-owner-permissions-20261009.md).

### Device-list correction (2026-10-10)

Paired Devices leads with pairing and device management. The older-host fallback
uses its existing combined Owner, Developer and app-only device list; it no longer
mounts the prepared-app catalogue. Share app remains reachable from its workspace
and preview controls, and updated hosts retain Add a device's existing invitation
choices, Teams, per-grant details, bulk review and network settings. The fallback
does not mount a Viewer desktop-grants panel. The device list retains its
selected-host, account-verified manager and owning-account requirement.

An updated renderer cannot add `pairedDeviceManagement` to an older running host.
That host still requires its existing owning-account sign-in to list devices;
update both peers for the original full remote page. An authorization failure is
not an empty list. See [verification and runtime limits](../../../../../../docs/implementation/paired-devices-preview-20261010.md).

## Choosing the VPN adapter (ADR-0323)

`owner-overlay-adapter.tsx` adds **Choose VPN adapter** to the Nearby host access card. It reads
the host's list only when opened, saves only on **Save adapter**, and never turns overlay reconnect
on. A paired Owner uses the `paired.devices` adapter actions; the local desktop sends the same
request through its existing `saveOverlay` bridge to the host's `/overlay` route. See
[ADR-0323](../../../../../../docs/adr/0323-owner-chosen-vpn-adapter.md).
