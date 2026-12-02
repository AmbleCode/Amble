# Song responsibilities

Public entry: `index.ts`. The host owns bounded responsibility intent, immutable
request receipts, exact original authority, per-wake source ceilings, progress and
the delivery outbox. `BotsResponsibilitiesService` constructs no listener, timer,
provider, runtime manager or external connection. The canonical ScheduleService
owns delayed turns in the existing canonical agent and conversation.

`execute(access, request)` is owner-only and checks authorization before parsing or
private reads. Host composition supplies `serverId`, current canonical authority,
source validation, exact run identity, scheduler and inert delivery ports. It must
attest durable owner authority, exact principal/project/workspace/provider/model
and native initialization admission. Owner or device labels alone grant nothing.
Every operation compares the original snapshot with current authority. Creation
and edits additionally compare the model the person reviewed. Model/placement
replacement requires a newly reviewed responsibility; it cannot silently inherit
the old grant. Source seals are opaque exact operations from Connections; expired
or replaced scope requires fresh owner review. No account/device-wide isolation
is claimed beyond an adapter's actual argument/URI enforcement.

The source validator must use Connections' nonrecursive owner validation port.
For sourced records it returns a synchronous exact metadata/configuration/expiry
guard. Runtime passes an immutable base authority fence and composes the returned
guard separately, so retaining the base callback cannot recurse. Edit writes and
prepared replay retain the same source-currentness requirement.
Long-lived wake context keeps original authority, lifecycle/token, budget and
canonical run checks. Short-lived source metadata proofs stay at native/turn
admission and are refreshed before dispatch; legitimate source action/receipt
writes can retire a proof without retiring their own wake. Source operations,
reports, outbox commits and private responses still obtain fresh exact source
admission. Real revocation never becomes permission to use an old proof.
`monitorContext(agentId)` checks the host-observed current scheduler run. Its
`authorize()` rechecks responsibility and canonical authority without reentering
the Connections metadata lane. Connections independently intersects immutable
sources with current grants at preparation, dispatch and delivery. Recognized
revoked/interrupted wakes throw instead of becoming ordinary turns. Composition
must seed its canonical run mapping from persisted reserved schedules before
restart recovery; `permitsAgentRestart` excludes admitted/unknown wakes from
ordinary restart continuation. `invalidateAgent` publishes a synchronous fence
when principal, page, source or Song authority changes.

Mutations use positive decimal request sequences. Snapshots return
`nextRequestId`; clients persist the complete request and its canonical SHA-256
before sending. Exact request replay returns the stored responsibility. Reusing
an identity with different content fails. The last 256 receipts are retained;
the permanent high-water mark denies every retired sequence. `recover` reads the
exact digest/target association and distinguishes absent, prepared, committed and
retired. It never dispatches anything. Prepared scheduler writes reconcile by
reserved exact ID/digest, never by display name or an anonymous replacement.

`control_snapshot` returns current full-owner management metadata only: exact
target/id, revision, status, desired state and a bounded diagnostic. It exposes no
title, objective, source arguments, model, progress, reports or evidence. A revoked
original principal or source can restrict one row while another private record
remains readable through `snapshot` with `recordId`. These summaries are separate
typed results; they never stand in for private records. Final delivery rechecks
current full-owner authority and the exact stored target/revision. Private reads
retain original/current/source admission and report `PRIVATE_UNAVAILABLE` only
after separately rechecking current management authority; current admin revocation
remains `DENIED`.

Pause/complete still stop future eligibility when original authority changes.
When private data is unavailable, their explicit `control_receipt` acknowledges
the original request id/digest and prepared/committed status without returning a
private record. Exact recovery requires persisted cleanup provenance; create,
edit and report receipts cannot use this fallback. The included control state is
current and may be newer than that historical request. A committed receipt does
not establish that native cleanup finished. A prepared receipt preserves the same
identity for reconciliation. Typed source/runtime denial recognition is injected
by the host; a missing classifier fails closed. Unknown, unavailable, integrity,
storage, raw message-matched and unclassified errors never become redacted
successes. Durable pause fences reconstruct cleanup provenance after interrupted
state writes.

Private atomic persistence rejects links, corrupt bytes and oversized state.
There are at most 128 responsibility records, 256 request receipts and 256 outbox
rows per owner, with an 8 MiB byte bound. Terminal receipt/delivered-outbox eviction
preserves the high-water fence. Undelivered rows are never evicted. Completed
responsibility records remain retained; reaching the record bound returns a limit
diagnostic rather than discarding saved scope. One process owns these writes.

Pause/edit/complete invalidate live wake tokens before waiting on storage or
cleanup. A separate monotonic pause fence survives an older state file. Failed
state writes poison the current owner lane until restart/reconciliation; they
never report success. Exact-run cleanup is separately reported as stopping,
stopped, not current or failed. Resume schedules a new explicit one-shot and never
replays an unknown admitted effect. Unknown wake recovery requires inspecting the
existing canonical run; it cannot be cleared by an automatic retry.

The scheduler calls `beforeClaim` before spending eligibility, then `beginWake`
before native initialization. Both source/current authority and the exact run are
fenced around waits. Busy/pending-input cases defer; a late known unadmitted race
calls `deferred()` to refund budget and restore the same wake eligibility. An
interrupted admitted wake becomes unknown and cannot dispatch again. The exact
self tools expose list/create/report/next-wake only, with no caller target/run
arguments, approval editor or generic scheduler/child/queue control.

Reports require the current host-observed revision/wake/run. Final requires
complete coverage with evidence; turn settlement is not objective completion.
The injected `assertReport` owner must verify successful, complete, same-wake
source receipts for each frozen source before admitting complete coverage. A
model's flag or invented evidence cannot establish coverage. The host stamps the
admitted coverage timestamp; unavailable/unknown reports cannot advance it.
Only complete reports advance last successful coverage. Quiet reports still append
inert history. Repeated meaningful summaries suppress duplicate attention; changed
findings, final, needs-input, unavailable and unknown reports retain attention.
Routine canonical completion is suppressed only for trusted responsibility wakes;
failed/unreported wakes enqueue a deterministic recovery warning. A next wake
requested during the current turn is persisted and reserved only after a
successful current-wake checkpoint and canonical settlement.

`flushOutbox` delivers the same immutable update ID/digest through injected history
and attention owners. That adapter must reconcile committed rows after lost
acknowledgements, call both async and synchronous current-authority fences at
every history/attention boundary, retain device preferences, and never prompt a
provider. Every synchronous history/attention commit retains the latest complete
original-authority and source guard; a pending revalidation fails closed.
RPC/tool adapters await `assertDelivery`/`assertSelfDelivery`, then invoke its
returned synchronous guard at their actual emit/serialization boundary without
an intervening await. It rechecks current cached revision/target and disposal as
well as authority. Control metadata guards retain only current admin and exact
metadata checks. Closing a UI does not dispose authorized host work.

Stale/revoked outbox entries retain their exact private content with `blocked`
phase and a bounded diagnostic code. They cannot be delivered to changed scope or
discarded to free capacity, and cannot starve another responsibility's current
update. Genuine storage/commit uncertainty still propagates for inspection.
The host persists these receipts; no additional public outbox-management RPC is
claimed here.

`assertSongResponsibilityToolDispatch` fences exact canonical continuation and
control mutators during a wake, including self-heartbeats and responsibility
creation. Managed list/report/next-wake and qualified source operations retain
their existing owners. The guard preserves ordinary Song self-heartbeats outside
a responsibility wake. Native provider shell/network/browser permissions retain
their owners; this gateway is not a general operating-system sandbox.

Validation and remaining integration evidence live in
`output/song-opendots-20261020/runtime-validation.md`. Unit fakes do not establish
real email/app/device qualification, native provider isolation, previous-version
compatibility, installed-device acceptance or release readiness.

## Scheduled source snapshots (isolated O025 implementation)

An optional reviewed `sourceRule` composes finite snapshot checks with the existing
original-agent scheduler wake. It does not add a polling service, push subscription
or provider/account activation. The policy names the base interval, unchanged
backoff cap and collection deadline, alongside the existing maximum wakes and
expiry. Exact source arguments/URIs, original authority, placement and model remain
frozen. Display-name edits and operational wake revisions do not reset the stable
policy identity; reviewed scope/objective/policy changes establish a new baseline.

`check_bot_responsibility_sources` accepts only the exact responsibility ID and
revision. The host assigns one durable check and one gateway effect per sealed
operation. Complete committed results produce gateway-owned private fingerprints.
The runtime gathers all observations, retains their fresh guards and atomically
persists the baseline, decision and stable trigger before returning changed data.
Initial and unchanged observations receive host-owned quiet completion; the model
cannot invent a changed or complete result. Changed observations allow one actual
reaction report. Unknown, pending, incomplete or unconfirmed results do not advance
the baseline or authorize a replacement effect. Native tool permissions remain
with their existing owners; this check phase is not an OS sandbox.

Only successful canonical settlement with an acknowledged checkpoint can reserve
the next wake. Cadence is relative to settlement, backs off while unchanged and
stops when wake budget or effective budget/source expiry leaves no valid slot.
There is no claim of zero inference cost or detection of changes between snapshots.
Pause/Complete remain available after uncertainty. Edit/Resume cannot replace an
unresolved check; a trusted exact unobserved pre-provider deferral is the only
check refund path.

Completion history stays pinned until the exact gateway acknowledgement is saved.
`flushOutbox` also reconciles delivered-but-unacknowledged checkpoints locally
under fresh full-owner and immutable committed-proof fences, including after the
old run ends or the host restarts. This metadata acknowledgement performs no
source read, new action, schedule or model turn. Revoked source authority still
denies private data and all later admission. Quiet source outputs and settled
report replays retain exact run/token/revision fences through actual serialization.

Current source records are in `output/song-source-triggers-20261022/`; independent
runtime source review is `output/runtime-review01.md`. The optional negotiated
capability is a private proposal pending protocol-owner acceptance. No executable,
type, browser, architecture, previous-peer, receiving or live acceptance is implied.
