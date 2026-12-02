# Multitask team launch

This module composes the existing AgentManager lifecycle and managed dispatch
policy. It does not own provider processes, conversations, workspaces or a second
scheduler.

`AgentManager.startPendingForegroundTurn` opens a request-scoped team contract
when the wire task mode is `multitask`. Common imperative numeric requests
(including “I want 10 agents”, “use ten subagents” and “split into 12 workers”)
set the exact count. Current client and tool guidance always requires a useful
split and subagents, with at least two by default. The host still permits a
one-worker batch and preserves native completion events; instruction compliance
does not introduce a synthetic terminal failure. Generated mode
guidance is excluded from count extraction. Other natural-language counts are supplied by the
coordinator in the validated `requestedCount` tool argument.

The agent-scoped `create_agents` tool accepts the whole assignment array. With
unlimited default concurrency, it validates the count, resolves workspaces/models
and reserves every assignment through `multitask-dispatch`. Creation then fans out
concurrently through the existing `createAgentCommand`, with background execution,
parent/workspace inheritance, configured permissions and completion notifications.
Worker provider is optional only in agent scope. Enabled saved helpers retain
their selection order/load rules. Without enabled helpers, omitted or
same-provider worker requests inherit the coordinator's actual current
provider/model, preserving account identity and full slash-bearing model IDs.
An unknown current model or unavailable explicit/configured selection fails
without substitution. Top-level creation retains its required explicit pair.
There is no built-in concurrency ceiling. An ownership conflict rejects immediate
admission. With an explicit limit and the durable queue available under current
tool policy, the initial-assignment path below admits the whole requested team
and queues its execution. An active Multitask turn's individual `create_agent` call
directs the model to the batch tool before creation only when the request contains
an explicit worker count. Without a count, individual creation remains available.
Ordinary creation is unchanged.

Tool retries within the same turn share their launch result. A partial provider
failure reports actual counts and any created conversation IDs, retains started
work, and does not duplicate the team on a repeated tool call. Cancellation is
checked during admission and after each asynchronous session creation, before
its first prompt; already created conversations remain available. The batch tool
is absent when either its own policy or `create_agent` policy denies it.

For follow-ups, successful `send_agent_prompt` dispatches to this coordinator's
existing children count once per distinct worker, preserving their conversations.
The recorder captures the current request so late responses cannot count toward a
new turn. The existing steer, pending-input and interruption policies are unchanged.
The host-only `multitaskWorkerFollowup` run option distinguishes targeted steering
from a new team request, so reused workers are not required to spawn another team.
It is removed before options reach a provider.

At live terminal event ingestion, the manager disposes the current request contract
and preserves the provider's terminal event for subscribers, stream waiters and
the existing attention lifecycle. Worker count alone never converts a successful
completion into `AGENT_MULTITASK_DISPATCH_INVALID`; `incompleteMultitaskTeam` is no
longer part of the public entry. Genuine admission, partial launch, provider,
authority and cancellation errors retain their existing owners. Errors,
cancellation, deletion and failed starts also dispose the contract. History replay
and ordinary single-agent turns do not acquire this contract.

Owner clarification (2026-10-20) supersedes the October 12 optional-delegation
guidance: every request attempts a useful split and delegates, reusing existing
assignment owners for follow-ups. Tool, permission and capacity blockers remain
explicit. See the [current record](../../../../../../../docs/implementation/multitask-always-delegates-20261020.md).
The October 12 native completion policy remains unchanged. Explicit requested counts are still validated when
admitting a batch, and launch success still reports actual created workers.
Recorded host regressions (266 cases) and manager lifecycle (373 cases) pass.
Final team (29) and selected completion (6) controls pass on settled source; see the
[clarification and evidence](../../../../../../../docs/implementation/multitask-execution-20261009.md#owner-clarification-multitask-can-finish-solo-2026-10-12)
for input-bound results and remaining checks.

The count contract lasts for a foreground turn. AgentStorage owns a durable
`TeamAssignmentStore` under its private `.multitask/teams` directory, exposed
through this module's public entry. `create_agents` accepts a stable `requestId`
(the current turn token is the default). A parent-bound, hashed filename stores
assignment objectives, provider/workspace references, created worker identities
and the launch result. Runtime settings are hashed for request identity; provider
credentials and environment are not copied into this journal.

Admission remains with `multitask-dispatch`. After all reservations succeed, the
host saves every resolved worker provider/model in the same atomic `launching`
write before session creation. The original request digest remains unchanged,
and older journal records stay readable. Settled replay returns before current
model resolution, so a later model change or unavailable current model cannot
launch replacements. The existing create command
awaits its `onCreated` callback, saving the worker association before its initial
prompt. The same host check is passed to the existing AgentRunOptions authority
hook, which rechecks cancellation at provider admission. An awaited readiness
callback cannot bypass a session's existing revocation check.

Same-ID retries return the saved result after a restart. Changed assignments
cannot reuse an admitted ID. A prepared record whose admission failed can be
corrected safely. A crash during launch is an uncertain outcome: the host refuses
automatic replay and returns recovery guidance. `get_multitask_teams` exposes only
the caller's assignments and associated conversations, including workers whose
host-stamped labels were persisted before a journal write failed. Existing
`send_agent_prompt` and conversation history provide the continuation path.
Created workers and corrupt records are retained; no replacement or deletion is
implicit. Stored launch success describes admission, not task completion.

Replay and inspection capture the caller's live session and foreground turn.
They recheck that identity, closed state and the tool cancellation signal after
storage awaits and before returning data or counting replayed workers. A late
response cannot outlive its parent request; saved records remain inspectable by
a subsequent authorized call. This fence retains the existing caller-bound
scope and does not introduce broader project authority.

Within one active Multitask turn, a synchronous request-ID/digest claim precedes
journal I/O. A different batch is rejected before it can persist another journal
with the first batch's cached workers. The claim is released only after a failure
before launch admission, so preflight corrections remain possible.

The launch journal serializes writes and duplicate creation within AgentStorage.
It remains the owner of created identities; the task queue owns delayed execution.

## Initial assignments with an explicit limit

The journal saves whether the request uses immediate or queued admission. Queued
creation reuses the existing MCP resolver and serialized-config projection to
write real AgentStorage records with unique IDs, owner, workspace, model, title
and labels. No provider session is initialized. Each record's ID is associated
with its journal before the complete initial-prompt batch can be published.
The result distinguishes `started: 0`, the accepted `queued` count and its stable
`queueRequestId`. Replays return those same IDs and that queue, including after
storage reconstruction or a later preference change.

TaskQueueService then uses its existing authority and lease owners. Dispatch
capacity is reserved before AgentManager's existing loader may initialize the
provider, so a configured limit covers initialization as well as prompt admission.
Current cancellation/lease and project/model/tool authority are checked across
the preparation awaits. Every initialization has a durable `initializing` state;
failure or expiry there requires inspection and cannot silently retry provider
creation. Only a successful native load and current guards can reach prompt
admission. Native registration already awaits its persistence owner. The queue
reads back and checks saved execution, serialized configuration and provider
handle identity before dispatch, rather than requesting another snapshot write.
A mismatch remains inspectable without prompt delivery or replacement creation.
The same completion-notification owner is armed when requested.

Publication/creation failures retain all saved IDs and report recovery required;
they cannot fall back to a smaller team or replacement creation. A crash between
record staging and complete queue publication leaves an inspectable interrupted
journal. Automatic completion of that uncertain handoff is not claimed. When the
queue is unavailable or denied, the existing immediate-admission diagnostic is
retained. Automatic workspace provisioning is a later milestone; queued workers
currently use resolved registered workspaces.

## Durable follow-up tasks

The public runtime factory composes `TaskQueueStore` and `TaskQueueService` with
the existing AgentManager, AgentStorage, restart authority and workspace/project
registries. Bootstrap constructs it, injects it into the existing tool catalog,
starts eligibility after services are ready and stops it before manager shutdown.
Queue storage failure leaves its tools unavailable and preserves saved bytes;
other host workflows retain their lifecycle.

`queue_agent_tasks` accepts a stable request ID and a graph of assignments to the
caller's existing children: objective, expected outputs, completion criteria,
dependency IDs and an explicit dependency-failure policy. `get_queued_agent_tasks`
returns parent-bound pages and saved results. `cancel_queued_agent_tasks` cancels
waiting work with a current revision; running turns keep their existing agent
cancellation control. The normal conversation/tool/event streaming remains with
AgentManager. Queue metadata currently has a tool surface, not a new UI panel.

SQLite transactions atomically publish graphs and claim/renew fenced leases using
the existing host's `node:sqlite` runtime. Duplicate request/authority identity,
cycles and missing dependencies are rejected before publication. Independent
eligible tasks have no built-in concurrency ceiling. Existing dispatch policy
reserves capacity and ownership; saturation defers without sending a prompt and
uses bounded exponential retry delays. Only declared predecessor results enter a
dependent prompt. Failure blocks descendants unless the contract explicitly
allows continuation.

Fresh dispatch rechecks current owner, parentage, workspace/project registration,
model grants and tool policy through the existing restart authority. Remote or
live-session-only authority does not become a host-owned background grant. The
queue waits while the existing restart owner has unfinished continuation intent.
Workspace/project mutations invalidate captured admission, and enqueue retains
the caller's current-parent/cancellation fence before its persistence boundary.

Saved queue authority also binds the trusted restart owner's canonical execution,
workspace and project placement. Stored execution must stay within its registered
workspace; live/config cwd must identify that same execution location. Project ID
and root remain distinct captured identities, including for worktrees. Delayed
admission compares the saved placement and checks
the current live worker again immediately before the existing manager receives its
prompt. Retargeting a workspace cannot transfer a queued grant to another project.
Older queued authority keys lacking placement fail admission and retain their
records for inspection; they are not silently upgraded or replayed.

A lease expires safely back to eligibility only before initialization or dispatch.
After either durable effect boundary, an unknown result requires inspection of the
same conversation; it never automatically repeats the prompt or creates an agent.
Heartbeats and eligible-time wakeups are owned by the service, with event-driven
wakeups on agent/registry changes. Shutdown releases pre-dispatch leases, leaves
admitted execution with AgentManager, closes its database and does not wait on a
provider. Saved queue records survive host storage reconstruction; process-crash
and installed-device acceptance still need separate evidence.

The initial-assignment source candidate has passed its affected source controls,
scoped lint, normal host noEmit and module-boundary checks. Independent review and
receiving qualification remain pending. A unified task UI, explicit uncertain-result recovery and retry
controls, automatic isolation, integration review and the full six-phase
acceptance remain open. This does not bypass provider availability, account limits,
tool permissions, process sandboxing or project access.

MT-I1 subsequently held native initialization admission in both the initial and
follow-up candidates. The reviewed source correction carries the original queue
placement/reference and current lease/generation/policy through the loader to the
existing manager's final create/resume/history-promotion boundary. It compares both
actual stored and launch configs after plugin/client awaits, with a final synchronous
authority assertion. Parent restoration follows the saved-key comparison. Joined
loads retain applicable pre-admission guards and each caller's current delivery
fence. Original held-loader/native and managed history controls passed, including
retaining pending recovery intent only during internal promotion and preserving
ordinary close/Stop/archive clearing. Observer cancellation, ordinary manager
controls, normal host types and foundation boundaries also passed. The strict
shared test graph remains failed with 164 diagnostics; receiving fixture repair,
composition and artifact qualification retain their owners. The immutable MT-I1
amendment supplies owned source and exact evidence with that failure intact, not a
full SourceReady or six-phase completion claim. The earlier prompt/placement
evidence alone does not establish this initialization gate.
