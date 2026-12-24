# Automatic context handoff

Import this feature through `index.ts`. Bootstrap constructs
`ContextHandoffAuthority` and `ContextHandoffService` with the existing agent
manager, workspace/project registries, live principal lookup, current host
configuration and diagnostic reporter. No route constructs another manager.

The host setting `autoContextHandoff` defaults to false. For eligible human-owned
root agents, finite provider-reported context usage at or above 90% requests a
bounded handoff. Unknown usage does not trigger. Existing non-interrupting
steering is used when available; otherwise the service waits for a successful
turn boundary. Pending tools and permission decisions keep their existing owner.

Production bootstrap enables `reuseChat()`. After a valid summary and an idle
boundary with no manager-owned work, `AgentManager.renewAgentContext()` closes
the old provider session and creates a fresh native session in the same per-agent
lifecycle queue. The Amble
agent ID, canonical timeline, title, labels, workspace, creator and child
relationships remain. Current provider/account/options and resolved
model/thinking/mode selection carry forward; context-usage readings reset. The
fresh provider context receives only the summary and continuation instructions,
with no transcript or old native resume handle. Earlier messages remain readable
in the same chat.

The request limits the summary to 10,000 characters, leaving a 2,000-character
margin below the host's 12,000-character acceptance cap. Summary request and
continuation use different message IDs so deduplication cannot discard the
continuation. `HANDOFF_STATE=continued_here` records successful same-chat
admission and permits another handoff when fresh reported usage reaches the
threshold. A task-complete response finishes the attempt without renewal.

Bootstrap composes the shared Goals owner through narrow continuation hooks.
Same-chat renewal retains the managed Goal's live identity, saved workflow and
Session authority guard. A handoff reserves the next transition before deferred
work; captured Goal generations fence summary and continuation dispatch and
failure delivery. Plan's ordinary-user-turn guard survives automatic summary
delivery. Stale failure wakes current automation after reservation release;
current-generation failure retains its pause feedback.

The successor-agent path remains available when `reuseChat()` is not enabled.
It creates a fresh agent with the bounded summary and transfers Goal intent
through the existing hook. Historical reciprocal `HANDOFF_NEXT` and
`HANDOFF_PREVIOUS` labels remain valid; no existing chats are merged or removed.
An admitted successor retains its independent Stop/input lifecycle.

## Task-boundary suggestions

The >=90% usage trigger is unchanged. A completed turn also records one
advisory suggestion when explicit task-boundary evidence is present:

- `research-to-implementation` after a `plan` or `ask` request.
- `milestone-review` after a `debug` request, a completed managed Goal, or a
  fully completed todo snapshot.

A suggestion is only a bounded label (`HANDOFF_SUGGESTION`,
`HANDOFF_SUGGESTION_ID`, `HANDOFF_SUGGESTION_DISMISSED`, `HANDOFF_ACCEPT`). It
never dispatches, authorizes or renews. Acceptance requires the same opt-in,
fresh `authorize`, idle lifecycle, no pending permission decision, no in-flight
run and no running managed child; only then does it enter the existing
`request` -> `summarize` -> `renewAgentContext` path. New input, turn start,
Stop, failure, disable, revocation, ineligible scope and close clear an
unaccepted suggestion. Provider compaction timeline items are ignored.

The summary request asks for `Plan:`, `Assignments:` and `Pending checks:`
labels inside `<amble_handoff>`. Parsed sections are stored as bounded inspectable
labels (`HANDOFF_SUMMARY`, `HANDOFF_PLAN`, `HANDOFF_ASSIGNMENTS`,
`HANDOFF_PENDING`). The full summary remains in the canonical conversation and is
still the only handoff text sent to the fresh context.

Authority is bound to the individual agent identity/runtime/location. Failed
path/grant checks cannot leave a usable approval; publishing follows current
realpath containment, registry revision, identity and live principal checks.
Workspace/project mutations invalidate approvals. Same-chat native-session
replacement requires a new approval before continuation egress. Owner/approved
Developer authority uses the existing boundary; Viewer access never permits this
workflow.

Disabling, revocation, Stop or new input abandons an unadmitted automatic attempt.
After continuation admission, ordinary Stop/input authority remains in force.
Failed or interrupted renewal/creation is retained for review and never
automatically replayed.
Bootstrap owns configuration/revocation/mutation subscriptions and calls `close`
at teardown. `settled` drains already detached work for disposal and fixtures.

Public exports are `ContextHandoffService`, `ContextHandoffAuthority`, the three
metadata keys, the boundary/preserved label contract and readers,
`suggestHandoffBoundary`, `handoffDue`, `parseHandoff` and `HANDOFF_REQUEST`. Provider
prompt validation, tool execution, canonical history and permissions remain with the
existing AgentManager/provider implementations.

The [October 14 implementation record](../../../../../../docs/implementation/chat-continuity-performance-20261014.md)
tracks current renewal, Goals, cancellation, authority and config validation,
including remaining gates. The
[original implementation record](../../../../../../docs/implementation/automatic-context-handoff-20261005.md)
retains successor-path evidence. Source fixtures do not establish live-provider,
installed-peer or release acceptance. See
[ADR-0069](../../../../../../docs/adr/0069-same-chat-context-continuity.md).
