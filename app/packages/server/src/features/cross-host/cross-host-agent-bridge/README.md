# Cross-host agent bridge

**Layering (2026-11-15).** The connected hosts (`server/connected-hosts`, the
`list_hosts` tool and the `serverId` destination on `create_agent`, `create_workspace`,
`send_agent_prompt`, `get_agent_status`, `get_agent_activity`, `list_agents`) are the host
model and the plain dispatch path. This feature is only the thin layer they do not have:
the local-IPC broker that lets a desktop responder reach the hosts the person has paired in
the app, with source authority, replay and timeout handling, revocation, owner-approved
`respond`, pending-request inspection and `send_file`. It lists no hosts of its own beyond
the responder's `discover` over the app's paired hosts.

The Developer role is retired. `caller-authority.ts` returns only `owner` (or `granted` for a
legacy explicit grant); the Developer wording below describes the earlier design, and the
renderer and Electron Main keep their `developer` role branches only to fail closed against an
older local daemon.

Exact `respond` is a write for source authority, explicit legacy grants, replay,
timeout and revocation. MCP `cross_host_agent` accepts a current
`permissionRequestId` and bounded explicit `response`; CLI `host-agent respond
<agent-id> <permission-request-id> --response <json> --json` uses the same local
owner route. The responder rechecks target identity and validates current native
choices, then uses the existing awaited target permission API. The broker
requires the exact request identity in the receipt. It neither approves
automatically nor adds rule-patching authority. Dispatched failures can have an
unknown outcome; retry the identical payload with the same outer requestId.
See [the response record](../../../../../../../docs/implementation/cross-host-request-responses-20261022.md).

Exact inspect optionally accepts `includePendingRequests: true`. The responder
reads normalized target snapshot requests with bounded/redacted payloads and
truthful count/truncation flags. The broker rejects unsolicited private request
data and reports `CROSS_HOST_PENDING_REQUESTS_UNAVAILABLE` when an older responder
returns success without requested details. Existing read tombstones, tool
enablement, caller/target authority and live revocation remain enforced; no new
response/approval authority is added. CLI `host-agent inspect
--include-pending-requests --json` uses this same owner path. See
[the implementation record](../../../../../../../docs/implementation/cross-host-pending-requests-20261021.md).

`index.ts` exposes the local IPC broker, owner routes and managed-caller authority
factory. `server/bootstrap.ts` injects the existing agent manager, pairing authority
and project/workspace registries through deferred methods; the routes retain their
local-owner gate before JSON parsing.

Exact MCP `cross_host_agent` operations retain their target identity. Read-only
`discover` accepts optional filters and lists compact authorized candidates through
the same trusted responder without creating a connection or provider. Legacy
exact grants cannot discover. Target directory RPCs own scope; authority,
revocation and connection identity are rechecked. Four-host pages and smaller
host-owned directory pages preserve real cursors and existing IPC/CLI bounds.
Opt-in inspect context and explicit create settings preserve absent-option
serialization. Explicit safe steer requires `crossHostAgentSafeSend`; the host
maps `safeFollowup` to native steering, retained input and its worker marker.
Unsupported peers/native refusals do not replace work. See
[the discovery record](../../../../../../../docs/implementation/cross-host-discovery-20261012.md).

`caller-authority.ts` derives Owner/Developer authority from host-managed source
records. An Owner or authorized Developer does not need a separate host grant.
Developer source project membership and workspace read/write permissions are
checked live. Missing, revoked and foreign-daemon callers are refused.

`bridge.ts` retains bounded registration, requests, replay, timeouts and explicit
revocation. Pending and completed replay entries bind the caller agent and source
workspace as well as the exact request; local-owner requests have a separate caller
identity. A different caller cannot retrieve a retained result by reusing a request ID.

Successful `create` responses for managed callers also invoke the injected
`rememberChild` callback. Bootstrap writes one existing metadata label on the
source chat: `amble.cross-host.child.<requestId>` contains JSON `{ serverId,
agentId }`. Label patches preserve existing metadata, and stable request IDs keep
replays idempotent. Discovery, inspecting, sending, waits, cancellation, denied or
uncertain outcomes and owner actions without a source chat do not create links.
Caller authority is checked again after persistence; failure to save a link
preserves the truthful target receipt and logs `CROSS_HOST_CHILD_LINK_UNAVAILABLE`
without account data. These labels drive presentation, never authorization.
Live caller authorization still runs before a same-caller replay.
Completed reads retain only non-private correlation tombstones and return
`CROSS_HOST_READ_REFRESH_REQUIRED`; a fresh request ID rechecks source and target
access. A completed read ID is never reopened to a delayed original response.
Writes retain exact at-most-once results for unchanged callers and roles.
The broker captures the trusted admitted role and requires that same role at
pending renderer authorization and final response delivery.
`/authorize` reports a host-stamped caller role for the current pending
request. Electron Main holds the registration token, validates that role, and
preserves its existing boolean API. The renderer checks the current target
permissions before reading/writing: a Developer source cannot borrow an Owner
target connection or any wider administration permission. The target host remains
the authority for approved projects and agent/workspace identity.

`approve-agent` and `revoke-agent` remain available for legacy explicit-grant
callers. A broker without the new authority resolver keeps exact grant matching.
An older local daemon returns only `allowed`; Main treats that successful response
as the legacy explicitly granted path. A present unknown role fails closed.

Source Owner-created agents follow the existing local host-authority convention;
they are not stamped with the Owner's pairing identity. Device-owned source
callers and target connections are rechecked for revocation. This feature does not
change that broader agent attribution model.

Policy and receipts: [ADR-0300](../../../../../../../docs/adr/0300-cross-host-agents-use-connection-authority.md)
and [implementation record](../../../../../../../docs/implementation/cross-host-agent-authority-20260930.md).

`create_workspace` uses the same managed-caller authority and target project scope
to allocate a worktree without inspecting an existing agent. The existing target
workspace RPC owns filesystem allocation. The request carries an approved existing
workspace anchor and bounded optional title/branch/ref choices, never a path.
Successful receipts add `createdWorkspaceId` while retaining the anchor identity.
Provisioning is a write for timeout, revocation and responder-disposal handling.
Duplicate requests are not dispatched twice; changed replay options are refused.
Legacy explicit grants for agent creation do not implicitly grant provisioning.
The MCP optional requestId and CLI `host-agent create-workspace --request-id`
preserve retry correlation and target creation idempotency. See the
[v0.1.6 integration record](../../../../../../../docs/implementation/preview-v016-integration-20261001.md)
for tests and installed-peer limits.

## Future paid policy (2026-10-13)

The initiating host injects `CrossHostToolAccess` from the public
`cross-host-tools` feature. V1 permits Free. Future activation checks the source's
verified paid lease before requests/replays, polling, authorization and delivery;
no paid target plan is required. Lease retirement preserves unknown outcomes for
dispatched writes. Existing Owner/Developer and project grants still apply. See
[policy and activation](../../../../../../docs/implementation/cross-host-paid-policy-20261013.md).
