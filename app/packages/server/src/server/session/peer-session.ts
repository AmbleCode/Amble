import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { PeerConnectionWire, PeerRepoKey } from "@getpaseo/protocol/peer-coordination";
import type { PeerRuntime } from "../peer/runtime.js";
import { evaluatePeerPresenceLookup } from "../peer/presence.js";
import {
  acceptConnection,
  declineConnection,
  listAudit,
  listConnections,
  openConnection,
  removeConnection,
} from "../peer/consent-handshake.js";
import type { PeerConnectionRecord } from "../peer/consent-store.js";
import {
  acquireClaim,
  checkConflicts,
  listClaims,
  releaseClaim,
  renewClaim,
} from "../peer/claims-handshake.js";
import { isPeerCoordinationEnabled, isPeerInboundMessage } from "../peer/feature-gate.js";
import { buildLocalRepoKeys } from "../peer/local-repo-index.js";
import { assertNoPeerClaimOnFileMutation } from "../../features/cross-host/peer-claim-guard/index.js";

export interface PeerSessionOptions {
  runtime: PeerRuntime;
  clientId: string;
  /** Host config switch (`features.peerCoordination`); the env var is a test override. */
  configEnabled(): boolean;
  emit(message: SessionOutboundMessage): void;
  /** Working directories of this host's workspaces, for the read-only repo index. */
  listWorkspaceCwds(): Promise<string[]>;
  resolveRemoteUrl(cwd: string): Promise<string | null | undefined>;
  /** Remote URL and current branch of a workspace; rejects or returns null when not determinable. */
  resolveRepoIdentity(
    cwd: string,
  ): Promise<{ remoteUrl?: string | null; branch?: string | null } | null>;
  /** This host's id: its own claims never block its own writes. */
  serverId?: string;
}

/**
 * Peer-host coordination (presence, connections, audit, claims). Two gates run before any
 * handler: the feature gate (default off, so every peer request fails closed) and a per-key
 * rate limit. Presence and claims additionally require a connected `coordinate.claim` record.
 */
export class PeerSession {
  constructor(private readonly options: PeerSessionOptions) {}

  private get runtime(): PeerRuntime {
    return this.options.runtime;
  }

  private emit(message: SessionOutboundMessage): void {
    this.options.emit(message);
  }

  /** Narrow a store record to the protocol's strict wire shape (drops `scope`). */
  private connectionWire(connection: PeerConnectionRecord): PeerConnectionWire {
    return {
      peerServerId: connection.peerServerId,
      ...(connection.displayName !== undefined ? { displayName: connection.displayName } : {}),
      state: connection.state,
      requestedAt: connection.requestedAt,
      ...(connection.connectedAt !== undefined ? { connectedAt: connection.connectedAt } : {}),
    };
  }

  /** Refuses a file mutation (or reviewed restore) under another peer's live claim. */
  assertNoClaimOnFileMutation(request: { cwd: string; path: string }): Promise<void> {
    return assertNoPeerClaimOnFileMutation(
      {
        claims: this.runtime.claims,
        configEnabled: () => this.options.configEnabled(),
        resolveRepoIdentity: (cwd) => this.options.resolveRepoIdentity(cwd),
        ...(this.options.serverId ? { serverId: this.options.serverId } : {}),
      },
      request,
    );
  }

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    if (!isPeerInboundMessage(msg)) return undefined;
    if (!isPeerCoordinationEnabled({ configEnabled: this.options.configEnabled() })) {
      return this.dispatchDenied(msg, "feature-disabled");
    }
    if (!this.runtime.rateLimit.check(this.rateLimitKey(msg))) {
      return this.dispatchDenied(msg, "rate-limited");
    }
    return this.dispatchPresence(msg) ?? this.dispatchClaim(msg) ?? this.dispatchConnection(msg);
  }

  private dispatchConnection(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "peer.connection.open.request": {
        const connection = openConnection(this.runtime, {
          peerServerId: msg.peerServerId,
          ...(msg.displayName ? { displayName: msg.displayName } : {}),
        });
        this.emit({
          type: "peer.connection.open.response",
          payload: { requestId: msg.requestId, connection: this.connectionWire(connection) },
        });
        return Promise.resolve();
      }
      case "peer.connection.accept.request": {
        const result = acceptConnection(this.runtime, { peerServerId: msg.peerServerId });
        this.emit({
          type: "peer.connection.accept.response",
          payload: {
            requestId: msg.requestId,
            accepted: result.accepted,
            ...(result.connection
              ? { connection: this.connectionWire(result.connection) }
              : {}),
          },
        });
        return Promise.resolve();
      }
      case "peer.connection.decline.request": {
        const result = declineConnection(this.runtime, { peerServerId: msg.peerServerId });
        this.emit({
          type: "peer.connection.decline.response",
          payload: { requestId: msg.requestId, declined: result.declined },
        });
        return Promise.resolve();
      }
      case "peer.connection.remove.request": {
        const result = removeConnection(this.runtime, { peerServerId: msg.peerServerId });
        this.emit({
          type: "peer.connection.remove.response",
          payload: { requestId: msg.requestId, removed: result.removed },
        });
        return Promise.resolve();
      }
      case "peer.connection.list.request": {
        const connections = listConnections(
          this.runtime,
          msg.peerServerId ? { peerServerId: msg.peerServerId } : undefined,
        );
        this.emit({
          type: "peer.connection.list.response",
          payload: {
            requestId: msg.requestId,
            connections: connections.map((connection) => this.connectionWire(connection)),
          },
        });
        return Promise.resolve();
      }
      case "peer.audit.list.request": {
        const events = listAudit(this.runtime, {
          ...(msg.peerServerId ? { peerServerId: msg.peerServerId } : {}),
          ...(msg.limit !== undefined ? { limit: msg.limit } : {}),
        });
        this.emit({
          type: "peer.audit.list.response",
          payload: { requestId: msg.requestId, events },
        });
        return Promise.resolve();
      }
      default:
        return undefined;
    }

  }

  /** Rate-limit key: the addressed peer when known, else this client's id. */
  private rateLimitKey(msg: SessionInboundMessage): string {
    if ("peerServerId" in msg && typeof msg.peerServerId === "string" && msg.peerServerId) {
      return msg.peerServerId;
    }
    return this.options.clientId;
  }

  /**
   * Fail-closed response for a disabled or rate-limited peer request. Audits
   * `denied` with the reason. Emits the schema's negative/empty shape where one
   * exists; `peer.connection.open` has no negative shape, so it emits nothing and
   * the audit entry is the only record.
   */
  private dispatchDenied(
    msg: SessionInboundMessage,
    reason: "feature-disabled" | "rate-limited",
  ): Promise<void> | undefined {
    const audit = (peerServerId: string | undefined): void => {
      this.runtime.audit.record({
        event: "denied",
        peerServerId: peerServerId && peerServerId.length > 0 ? peerServerId : this.options.clientId,
        reason,
      });
    };
    switch (msg.type) {
      case "peer.presence.get_status.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.presence.get_status.response",
          payload: {
            peerServerId: msg.peerServerId,
            repoKey: msg.repoKey,
            match: false,
            requestId: msg.requestId,
          },
        });
        return Promise.resolve();
      case "peer.connection.open.request":
        audit(msg.peerServerId);
        return Promise.resolve();
      case "peer.connection.accept.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.connection.accept.response",
          payload: { requestId: msg.requestId, accepted: false },
        });
        return Promise.resolve();
      case "peer.connection.decline.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.connection.decline.response",
          payload: { requestId: msg.requestId, declined: false },
        });
        return Promise.resolve();
      case "peer.connection.remove.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.connection.remove.response",
          payload: { requestId: msg.requestId, removed: false },
        });
        return Promise.resolve();
      case "peer.connection.list.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.connection.list.response",
          payload: { requestId: msg.requestId, connections: [] },
        });
        return Promise.resolve();
      case "peer.audit.list.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.audit.list.response",
          payload: { requestId: msg.requestId, events: [] },
        });
        return Promise.resolve();
      case "peer.claim.acquire.request":
        audit(msg.peerServerId);
        this.emit({ type: "peer.claim.acquire.response", payload: { requestId: msg.requestId } });
        return Promise.resolve();
      case "peer.claim.renew.request":
        audit(undefined);
        this.emit({ type: "peer.claim.renew.response", payload: { requestId: msg.requestId } });
        return Promise.resolve();
      case "peer.claim.release.request":
        audit(undefined);
        this.emit({
          type: "peer.claim.release.response",
          payload: { requestId: msg.requestId, released: false },
        });
        return Promise.resolve();
      case "peer.claim.list.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.claim.list.response",
          payload: { requestId: msg.requestId, claims: [] },
        });
        return Promise.resolve();
      case "peer.claim.check_conflicts.request":
        audit(msg.peerServerId);
        this.emit({
          type: "peer.claim.check_conflicts.response",
          payload: { requestId: msg.requestId, conflicts: [], claims: [] },
        });
        return Promise.resolve();
      default:
        return undefined;
    }
  }

  /**
   * Peer presence lookup (Phase 1). Fail closed: without a connected record the
   * response is a uniform no-match with no branch or context, so a requester
   * cannot use it to probe which repos this host has. Local repo-key matching is
   * not wired yet (the repo index is an open plan item), so a granted lookup
   * still returns no-match.
   */
  private dispatchPresence(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "peer.presence.get_status.request") return undefined;
    return this.respondToPeerPresence(msg);
  }

  /** Cached-key index of this host's workspace remotes; read-only (D4). */
  private async buildLocalRepoKeys(): Promise<PeerRepoKey[]> {
    const cwds = await this.options.listWorkspaceCwds();
    const remotes = new Map<string, string | null>();
    await Promise.all(
      cwds.map(async (cwd) => {
        remotes.set(cwd, (await this.options.resolveRemoteUrl(cwd).catch(() => null)) ?? null);
      }),
    );
    return buildLocalRepoKeys({
      cwds,
      peekRemoteUrl: (cwd) => remotes.get(cwd) ?? null,
    });
  }

  private async respondToPeerPresence(
    msg: Extract<SessionInboundMessage, { type: "peer.presence.get_status.request" }>,
  ): Promise<void> {
    // The feature gate ran in `dispatchPeerMessage`, so the feature is on here.
    this.runtime.audit.record({
      event: "lookup.received",
      peerServerId: msg.peerServerId,
      repoKey: msg.repoKey,
    });
    const decision = evaluatePeerPresenceLookup({
      featureEnabled: true,
      connection: this.runtime.connections.get(msg.peerServerId),
      requestedRepoKey: msg.repoKey,
      localRepoKeys: await this.buildLocalRepoKeys(),
    });
    if (decision.status === "denied") {
      this.runtime.audit.record({
        event: "denied",
        peerServerId: msg.peerServerId,
        repoKey: msg.repoKey,
        reason: decision.reason,
      });
    }
    const granted = decision.status === "granted";
    this.emit({
      type: "peer.presence.get_status.response",
      payload: {
        peerServerId: msg.peerServerId,
        repoKey: msg.repoKey,
        match: granted && decision.match,
        ...(granted && decision.branch ? { branch: decision.branch } : {}),
        ...(granted && decision.worktreeMode ? { worktreeMode: decision.worktreeMode } : {}),
        ...(granted && decision.agentSummary ? { agentSummary: decision.agentSummary } : {}),
        ...(granted && decision.match ? { consentScope: decision.consentScope } : {}),
        requestId: msg.requestId,
      },
    });
    return;
  }

  /**
   * Coordination claim RPCs (Phase 3). Split from `dispatchPeerMessage` so each
   * peer dispatcher stays under the complexity limit. Connection-scope enforcement
   * and auditing live in `claims-handshake`.
   */
  private dispatchClaim(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "peer.claim.acquire.request": {
        const result = acquireClaim(this.runtime, {
          peerServerId: msg.peerServerId,
          repoKey: msg.repoKey,
          branch: msg.branch,
          paths: msg.paths,
          ttlMs: msg.ttlMs,
        });
        this.emit({
          type: "peer.claim.acquire.response",
          payload: {
            requestId: msg.requestId,
            ...(result.status === "acquired" ? { claim: result.claim } : {}),
            ...(result.status === "conflict" ? { conflict: result.conflict } : {}),
          },
        });
        return Promise.resolve();
      }
      case "peer.claim.renew.request": {
        const claim = renewClaim(this.runtime, { claimId: msg.claimId, ttlMs: msg.ttlMs });
        this.emit({
          type: "peer.claim.renew.response",
          payload: { requestId: msg.requestId, ...(claim ? { claim } : {}) },
        });
        return Promise.resolve();
      }
      case "peer.claim.release.request": {
        const released = releaseClaim(this.runtime, { claimId: msg.claimId });
        this.emit({
          type: "peer.claim.release.response",
          payload: { requestId: msg.requestId, released },
        });
        return Promise.resolve();
      }
      case "peer.claim.list.request": {
        const claims = listClaims(this.runtime, { peerServerId: msg.peerServerId });
        this.emit({
          type: "peer.claim.list.response",
          payload: { requestId: msg.requestId, claims },
        });
        return Promise.resolve();
      }
      case "peer.claim.check_conflicts.request": {
        const result = checkConflicts(this.runtime, {
          ...(msg.peerServerId ? { peerServerId: msg.peerServerId } : {}),
          repoKey: msg.repoKey,
          branch: msg.branch,
          ...(msg.paths ? { paths: msg.paths } : {}),
        });
        this.emit({
          type: "peer.claim.check_conflicts.response",
          payload: { requestId: msg.requestId, conflicts: result.conflicts, claims: result.claims },
        });
        return Promise.resolve();
      }
      default:
        return undefined;
    }
  }
}
