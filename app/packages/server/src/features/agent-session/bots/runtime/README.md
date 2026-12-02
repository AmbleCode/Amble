# Song runtime

`index.ts` exposes durable host-owned pause authority. `BotsRuntimeService` inhibits
Song-bound agent dispatch, tools, calls, learning and computer automation through
injected current-membership checks. Ordinary Amble agents and manual viewing keep
their existing owners. Construction starts no inference, process or timer.

Pause publishes inhibition before awaiting disk or cleanup. A separately persisted
pause fence takes precedence over an older state after restart; resume requires a
higher durable state revision. Failed pause persistence is reported as unconfirmed
and stays inhibited in the current process. Failed resume never unlocks the host.
Corrupt stores, links and oversized bytes fail closed without resetting data.

`beginAgentOperation` registers a cancellation lease and rechecks after membership
lookups, closing the pause/admission race. Callers must combine its signal with
their own and use `assertCurrent()` after waits and before side effects and
delivery. They must call `release()` in `finally`. Pause aborts leases; a lease
that ignores abort remains honestly `stopping` until released.
Native cleanup failures use `release("failed")`; a call retains and awaits its
exact controller-stop promise before releasing its cancellation lease.

`activeOperations` snapshots exact canonical run/call IDs. Each stop callback must
use the owning feature's exact-current guard, never an unqualified agent-wide
stop. Cleanup is visible as stopping/stopped/not-current/failed independently of
durability. An offline computer cannot be paused by a local client flag; the
client coordinator retains and reports its unconfirmed scope until that host
acknowledges the explicit change. Resume does not replay interrupted work.

Owner-only session and outgoing authorization remain with the composition layer.
App-only and delegated developer sessions must not be offered global pause RPCs.

The canonical scheduler calls `createSongScheduleAdmission` before serialized due
claim/manual history append. Song pause, foreground work, provider initialization
and pending permissions defer a wake. A deferred task retains its due cursor and
run budget, including during restart recovery. The scheduler never steers or
replaces a foreground turn that arrives after that check. Existing admission for
unrelated agents and new-agent targets remains with the canonical scheduler.
