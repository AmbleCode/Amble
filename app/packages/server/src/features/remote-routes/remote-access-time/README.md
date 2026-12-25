# Shared remote viewing time

`index.ts` exposes `RemoteAccessTime`. Bootstrap injects the existing account-token
owner and Supabase adapter, then shares one timer service with private previews,
saved app streams and whole desktop. Local/IPC and authenticated direct LAN routes
bypass it. Preview authorization and desktop Owner/Developer policy run first.

Free remote viewing requires host sign-in. `supabase/remote-access-time.sql` grants
ten-second prepaid windows from one persistent 1,800,000 ms account/UTC-month pool.
Outstanding grants count against the pool, including across hosts and simultaneous
devices. Retry sequence numbers are idempotent; closing returns only unelapsed
reserved time. Crashes cannot reset usage. The host subtracts request latency from
each grant and keeps the cutoff armed during renewal. Delayed responses cannot
revive a closed or expired stream. Web viewers use existing one-second status
polling; fifteen seconds without contact ends unattended renewal. Native and desktop
viewing follow their existing socket/capture lifetimes. Separate viewing sessions,
including two on one device, each consume time.

Paid plans are metered too (2026-11-18). Every relayed view reserves ten-second windows from
the account's monthly hours: Premium 20 h, Pro 45 h, Business and Enterprise 45 h per seat
(pooled). The hours live in one SQL function, `amble_private.remote_viewing_limit_ms`, and in
`TIER_LIMITS.remoteMonthlySeconds`; `tier-limits.test.ts` fails if they differ. The host never
decides plan or allowance: `RemoteAccessTime` has no `paid()` input and the account service
answers `denied: plan` for Free, lapsed or revoked licences and `denied: exhausted` at the cap.
The GB, request-unit, TURN, provider and permission limits remain independent, and Free
still gets no relayed viewing. See [the record](../../../../../../docs/implementation/remote-viewing-hours-20261118.md).

Only traffic Amble carries counts against the hours. `isTimeMeteredViewingRoute` meters the relay
and unclassified external traffic; LAN, local, the owner's overlay and direct-WAN never reserve plan
time (a Free host keeps overlay previews, and they cost nothing). It is separate from
`isUnmeteredViewingRoute`, which also decides relay eligibility and RTC scope.

`createDeferredRemoteAccessTime` is what bootstrap injects into the preview host, the stream
relay door, whole desktop and app streams. It probes the policy once at startup and, until
the backend reports policy version 3, behaves as an unmetered host so an unmigrated backend or
a probe failure never interrupts existing viewing. Version 1 (Free pool) still activates the
older behavior; version 2 (Free local-only) does not.

Bootstrap first probes the public, fixed-project `amble_remote_access_policy` RPC.
Only a validated HTTP 200/version-1 response advertising 1,800 seconds activates
the timer. Before activation, unconfigured, missing, transient, malformed, empty,
invalid or unsupported discovery retains the previous composition: authorized Free
remote previews remain usable and the old paid desktop relay gate remains. Only
explicit policy HTTP 401/403 selects denial, before reading its body or content type
and without attempting a reservation. Existing project/device authorization,
local/LAN, pairing and revocation retain their owners. After activation a new view
needs a valid reservation. Transient renewal failures retain the existing prepaid
deadline; explicit policy denials end the view. The process does not switch back
to legacy policy.

The probe runs once at startup. Apply the atomic migration and verify the public
policy returns 200 before distributing/restarting updated hosts. A host started
against an unmigrated backend retains the previous policy until its next restart.
Previous hosts retain their earlier policy until updated; these changes cannot
impose a hard cap on already installed older hosts. Existing denial envelopes and
authorization remain unchanged. Free remote viewing on an activated host requires
host sign-in; viewer-account login is not added.

The migration was applied to the configured Amble Supabase project on October 20.
The task record separates deployed schema/privilege evidence from source, installed
and connected-device acceptance. Validation: [implementation record](../../../../../../docs/implementation/free-remote-time-20261020.md).

Transient renewal failures retain only the remaining prepaid deadline and retry
with the same sequence number. The hard cutoff stays armed; an outage cannot add
unreserved time. Explicit authorization/forged-grant denials close immediately;
quota exhaustion uses the already prepaid remainder. A network outage beyond that
remainder suspends an activated Free view until a new reservation is possible.
Local/LAN routes bypass this accounting. The capability probe selects policy once
per host startup: missing/unreachable pre-activation backends retain legacy policy
for that process, so the new timer is not promised on those legacy-mode hosts.
A verified backend followed by an updated-host rollout/restart is required for the
new policy. The additive migration changes no already-installed app version's
behavior: those versions do not call either new endpoint.

## Successor97 private route classification

`route.ts` owns server-private accounting provenance. Peer-checked owner LAN and
owner overlay callbacks attest different routes after their existing checks.
WebSocket physical-source identity carries that fact to Session RTC open; the RTC
registry returns it only with the live engine-secret binding. Private preview uses
the route for timer admission independently of relay-capability eligibility.
Local IPC, genuine host-loopback owner traffic and peer-checked LAN remain unlimited;
overlay/relay/WAN/unclassified external traffic uses the account allowance.

LAN RTC leases have a separate host-issued scope from remote RTC leases. Both
normalize to the same capacity identity and retain credential/target/revocation
owners, but a local token cannot be reused on a remote channel. The native bound
RTC ban remains before authentication/capture. The defensive native timer helper
uses the same accounting route without enabling a new capture path.

The physical-source route also feeds the existing app-stream/whole-desktop timer
predicate; an overlay cannot inherit a prior LAN socket's exemption. The saved
private-stream router receives the host's actual preview transport, preserving
local/LAN time exemption and metering unknown traffic conservatively. No route is
accepted from hello, ICE preferences or preview messages, or added to the public
peer protocol. It grants no project/device/desktop permission or paid authority.

Source is prepared privately for successor97 validation; no current RED/GREEN,
receiving, installed or off-network acceptance is claimed by these notes. The
original frozen66 and its receipts remain immutable historical evidence.

## Successor97b local proof and RTC scope controls

At physical socket admission, external `local-ipc` labels require a `local_ipc`
peer and `local-loopback` labels require a loopback peer. A mismatched local label
resolves to unknown/remote accounting. The existing non-external IPC/loopback
branches, peer-checked LAN and overlay/relay rules retain their owners. The RTC
registry preserves the validated route across its engine-secret-bound virtual
hop; the virtual channel is not reclassified by its own loopback carrier.

Principal revocation still closes both `rtc:` and `rtc-local:` preview scopes.
A bound preview RTC channel remains project-preview only: it cannot enter the
external saved-stream/viewer router. Thus there is no supported LAN RTC saved-
stream door to reclassify or newly meter. Supported encrypted direct-LAN saved
streams retain the host-assigned `direct` exemption; an arbitrary `rtc` label is
not LAN evidence and remains remote in that router. No new route or permission
is enabled. The added source tests cover both scope closures, local RTC byte
exchange, actual socket-identity peer extraction, and the bound saved-stream
refusal. They are authored but unexecuted; real listener/receiving acceptance
remains pending. The original successor97 and original66 are immutable.

## Prospective receiving149 status - October 20, 2026

The source proposal composes original66 with successor97/97b over prospective
Stage3 source140 and protocol141 on e605f2204. Earlier validation in this record
belongs to its pinned historical inputs; it is not validation of the newer RTC
route changes or of this prospective combined graph. Independent122 accepts the
local-peer source correction with runtime pending and does not admit Free.

The first qualified old-source negative control, red-package01/RED127, ran the
exact17 common cases:9pass/8assertionfail in2.956s, no collection/setup error.
Twelve other pre-existing cases were skipped. Earlier RED118 timeout and RED123
setup failures remain unqualified. GREEN-common01 and the new16 proof cases,
affected receiving types/style/architecture and real LAN/overlay ingress remain
pending and ungranted. Native results and source/dependency bindings are retained
under rtc-receiving97b-private/implementation/evidence. No check ran in receiving149.

Source after-images are reference-only. Root must apply selective Free hunks to
then-current qualified Stage3 source, preserve current channel lifecycle helpers,
and reappend the ledger rather than overwrite later records. No new DB/provider/
install/publication operation occurred; the earlier authorized additive migration
is the only live backend change from this lane. No future apply or delivery is
claimed by this private proposal.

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
