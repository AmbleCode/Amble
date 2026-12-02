# Local script responsibilities

Public entry: `index.ts`. `EventResponsibilityService` observes the existing
`WorkspaceScriptRuntimeStore.onChanged/get` producer. It creates review proposals
from actual nonzero completed executions; it never starts a process or provider.
No schedule, cron, agent orchestration or bootstrap owner is replaced.

`EventResponsibilityHostSession` now owns actual producer/service composition for one
authenticated connection. Inject stable authenticated creator identity/role, actual
registries, current grants, actual configured-source eligibility, definition/settings
notifications and private persistence. It resolves and matches registered IDs before
creating a scoped listener; concurrent requests reuse one instance. Registry, grant and
configuration changes fence pending lookups and dispose listeners. App-only is denied
before observers are registered. `subscribeSourceConfiguration` must NOT use runtime
status changes: `WorkspaceScriptRuntimeStore.onChanged` is the producer, not a definition
change signal.

Monitoring starts when the control's first snapshot is requested and continues after
renderer unmount for that connection. Dispose the adapter on disconnect/revocation;
reopen after reconnect or metadata/config changes. Saved rule/proposal identity is not
a durable authorization grant. Snapshot projection strips internal binding/storage data
and explicitly reports `monitoring: connected_session` with its restart limitation.

One instance binds one creator device, registered project, workspace and configured
script. Composition supplies live `registered`, `authorized`, `eligible` predicates
and an authority-change subscription. These must use host state, not a client claim
or UI visibility. App-only viewers must return false. `eligible` must include the
platform's actual script runtime, configured-source access and retained workspace
automation trust gate. Dispose on grant/session revocation or project removal.
All reads, ingestion and intake claims recheck these predicates.

`snapshot`, `setEnabled` and `claimForIntake` are narrow composition methods.
The optional RPC handlers and permission/capability registration remain parent-owned.
Authentication precedes parsing; bind actor and scope from the authenticated host
session. Fence delayed RPC delivery against revocation again. Do not send the binding
hash or persistent storage paths unless necessary; project only authorized proposals.

`createResponsibilityPersistence` accepts a daemon-owned private filename, never a
client path or project-relative path. Use a stable hash of actor/project/workspace/script
as its filename. JSON is bounded to 64 KiB and 100 identities; corrupt state fails closed.
Writes rename a private temporary file. This is one-daemon persistence, not a distributed
lock or a guarantee against power loss. Use one owned instance per binding; synchronous
compare/save fences stale overlapping instances in the same daemon.

Rules default off. Disable keeps proposals. Restart retains dedupe and handoff state,
but the real producer has in-memory history: missed offline events remain unknown and
are not replayed. Capacity stops capture without forgetting event identities or blocking
review of retained proposals. No automatic retention reset is provided.

Claim persists `handed_off` before returning context. An uncertain response is never
automatically retried. Handoff is not agent execution, completion or success. Final
agent admission belongs to the existing create path. Error codes are
`event_responsibility_denied`, `unavailable`, `unknown`, `already_handed_off` and
`storage_failed` (each suffix uses the same prefix).

Fixture evidence and outstanding application composition:
`docs/implementation/event-responsibilities-20261008.md`.
