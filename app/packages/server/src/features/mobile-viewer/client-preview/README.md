# Private client preview (in progress)

## Configurable inactivity and renewable authorization (October 17 source candidate)

Bootstrap injects the selected computer's `daemon.previewIdle` getter into the
existing shared, per-client, native and private-preview owners. Existing data uses
Local 120 / Relay 30 minutes. Zero means Never for inactivity only. Live config
changes reconcile existing clocks using their last accepted interaction.

Private web open advertises `renewable: true` and effective `idleSettings` when
supported. Only an opted-in `amble.preview.status` with `renewLease: true` renews a
still-live five-minute session. Every renewal resolves the authenticated principal,
current grant and exact runtime again. Renewal preserves the token and abort
signal and cannot revive expired/revoked/replaced sessions. Ordinary status keeps
its exact legacy `{active:true}` response. Status never extends inactivity.

The Owner's own paired device on a route the host observed to be direct (OS IPC,
the encrypted LAN or overlay listener, or attested local RTC) gets a 30-minute
silence window instead of five minutes, renewed the same way. Developer, Viewer,
app-only and team access, relayed and unattested routes are unchanged. Explicit
close, device revocation, a changed runtime and listener withdrawal end it at
once; a device that stops being the Owner's drops to five minutes when it renews.
App inactivity settings are separate and still apply.

Native v4 may request `includeIdleSettings: true` only after explicit capability
advertisement (developer server info or a new enrollment). Its session-bound
`amble.native.idle-status` uses existing principal/runtime/frame-grant/revocation
checks and a separate monotonic sequence, returning only effective policy and
the optional deadline. It neither calls media/input owners nor renews activity.
Legacy native open responses remain unchanged. Denials never trigger a weaker
metadata retry. Saved app-only native connections without the advertisement keep
their existing v4/v2 path; new policy support for those records is deferred.

Protocol beta.152 is a Main-relative additive proposal from beta.151. Integration
must reconcile the frozen receiver's newer protocol, never downgrade it. Source,
mixed-peer, native and installed acceptance are pending; see the
[contract and retention record](../../../../../../docs/implementation/preview-idle-settings-20261017.md).

## Browser admission for saved native app-only grants

`native-browser-lan.ts` verifies the additive beta.75 timed proof against the live
nonrevoked attach-only native Device record. `PrivatePreviewHost` supplies its
trusted server identity; `direct-listener.ts` accepts the proof only through its
existing bounded WebSocket subprotocol parser. Query tokens remain rejected.
The canonical MAC binds host, device, project, workspace, script, native target,
grant and a 30-second window with one-window tolerance in either direction.
Signature decoding is canonical and comparison is timing safe. Revocation or
any live scope change invalidates the proof; owner/developer and non-native
credentials do not qualify. Existing pending invitation admission stays single
use, and encrypted identity/native session admission remains required after
upgrade. No relay bearer or new native media capability is introduced.

Real listener tests verify valid presentation, malformed/wrong/expired/revoked
denials, missing host hook and query refusal. Accepted upgrade does not attach
without the existing encrypted handshake. These are source/component checks,
not paired native media acceptance; see the [continuation record](../../../../../../docs/implementation/native-preview-finish-20261001.md).

## Local build sources (2026-10-01 source implementation)

Bootstrap composes `createLocalPublishPreviewAdapters` with the existing development
source. Every `amble-local-publish:<appId>` target resolves through the host build
manager, including unknown or retired IDs; it never falls through to scripts.
Published apps have an explicitly shared production runtime. Their viewers do not
start builds, resume paused automation, inherit development per-client instances,
or stop the app when the final viewer leaves. The catalog appends exact named build
rows while keeping its existing development selection.

Manager target notifications revoke private leases and RTC/rendered sessions after
promotion, rollback, Stop, crash or removal. Failed candidates preserve the current
runtime. Existing project grants, identity capacity, relay entitlement and source
authorization still apply.

Optional build downloads use the same credential and live viewer lease with a
separate explicit `allowBuildDownloads: true` grant. Each page/read rechecks that
grant, exact target, principal and runtime/release identity. Manifests page at 32
entries and chunks contain at most 32 KiB; existing response limits are unchanged.
Static/files HTTP refuses packaged binaries, including GET, HEAD and Range attempts.
Generic trusted production code retains its own application endpoints.

Team choices persist in a bounded separate `client-preview-team-downloads.json`.
Strict legacy Team rows and account restore payloads are unchanged. A source-free
team is admitted only when every target is a verified configured published app;
development/mixed teams still require their explicitly chosen desktop stream.
Downloads remain default-off and are not inferred from membership or restoration.

Owner metadata is negotiated: `GET /api/client-preview?includeBuildDownloads=true`
adds optional `buildDownloadsSupported` and per-target `publishedBuild`/package
readiness; `POST /teams/list` with `{includeBuildDownloads:true}` adds a bounded
top-level preference map. Ordinary requests keep their earlier response shapes.
Plain identity linking remains exactly `{linked:true}`. Only explicit
`includePreviewCapabilities:true` requests receive host-derived rendered/download
hints. Rendered support requires an actually registered engine. Account-restored
refresh is limited to the already bound public key and live account grant.

The 241-case phase-2 suite includes real private HTTP/WebSocket output, warm runtime
reuse, last-viewer persistence, target changes, exact bounded package bytes and
revocation. See the [implementation record](../../../../../../docs/implementation/local-build-publishing-20261001.md)
for UI progress, source bindings and installed/off-network qualification limits.

## Relay-only invitation readiness

The host creates a relay-only app invitation only while its relay control channel is
ready. A configured relay or web-access opt-in alone does not prove reachability.
During disconnect, quota backoff, or startup, the owner invitation route returns
`PREVIEW_ACCESS_UNAVAILABLE` before creating a pending code. An active direct
preview listener may still yield a v2 direct-only offer without a relay fallback.
This gate does not prove that a later relay data connection, entitlement check,
or physical viewer session will succeed.

## Free local and remote app preview: owner decision 2026-10-05

When preview LAN has no saved choice, it follows the host's selected owner LAN
interface on the dedicated preview port 6791. A saved disabled choice still keeps
preview LAN off. The separate encrypted preview listener retains its own
project grant, peer-subnet and revocation checks; an owner LAN connection does
not itself issue a preview grant. This lets a locally connected client use the
Free direct route even when the host has no paid lease.

Free includes relayed live app preview within its existing application-relay allowance.
The IPC-only owner router still receives paid leases from desktop main; remote credentials,
pairing metadata and request fields cannot grant paid limits. Downgrade and paid expiry
fall back to Free without retiring authorized app previews. Grant revocation, project
scope, runtime changes and host shutdown retain their existing teardown owners. Account
relay quotas remain enforced by the relay. Production admission uses ten pooled client
identities on Free; the deprecated preview count mirrors the existing SQL value of one.

Hosted TURN/video fallback remains a paid allowance. Bootstrap supplies the verified paid
lease predicate to RTC relay provisioning and desktop TURN selection independently of
the baseline app-preview capability. The account gateway still denies Free TURN requests.

The local preview WebSocket endpoint is admitted only on an OS IPC socket, with no
browser Origin and with the host's actual identity matched. It retains credential and
configured-project checks, assigning a separate local principal namespace so local
tokens cannot cross to relay. Billing expiry preserves local leases; grant revocation,
runtime changes and host shutdown still retire them. No client destination port is accepted.

See the [entitlement checkpoint](../../../../../../../plans/v1-subscriptions/implementation/remote-preview-checkpoint.md)
for verification and production activation limits. This does not implement transfer quotas.

## Control response receipt: September 10, 2026

Successful enroll/open/status/close/diagnostic replies now leave the encrypted control
connection open until the client closes after parsing the response. The relay send callback
does not establish delivery; closing immediately reproduced lost replies against the live
host. A 30-second abandonment deadline retains bounded cleanup and is cancelled on close.
Denial, app-stream teardown, permission checks and lease revocation remain unchanged.
All 58 focused host preview tests pass, including response lifetime and failed-delivery rollback.
The localhost browser adapter rendered the live Concierge app after a normal host restart;
its temporary verification principal was revoked.

## Ten-client browser isolation check — September 10, 2026

The host now supplies a trusted capacity adapter at the production composition root. It
counts canonical authenticated identities, permits three identities without a verified
Pro lease and ten with one, and never evicts existing identities when the limit falls.
New identities are denied once the current limit is reached; released identities free
their slot. This is host admission enforcement, not a tamper-proof license for a modified
desktop binary or proof of a configured billing service.

From the repository root, run:

```sh
node app/node_modules/tsx/dist/cli.mjs scripts/test-ten-preview-clients.mts
```

This passed with ten simultaneous isolated Chromium contexts, ten distinct viewer leases,
and one shared fixture application behind the real `PreviewSessions` / `bridgePreviewService`
path. It verifies independent DOM counters, cookies/local storage, and live WebSocket
interaction; sibling-token rejection; revoked-client closure and denied reopening; and
continued sibling interaction when one client is revoked or another reloads.

The harness supplies trusted principal/runtime adapters and local ephemeral gateways. It
does not establish production browser enrollment, encrypted relay delivery, Pro billing or
10/25 admission enforcement, ten physical devices, or isolated application databases/processes.
Each preview has its own browser state; application-defined shared backend data can still
be shared. Only isolated test listeners and a headless browser are used; no live profiles,
reserved ports or device sessions are involved.

A project can declare `preview.backendMode` in `amble.json` or `paseo.json`. `shared` (default) is this
one-runtime model: every client attaches to the same service concurrently. `per-client`
gives each viewer its own runtime instance. `PreviewInstanceManager` (`instances.ts`) owns
one instance per `(workspaceId, scriptName, principalId)`; `PreviewSessions.resolve` is
principal-scoped so a lease binds to that viewer's process, and `onRevoke` reports the
remaining lease count so the instance stops only when its last viewer leaves.
`createPreviewInstanceAdapters` (`instance-spawner.ts`) runs the frontend and its
`backend`/`api`/`server` companion as fresh terminals on allocated ports, with instance
loopback env, outside the workspace-scripts runtime store and service proxy. Bootstrap
wires the resolver, launcher and lease-revocation hook; `server_info.features`
advertises `previewPerClientInstances`.

Known limits: instance isolation is real only for apps that read the injected backend env.
Admission has a per-principal instance cap (`PreviewInstanceLimits`); measured CPU, memory
and port pressure are not yet checked before admitting an instance. The custom-app step
runner still only starts the shared service, so it refuses a `per-client` app rather than
sharing.

`sessions.ts` owns short-lived viewer leases independently from agents and app startup.
The daemon mounts `PrivatePreviewHost`, its local-owner routes and authenticated relay
admission in `server/bootstrap.ts`. The desktop and Android private viewers use this
boundary. Plain-browser delivery and the iOS private viewer remain incomplete; a mounted
host does not establish those clients or deployed off-network acceptance.

The composition root must supply principal identity from authenticated session state,
authorization for the selected workspace/script, and a lookup of that running service.
Never derive authority from a client-supplied principal ID or accept a client destination
port. Runtime identity must change on every process restart, including reuse of a port.
Lookup and authorization callbacks are synchronous host-owned operations; the scheduler
must schedule asynchronously and return an idempotent cancellation function.

Each lease lasts five minutes and the registry permits at most 256 live leases. Connecting
requires both the token and matching authenticated identity; this is not a bearer-only
URL mechanism. Tokens must not enter logs, app-visible URLs, application requests or app
storage. Clients must keep control credentials outside the generated app's origin.

Expiry and revocation abort the lease signal. HTTP and upgraded WebSocket adapters must
attach that signal to active operations. `connect.ts` binds the service connection to the
signal. Bootstrap subscribes to script-runtime changes through `targetChanged`, forwards
remote-principal revocation through `revokeRemotePrincipal`, and calls `close` on shutdown.
`PreviewAccess` revocation closes the principal's sockets and revokes its sessions.
Permission checks are repeated at request resolution; integrations must retain these
explicit hooks to terminate already active connections.

Five focused tests pass for denial, process replacement at the same port, viewer binding,
expiry, per-viewer revocation, target revocation and permission changes. Server types and
lint pass. These tests use injected authority/runtime/clock adapters; they do not establish
real pairing, relay delivery, HTTP/WebSocket teardown or phone rendering.

`connect.ts` opens only the lease's resolved loopback service and binds its socket to the
revocation signal. `bridgePreviewService` pipes an already authenticated, decrypted duplex
channel to that service with stream backpressure and bidirectional failure cleanup. Use
one channel per TCP connection; HTTP upgrades remain on that same channel. Authentication
envelopes must be consumed before calling the bridge: it forwards app bytes unchanged.

Two real-network tests verify wrong-viewer denial, independent viewer revocation, HTTP
path/query delivery, WebSocket interaction and upgraded-connection teardown on revocation.
Authority and runtime lookups are injected test adapters, not daemon authentication.
Server type checking and targeted lint pass. These are transport-component tests, not a
claim of private relay delivery or phone UI support.

## Authenticated mobile diagnostics

The Android private viewer reports bounded structured evidence through the existing encrypted,
authenticated preview admission channel. The host rechecks the paired credential, exact
workspace/script grant, configured-service status and active remote-developer grant before it
accepts a batch. A batch cannot carry raw console text, URLs, source, file paths or credentials;
it carries fixed diagnostic codes plus bounded metadata such as HTTP status, WebView error code,
line number, main-frame state and a one-way console-message fingerprint.

The phone retains at most 64 unsent records in memory and retries them on later preview activity.
The host retains the latest 128 records in memory, writes each accepted record to the daemon log,
and includes the bounded set under `Mobile preview diagnostics` in the desktop's copyable
diagnostic report. Generated-app console warnings/errors, resource failures, blocked navigation,
TLS refusal and renderer loss are distinguished from Amble mobile open/status/stream failures.
No provider or automated repair consumes these records.

## Current composition and owner authority

Bootstrap mounts `/api/client-preview` behind the daemon bearer middleware and an
additional local-IPC-only check, both before JSON parsing. TCP requests, including loopback,
cannot approve or revoke grants through that route. `owner-routes.ts` lists configured
service targets and validates the approved workspace/script before issuing an invitation.
The route module relies on this composition gate; it must not be mounted publicly.

Relay channels pass through `RemoteOwnerAdmission.attach`. Owner/developer credentials
produce an explicit admission passed to `attachExternalSocket`; other first envelopes
are handed to `PrivatePreviewHost.attach` for strict preview enrollment/admission. Preview
viewers do not enter the default owner RPC lane. `clientId` or a platform hint is never
grant authority. Remote-developer preview additionally checks workspace read/write
permissions, approved-project membership and an active principal in bootstrap.

The runtime lookup accepts only a running configured service with a live terminal and
matching service-proxy route. Its terminal ID is the runtime identity. Startup reuses the
existing workspace-scripts owner; the preview feature does not create another runtime.

## Host-issued attach-only grants: 2026-09-09

`PreviewLaunchPolicy` is exported through `index.ts`. Trusted owner approval may select
`attach-only`; omitted policy retains `start-or-attach` for existing clients. The policy
is validated and persisted by `PreviewAccess` in the existing grant store. Restricted
credential hashes use domain separation, so older readers that discard the new field
cannot authenticate them as unrestricted grants. Existing hashes and grants are not
rewritten. Omitting or altering a restricted record's policy makes its credential fail
authentication.

`PrivatePreviewHost.openPreview` snapshots the running service before asynchronous
configuration checks and rechecks its identity and port before issuing a lease. An
attach-only grant cannot launch a stopped service or silently attach to a replacement
during admission. It uses the existing project-scoped sessions, expiry, revocation and
stream teardown. Client requests cannot override the policy, target or authority lane.
Existing native cold launch and bounded diagnostic admission remain available.

This implements the host admission prerequisite for the PRD's initial web attach-only
acceptance, not a universal restriction on browser capabilities. Verification passed:
28 tests across `attach-only.test.ts`, `access.test.ts`, `remote-target.test.ts`,
`sessions.test.ts`, `denial.test.ts` and `connect.test.ts`; server type checking; scoped
Oxlint and Oxfmt; and root `pnpm test:architecture`. Tests cover running/stopped/replaced
services, forged inputs, owner-route composition, restricted-hash reload/downgrade,
principal binding, expiry, active-stream teardown, async revocation/shutdown and legacy
cold launch. These are local component/integration checks, not browser or deployed evidence.

## Live explicit-service eligibility: October 1, 2026

The workspace script service reads the current parsed `amble.json` or `paseo.json` for each
eligibility check. A valid explicit script supplies its type directly, avoiding
task discovery and URL/health/idle status projection during preview input.
Explicit definitions retain their existing precedence over discovered defaults;
missing or invalid entries retain the existing projection path, including
discovered services and running orphan runtimes. No grant or eligibility cache
is added. Transport identity, principal, target, lease, runtime and revocation
checks remain with the private host and rendered session owners. The
[paired browser record](../../../../../../../docs/implementation/paired-rendered-video-source-20261001.md)
records the measured cost, live-edit denial regression and performance limits.

## Host-selected viewer app

`ViewerAppControl`, exported by `index.ts`, lists and selects only the caller's
authorized workspace. It composes the injected existing catalog and interactive
availability, rechecks authority across asynchronous work and requires the expected
saved choice before writing. Bootstrap hands the composed control to the
connection server (`setViewerApps`); `viewer-app-host.test.ts` covers that on a real daemon.
A session also needs `daemon.manage` or `access.manage` and must not be a viewer's
(`mayManageViewerApps`); workspace access alone is refused. `ViewerAppSelection` keeps its bounded atomic file
outside legacy pairing storage. Native scopes remain exact; web/build app grants
resolve the selected source while canonical grants still back account access and
revocation. Source-specific desktop/stream and download grants never transfer.

Selection retires the old local/direct/relay/RTC leases without removing pairings.
Bounded principal-bound old tokens return a source-change signal for re-admission;
actual revocation still denies. Pending admission detects a changed choice only
while the current grant remains authorized. See
[ADR-0050](../../../../../../docs/adr/0050-viewer-app-selection.md) and the
[validation record](../../../../../../docs/implementation/viewer-app-choice-20261003.md).

## Shared Content items (watch only)

An add-on can offer finished items, today completed Video Editor exports. Each is one more
app-only target, `amble-shared-item:<addon>:<item>`, so invitations, relay links, revocation and
viewing time work as for an app. `shared-content.ts` serves only a watch page and byte ranges of
that one file on a loopback port.

- Data: `preview.access.content.request` `{ workspaceId }` lists items (`title`, `kind`, `bytes`,
  `durationSeconds`, `createdAt`). Apps and published builds stay in `preview.access.state`.
- Actions: the ordinary approve (by `workspaceId` and `scriptName`) and revoke requests.
- Owner only. Hosts advertise `server_info.features.sharedContent`.
- Turning the add-on off or archiving the workspace ends viewers; the grant stays until revoked.
- Another add-on joins by being added to `SHARED_CONTENT_ADDONS` and answering
  `shared_content_list`. Its items must be files inside its own data directory.

## Integration still required

Plain-browser enrollment/storage UI and an isolated private HTTP/assets/WebSocket delivery
adapter and viewport remain open. A raw encrypted duplex is not a navigable iframe URL;
the public service proxy must not substitute for private authorization. The native app
bridge currently selects Android only; iOS private viewing still needs implementation
and Apple signing/build/device evidence. Real browser acceptance and deployed Amble relay
off-network evidence remain separate gates. See the repository's
[current V1 checkpoint](../../../../../../../plans/foundation-functional-parity/v1-execution.md)
for physical-client evidence and the remaining release blockers.

## App icon metadata (2026-10-03, beta.90)

The optional `includeAppIcon` signed-link flag resolves display bytes through the
injected `appIcon` dependency. The live device grant selects the exact configured
target, and authority is rechecked after the read. Bootstrap reuses the effective
project icon owner; `previewAppIcon` bounds larger raster images for the 64 KiB
control reply. No app launch, file access grant, image URL or caller-selected
project is added. Legacy link replies are unchanged. See the
[implementation record](../../../../../../docs/implementation/app-icons-20261003.md).

## Viewer build versions and service scripts (beta.91)

Opted-in viewer-app requests include retained release metadata and every configured
service script in the authorized workspace. Ordinary catalog requests keep the
launcher's preferred app and additionally resolve the exact saved choice for
invitation approval. Selection prepares a saved listener through the injected
local-publish owner before persistence, rechecking caller authority afterward.
Healthy replacement of a moving build retires matching viewer leases with the
existing source-change signal. Fixed sources, native grants and actual revocation
retain their semantics. No build or invitation runs from catalog reads.

## Credited app EOF (October 11 source correction)

The metered service destination now uses its existing TCP write callbacks and
read backpressure directly. It flushes final response writes before ending the
circular bridge; credit-channel EOF waits for the peer's final destination
acknowledgment. Revocation still destroys both directions and releases pending
credit waits immediately. The existing uncredited route, grants, lease and
registered target retain their owners. See
[the large-bundle fix record](../../../../../../docs/implementation/remote-preview-bundle-20261011.md)
for regression evidence and installed-client limits.

### Two-hour inactivity policy (2026-10-14)

Inactivity expires a Local/direct preview and its Amble-owned app process after
two hours; Relay retains thirty minutes. Unknown first routes use two hours,
and unresolved reconnects retain the exact runtime's last confirmed route. Shared
workspace services, per-client instances and native previews retain their existing
stop owners. Accepted authorized input or Keep running renews the exact runtime;
route changes, additional viewers, reconnects and probes never count as input.
A current exact-runtime Local contributor selects the longer period for a shared
process. Route changes reconfigure the deadline from the last interaction time.
A queued stop rechecks the existing runtime owner before its side effect; accepted
input before commitment cancels it. A process whose stop is already committed
refuses new admission. Local/CLI managed service launches also start a clock.

The five-minute authorization lease, revocation, per-client last-viewer cleanup,
transport watchdogs and native background expiry are independent and unchanged.
No requested route flag or endpoint is accepted from a viewer. Old adapters that
do not expose current route proof remain unknown. The local UI result exposes
only a viewer-scoped `inactivityRoute` classification. A numeric zero returned by
legacy Keep running result shapes denotes an absent inactivity deadline; it does
not extend a grant or authorization lease.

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

Server-private ingress provenance flows through the physical source, Session and live engine-secret-bound RTC registry. Meter remote RTC independently of relay capability; local RTC and remote RTC tokens have separate host-issued scopes and share existing revocation owners. Bound preview RTC remains project-preview only and cannot enter the saved-stream/viewer door or enable native capture. See ../remote-access-time/README.md for the route and startup boundaries.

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
