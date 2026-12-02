# Finished subagent cleanup

Import `FinishedSubagentCleanup` through `index.ts`. Bootstrap injects the
existing AgentManager, a live `autoArchiveFinishedSubagents` configuration lookup
and a diagnostic reporter. The host preference defaults off and is independent
of automatic context handoff and visible-chat loading.

The feature observes successful `turn_completed` events for managed children.
It schedules archive with `setImmediate`, outside the manager's event tail.
`AgentManager.archiveFinishedSubagent()` then enters the child's existing lifecycle
queue and rechecks the live preference, captured session identity, parent
relationship and idle state. Roots, detached agents, internal helpers,
`crossHostLocalWorker` records, Bots and their descendants, and unfinished managed
Goals are retained. Bots are background automation even when a chat created them
with a parent label.
Both guards use the shared normalized parent selector, so empty and whitespace-only
parent markers retain main chats, matching directory and UI classification.
The shared `hasOwnedAgentWork()` guard retains foreground turns/runs/replacements,
permissions and responses, pending system notifications, image validation,
foreground mutations and running provider-owned children. The manager traverses
all managed descendants and refuses cascade archive while any has owned work or
an unfinished managed Goal. Available native safety probes must also report safe;
busy or unknown results retain the child. Failed and canceled turn events never
trigger this policy.

Eligible children use ordinary agent archive, including its persistence, provider
hook, child handling and global client propagation. This policy does not archive
the child's workspace or remove its worktree. Archived chats retain existing
history and Unarchive recovery. The separate creation-time `autoArchive` option
keeps its existing terminal-event and isolated-workspace semantics.

Provider-store-only child descriptors are unaffected. An imported provider child
that has a normal AgentManager record and parent label follows the managed-child
policy. Unreported native background work remains provider-adapter owned; these
guards establish only the manager's known work state. Current host lifecycle
authority remains with AgentManager; client visibility and tab Close do not grant
archive authority.

The module's public class owns its subscription and deferred work. `close()`
unsubscribes and makes queued eligibility checks fail; `settled()` drains pending
work for shutdown and fixtures. Archive errors report
`SUBAGENT_AUTO_ARCHIVE_FAILED` without replaying the operation automatically.

See [agent lifecycle](../../../../../docs/agent-lifecycle.md#automatic-finished-subagent-archive)
and the [implementation and validation record](../../../../../../docs/implementation/chat-continuity-performance-20261014.md).
Source validation does not qualify installed devices, live providers or release
artifacts.
