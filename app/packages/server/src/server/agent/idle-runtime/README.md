# Idle native runtime cleanup

`index.ts` is the host's public entry. AgentManager owns one serialized maintenance
sweep per minute and visits at most 20 registered agents. Closing a runtime keeps
the conversation, provider persistence handle, history and workspace identity;
the next admitted prompt uses the existing lazy-resume path.

Normally a runtime must be inactive for one hour. `memory-pressure.ts` shortens
that wait to five minutes after timely host observations show less than 15% of
physical memory available for two minutes. Observations more than 90 seconds
apart cannot establish a continuous low-memory streak. At 20% available, the
normal wait returns immediately. Invalid readings or clock reversal reset only
the pressure policy; the ordinary one-hour cleanup remains available. Physical
memory and the monotonic clock are host-owned injectable dependencies.

The shorter wait never authorizes killing a process. The existing provider must
report safe, and the lifecycle admission rechecks activity, pending input,
permissions, notifications, validation and managed/native child work. Active
host-managed goals also block closure, including goals owned by descendants.
The host rechecks after saving and after provider inspection, immediately before
normal close. New image validation admitted during persistence is preserved.

Unknown or unsupported provider inspection keeps the runtime alive. In
particular, older Codex versions lacking authoritative background-terminal or
goal inspection cannot be automatically reclaimed just because a turn finished.
Named account providers use the same session safety contract. OpenCode's shared
server retains its existing reference-counted shutdown owner; this policy does
not bypass it or assume a session is safe without its provider's inspection.

After successful normal closure, AgentManager drains final provider events and
awaits canonical timeline writes. It releases the in-memory history projection
only when an atomic SQLite snapshot has the same epoch, sequence and reprojected
contents, and the captured store generation is still inactive and unchanged.
Missing storage, failed writes or uncertain reconstruction retain the payload.
Reopening lazily hydrates through the existing history loader; completion identity,
conversation metadata and authorization keep their existing owners. This cleanup
does not run in shared reload or context-replacement closure helpers.

Store diagnostics count closed retained histories as well as live ones. Payload
bytes are estimates, separate from V8 heap and process RSS. Per-projection counters
update on append, merge and replacement, so reading metrics never clones histories.

No public wire/configuration, polling interval, forced-termination fallback
or provider installation is introduced. Background tasks and
active goals remain protected. Tests cover sampled pressure, recovery, invalid
observations, saved-chat resumption, unsupported/busy providers, active managed
goals and work arriving during persistence/inspection.

See [implementation and evidence](../../../../../../../docs/implementation/native-runtime-cleanup-20261018.md).
See also [safe history eviction](../../../../../../../docs/implementation/host-memory-safe-eviction-20261023.md).
