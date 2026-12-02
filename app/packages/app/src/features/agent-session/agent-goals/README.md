# Agent goals

The October 12 clarification is implemented by public `useGoalWorkflow`.
Workflow configuration lives beside native goal state, with confirmed choices,
retained drafts and host-owned identity/access checks. Plan pauses automatic
goal work; leaving Plan requires a real user request before Resume. See the
[current implementation and retention record](../../../../../../docs/implementation/goal-workflow-switching-20261012.md).

`ConversationAgentGoal` is the public integration. The existing ready conversation
in `panels/agent-panel.tsx` mounts it above the stream, outside the composer. It
consumes only computer and agent identity. It does not consume to-dos, child
records, work counts or worker navigation.

The header renders only when a matching snapshot contains an actual goal. Native
snapshots bind to their native thread; managed snapshots bind to the host agent.
The shared fallback and its source qualification are recorded in
[Goals across providers](../../../../../../docs/implementation/agent-goals-any-model-20261013.md).
Missing, invalid, foreign-thread and empty snapshots render no header, including
hosts that advertise `/goal` but do not report goal metadata. The connected store
subscription shows a newly observed goal, updates its status and removes the
header after an authoritative clear. A retained actual goal may still appear
with explicit offline/unavailable context.

The owner's October 12 screenshot correction keeps work tracking in the existing
Tasks and Subagents pills. The owner-approved October 13 layout keeps the native
objective visible: two lines when Details is closed and the full text inside a
bounded disclosure when open. Eligible Pause/Resume controls remain visible
without opening Details and use the standard primary `Button`. The owner's
later October 13 correction places a visible outline **Clear** button beside
Pause/Resume, including while Details is closed. Its accessible name is **Clear
goal** and one click sends the direct request without a confirmation popup.
There is no More trigger or menu. Native accounting appears only under Details.
The header uses reported `workflowMode` ahead of the legacy goal `taskMode` projection.
Earlier duplicate-work-list v1 proposals and simplified `v2-*` captures retain
their historical layouts and inputs.

## Ownership and truthful state

- `observation.ts` reads optional `lyre.agentGoal` runtime metadata through the
  protocol's `readAgentGoalSnapshot`. Native thread identity must match the
  current `runtimeInfo.sessionId`. Absent metadata is unsupported; malformed or
  foreign-thread metadata is unknown. Native read failure retains an explicitly
  last-known goal. Raw provider errors never reach the UI.
- `actions.ts` owns request lifetime only. It sends raw `/goal pause`, `/goal
  resume` and `/goal clear` through existing authorized `sendAgentMessage`,
  retaining reported Multitask intent and omitting `activeTurnBehavior`. Native
  out-of-band interception, execution and exact device/project authorization
  remain host-owned. Clear dispatches directly without a confirmation popup,
  rechecking access, connection, archive state, native thread, objective and
  creation time before sending. Authoritative native state after sending must
  match that admitted goal identity. Request tickets isolate late responses.
  Twenty seconds without confirmation produces an unknown-result diagnostic;
  it never changes the reported goal or claims success from dispatch acceptance.
- `conversation.tsx` composes existing session/runtime/command-query owners and
  keys request lifetime by computer and agent. Its gate requires
  `workspace.write`; app-only `workspace.read` is insufficient. Existing
  retained-panel activity stops the command query when hidden.
- `summary.tsx` and `controls.tsx` use the shipped `Button`, status badges, fonts
  and spacing. The objective stays visible while native accounting is disclosed
  in bounded, scrollable Details. Pause/Resume and Clear remain outside that
  scroller; compact controls use the shared 44px size. Clear retains the pending
  spinner, standard Lucide trash icon, disabled state and existing native request identity/access guards in
  `actions.ts`. The former More component and its menu identity prop are removed.
  Menu cancellation, deferred selection and Escape dismissal are retired with
  that menu; no replacement menu lifecycle is introduced.
  `presentation.ts` derives native status labels and accounting independently of
  rendering. Focused detail/action components retain the same layout while
  memoized handlers and props follow the configured renderer lint rules.

Native statuses are Active, Paused, Blocked, Usage limit reached, Budget limit
reached and Complete. Only the native Complete status reports achievement. A
worker, process, settled turn or completed task list never completes a goal.
There is no goal-completion percentage. Resume remains subject to native limits
and does not claim to resolve a usage or budget limit. Offline and unavailable
states retain clearly marked details and prevent mutations. Older hosts with
native goal command metadata keep their existing command route but need updated
host code to publish native goal snapshots. Command support alone never creates
an empty goal panel.

Action eligibility still belongs to `goalActions` and the existing request gate.
A ready active goal offers Pause; Complete offers only Clear. A non-active goal
in Plan or awaiting a required user turn offers only Clear; other ready native
states may offer Resume. Access denial, archive state, offline/unavailable state
and pending requests retain their existing gates. Moving the controls does not
change workflow-switch confirmation, native limits or independent worker life.

## Workflow retention

| Capability                                                | Destination after this change                                   | Verification                                                                                                                                                     |
| --------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Conversation/history                                      | Existing agent panel and stream                                 | Mounted owner smoke checks goal above stream; history owner unchanged                                                                                            |
| Message drafts and agent switching                        | Existing draft hook/store and composer                          | Mounted smoke types with the shipped editor, expands/collapses the goal and switches away/back without losing text                                               |
| To-dos and task counts                                    | Existing Tasks pill and task-list owner                         | Mounted v2 smoke opens the original Tasks pill and reads actual task rows; no new duplicate rows/counts                                                          |
| Managed/provider child records, attention and navigation  | Existing Subagents pill/tree and tab-placement owners           | Mounted v2 smoke checks the original Subagents pill remains visible; goal panel has no worker list or Open action                                                |
| Archive/detach, attachments and advanced composer actions | Existing owners and entry points                                | Agent panel change adds only goal import/render; existing tracks remain composed unchanged                                                                       |
| Native goal control and permissions                       | Existing native `/goal` interceptor and host authority          | Request unit/browser tests cover raw dispatch, denial, clear guard, identity replacement, late responses and safe errors; root owns native authority regressions |
| Objective, native state and workflow label                | Visible summary; full objective and accounting in Details       | Unchanged presentation-unit evidence retained; corrected-layout browser checks pass; actual `workflowMode` takes precedence over legacy `taskMode`               |
| Pause/Resume and Clear reachability                       | Eligible primary Pause/Resume and outline Clear outside Details | October 13 Clear-button browser checks pass, including keyboard activation; no More trigger or menu; existing eligibility and request guards retained            |
| Native goal request identity                              | Existing `actions.ts` admission and request tickets             | Unchanged unit evidence retained; current native-goal browser checks pass; former menu identity and deferred dismissal are retired                               |
| Independent App/Agent/worker lifecycles                   | Existing owners                                                 | Goal disclosure makes no lifecycle calls; clear retains conversation/to-dos/workers                                                                              |

## Validation and evidence

The owner corrected the October 13 More layout to a visible Clear button.
All 17 connected/integrated browser cases pass, including visible Clear with
Details closed, single-click dispatch without a dialog, keyboard activation,
native identity replacement, all light/dark width variants, enlarged text,
original Tasks/Subagents and draft retention. App types, scoped style and
architecture pass under `output/goal-clear-button-20261013`. Desktop and enlarged
compact collapsed captures were inspected. Unchanged 41 goal-unit cases and
Desktop-type evidence are reused with matching inputs. Shared implementation-record and release-ledger
updates remain output-only until the coordinator's documentation-commit closure.

The superseded October 13 More redesign passed 41 goal unit cases and 17 Chromium
cases, including all six light/dark width variants, enlarged text, all native states, collapsed
controls, direct Clear, old-menu dismissal, original Tasks/Subagents reachability
and draft survival. App/Desktop types, scoped formatting/lint and architecture
passed. Desktop, dark compact, enlarged-text and More captures were inspected.
Its receipts, captures and output-only documentation proposals remain preserved
under `output/goal-ui-redesign-20261013`. The prior More implementation proposal
is superseded and must not be applied to the shared record. The menu identity,
deferred-selection and Escape checks qualify only that retired layout.
The Clear-button correction is a presentation change: the host,
wire contract, lifecycle owners and migration stage retain their existing scope.
Earlier direct-clear evidence under `output/goal-clear-direct-20261013`, v1/v2
captures and failed attempts remain preserved with their original inputs; they
do not qualify the Clear-button correction.

`controls.tsx` composes the shipped primary Pause/Resume Button, outline Clear
Button and disclosure. Native request identity remains in `actions.ts`; no menu
or deferred menu owner remains. `presentation.ts` owns status/accounting and the
authoritative workflow label. It adds no execution
or permission owner.

`observation.test.ts`, `actions.test.ts` and `presentation.test.ts` cover optional metadata/native-thread
matching, all statuses, command support, request safeguards and unknown results.
`conversation.browser.test.tsx` renders the actual connected goal component and
real session store with injected offline host/command boundaries. It checks
app-only denial, offline details, foreign native threads, raw native commands,
direct clear without a dialog, authoritative acknowledgement, safe errors and
late responses after agent selection changes.
Themed v2 captures cover light/dark at 1280, 390 and 320px, enlarged text at 320px,
long objectives, all native statuses, unavailable and offline states.

`panel.browser.test.tsx` mounts the actual `AgentConversationPanel`, dock, state
machine, goal component, draft hook/store, existing Tasks/Subagents composition
and editing primitive. Provider-dependent stream and composer rendering leaves
are substituted; no provider runs. Its v2 smoke checks original Tasks
reachability, original Subagents presence, goal placement and draft survival.
This is renderer composition evidence, not installed Electron or physical phone
acceptance. The central implementation record and root-owned ledger retain
aggregate types, architecture, native authority checks and review findings.

Logs, input hashes, durations and captures are under
`output/agent-goals-20261012/ui`. Historical failed attempts and v1 passes/captures
are retained. Historical v2 receipts bind checks to their simplified source. No live
credentials, provider executions, daemon restarts, packaging, commits or
publication are part of this verification. Live native end-to-end and installed
mobile acceptance remain separate checks.
