# Conversation continuity controls

Import `ContextHandoffSettings`, `ChatPerformanceSettings` and
`ContextHandoffNotice` through `index.ts`. Computer Settings > Amble tools composes
the Conversation continuity control; AI & agents > Providers does not repeat it.
The selected host's Settings Overview composes
Performance controls. The agent panel composes the notice before
its existing stream. Guided, preview, drafts, provider/profile selection and agent
Stop retain their current owners.

`BotIsolationSetting` ("Run Bots on their own computer") is composed by Settings > Bots
(ADR-0360); it left the Performance card on November 29, with the same stored value.

Both settings components use the existing daemon configuration patch and shared
Settings/Switch components. `autoContextHandoff`,
`autoArchiveFinishedSubagents` and `loadOnlyVisibleChats` are independent host
preferences, each defaulting off. Performance also composes the public
`chat-unloading` settings owner for hidden-runtime release, grace and the separate
default-off visible-chat memory-pressure permission. Hidden-runtime release defaults
on and preserves conversation history. Presence of each optional boolean advertises
that host's support; older hosts show no matching control and receive no new field.
Disconnected or pending controls cannot submit. The displayed value follows the
saved host config, with fixed recovery copy on failure. Host selection keys the
component so late responses cannot update another host's visible state.

Automatic handoff renews the provider context inside the current chat. The
`continued_here` notice explains that earlier messages remain readable. Finished
subagent cleanup is a host archive policy for successful managed children; failed,
stopped and unfinished Goal work remains available. Load only visible chats
changes timeline demand for all visible panes through the existing viewed-timeline
owner. Running agents, drafts, activity updates and saved history retain their
lifecycles; reopening uses ordinary cache/catch-up and reconnect behavior.

`ContextHandoffNotice({ serverId, agentId })` reads current host agent/detail
state. Historical earlier/later navigation requires a reciprocal link to a
different agent in the same workspace and uses the existing `navigateToAgent` owner. Original
history stays in its conversation. Cancel patches only the feature state through
existing agent metadata authority, retaining unrelated labels and any known
successor for inspection. Visibility does not grant agent or host permissions.

At an explicit task boundary the notice offers **Start handoff** and **Dismiss**.
Both write only the feature labels through the existing `updateAgent` metadata
path; they do not start work. The notice states that a suggestion is advisory.
The host re-checks the opt-in, scope, authority and idle state before using the
ordinary handoff admission path. A failed request keeps the suggestion and shows
a fixed recovery code. After a same-chat handoff, the notice shows the bounded
preserved summary, plan, assignments and pending checks, with a note that the
full handoff text stays in the conversation.

The fresh provider context receives only the bounded handoff summary and
continuation instructions. This UI neither copies transcripts nor restores native
provider handles. Saved opt-in, session replacement, archive and live
authorization remain host-owned.

Current control, notice, membership and browser validation is tracked in the
[October 14 implementation record](../../../../../../docs/implementation/chat-continuity-performance-20261014.md).
The [October 22 settings record](../../../../../../docs/implementation/settings-overview-shortcuts-20261022.md)
tracks removal of the duplicate Overview handoff entry and its validation status.
The [original record](../../../../../../docs/implementation/automatic-context-handoff-20261005.md)
retains earlier shared-Switch, old-host, late-host, cancellation and reciprocal-link
evidence. Neither record's source checks alone qualify installed devices or live
providers. See [timeline sync](../../../../../docs/timeline-sync.md#selective-and-legacy-delivery)
and [subagent cleanup](../../../../server/src/features/agent-session/subagent-cleanup/README.md)
for the owning behavior.
