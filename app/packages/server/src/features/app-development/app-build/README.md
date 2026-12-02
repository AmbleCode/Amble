# App build progress

`index.ts` exports `registerAppBuildTools` and `registerAppBuildToolsInScope`. The latter
retains the exact agent-schema/non-voice registration condition in the feature's
composition interface. The existing tool catalog injects
registration, caller resolution and atomic label mutation. The tool is available
only in agent schema scope, outside voice-only mode, subject to the existing
provider tool policy. It requires the caller's existing workspace and accepts no
target agent or workspace.

`app_build_status({})` reads the current record. Saving requires validated state and
an `expectedRevision` equal to the current revision (zero initially). The metadata
derivation runs under AgentManager's existing per-agent lifecycle lock, then uses
its normal snapshot and state broadcast. Other labels survive. Invalid or stale
saves do not mutate progress. Records are bounded at 32 KiB and 32 requirements.

This is recoverable bookkeeping for the native coding agent. It starts no work,
approves no checkpoint, grants no permission, and writes no project files. Passing
evidence is an agent report rather than a host test certificate. User review and
external setup retain their existing owners. The shared schema lives in protocol
because host and application consume it.

Prepared checks cover scope injection, workspace absence, catalog policy gates,
text-provider output, invalid completion, concurrent compare-and-save, and the
actual manager lifecycle lock. See the [lane record](../../../../../../docs/implementation/guided-app-build-v017-20261004.md)
for current validation status and release limitations.
