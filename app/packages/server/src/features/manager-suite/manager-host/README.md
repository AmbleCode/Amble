# Manager host composition

Import through `index.ts`. This module composes the Manager metadata/service with
the existing AgentManager, task queue, workspace registry, project filesystem
gateway and configured connector owners. It creates neither an AgentManager nor
a second scheduler. Bootstrap owns construction, authentication and shutdown;
Session retains request delivery and current device admission.

The Manager coordinator only locates, delegates and tracks work. Its runtime
prompt forbids writing, editing or debugging code and running commands or tests,
including small tasks and unavailable-worker fallbacks. It uses authorized task
snapshots and focused context reads to find existing assignments/results before
proposing new work, and keeps status replies concise. Provider restrictions and
the exact Manager tool catalog enforce execution boundaries; prompt text grants
no access. See the [role clarification](../../../../../../docs/implementation/manager-delegation-20261022.md)
for scope and validation.

`createLocalManagerHost` supplies the canonical per-computer Owner chat and
project-scoped existing-chat resolution. Human approval remains a typed RPC bound
to task/proposal revisions, digest and the actual approving principal. Coordinator
tools have no approval operation. Current permission and project checks apply to
discovery, staging, resumed work and outgoing snapshots.

`createManagerTurnBindings` binds tool admission to an authenticated user message,
the actual current native conversation/turn and committed user row. Role labels,
agent IDs and disconnected sessions supply no grants. Durable continuations restore
the approving host reference and current grants, independently of UI mode.

`createManagerFileAccess` uses the project gateway. Source and output snapshots
bind opened bytes, revision and SHA-256. Developer reads retain the existing
lexical/canonical path, document size and hardlink policy in both asynchronous
reads and final synchronous fences. Per-project/workspace mutation guards leave
unrelated authorized tasks independent.

`createManagerEvidence` prepares a separate review against actual decoded output
content, source snapshots and explicit extraction limitations. Exact committed
dispatch, assistant and successful terminal evidence must come from an independent
native conversation. `createManagerOutcomeCheck` then runs a separate strict
Manager decision against that same content and verdict. The private durable
attempt journal prevents retries of unknown deliveries. Completion requires a final
synchronous source/output/native/outcome fence immediately before task CAS.
An omitted or explicitly `undefined` execution context takes the ordinary local
review path; every defined context still passes the strict execution-context schema.

`createManagerExecutionContext` reads existing producer observations through
the public `ManagerService.readExecutionObservations` owner before invoking
guarded terminal getters. Its opaque capture pins the original task, approval,
issuer, execution reference and actual native owner vector. Equal-evidence reads
can replace observation freshness; changed evidence denies. The review service
performs these actual reads around content awaits, while final context and
source/output inspection fences remain synchronous and strict. This path creates
no work, publishes no remote journal and changes no observation deadline.

Repair validation binds each actual remote observation to the issued metadata
admission. Its applied proof is available only inside the synchronous post-write
callback, where the exact successor and original approver remain current. The
same captured connection, native and byte/source evidence retains its original
expiry. Ordinary committed-plan dispatch uses a separate `captureExecutionCurrent`
peer owner with full current-generation proof; it receives no applied authority.
The deferred peer adapter forwards both owners without changing their arguments,
receivers or returned Promises. Integrated native qualification remains pending.

Stored-content extraction does not prove recalculated formulas, OCR or rendered
layout. Missing or partial evidence remains explicit. Snapshot delivery removes
unavailable retained passages and checks current source selection and connection
generation before returning data.

`managerSupport` derives coordinator readiness from enabled, ready local provider
snapshots with a selectable model and the injected
`AgentManager.managerCoordinatorUnavailableReason` check. That check requires an
adapter's `supportsManagerCoordinator`, durable sessions, tool invocations and an
available native Amble tool catalog or MCP transport. Current tool policy is checked
both for advertising support and native admission. Discovery starts no provider.
Unavailable integrations, disabled Amble tools and incomplete model/setup state
return actionable reasons; provider names do not establish capability.

Claude retains its restricted profile. Codex adds a durable Manager profile over
its existing execution-isolation owner and permits only the host Manager MCP
endpoint/tools; connection requires Codex 0.156.0 or newer. Bridged OpenCode v1 and
the retained v2 adapter deny all tools except exact Manager native Amble tool names.
Native tools do not require MCP. Pi, OMP and ACP adapters currently lack this
restricted coordinator contract; their specialist/reviewer resource eligibility
remains independent. Resource discovery retains the configured provider order and
the existing current-principal/model checks. Optional coordinator-provider filtering
is applied before the 100-resource cap; ordinary specialist discovery is unchanged.

Current input-bound checks include complete local tasks through real queue,
timeline, output, independent review and separate outcome owners with deterministic
Codex/OpenCode/custom/Claude adapters. A real Codex CLI also calls the Manager MCP
fixture after exact Manager-only tool preapproval. Claude-disabled source-host
readiness and authenticated pending-enrollment management succeed. These distinct
scopes remain distinct. A successor completes a real Codex saved-team task through
native review and a separate Manager outcome after the approving client closes.
It observes a remaining post-commit approval-response conflict and follows the
exact saved approval identity without reapproving. Installed peers remain unqualified.

The renderer, live provider, installed-device and cross-computer acceptance scopes
are distinct. Production advertises `remoteSupported: true` once the peer assembly is
attached, so cross-computer coordination is offered to enrolled computers; installed
peers remain unqualified. Source checks
do not qualify remote background execution; broader Manager/peer/catalog aggregates
retain failing cases.

The final source UI selects Codex Manager with Claude disabled and retains its
unsubmitted draft through compact layout. OpenCode's real free-model probe is
rejected by its service with HTTP 403; it is not a live tool execution pass.
The existing Desktop peer readiness owner has no coordinator-provider condition.
Its 27 controls pass, without qualifying the installed Laptop connection.
See the current
[provider integration record](../../../../../../docs/implementation/manager-providers-20261018.md),
`plans/manager-modes` and the input-bound receipts under
`output/manager-providers-20261018` and `output/manager-modes-20261012` at repository root.
