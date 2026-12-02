# Worktree relationships

A typed relationship graph between workspaces of one project. Planning metadata only: no
edge starts, stops or gates work. Protocol: `packages/protocol/src/worktree-relationships.ts`.
Capability: `server_info.features.worktreeRelationships`.

## Kinds

- Directional, user-set: `depends_on`, `blocks`, `reviews`, `validates`, `supersedes`,
  `merged_into`, `cherry_picks_from`.
- Symmetric, user-set: `conflicts_with`, `shares_context_with`. Stored once with the
  lexically smaller id in `fromWorkspaceId`; `relationshipsForWorkspace` reports them from
  both ends.
- Host-set: `spawned_by`, `forked_from`, `based_on_worktree`. Only
  `service.recordHostRelationship` writes them. A client request carrying one gets
  `WORKTREE_RELATIONSHIPS_HOST_ONLY_KIND`. A user `clear` keeps them.

## Wire

Request `{ type: "worktree_relationships_request", requestId, action }`, with actions
`snapshot`, `add`, `remove`, `clear`. Every mutation carries `expectedRevision`. Response
`{ type: "worktree_relationships_response", payload }`, payload `kind` is `snapshot`,
`updated` (with `changed`) or `error`. A conflict error carries the current snapshot.

Error codes: `WORKTREE_RELATIONSHIPS_{DENIED,INVALID,SELF_EDGE,HOST_ONLY_KIND,NOT_FOUND,CONFLICT,LIMIT,UNAVAILABLE}`.

## Behavior to keep

- One serialization queue; revision conflicts are checked before any directory lookup.
- Duplicate edges are idempotent and do not bump the revision. Self edges are rejected.
- `add` rejects unknown, archived and foreign-project workspaces. `remove` and `clear` skip
  the lookup so edges to archived ends can still be cleaned up.
- Snapshots omit edges whose end is archived, moved, or fails `assertCurrent`. The edges
  stay in storage and reappear if the workspace returns.
- Authority is rechecked after every await and before every response.
- Bounds: 500 edges per project, 4,000 edges and 500 projects per host, 2 MiB state.
  Exceeding one returns `WORKTREE_RELATIONSHIPS_LIMIT`.
- Storage is `$PASEO_HOME/worktree-relationships/state.json`, written with
  `writePrivateFileAtomicSync`. Corrupt or oversized storage throws
  `WorktreeRelationshipsStorageError` at construction and is never replaced.

## Wiring (not done here)

Add the three schemas to the message unions, advertise the capability, build one host-shared
service, route the request with a per-connection authority (see workspace-board
`integration.ts`), and call `recordHostRelationship` from workspace creation.

## Test

From `app/packages/server`:

```
node ../../node_modules/vitest/vitest.mjs run --config src/features/workspaces/worktree-relationships/vitest.config.ts
```
