# Song responsibility host composition

Public entry: `index.ts`. Async `createSongResponsibilitiesHost` takes the existing
agent storage/manager, restart authority (workspace/project/current principal and
model owners), page service, Song runtime, Connections, scheduler and injected
canonical delivery. It starts no listener, provider, timer, external call or second
continuation loop. The default store is the responsibility feature's private atomic
persistence; tests may inject its existing persistence port.

Every admission retains the stored original principal, exact model, canonical
agent/workspace, page-binding digest and canonical placement digest. Device owner
and restart principal are read from the stored record; a reviewing local-owner
session never overrides them. Developer, app-only, missing automation permission,
live-session, remote-inference, cross-host worker, archived and foreign execution
are denied before initialization. Existing restart authorization and prospective
native initialization inspect actual final launch inputs and recheck placement.

Durable authority additionally requires both registries' optional
`capturePlacement` capability. Missing capability is a typed denial. The host
captures the original workspace and then its returned project before canonical
restart authorization, retaining both synchronous guards in every final authority
check and native initialization. Archive, removal and changed placement retire
the captured proof before persistence awaits; a held write cannot issue a fresh
proof. Presentation-only changes preserve placement authority. Canonical registry
denials use the existing authorization boundary; arbitrary dependency failures
remain errors.

Only canonical `OWNER_CREDENTIAL_DENIED` and `DEVELOPER_ACCESS_DENIED` exceptions
at original/restart authorization boundaries become typed responsibility denials.
Unexpected principal, registry, storage and page errors remain failures. The host
also injects an exact known-code classifier over the public `BotsConnectionsError`
and `BotsRuntimeError` classes. Raw messages, forged codes, unavailable dependencies
and unknown outcomes never enable the runtime's restricted-controls fallback.
After original authority is revoked, a current full owner can receive only minimal
control metadata and exact ID/digest/provenance-bound cleanup receipts; private
intent/source/report data retains its original authority and outgoing checks.

Binding reads await full caller authorization before and after entering Pages.
Their internal owner-only adapter repeats synchronous caller/host fences; it never
calls a self-tool authorization callback from inside the Pages lane. That callback
retains full original authority and may itself resolve the original binding.
`binding.test.ts` uses the actual Pages owner to cover this queue dependency and
held original-principal, current-scope and asynchronous-scope revocation. These
new cases and the existing actual-manager timeout diagnostics await execution.

Owner sessions adapt `current()` to a synchronous write/delivery fence. Host-only
restart resolution maps the local owner store while preserving each record's
original principal. Exact source agent/specialist/workspace is compared before the
owner-only nonrecursive `validatePrelaunchMonitorSources` validator. It retains
durable native launch qualification while actual tool dispatch still requires
current-session native proof. A wake callback is never used to
reenter source validation from inside the Connections lane.
For nonempty sources the host returns Connections' synchronous source guard
unchanged. It retains the immutable base original/current authority fence plus
Connections metadata/registry/config/expiry checks. The runtime composes a
distinct final check, so neither source validation nor final delivery recurses.
The retained guard remains active after async validation through the actual
synchronous state/history/attention write boundaries.

Complete coverage reports additionally call `assertMonitorCoverage` over local
committed same-wake source receipts before any checkpoint or outbox write. Model
evidence text alone cannot establish a successful read. This performs no external
operation; current source/native proof and exact receipt checks keep their MCP
owner. Noncomplete reports never advance successful coverage.
Source-free responsibilities skip both Connections validators while retaining
canonical wake, target, principal and runtime authority. Their complete reports
still require the runtime's canonical evidence checks.

Construction installs an unavailable scheduler gate before awaits, seeds exact
reserved-schedule run identities from persisted schedules and the original stored
restart/client-message identity, loads the responsibility store, then installs live
admission. The map compares the manager's observed foreground `clientMessageId`
with `scheduleRunClientMessageId(scheduleId, runId)`; caller-supplied run IDs are
never authoritative. Only the observed/recovering run per agent is retained, not
every historical wake. Ordinary runs remain ordinary; a recognized reserved run
without a valid live responsibility fails closed. `permitsAgentRestart` must be
consulted before ordinary AgentRestartRecovery starts.
Startup flushes the existing recovery outbox once through the injected inert
delivery owner. Unavailable delivery leaves its durable record for recovery and
reports a bounded code through the optional diagnostic callback.

The scheduler owns due claim, busy deferral, exact cancellation and settlement.
An unloaded agent's ordinary stored interrupted turn also defers a wake until
canonical restart recovery has reconciled that work.
Stored or live noncomplete managed goals defer a delayed wake, including paused
or blocked goals whose retained objective would otherwise enter goal preparation.
Their state is preserved. Final async admissions reread the stored goal after
delegated awaits; synchronous native/turn fences repeat the live-goal check.
Readiness and final lease/native fences use the manager's narrow
`hasPendingBackgroundWork` query for live noncomplete goals and pending system
notifications. It excludes this wake's own foreground reservation. Queues and
goals retain their owning lifecycle, and private owner reads retain their existing
authority. The scheduler/manager separately defer automatic system notifications
during a protected run while preserving explicit user steering.
This adapter wraps a responsibility lease with the existing Song runtime lease:
pause aborts the synchronous initialization/dispatch fence; async current checks
repeat both owners. Failed prelease claims call `observeFailedWake`; deferral and
release keep their canonical owners. Delivery is injected and creates no prompt.
Trusted lease run options carry `isRestartRecovery: true` with the actual original
device principal when present. A genuine local owner has no fabricated principal.
The effective stored principal remains stable when the same device is stamped at
turn start; distinct owner identity is separately frozen in the placement digest.
Originally live-session-only authority remains denied. Already completed schedules
need no pause mutation when desired-state cleanup is committed.

`invalidateAgent` synchronously increments the original-authority generation and
retires the feature's exact wake. Bootstrap calls it when principal, page, source
or execution authority changes. `dispose` releases owned leases and leaves the
scheduler gate unavailable. Bootstrap owns all subscriptions and calls dispose;
the adapter does not create a subscription itself.

`host.test.ts` and `authority.test.ts` are source qualification fixtures over the
real responsibility/restart owners with injected scheduler/manager/native ports.
They do not qualify real provider, email, app, Slack, device, peer or installed
artifact operation. The coordinator owns normal protocol production, serialized
test execution, shared types/architecture and bootstrap/receipt integration.

`integration.test.ts` joins the actual manager, scheduler/store, host, page/runtime
owners, private file stores and canonical SQLite timeline writer with the existing
scripted fake client. Manual ticks exercise one due wake, exact observed run
identity, registered self-report tools, quiet/final history, scoped attention and
ordinary prompt retention. It does not start the scheduler timer or a daemon and
requires the repository's existing Node SQLite support. It is offline integration
qualification; it does not establish bootstrap,
provider, connected-source, native or installed-device acceptance.
An additional actual-manager case checks ambiguous legacy guarded-message options
inside the still-active turn: creation remains denied, then normal terminal cleanup
clears restart intent. The positive case uses `durableLocalOwnerTurn` with a genuine
local owner record and no device principal, self-creates/replays during the guarded
active turn, then exercises one canonical due completion. The Session helper,
manager stripping and retained session-bound exclusions were reviewed read-only.
The host never clears an existing session-only flag or invents a recovery identity.

The first current coordinator run passed legacy active-window characterization
but timed out in the three due-wake integration cases. The fixture now retains
bounded failure-stage diagnostics and drains/cancels tracked real work before
removing its temp stores. Corrected integration execution remains pending; see
`output/song-opendots-20261020/parity-validation.md`. Other tests' prior evidence
does not qualify these failed cases.

`placement.test.ts` composes actual file-backed registries with a held atomic
writer and the host authority. It checks held/completed archive/remove/replacement
at retained authority/native fences, presentation-only validity, late private
response denial and busy/otherwise-ready wake deferral without spending budget.
Scheduler/manager ports remain injected in these focused cases. The fixtures and
the changed host checks remain unrun under HOLD; registry-owner and integrated
execution keep their existing owners.
