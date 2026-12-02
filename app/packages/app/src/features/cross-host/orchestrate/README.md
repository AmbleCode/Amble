# Orchestrate

`index.ts` is the public entry point for the Orchestrate sheet, the three-mode
catalog, the remembered-mode store and the panel contract. `types.ts` owns that
contract; `panels.tsx` is the only file that reaches the two panels this feature
does not own.

The mode rows compose `components/ui/choice-card.tsx`, shared with Settings'
Orchestration section navigation. This shares presentation only: the run-mode
store, compact summary, unavailable-mode recovery and every run owner stay here.
Settings selection never updates the remembered run mode or starts a run.

One sheet, titled **Orchestrate**, replaces the composer's old "Run across
devices" form. It answers one question first — _how should this run?_ — and then
shows only that mode's configuration:

| Mode                               | What actually happens                                                                                      | Owner                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `local` — On this computer         | The agent in this chat is the main agent and starts helpers here, using the host's saved sub-agent models. | `local-panel.tsx`; submission stays the composer's Multitask path. |
| `cross-host` — Across computers    | One computer plans; each chosen computer runs its part with its own models and workspace.                  | `features/cross-host/cross-host-orchestration` (`CrossHostRunPanel`).         |
| `remote-agent` — Remote agent here | A model on another computer drives an agent that works in this computer's project.                         | `features/models/remote-models` (`RemoteAgentPanel`).                     |

The shell owns the mode, the shared task text and the footer layout, so switching
modes never loses what was typed and every mode ends with the same single primary
action. Mount a fresh sheet per opening; `initialTask` is an opening snapshot.
`OrchestrateSheet` is the sheet chrome; `OrchestrateSheetBody` is everything under
it, split out only so a test can measure the layout at a width — the app's browser
harness renders the compact bottom sheet as nothing.

`OrchestrateErrorBoundary` contains body/panel/selector render failures inside
the sheet chrome. Its Close action uses the same dismiss owner; opening a fresh
sheet clears the failure. It records `CLIENT_ORCHESTRATE_RENDER_FAILED` through
the client-errors public lazy entry, without showing raw diagnostic text. The
conversation and its composer stay mounted. It cannot contain a native process
exit, out-of-memory termination or a blocked JavaScript thread.

## The panel contract

`types.ts` defines `OrchestratePanelProps` and `OrchestrateFooter`. A panel
receives the task, reports changes upward, and renders its actions _only_ through
`renderFooter`. The shell then owns the whole footer: the disabled reason as one
muted line directly above the actions, then Cancel, an optional ghost secondary,
and the one filled primary. A panel that builds its own action row is a bug —
that duplication is the three-competing-buttons problem this sheet exists to fix.

`agentId` is `null` only from a non-chat entry point. Mode 1 then has no main
agent to name and says so on its primary rather than failing silently.

## Mode 1 is not a second submission route

"On this computer" closes the sheet and hands `{ task, helperModels }` to the
composer, which submits through the existing `sendMessageWithContent` path with
task mode `multitask`. There is no new submission, no new permission boundary and
no new lifecycle. The composer's own draft is never rewritten; the run text is
substituted at submission time, and the run carries whatever the chat already had
attached.

The run's helper models reach the agent through the multitask framing, not
through a new field:

- `get_orchestration` is already registered on the host, and the multitask
  guidance now tells the agent to read it. That is the whole mechanism for a run
  that uses the host's saved `orchestration.subAgents`.
- A run that _differs_ from the saved defaults appends explicit
  `provider/model` refs to that same framing (`buildTaskModePrompt`'s optional
  `orchestration` argument). `selectRunHelperModels` returns `null` for a run that
  matches, so the common case spends no prompt text.
- `parseTaskModePrompt` strips the optional ref line on its own before the
  existing exact-suffix check, so history written before this change still
  parses and a partial or edited line stays ordinary Agent text. The whole block
  carries the existing `COMPAT(taskMode)` tag and comes out with the framing.

Editing helper models in the panel is for this run. "Save as default" is the
secondary action and patches the host's `orchestration.subAgents` through the
existing daemon-config patch path — the same write the Settings section makes.

The panel keeps its primary disabled while a turn is active. Send-while-running
queues, and a queue record carries the task mode but not a per-run helper-model
choice, so allowing a mode-1 run to queue would silently drop the refs. If the
owner wants Start helpers to queue, the shared-queue record needs a field for
them first; that file belongs to neither this feature nor `shared-queue`.

## Attachments

Native commands such as `/goal` retain raw arguments, so they cannot carry a
per-run helper-model override. Local runs that match saved helpers remain
available. A changed helper selection disables Start helpers with a recovery
explanation while retaining the task and models. Restore the saved selection,
explicitly Save as default, or describe an ordinary text task. This check uses
the shared task-mode prompt builder rather than another native-command parser.
Goal controls, native continuation and the other orchestration modes keep their
existing owners; see the [combination checks](../../../../../../docs/implementation/goal-task-modes-20261012.md).

Attachments stay in the composer — paste, drop, the picker — and the sheet says
what happens to them, because the sheet is modal and the person cannot see the
chips behind it:

- **Mode 1** sends them with the run. `submitMultitaskRef` already passes
  `buildOutgoingAttachments`, so a screenshot attached before opening the sheet
  reaches the provider on the normal send path. That path forks: images take
  `submitReviewedImages` instead of the direct branch, so the run's `taskMode`
  and helper-model hint are threaded into it explicitly. Without that, an
  image-carrying run would have gone out as the composer's ambient mode with no
  multitask framing.
- **Modes 2 and 3** create a different agent from a prompt string, so an
  attachment has nowhere to go. The shell passes
  `attachmentsUnsupportedReason` and both panels AND it into their own disabled
  reason, so a run refuses rather than starting with the chat's images silently
  missing. The two panels own that refusal; this feature owns the reason.

Plumbing images through the `create_agent` path is the alternative to the
modes-2/3 refusal. The wire already carries `images` on the create request and
the host already reads them, but the client surfaces for both modes do not
populate it, and the legacy create path refuses images outright when
destination review is on. That is a separate change, not a toggle here.

`/orchestration` follows the same rule through `ClientSlashCommand.allowsAttachments`.
`/exit` and `/clear` keep refusing a draft that holds attachments, because they
archive it.

## The remembered mode

`mode-store.ts` persists one mode id through the app's validated AsyncStorage
persistence, the same pattern as `features/task-modes/store.ts`. It stores no task
text, model names, host ids or run state. First use is **On this computer**,
because it is the only mode that needs no other computer. A mode chosen before
storage finishes loading wins over the saved one.

## Availability

An unavailable mode keeps its row, dimmed, with its reason as the description,
and stays selectable: the recovery belongs in the panel that can perform it. The
shell resolves mode 1 and mode 2 from the chat and the paired-computer list;
mode 3's catalog is the remote-models owner's, so `remoteUnavailableReason` is an
optional prop and the real states are shown inside the panel.

## Existing behavior and retention

| Existing capability                                                            | Owner retained                                                                                                       |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| The composer's Orchestrate action and slash command                            | `composer/task-modes.tsx`; opening the sheet still never submits the draft.                                          |
| Cross-host planning, review, consent, preflight, dispatch, results and retries | `features/cross-host/cross-host-orchestration`; the sheet only hosts its panel.                                                 |
| Multitask selection, submission, the outcome pill and the queue record         | The composer and `features/task-modes`; mode 1 reuses them.                                                          |
| Host `orchestration.subAgents` and its Settings editor                         | `useDaemonConfig` and `screens/settings/orchestration-section.tsx`; unchanged writer.                                |
| `COMPAT(taskMode)` framing, `parseTaskModePrompt`, ADR-0034                    | `packages/client/src/task-mode.ts`; no wire or protocol change.                                                      |
| The composer's draft, attachments and pending sends                            | Unchanged ownership; the run text replaces the draft only at submission, and the run carries the chat's attachments. |

## Tests

`mode-store.test.ts` covers the default, restore, stale-value repair, the
in-session-choice precedence and the persisted shape. `local-run.test.ts` covers
the saved-defaults comparison, the emptied-list case and the hint format.
`orchestrate-sheet.browser.test.tsx` drives the real components with deterministic
host clients: the happy path, per-run helper changes, Save as default, the
disabled reasons, a run with no saved helpers, duplicate press, draft survival
across mode switches, the unavailable-but-selectable row, the compact collapse,
and Cancel. It also measures the mode picker, task field and footer at 390px and
1280px for horizontal overflow, vertical clipping and touch-target height.

The sheet suite also forces a model-selector render error, verifies that the
underlying draft and dismiss action survive, and recovers on a fresh opening.
The visual suite's focused busy-main-agent fixture uses the same model id on
two account keys plus a third helper, with the real empty-selection model
picker and no profiles, at desktop and compact widths.

Modes 2 and 3 are stubbed at their feature boundaries in that suite, so it covers
the shell and mode 1; each panel has its own suite. It needs the
`@getpaseo/highlight` and `@lyre/plugin` workspace packages built — without
them nothing that imports `@/styles/theme` loads in either Vitest project.

## Draft carry-over correction (2026-09-30)

The opening composer snapshot remains the Task field seed; local Start helpers
keeps the existing outgoing attachment and image-review owners. The task input
now seeds from the current sheet task when remounted, retaining edits. Attachment
copy lives under `orchestrate`, matching the shell lookup, rather than the
Settings cross-host task namespace. `attachment-copy.test.ts` checks real English
plural resolution; composer task-mode tests cover draft text and attachment count.

The sheet also accepts `attachmentContent`, a presentation slot supplied at the
composer composition point using its existing attachment tray. Actual image
thumbnails, file/context pills and their Open/Remove callbacks are visible below
Task, using the composer storage and draft owners. No second attachment list or
upload path is introduced. Browser cases load a stored image and exercise the
tray callbacks and mode switching at 390px and 1280px.
