import { z } from "zod";

/**
 * Peer-host coordination wire shapes (Phase 1).
 *
 * These are additive protocol schemas: new fields stay optional and no existing
 * message is narrowed. The peer channel carries coordination metadata only —
 * never file contents, diffs, prompts, terminal output, credentials, or raw
 * `cwd` paths. Presence is gated behind `server_info.features.peerCoordination`
 * and a persisted connection record, and fails closed.
 */

/** Canonical repo identity: forge host plus owner/name, all normalized lowercase. */
export const PeerRepoKeySchema = z.strictObject({
  host: z.string().trim().min(1),
  owner: z.string().trim().min(1),
  name: z.string().trim().min(1),
});
export type PeerRepoKey = z.infer<typeof PeerRepoKeySchema>;

/** Consent scopes, narrowest first. `coordinate.claim` implies presence. */
export const PeerScopeSchema = z.enum(["presence.read", "activity.read", "coordinate.claim"]);
export type PeerScope = z.infer<typeof PeerScopeSchema>;

export const PeerWorktreeModeSchema = z.enum(["direct", "branch-off", "checkout-branch"]);
export type PeerWorktreeMode = z.infer<typeof PeerWorktreeModeSchema>;

export const PeerAgentSummarySchema = z.strictObject({
  state: z.enum(["idle", "running", "error"]),
  count: z.number().int().nonnegative(),
});
export type PeerAgentSummary = z.infer<typeof PeerAgentSummarySchema>;

export const PeerPresenceGetStatusRequestSchema = z.strictObject({
  type: z.literal("peer.presence.get_status.request"),
  peerServerId: z.string().trim().min(1),
  repoKey: PeerRepoKeySchema,
  nonce: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
});
export type PeerPresenceGetStatusRequest = z.infer<typeof PeerPresenceGetStatusRequestSchema>;

/**
 * The presence response is deliberately shaped so a requester cannot tell
 * "no consent" from "consent but no matching repo": both are `match: false` with
 * no branch or context, so there is no repo-existence oracle. `consentScope` is
 * present only when a live consent record authorized the lookup.
 */
export const PeerPresenceGetStatusResponseSchema = z.strictObject({
  type: z.literal("peer.presence.get_status.response"),
  payload: z.strictObject({
    peerServerId: z.string(),
    repoKey: PeerRepoKeySchema,
    match: z.boolean(),
    branch: z.string().optional(),
    worktreeMode: PeerWorktreeModeSchema.optional(),
    agentSummary: PeerAgentSummarySchema.optional(),
    consentScope: PeerScopeSchema.optional(),
    requestId: z.string(),
  }),
});
export type PeerPresenceGetStatusResponse = z.infer<typeof PeerPresenceGetStatusResponseSchema>;

/**
 * Bilateral connection wire shapes (Phase 2a).
 *
 * There is no invite and no code exchange. Opening a connection records a
 * pending peer on this host; each host then accepts its own notification, and
 * only a `connected` record on each host authorizes observation. Either host
 * can remove the connection later. `pending` never authorizes anything. Every
 * request/response carries a `requestId` correlation key. These are additive
 * protocol schemas.
 */
export const PeerConnectionStateSchema = z.enum(["pending", "connected"]);
export type PeerConnectionState = z.infer<typeof PeerConnectionStateSchema>;

export const PeerConnectionWireSchema = z.strictObject({
  peerServerId: z.string(),
  displayName: z.string().optional(),
  state: PeerConnectionStateSchema,
  requestedAt: z.number(),
  connectedAt: z.number().optional(),
});
export type PeerConnectionWire = z.infer<typeof PeerConnectionWireSchema>;

export const PeerConnectionOpenRequestSchema = z.strictObject({
  type: z.literal("peer.connection.open.request"),
  /** The other computer, identified by its daemon server id. */
  peerServerId: z.string().trim().min(1),
  /** Display name for the local device list; display context only. */
  displayName: z.string().trim().min(1).max(120).optional(),
  requestId: z.string().trim().min(1),
});
export type PeerConnectionOpenRequest = z.infer<typeof PeerConnectionOpenRequestSchema>;

export const PeerConnectionOpenResponseSchema = z.strictObject({
  type: z.literal("peer.connection.open.response"),
  payload: z.strictObject({
    requestId: z.string(),
    connection: PeerConnectionWireSchema,
  }),
});
export type PeerConnectionOpenResponse = z.infer<typeof PeerConnectionOpenResponseSchema>;

export const PeerConnectionAcceptRequestSchema = z.strictObject({
  type: z.literal("peer.connection.accept.request"),
  peerServerId: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
});
export type PeerConnectionAcceptRequest = z.infer<typeof PeerConnectionAcceptRequestSchema>;

export const PeerConnectionAcceptResponseSchema = z.strictObject({
  type: z.literal("peer.connection.accept.response"),
  payload: z.strictObject({
    requestId: z.string(),
    /** False when there is no pending request for that peer; fails closed. */
    accepted: z.boolean(),
    connection: PeerConnectionWireSchema.optional(),
  }),
});
export type PeerConnectionAcceptResponse = z.infer<typeof PeerConnectionAcceptResponseSchema>;

export const PeerConnectionDeclineRequestSchema = z.strictObject({
  type: z.literal("peer.connection.decline.request"),
  peerServerId: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
});
export type PeerConnectionDeclineRequest = z.infer<typeof PeerConnectionDeclineRequestSchema>;

export const PeerConnectionDeclineResponseSchema = z.strictObject({
  type: z.literal("peer.connection.decline.response"),
  payload: z.strictObject({
    requestId: z.string(),
    declined: z.boolean(),
  }),
});
export type PeerConnectionDeclineResponse = z.infer<typeof PeerConnectionDeclineResponseSchema>;

export const PeerConnectionRemoveRequestSchema = z.strictObject({
  type: z.literal("peer.connection.remove.request"),
  peerServerId: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
});
export type PeerConnectionRemoveRequest = z.infer<typeof PeerConnectionRemoveRequestSchema>;

export const PeerConnectionRemoveResponseSchema = z.strictObject({
  type: z.literal("peer.connection.remove.response"),
  payload: z.strictObject({
    requestId: z.string(),
    removed: z.boolean(),
  }),
});
export type PeerConnectionRemoveResponse = z.infer<typeof PeerConnectionRemoveResponseSchema>;

export const PeerConnectionListRequestSchema = z.strictObject({
  type: z.literal("peer.connection.list.request"),
  peerServerId: z.string().trim().min(1).optional(),
  requestId: z.string().trim().min(1),
});
export type PeerConnectionListRequest = z.infer<typeof PeerConnectionListRequestSchema>;

export const PeerConnectionListResponseSchema = z.strictObject({
  type: z.literal("peer.connection.list.response"),
  payload: z.strictObject({
    requestId: z.string(),
    connections: z.array(PeerConnectionWireSchema),
  }),
});
export type PeerConnectionListResponse = z.infer<typeof PeerConnectionListResponseSchema>;

/** A peer audit event as it travels on the wire; the repo key is display context only. */
export const PeerAuditEventWireSchema = z.strictObject({
  ts: z.number(),
  event: z.string(),
  peerServerId: z.string(),
  repoKey: PeerRepoKeySchema.optional(),
  reason: z.string().optional(),
});
export type PeerAuditEventWire = z.infer<typeof PeerAuditEventWireSchema>;

export const PeerAuditListRequestSchema = z.strictObject({
  type: z.literal("peer.audit.list.request"),
  peerServerId: z.string().trim().min(1).optional(),
  limit: z.number().int().positive().optional(),
  requestId: z.string().trim().min(1),
});
export type PeerAuditListRequest = z.infer<typeof PeerAuditListRequestSchema>;

export const PeerAuditListResponseSchema = z.strictObject({
  type: z.literal("peer.audit.list.response"),
  payload: z.strictObject({
    requestId: z.string(),
    events: z.array(PeerAuditEventWireSchema),
  }),
});
export type PeerAuditListResponse = z.infer<typeof PeerAuditListResponseSchema>;

/**
 * Coordination claim wire shapes (Phase 3).
 *
 * A claim is an advisory lease over repo-relative path prefixes on one branch.
 * It never carries file contents, and `paths` is capped at 20 entries per
 * claim. Acquire either returns the stored claim or the conflicting live claim;
 * renew extends a lease; release drops it; list reads the local table. All
 * requests carry a `requestId` correlation key. Additive protocol schemas.
 */
export const PeerClaimSchema = z.strictObject({
  claimId: z.string(),
  repoKey: PeerRepoKeySchema,
  branch: z.string(),
  paths: z.array(z.string().trim().min(1)).max(20),
  ownerServerId: z.string(),
  ttlMs: z.number(),
  expiresAt: z.number(),
});
export type PeerClaim = z.infer<typeof PeerClaimSchema>;

export const PeerClaimConflictSchema = z.strictObject({
  claimId: z.string(),
  ownerServerId: z.string(),
  expiresAt: z.number(),
});
export type PeerClaimConflict = z.infer<typeof PeerClaimConflictSchema>;

export const PeerClaimAcquireRequestSchema = z.strictObject({
  type: z.literal("peer.claim.acquire.request"),
  peerServerId: z.string().trim().min(1),
  repoKey: PeerRepoKeySchema,
  branch: z.string().trim().min(1),
  paths: z.array(z.string().trim().min(1)).max(20),
  ttlMs: z.number(),
  requestId: z.string().trim().min(1),
});
export type PeerClaimAcquireRequest = z.infer<typeof PeerClaimAcquireRequestSchema>;

export const PeerClaimAcquireResponseSchema = z.strictObject({
  type: z.literal("peer.claim.acquire.response"),
  payload: z.strictObject({
    requestId: z.string(),
    claim: PeerClaimSchema.optional(),
    conflict: PeerClaimConflictSchema.optional(),
  }),
});
export type PeerClaimAcquireResponse = z.infer<typeof PeerClaimAcquireResponseSchema>;

export const PeerClaimRenewRequestSchema = z.strictObject({
  type: z.literal("peer.claim.renew.request"),
  claimId: z.string().trim().min(1),
  ttlMs: z.number(),
  requestId: z.string().trim().min(1),
});
export type PeerClaimRenewRequest = z.infer<typeof PeerClaimRenewRequestSchema>;

export const PeerClaimRenewResponseSchema = z.strictObject({
  type: z.literal("peer.claim.renew.response"),
  payload: z.strictObject({
    requestId: z.string(),
    claim: PeerClaimSchema.optional(),
  }),
});
export type PeerClaimRenewResponse = z.infer<typeof PeerClaimRenewResponseSchema>;

export const PeerClaimReleaseRequestSchema = z.strictObject({
  type: z.literal("peer.claim.release.request"),
  claimId: z.string().trim().min(1),
  requestId: z.string().trim().min(1),
});
export type PeerClaimReleaseRequest = z.infer<typeof PeerClaimReleaseRequestSchema>;

export const PeerClaimReleaseResponseSchema = z.strictObject({
  type: z.literal("peer.claim.release.response"),
  payload: z.strictObject({
    requestId: z.string(),
    released: z.boolean(),
  }),
});
export type PeerClaimReleaseResponse = z.infer<typeof PeerClaimReleaseResponseSchema>;

export const PeerClaimListRequestSchema = z.strictObject({
  type: z.literal("peer.claim.list.request"),
  peerServerId: z.string().trim().min(1).optional(),
  requestId: z.string().trim().min(1),
});
export type PeerClaimListRequest = z.infer<typeof PeerClaimListRequestSchema>;

export const PeerClaimListResponseSchema = z.strictObject({
  type: z.literal("peer.claim.list.response"),
  payload: z.strictObject({
    requestId: z.string(),
    claims: z.array(PeerClaimSchema),
  }),
});
export type PeerClaimListResponse = z.infer<typeof PeerClaimListResponseSchema>;

/**
 * Conflict preflight (Phase WP1). Non-throwing: the requester asks which live
 * claims overlap a repo/branch (and optionally paths) and decides whether to
 * warn, confirm, or proceed. Omitting `paths` checks the whole branch.
 */
export const PeerClaimCheckConflictsRequestSchema = z.strictObject({
  type: z.literal("peer.claim.check_conflicts.request"),
  peerServerId: z.string().trim().min(1).optional(),
  repoKey: PeerRepoKeySchema,
  branch: z.string().trim().min(1),
  paths: z.array(z.string().trim().min(1)).max(20).optional(),
  requestId: z.string().trim().min(1),
});
export type PeerClaimCheckConflictsRequest = z.infer<typeof PeerClaimCheckConflictsRequestSchema>;

export const PeerClaimCheckConflictsResponseSchema = z.strictObject({
  type: z.literal("peer.claim.check_conflicts.response"),
  payload: z.strictObject({
    requestId: z.string(),
    conflicts: z.array(PeerClaimConflictSchema),
    // Full claims (branch + paths) for the read-only conflict view; additive.
    claims: z.array(PeerClaimSchema).optional(),
  }),
});
export type PeerClaimCheckConflictsResponse = z.infer<typeof PeerClaimCheckConflictsResponseSchema>;
