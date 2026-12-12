# Chat performance and Bot computer settings

Import `ChatPerformanceSettings` and `BotIsolationSetting` through `index.ts`. The folder keeps
its earlier name; automatic context handoff, which it was named for, was removed because it was
never connected on the host.

The selected host's Settings Overview composes the Performance controls.
`BotIsolationSetting` ("Run Bots on their own computer") is composed by Settings > Bots
(ADR-0360).

`autoArchiveFinishedSubagents` and `loadOnlyVisibleChats` are independent host preferences, each
defaulting off. Performance also composes the public `chat-unloading` settings owner. Presence of
each optional boolean advertises that host's support; older hosts show no matching control and
receive no new field. Disconnected or pending controls cannot submit. The displayed value follows
the saved host config, with fixed recovery copy on failure. Host selection keys the component so
late responses cannot update another host's visible state.

Finished subagent cleanup is a host archive policy for successful managed children; see
[subagent cleanup](../../../../server/src/features/agent-session/subagent-cleanup/README.md).
Load only visible chats changes timeline demand for visible panes; see
[timeline sync](../../../../../docs/timeline-sync.md#selective-and-legacy-delivery).
