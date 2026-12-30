# Side questions and busy defaults

Import through `index.ts`. Bootstrap composes the existing configured source
worker and a private per-principal preference file; the feature owns no provider,
credentials, foreground turn or canonical history writer.

Call the existing `send_agent_prompt` tool with `prompt: "/btw <question>"`.
Its server-only MCP response includes optional `answer`, with disposition
`out_of_band`. Running and idle conversations are supported without steering,
interrupting, loading, unarchiving or adding messages to that conversation.
The target must be loaded and have an explicit configured model and workspace.
It uses that model in a separate bounded, tool-free source session. Choose a
lightweight model on the target when desired; no model is silently substituted.

The source receives at most 80 recent timeline items and 16,000 text characters;
tool results, attachments and omitted history are unavailable. Each question is
at most 4,000 characters and an answer at most 8,000. The existing source worker
owns native isolation, scratch directory/session cleanup and provider support.
The feature rejects tool requests, fences changed placement/model/identity and
rechecks original send authority before context reads and outgoing answers.
One question per principal/target runs at once. Host shutdown aborts owned work.
No question or answer is written to the target's canonical history. The caller's
own tool transcript can contain the RPC result.

Use `/busy` to read the saved default. Use the same RPC with `/busy steer`, `/busy queue`, `/busy interrupt` or
`/busy default`. This changes only the original principal's saved default.
An explicit `activeTurnBehavior` wins. With no saved preference, each surface
retains its previous default. Queue saves the message in the host's message
queue (`server/agent/agent-messages`), so it survives a host restart, is sent in
order, waits after Stop, and never replaces a running turn. A sending agent's
access and a paired device's access are checked again at delivery, also after a
restart; a message that fails the check stays held in the queue. Messages queued
together go in one turn. Queueing a provider mode change requires an explicit
send behavior, Manager mode cannot be queued, and task-mode limits remain
attached to queued prompts. The common prompt owner consumes defaults only when its caller leaves behavior
unspecified. Surfaces that explicitly choose a behavior retain that choice.

The default also applies to messages a person types in the app or CLI while a turn
runs (`saved-default.ts`). A behavior chosen for one message wins: the CLI's
`--behavior`, or the app's other send action. The app's Send setting is not such a
choice; the app marks it `behaviorFromSettings` for hosts advertising
`savedBusyDefault`. Commands, a pending permission question, and (for queue) a
mode change or Manager mode keep what was sent. An app older than the mark sends
its setting as a choice, so the saved default does not reach it.

These commands return through MCP. The existing app message and CLI wire replies
have no ephemeral-answer field, so this change does not advertise an app composer
entry or claim a rendered side-question panel. No protocol or client schemas,
permission policy, provider account, native goal lifecycle or UI are changed.
