# Song-mediated MCP connections

`index.ts` exports `BotsConnectionsService`, `FileBotsConnectionsPersistence`,
`registerSongConnectionToolsInScope`, and the injected authority/registry ports.
The feature composes the existing host MCP registry and MCP SDK; it never accepts
an endpoint/credential in an owner or agent request and never starts stdio tools.

Root owns native-provider launch enforcement. A persistent Song name, prompt,
profile or client preference is never authority. Reserve a host-minted UUID with
the distinct trusted prelaunch access, then use `isManaged` for a drop-only filter
BEFORE injecting the reserved Amble gateway. `filterSongManagedMcpServers` removes
all supplied entries for managed IDs and returns the original map for normal IDs.
After actual canonical creation/page binding, enroll the matching reservation.
Every call additionally requires `nativeMcpSuppressed` to attest the current
provider adapter/session, not only a filtered request map. Root must leave this
false for Codex or any adapter whose ambient/native MCP bypass is unqualified.

## Computer-wide limits (ADR-0360)

`access-policy.ts` holds the Owner's "ask every time" and blocked connections in a sibling
`connections-access/` directory, so a previous release still reads its own state. The service checks
it wherever a connection is read, prepared, run, delivered or watched; an unreadable file denies.
Off and on stay in the existing `global` and `specialists` switches. These limits cover this
service's mediated connections only, never a provider's own tools. A read nobody can approve
(`assertOwnerReadSource`, Bot memory from a connected app) is refused under "ask every time".

## Authorization and execution

- Trusted access fixes host namespace `owner`, stable full-owner principal or
  canonical agent caller ID. Actual workspace/Dot/page grant revision comes from
  fresh canonical scope plus the page service, not RPC/tool target claims.
  Reviewed private Slack targets additionally require their exact durable channel
  identity and native profile. The optional `agentCeiling` freezes channel Dot,
  exact Spaces and connected-app permission at the canonical target boundary;
  generic global/specialist enablement cannot widen a channel that excluded it.
- Global and specialist opt-in ceilings, server Enabled and tool Enabled all
  apply. A newly discovered tool the server marks `readOnlyHint` whose name reads
  as a read runs with Ask first off; other new tools default Ask first on. Writes,
  sends, deleting, sharing, posting, paying and credential changes still ask
  whatever Ask first says, and an unreviewed read is never used for unattended
  monitoring or memory (`approvalReviewed` must be true there). Explicit saved
  owner choices survive refresh.
- Static canonical tools list/describe/prepare/run/recover. Preparation freezes
  arguments, schema, caller, target, revisions, one-hour expiry and digest. It
  makes no external call. Run consumes the server-issued ID/digest; a gated call
  can only run after the owner approves the stored request. Models cannot approve,
  configure policy, reserve an ID or supply a URL/credential.
- Before any external call, persist `running`. Concurrent/repeated decisions
  recover the same record. Restarted running records become Unknown. Transport
  failures/timeouts and failed result persistence remain Unknown, never replay.
- Current authority/config/binding is rechecked before execution, while pending,
  and before outgoing results. Root must also notify `invalidateAgent` on current
  page/session/launch changes and `invalidateRegistry` on registry changes; active
  operations abort and `cancelAgentRun` targets exact canonical agents. The owned
  fallback monitor runs only during network operations and is disposed with them.

`execute` awaits `assertDelivery(access, request, result, signal?)` after dispatch,
including all native and persistence awaits. A deferred true attestation does not
preserve earlier authority: `usable` re-resolves the current caller/page afterward.
Agent data and actual service results require fresh stored grants at delivery.
Metadata-only results recheck full-owner authority and the exact immutable
reservation after loads/saves. Canonical tools re-resolve trusted caller access
and repeat the gate before returning data. Trusted RPC adapters may also repeat
this public method immediately before their own outgoing delivery.

## Bounds and recovery

HTTP discovery reuses `readHttpToolCatalog` (four pages/128 tools, request/response
and wall-time bounds). Catalog snapshots exclude credential reflections, retain
owner switches, and exclude unsafe/unsupported schemas with a partial flag.
Schemas are 32 KiB each/256 KiB per catalog; arguments are 16 KiB canonical JSON
with depth/node limits. The installed SDK AJV validator validates the exact frozen
schema at preparation and dispatch, without defaults/coercion/property removal.
This initial implementation supports a bounded Draft-07 structural subset;
references, regex/format and unsupported/newer-draft keywords are excluded, not
silently weakened. No schema reference is fetched.

`integrations/song-mcp` uses the existing Streamable HTTP SDK with at most ONE
`tools/call` POST, no reconnect/write retry, no redirects, OAuth or resumable SSE.
It accepts registered HTTP configurations only and returns bounded text after
credential redaction. The service preserves non-text omission/truncation status.
Native stdio/SSE remain under existing Tools; this feature makes no parity claim
for their mediated execution.

At most four network operations, 64 catalogs, 512 active bindings, 64 specialist
policies and 256 action records are held in bounded host metadata. Terminal action
records can be explicitly retired; monotonic server IDs plus compact retired
ranges permanently reject old IDs without an ever-growing action receipt list.
Metadata-only history/retirement requires a current full owner and exact immutable
reservation even if the agent/page grant is no longer active. Removing an active
binding frees unused specialist/catalog state and does not remove its reservation.
Outstanding pending/ready/running records must be declined/expired/settled before
retirement. Corrupt store bytes throw and remain unchanged.

Fresh revoked targets can use owner-only `recover_binding` to obtain the new
metadata-only `binding-recovery` result, without requiring snapshot/page access.
It returns the exact target and a nullable pair of stored binding/page revisions;
it exposes no arguments, schemas, catalog or credentials. Existing
`list_history`/`history` shapes remain unchanged. Explicit `cleanup_binding`
requires both reviewed revisions plus the immutable exact reservation, rejects
active/regranted/replaced scope, and uses existing `unbound` only for this cleanup.
It never deletes a page grant or managed reservation. Enrollment/rebind/cleanup
share the one host metadata lane. The atomic removal write includes a bounded
host-only recovery journal: the original exact binding, only the catalog and
specialist settings actually removed, and a reserved newer restoration revision.
If the separate Pages writer regrants/replaces scope during persistence, or the
following lookup throws, the service compensates and denies the stale/uncertain
cleanup. Old pending work stays cancelled; no call or approval is replayed.

An uncertain compensation write leaves either that durable journal or the
already-restored settings. Explicit owner `recover_binding` restores a matching
pending journal before returning its metadata-only result, including after
service recreation. It preserves newer explicit specialist policy changes.
This restores saved metadata, not a new page grant or native launch attestation.
There is no automatic recovery loop. Up to 16 pending journals reserve their
original binding/catalog/specialist capacity; same-Dot enrollment and removal
wait for explicit review so freed slots cannot overwrite recovery data.
Persistence/restore errors remain `SONG_CONNECTIONS_UNKNOWN`, never a successful
cleanup receipt. The separate Pages and Connections writers are not one atomic
transaction.

The journal survives dispatch until the common outgoing gate completes the
post-removal page check. Only then is its backup retired. Repeated adapter gates
for a completed `unbound` receipt recheck current full-owner/reservation authority;
they do not reinterpret it using a later page grant or introduce another page
lookup after discarding its backup. Later Pages grants are separate new grants
and never recover an old Connections revision implicitly.

A durable monotonic host binding revision allocator survives removal, terminal
action retirement and restart, so re-enrollment cannot admit an old cleanup token.
Legacy stores initialize and persist it above all current binding/action revisions
before issuing the new recovery tokens. No recovery token existed in the earlier
protocol. Explicit cleanup frees binding, unused specialist and catalog capacity;
it never recycles native-filter tombstones.

Immutable managed reservations use separate hashed per-ID files, so unrelated
normal agents do not depend on active action snapshots and action retirement can
never turn a managed ID into native external MCP access. Reservation files are
never recycled/deleted by this feature. Only trusted host metadata paths are used.

## Validation

Unit/denial/concurrency/restart/transport/UI test source is authored. No test,
compiler, formatter, browser, backend, provider or producer has run under the
current resource HOLD. Root owns normal protocol production, central wiring,
provider enforcement, architecture/types and service/installed-platform acceptance.

## Approval answers and action kinds (ADR-0171)

A held action (a tool with Ask-first) can be answered Allow once, Allow for this conversation, Always allow here or
Deny, by the Owner only (`decide_action`, optional `answer`). `../approval-order/action-kind.ts` classifies a tool
from its name's first verb (`pay | delete | send | share | post | credential_change | other`; `other` is not
recognized, never safe) and `../approval-order/precedence.ts` is the one approval order (ADR-0160): the always-ask
kinds `pay`, `delete`, `send`, `share` and `post` cannot be silenced by Ask-first, a deny rule wins, and a standing
answer is the Owner's own answer to the ask.
Standing answers (`standing.ts`) are kept only for `delete`, `send` and `post`, bound to the Bot, server, tool, server
configuration revision and input-schema hash. `pay`, `share` and `credential_change` tools always ask, whatever
Ask-first says. Conversation answers are in memory; "always" is in `<paseoHome>/song/connections-standing/standing.json`.
Changing a tool in Bots Connections ends its standing answers. Connection runs write a run-audit row first (optional
`audit` port); the row names the answer. `kind`, `answers` and `standing` are computed on read, never stored, and are
projected away for a client that did not advertise `song_approval_answers_v1`.

### Standing approvals list and Turn off (ADR-0173)

The Owner's snapshot carries optional `standing: { entries, unavailable? }` (this Bot's "always" answers and this
conversation's answers, with `lastUsedAt` and the run-audit `runId` of the last run that used each). `revoke_standing`
removes one by id; the store only removes an answer of the target's own Bot, so another id is "not found". Both are
Owner only and sent or accepted only for a client with `song_approval_answers_v1`. An unreadable saved list is
`unavailable`, never empty. A turn off writes `connection.standing.off:<server>/<tool>` to the run audit.
