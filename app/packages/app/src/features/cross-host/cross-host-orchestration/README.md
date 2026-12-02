# Run across devices

Exact `respond` answers one current pending request through the authenticated
target's existing `respondToPermissionAndWait` owner. Internal
`agent-permission-response.ts` validates complete normalized question answers and
explicit current native actions before dispatch; the native host retains
permission execution and continuation. Plain decisions without native actions
are limited to audited built-in owners; ambiguous custom/ACP requests require
an explicit current action or return unsupported. It never creates
permission rules or edits tool input. Success requires the matching agent,
request and exact decision/action/answers; uncertain writes retain their retry
identity. Existing safe `send` works in either host direction through the same
connection and authority owners. Source checks and installed activation remain
separate. See [the response record](../../../../../../docs/implementation/cross-host-request-responses-20261022.md).

Opt-in exact inspect `includePendingRequests: true` reads actual normalized target
questions and tool approvals, including asynchronous questions while idle.
`agent-pending-requests.ts` bounds and redacts structured input, details, choices
and proposed permission scopes; it omits provider-private metadata and reports
the total count and truncation. It uses the existing `fetchAgent` snapshot and
read authorization/connection fences, without answering or approving requests.
Missing data is unavailable, never an invented empty list. See
[the request inspection record](../../../../../../docs/implementation/cross-host-pending-requests-20261021.md).

The agent bridge also exposes read-only candidate discovery to MCP/CLI callers.
Its internal `agent-bridge-discovery.ts` composes current authenticated clients
and host-owned project/workspace/agent directories, retaining live authority,
connection guards, explicit paging and response bounds. Model-directed matching
uses compact metadata and opt-in redacted context, asking when ambiguity remains.
Creation can carry runtime preferences; capability-gated safe follow-ups retain
ongoing work and pending input. Existing defaults and the run UI are unchanged.
See [the record](../../../../../../docs/implementation/cross-host-discovery-20261012.md)
for entry points, checks and installed-peer limits.

"Across computers" is one of the three orchestration modes. `cross-host-run-panel.tsx`
is its body: it composes the existing client-mediated planner and dispatch engine and
owns the run's draft, the reviewed plan, consent re-checks, the conflict preflight and
the dispatch lifecycle. A run chooses a coordinator computer, a main provider/model from
that computer's provider catalog, its workspace, and target computers with their own
workspaces and selected subagent models. The saved host orchestration model remains
the default until changed for this run. Changing the run choice does not save daemon
configuration. Draft target edits persist only through **Save as default**.

`cross-host-task-sheet.tsx` is the thin wrapper Settings mounts. It owns the sheet
chrome, the opening snapshot and the single footer layout, then renders
`CrossHostRunPanel`. The composer reaches the same panel through the Orchestrate sheet
(`features/cross-host/orchestrate`), which owns the mode choice, the task text and the footer
contract (`OrchestratePanelProps` / `OrchestrateFooter`).

Settings reaches this section through AI & agents → Orchestration → Across computers.
The retained submenu passes the model settings owner's save lock and inherits
route visibility. A delayed Run-a-task preflight cannot open the sheet while this
section is hidden. The same peer approvals, task draft and explicit run authority
remain with their existing owners; navigation itself creates no agent or grant.

The panel reads top to bottom in the order a run is prepared: the task, the **Coordinator**
group (how to split, coordinator computer, coordinator model, coordinator workspace),
then the **Computers doing the work** group. "Coordinator plans" is a coordinator run;
"Same task everywhere" is a broadcast that sends the one task to every computer turned
on below, and it hides the coordinator's model and workspace rows while keeping their
draft. A computer that both plans and works keeps one workspace picker and is labelled
`(coordinator)`. A disabled primary always carries one line naming the first unmet
requirement.

One reviewed assignment is made per target computer. Each selected model on that
computer becomes a distinct `createAgent` request using the same assignment and
workspace. Requests carry a stable per-run `taskId:serverId:slot` creation key and
message ID. Retry sends only unfinished slots with the same keys, while preserving
successful results and reviewed planner assignments. **Start another run** clears
that review and creates new keys. Results are keyed by worker slot and agent ID,
so a partial failure remains visible beside successful workers. A run is limited
to 16 workers. No provider call occurs while the user is reviewing a plan.
Closing or editing before dispatch
invalidates stale review/preflight work; agents already dispatched keep their
normal host-owned lifecycle.

The panel shows saved offline or inaccessible selections instead of erasing them,
and blocks Run until each target is eligible. Updated hosts advertise
`hostRemoteAccessPolicy` and enforce their own orchestration role/project policy;
older hosts retain the reciprocal peer approval path. The coordinator computer must
be connected and eligible, and an unavailable saved coordinator never silently
switches to another host. The existing host `createAgent` path owns final
authorization and execution; this feature creates no second orchestration core.

`agent-bridge.ts` is the separate MCP `cross_host_agent` responder, and its create
operation resolves the working directory from the matching entry in the target
host's own workspace listing. It never accepts a caller-supplied path. A target
descriptor without its own `workspaceDirectory` fails closed rather than falling
back to the project root, which would place a worktree agent outside its approved
workspace.

The additive `create_workspace` operation provisions a fresh managed worktree in
the approved target project through the existing target `createWorkspace` owner.
Its `workspaceId` is an existing workspace in that project, used as the scope anchor;
no existing agent needs inspection. Optional `workspaceOptions` accepts only bounded
title, branchName and baseBranch values. The returned `createdWorkspaceId` is used
as `workspaceId` for a subsequent agent `create`. The supplied requestId is also
the target creation idempotency key. Live source/target authority is checked before
and after writing; a changed connection or revoked authority reports an uncertain
outcome without exposing the new resource. App-only viewers remain denied.

The responder and local daemon require the updated additive bridge contract;
older local responders reject workspace provisioning. Existing agent operations
and the target's workspace RPC are unchanged. See the
[v0.1.6 record](../../../../../../docs/implementation/preview-v016-integration-20261001.md).

The bridge uses existing Owner/Developer authority without another per-agent host
grant. The source host stamps and rechecks the caller role through the trusted
Main authorization path. Before reads, writes and result delivery, the responder
checks the current target permissions; a Developer source cannot borrow the
desktop's Owner or wider administrative connection. The target host still owns
its project grant and exact agent/workspace checks. App-only/viewer targets are
refused. Legacy explicitly granted callers retain their existing route. See
[ADR-0300](../../../../../../docs/adr/0300-cross-host-agents-use-connection-authority.md).

## Entry points

`CrossHostTaskSheet` accepts an opening snapshot through `initialTask`,
`initialPlanningMode` and `initialWorkspaceId`. The composer uses `orchestrate`
for the planning mode, copies its current text and selects its current workspace
on `primaryServerId`. Both composer entry points — the **Orchestrate** task mode
and the `orchestration`/`orchestrate` client command — take that same copy, so a
person writes the task in the composer and sets up the devices, orchestrator and
models in the panel. The command itself is not part of the task:
`resolveOrchestrationTaskSeed` drops a leading or trailing command token,
including the partial query the `/` menu leaves behind, and a bare command seeds
nothing so the panel asks for the task. These values initialize a fresh sheet
once; a parent rerender cannot replace the person's edits. A workspace ID is
resolved only from that host's session workspaces. A missing workspace requires a
new selection, and a saved coordinator on another computer keeps its own
workspace selection.

Opening the panel starts no planner or worker. The composer retains its own text
and attachments — the orchestration command never clears the draft, submits a
turn, or archives the agent — and this feature handles text tasks only. Closing
the sheet discards its local run edits and leaves the original composer draft
available. Callers mount a fresh sheet for each opening and when the primary host
changes.

| Existing capability                                  | Entry point and owner                                                                              | Verification                                                              |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Run from Settings                                    | `CrossHostTaskSheet` wrapper around the panel; broadcast default                                   | `cross-host-section.test.tsx`, task-sheet browser cases                   |
| Plan, review, explicit Run plan                      | `CrossHostRunPanel`; the composer opens with planning enabled                                      | Seeded composer entry browser case                                        |
| Task text written in the composer                    | `useComposerTaskModes` seed and `resolveOrchestrationTaskSeed`                                     | Composer task-mode and client-command unit cases                          |
| Coordinator computer, model and workspace            | Panel's Coordinator group and host session workspace catalog                                       | Saved coordinator and unavailable seed browser cases                      |
| Edit drafts without changing saved settings          | Panel draft state; **Save as default** remains explicit                                            | Rerender seed and settings-save browser cases                             |
| Retry partial dispatch without duplicate workers     | Existing dispatch hook and stable creation keys                                                    | Existing retry/lost-reply browser cases                                   |
| Consent, stale-plan invalidation, conflict preflight | Existing approval, plan review and preflight owners                                                | Existing revocation, pending peer, edit and duplicate-press browser cases |
| Per-computer models and workspace                    | `CrossHostTargetsEditor` rows, with the panel's workspace row nested under each turned-on computer | Panel nested-workspace browser case                                       |
| Why the primary action is unavailable                | `resolveCrossHostDisabledReason`, rendered above the footer                                        | Panel disabled-reason browser cases                                       |

`cross-host-task-sheet.browser.test.tsx` drives the panel through the Settings
wrapper; `cross-host-run-panel.browser.test.tsx` mounts the panel directly with a
shell that owns the task and the footer, which is how the Orchestrate sheet uses it.

These browser tests use deterministic host clients. They do not establish live
provider execution, installed desktop behavior or physical-device acceptance.

## Future paid policy (2026-10-13)

The shared panel preflights the initiating `primaryServerId` before planning or
dispatch. Its runtime-owned client uses the capability-gated source-access RPC;
old V1 hosts retain their existing route. V1 permits Free; future activation
requires a paid initiating host while planners/workers may remain Free. A refusal
retains drafts and shows recovery through the existing error/toast owner.
[Policy, version floor and validation](../../../../../../docs/implementation/cross-host-paid-policy-20261013.md).
