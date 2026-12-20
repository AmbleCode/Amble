# Goals across providers

Import this feature through `index.ts`. AgentManager composes its commands,
state and completion reports with the existing foreground-run, notification,
canonical-history and persistence owners. Bootstrap injects the existing live
principal/project/placement authority; this feature owns no timers or provider
registry.

`/goal <objective>` creates managed intent only when the provider has no native
goal command or metadata. Native handlers retain priority. Pause, Resume, Clear
and workflow changes preserve the conversation and workers. Managed snapshots
bind to the host agent ID; native thread identity and accounting remain native.
Clear has an authoritative empty snapshot only after a managed goal was observed.

Only the admitted turn can complete its current goal generation, using a fresh
receipt with verification evidence. A bounded stream buffer holds a possible
receipt line across provider deltas; normal text keeps streaming. At settlement,
completion/blocked evidence becomes a host status item. Empty continuations and
start failures pause with recovery feedback. The owner explicitly selected no
automatic turn limit; absent token accounting remains absent.

Independent judging is optional and off by default. After setting a managed goal,
send `/goal judge <reviewerAgentId> <configuredModelId> [attempts]` through the
existing goal command (including `amble-foundation agent send`). The selected
reviewer must already have that model configured, a different agent and native
conversation, and the same authorized workspace. There is no automatic model
choice. `/goal` reports the setting and consumed attempts; `/goal judge off`
disables it. Attempts default to 2 and accept 1 through 5. Reconfiguring explicitly
resets the counter. Pause, Resume and Clear retain their existing behavior.

A valid complete receipt then starts a separate tool-free inference session using
the selected reviewer's configured provider/model; its canonical conversation is
untouched. The worker includes `files: ["relative/path.txt"]` in its receipt.
The existing project filesystem gateway reads 1 to 8 text files, at most 24,000
UTF-8 bytes in total, with the Developer source exclusions for all callers. Files
are re-read after judging; changed revisions or bytes cannot complete a goal.
The judge receives actual saved text and explicit coverage limits. It cannot
execute tests, inspect omitted files, write, invoke tools or approve itself.
Worker claims alone do not establish runtime verification.

Agreement admits completion. Disagreement supplies bounded reasons to the worker's
next authorized continuation. Exhaustion or unavailable verification pauses for
owner review. Review runs outside the lifecycle mutation lane so Pause/Clear remain
prompt; state generations, current access and shutdown fence late answers.
Native provider goal commands keep priority and do not gain this managed receipt
gate. There is no protocol/client schema change or renderer control in this change.

A goal follows the chat, not the provider. When Amble Routing or an account switch forks a chat
onto another service, a native goal on the provider being left (for example Codex, even one
stopped by its usage limit) is rebuilt as the host's managed goal and keeps working on the next
provider. If the next provider keeps goals natively, the goal is set there with its own `/goal`
command and the host's copy is dropped; if that fails the host keeps it. See `carry.ts`.

Every continuation retains its original scope across asynchronous admission and
rechecks current write permission, principal/role, model, exact project/workspace
placement and remote execution authority. Goal-generated restart intent requires
a live session; restored managed intent pauses until a fresh Resume. Plan and
workflow acknowledgement retain the accepted ordinary-user-turn boundary.

Pending acknowledgement/settlement decisions hold continuation scheduling until
the existing lifecycle lane commits them. Automatic notifications, recovery,
schedules and handoff summaries never acknowledge an ordinary user request.
Native refresh tracks suspension without awaiting the lane it already owns.

The existing context handoff service reserves its transition before deferred
work. Managed intent transfers with a new Goal identity and fresh successor
authority, remains durably paused until the first accepted successor turn, and
preserves Plan's required user request. Original principal, role and live Session
authority survive rebinding; captured source/target generations fence deferred
work. The first resumed turn uses the saved workflow and counts as automatic
Goal work for empty-result and restart handling. Stop/failure retains the normal
turn owner. A failed handoff pauses only its captured Goal generation; stale
failure releases the reservation and wakes current valid automation.

Private admitted-message provenance survives Clear and restart. Provider history
removes only recognized nonce receipts and exactly bound injected guidance;
unrelated user text remains visible. It grants no reporting or execution authority.

Source evidence, native retention and remaining installed/live-provider release
checks are in the [implementation record](../../../../../../docs/implementation/agent-goals-any-model-20261013.md).
