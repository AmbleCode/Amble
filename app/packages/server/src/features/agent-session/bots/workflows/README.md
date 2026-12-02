# Song host workflow associations

Public entry: `index.ts`. `BotsWorkflowsService` decorates an injected
`SlackExecution`; it constructs no provider, broker, project or agent manager.
`FileBotsWorkflowsPersistence` owns a bounded private atomic store.

Authenticated composition calls `execute({ ownerId, authorize }, request)` only
after owner/daemon-management admission. It must recheck the active source before
delivering the result. Authorization precedes parsing and private-state reads.
The service checks existing enabled Slack connection/channel grants and admits
only the qualified tool-free Claude general-chat profile for an association.
An optional negotiated `songSlackTools` review separately freezes a qualified
model and explicit page/knowledge/connected ceilings for future private threads.
The public `song-slack-tools` adapter composes these owners. Older strict replies
and ordinary text-only binding retain their original shape.

`wrapSlackExecution(base)` preserves normal unmapped Slack behavior. A mapped
thread is enrolled only after the existing Slack owner creates its private
conversation. No arbitrary web conversation may attach. Specialist changes and
pause increment the revision, abort the original named active job and suppress
late output. Old threads retain their enrollment revision and cannot silently
adopt a different specialist. Ordinary mapping grants no page, project or
connected-tool authority. Optional tools require explicit review and a durable
private creation target. Shared instructions contain no connection credentials.

Failed mapping changes retain an in-memory revocation barrier across all store
rereads. Before replacing an existing revision, an immutable per-revision guard
is written outside the active store. An old enabled revision left by a failed
pause therefore stays blocked after service recreation. `list_slack` reports
`recovery`; it never clears that barrier. `recover_slack` explicitly saves and
rereads a newer paused revision. A failed write is never reported as saved.

The active store admits at most 1,024 enrollments plus creation reservations.
Reservation writes and capacity checks precede `base.create`; concurrent creates
reserve serially. Exact known creations return only their validated saved
conversation. Unknown outcomes reserve capacity and are not automatically
created again. Coalescing requires the same private principal and thread scope.

`retire_slack` is explicit retention recovery: pause and cancel the original
scope, wait for in-flight creation to settle, write immutable per-agent and
exact-create deny records, then remove only the bounded association metadata.
It preserves the canonical Amble agents, private principals, Slack thread mappings
and run/delivery receipts. It retains the paused, ever-managed channel binding;
that channel can be explicitly rebound to a new specialist and new Slack thread.
Retired IDs stay denied even if the underlying owner returns an old agent for a
different creation key. No channel or identity silently falls back to ordinary
chat. Per-ID guards are intentionally not pruned with the bounded active store.

Persistence ports are `load`, `save`, `loadRetirement(kind, id)` and
`retire(record)`. Retirement kinds are `agent`, `creation` and `binding`; the
public `BotsSlackRetirement` contains the original connection/channel/revision.
Files use hashed names, exclusive creation and bounded no-follow reads. Corrupt
retirement bytes fail closed and are not overwritten by ordinary recovery.

Root composes the wrapper around `createSlackAgentExecutionAdapter` and injects
`listSlackConnections: () => slackAgentService.list()`. It owns session/client
RPC wiring, actual feature advertisement and disposal (`dispose()` stops the
decorator's active jobs; the Slack service keeps its own lifetime).

Focused tests use `vitest.config.ts`, one worker and the normal built protocol.
No source aliases or substitute producer artifacts qualify this feature.
The [handoff](../../../../../../docs/implementation/song-workflows-completion-20261018.md)
records pending validation and live-service limits.
