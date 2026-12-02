import { describe, expect, it } from "vitest";
import {
  PeerAuditListRequestSchema,
  PeerAuditListResponseSchema,
  PeerClaimAcquireRequestSchema,
  PeerClaimAcquireResponseSchema,
  PeerClaimCheckConflictsRequestSchema,
  PeerClaimCheckConflictsResponseSchema,
  PeerClaimListRequestSchema,
  PeerClaimListResponseSchema,
  PeerClaimReleaseRequestSchema,
  PeerClaimReleaseResponseSchema,
  PeerClaimRenewRequestSchema,
  PeerClaimRenewResponseSchema,
  PeerConnectionAcceptRequestSchema,
  PeerConnectionAcceptResponseSchema,
  PeerConnectionDeclineRequestSchema,
  PeerConnectionDeclineResponseSchema,
  PeerConnectionListRequestSchema,
  PeerConnectionListResponseSchema,
  PeerConnectionOpenRequestSchema,
  PeerConnectionOpenResponseSchema,
  PeerConnectionRemoveRequestSchema,
  PeerConnectionRemoveResponseSchema,
  PeerPresenceGetStatusRequestSchema,
  PeerPresenceGetStatusResponseSchema,
  PeerRepoKeySchema,
} from "./peer-coordination.js";

const repoKey = { host: "github.com", owner: "o", name: "r" };

describe("PeerRepoKeySchema", () => {
  it("accepts a canonical key and rejects empty segments", () => {
    expect(PeerRepoKeySchema.safeParse(repoKey).success).toBe(true);
    expect(PeerRepoKeySchema.safeParse({ host: "", owner: "o", name: "r" }).success).toBe(false);
    expect(PeerRepoKeySchema.safeParse({ host: "github.com", owner: "o" }).success).toBe(false);
  });
});

describe("peer presence schemas", () => {
  it("parses a request", () => {
    const parsed = PeerPresenceGetStatusRequestSchema.safeParse({
      type: "peer.presence.get_status.request",
      peerServerId: "peer-1",
      repoKey,
      nonce: "n-1",
      requestId: "req-1",
    });
    expect(parsed.success).toBe(true);
  });

  it("keeps the denied response free of branch, context and consent scope", () => {
    const parsed = PeerPresenceGetStatusResponseSchema.safeParse({
      type: "peer.presence.get_status.response",
      payload: {
        peerServerId: "peer-1",
        repoKey,
        match: false,
        requestId: "req-1",
      },
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.payload.branch).toBeUndefined();
    expect(parsed.data.payload.consentScope).toBeUndefined();
  });

  it("parses a granted response with context", () => {
    const parsed = PeerPresenceGetStatusResponseSchema.safeParse({
      type: "peer.presence.get_status.response",
      payload: {
        peerServerId: "peer-1",
        repoKey,
        match: true,
        branch: "main",
        worktreeMode: "branch-off",
        agentSummary: { state: "running", count: 2 },
        consentScope: "presence.read",
        requestId: "req-1",
      },
    });
    expect(parsed.success).toBe(true);
  });
});

describe("peer connection schemas", () => {
  const pending = {
    peerServerId: "peer-1",
    displayName: "Office Mac",
    state: "pending",
    requestedAt: 1_700_000_000_000,
  };

  it("parses an open request with and without a display name, and its response", () => {
    expect(
      PeerConnectionOpenRequestSchema.safeParse({
        type: "peer.connection.open.request",
        peerServerId: "peer-1",
        displayName: "Office Mac",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionOpenRequestSchema.safeParse({
        type: "peer.connection.open.request",
        peerServerId: "peer-1",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionOpenResponseSchema.safeParse({
        type: "peer.connection.open.response",
        payload: { requestId: "req-1", connection: pending },
      }).success,
    ).toBe(true);
  });

  it("parses an accept request and both response shapes", () => {
    expect(
      PeerConnectionAcceptRequestSchema.safeParse({
        type: "peer.connection.accept.request",
        peerServerId: "peer-1",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionAcceptResponseSchema.safeParse({
        type: "peer.connection.accept.response",
        payload: {
          requestId: "req-1",
          accepted: true,
          connection: {
            ...pending,
            state: "connected",
            connectedAt: 1_700_000_100_000,
          },
        },
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionAcceptResponseSchema.safeParse({
        type: "peer.connection.accept.response",
        payload: { requestId: "req-1", accepted: false },
      }).success,
    ).toBe(true);
  });

  it("parses decline, remove and list request/response pairs", () => {
    expect(
      PeerConnectionDeclineRequestSchema.safeParse({
        type: "peer.connection.decline.request",
        peerServerId: "peer-1",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionDeclineResponseSchema.safeParse({
        type: "peer.connection.decline.response",
        payload: { requestId: "req-1", declined: true },
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionRemoveRequestSchema.safeParse({
        type: "peer.connection.remove.request",
        peerServerId: "peer-1",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionRemoveResponseSchema.safeParse({
        type: "peer.connection.remove.response",
        payload: { requestId: "req-1", removed: true },
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionListRequestSchema.safeParse({
        type: "peer.connection.list.request",
        peerServerId: "peer-1",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionListRequestSchema.safeParse({
        type: "peer.connection.list.request",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerConnectionListResponseSchema.safeParse({
        type: "peer.connection.list.response",
        payload: { requestId: "req-1", connections: [pending] },
      }).success,
    ).toBe(true);
  });

  it("rejects a connection state outside pending and connected", () => {
    expect(
      PeerConnectionOpenResponseSchema.safeParse({
        type: "peer.connection.open.response",
        payload: { requestId: "req-1", connection: { ...pending, state: "accepted" } },
      }).success,
    ).toBe(false);
  });

  it("rejects each connection request when requestId is missing", () => {
    expect(
      PeerConnectionOpenRequestSchema.safeParse({
        type: "peer.connection.open.request",
        peerServerId: "peer-1",
      }).success,
    ).toBe(false);
    expect(
      PeerConnectionAcceptRequestSchema.safeParse({
        type: "peer.connection.accept.request",
        peerServerId: "peer-1",
      }).success,
    ).toBe(false);
    expect(
      PeerConnectionDeclineRequestSchema.safeParse({
        type: "peer.connection.decline.request",
        peerServerId: "peer-1",
      }).success,
    ).toBe(false);
    expect(
      PeerConnectionRemoveRequestSchema.safeParse({
        type: "peer.connection.remove.request",
        peerServerId: "peer-1",
      }).success,
    ).toBe(false);
    expect(
      PeerConnectionListRequestSchema.safeParse({ type: "peer.connection.list.request" }).success,
    ).toBe(false);
  });
});

describe("peer audit schemas", () => {
  it("parses an audit list request with optional filters", () => {
    expect(
      PeerAuditListRequestSchema.safeParse({
        type: "peer.audit.list.request",
        peerServerId: "peer-1",
        limit: 50,
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerAuditListRequestSchema.safeParse({
        type: "peer.audit.list.request",
        requestId: "req-1",
      }).success,
    ).toBe(true);
  });

  it("parses an audit list response with events", () => {
    const parsed = PeerAuditListResponseSchema.safeParse({
      type: "peer.audit.list.response",
      payload: {
        requestId: "req-1",
        events: [
          { ts: 1_700_000_000_000, event: "invite.minted", peerServerId: "peer-1", repoKey },
          {
            ts: 1_700_000_000_001,
            event: "lookup.received",
            peerServerId: "peer-2",
            reason: "denied",
          },
        ],
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an audit list request when requestId is missing", () => {
    expect(PeerAuditListRequestSchema.safeParse({ type: "peer.audit.list.request" }).success).toBe(
      false,
    );
  });
});

describe("peer claim schemas", () => {
  const claim = {
    claimId: "claim-1",
    repoKey,
    branch: "main",
    paths: ["src/a.ts"],
    ownerServerId: "peer-1",
    ttlMs: 600_000,
    expiresAt: 1_700_000_600_000,
  };

  it("parses an acquire request and both response shapes", () => {
    expect(
      PeerClaimAcquireRequestSchema.safeParse({
        type: "peer.claim.acquire.request",
        peerServerId: "peer-1",
        repoKey,
        branch: "main",
        paths: ["src/a.ts"],
        ttlMs: 600_000,
        requestId: "req-1",
      }).success,
    ).toBe(true);

    expect(
      PeerClaimAcquireResponseSchema.safeParse({
        type: "peer.claim.acquire.response",
        payload: { requestId: "req-1", claim },
      }).success,
    ).toBe(true);
    expect(
      PeerClaimAcquireResponseSchema.safeParse({
        type: "peer.claim.acquire.response",
        payload: {
          requestId: "req-1",
          conflict: { claimId: "claim-1", ownerServerId: "peer-1", expiresAt: 1 },
        },
      }).success,
    ).toBe(true);
  });

  it("parses renew, release and list request/response pairs", () => {
    expect(
      PeerClaimRenewRequestSchema.safeParse({
        type: "peer.claim.renew.request",
        claimId: "claim-1",
        ttlMs: 600_000,
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerClaimRenewResponseSchema.safeParse({
        type: "peer.claim.renew.response",
        payload: { requestId: "req-1", claim },
      }).success,
    ).toBe(true);
    expect(
      PeerClaimReleaseRequestSchema.safeParse({
        type: "peer.claim.release.request",
        claimId: "claim-1",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerClaimReleaseResponseSchema.safeParse({
        type: "peer.claim.release.response",
        payload: { requestId: "req-1", released: true },
      }).success,
    ).toBe(true);
    expect(
      PeerClaimListRequestSchema.safeParse({
        type: "peer.claim.list.request",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerClaimListResponseSchema.safeParse({
        type: "peer.claim.list.response",
        payload: { requestId: "req-1", claims: [claim] },
      }).success,
    ).toBe(true);
  });

  it("rejects claim requests when requestId is missing", () => {
    expect(
      PeerClaimAcquireRequestSchema.safeParse({
        type: "peer.claim.acquire.request",
        peerServerId: "peer-1",
        repoKey,
        branch: "main",
        paths: ["src/a.ts"],
        ttlMs: 600_000,
      }).success,
    ).toBe(false);
    expect(
      PeerClaimRenewRequestSchema.safeParse({
        type: "peer.claim.renew.request",
        claimId: "claim-1",
        ttlMs: 600_000,
      }).success,
    ).toBe(false);
    expect(
      PeerClaimReleaseRequestSchema.safeParse({
        type: "peer.claim.release.request",
        claimId: "claim-1",
      }).success,
    ).toBe(false);
    expect(PeerClaimListRequestSchema.safeParse({ type: "peer.claim.list.request" }).success).toBe(
      false,
    );
  });

  it("parses a check-conflicts request with and without paths, and its response", () => {
    expect(
      PeerClaimCheckConflictsRequestSchema.safeParse({
        type: "peer.claim.check_conflicts.request",
        peerServerId: "peer-1",
        repoKey,
        branch: "main",
        paths: ["src/a.ts"],
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerClaimCheckConflictsRequestSchema.safeParse({
        type: "peer.claim.check_conflicts.request",
        repoKey,
        branch: "main",
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      PeerClaimCheckConflictsResponseSchema.safeParse({
        type: "peer.claim.check_conflicts.response",
        payload: {
          requestId: "req-1",
          conflicts: [
            { claimId: "claim-1", ownerServerId: "peer-1", expiresAt: 1_700_000_000_000 },
          ],
        },
      }).success,
    ).toBe(true);
  });

  it("rejects a check-conflicts request when requestId is missing", () => {
    expect(
      PeerClaimCheckConflictsRequestSchema.safeParse({
        type: "peer.claim.check_conflicts.request",
        repoKey,
        branch: "main",
      }).success,
    ).toBe(false);
  });
});
