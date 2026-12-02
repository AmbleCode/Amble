import { useCallback } from "react";
import type {
  PeerAuditListResponse,
  PeerConnectionAcceptResponse,
  PeerConnectionDeclineResponse,
  PeerConnectionListResponse,
  PeerConnectionOpenResponse,
  PeerConnectionRemoveResponse,
  PeerConnectionWire,
} from "@getpaseo/protocol/peer-coordination";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import type {
  PeerAuditRow,
  PeerConnectionResult,
  PeerConnectionRow,
} from "./types";

export interface PeerConnectionTransport {
  openPeerConnection(input: {
    peerServerId: string;
    displayName?: string;
  }): Promise<PeerConnectionOpenResponse["payload"]>;
  acceptPeerConnection(input: {
    peerServerId: string;
  }): Promise<PeerConnectionAcceptResponse["payload"]>;
  declinePeerConnection(input: {
    peerServerId: string;
  }): Promise<PeerConnectionDeclineResponse["payload"]>;
  removePeerConnection(input: {
    peerServerId: string;
  }): Promise<PeerConnectionRemoveResponse["payload"]>;
  listPeerConnections(input?: {
    peerServerId?: string;
  }): Promise<PeerConnectionListResponse["payload"]>;
  listPeerAudit(input?: {
    peerServerId?: string;
    limit?: number;
  }): Promise<PeerAuditListResponse["payload"]>;
}

export interface PeerConnectionHook {
  /** Record a pending connection on this host; never authorizes on its own. */
  open: (
    serverId: string,
    input: { peerServerId: string; displayName?: string },
  ) => Promise<PeerConnectionResult<PeerConnectionRow>>;
  /** Accept this host's pending request. Fails closed when none exists. */
  accept: (
    serverId: string,
    peerServerId: string,
  ) => Promise<PeerConnectionResult<{ accepted: boolean; connection?: PeerConnectionRow }>>;
  decline: (
    serverId: string,
    peerServerId: string,
  ) => Promise<PeerConnectionResult<{ declined: boolean }>>;
  remove: (
    serverId: string,
    peerServerId: string,
  ) => Promise<PeerConnectionResult<{ removed: boolean }>>;
  list: (serverId: string) => Promise<PeerConnectionResult<PeerConnectionRow[]>>;
  listAudit: (
    serverId: string,
    input?: { peerServerId?: string; limit?: number },
  ) => Promise<PeerConnectionResult<PeerAuditRow[]>>;
}

function errorMessage(error: unknown): string | undefined {
  return error instanceof Error && error.message ? error.message : undefined;
}

function failed<T>(error: unknown): PeerConnectionResult<T> {
  const message = errorMessage(error);
  return message ? { ok: false, error: "failed", message } : { ok: false, error: "failed" };
}

function toRow(wire: PeerConnectionWire): PeerConnectionRow {
  const row: PeerConnectionRow = {
    peerServerId: wire.peerServerId,
    state: wire.state,
    requestedAt: wire.requestedAt,
  };
  if (wire.displayName) row.displayName = wire.displayName;
  if (wire.connectedAt !== undefined) row.connectedAt = wire.connectedAt;
  return row;
}

/**
 * Peer connections over each host's daemon client. Every call targets one
 * host: the app brokers a request by opening it on both computers, and each
 * computer accepts its own notification. A host that is not connected resolves
 * to `offline` rather than throwing.
 */
export function usePeerConnections(): PeerConnectionHook {
  const resolveTransport = useCallback((serverId: string): PeerConnectionTransport | null => {
    return getHostRuntimeStore().getClient(serverId);
  }, []);

  const open = useCallback<PeerConnectionHook["open"]>(
    async (serverId, input) => {
      const client = resolveTransport(serverId);
      if (!client) return { ok: false, error: "offline" };
      try {
        const payload = await client.openPeerConnection(input);
        return { ok: true, value: toRow(payload.connection) };
      } catch (error) {
        return failed(error);
      }
    },
    [resolveTransport],
  );

  const accept = useCallback<PeerConnectionHook["accept"]>(
    async (serverId, peerServerId) => {
      const client = resolveTransport(serverId);
      if (!client) return { ok: false, error: "offline" };
      try {
        const payload = await client.acceptPeerConnection({ peerServerId });
        const value: { accepted: boolean; connection?: PeerConnectionRow } = {
          accepted: payload.accepted,
        };
        if (payload.connection) value.connection = toRow(payload.connection);
        return { ok: true, value };
      } catch (error) {
        return failed(error);
      }
    },
    [resolveTransport],
  );

  const decline = useCallback<PeerConnectionHook["decline"]>(
    async (serverId, peerServerId) => {
      const client = resolveTransport(serverId);
      if (!client) return { ok: false, error: "offline" };
      try {
        const payload = await client.declinePeerConnection({ peerServerId });
        return { ok: true, value: { declined: payload.declined } };
      } catch (error) {
        return failed(error);
      }
    },
    [resolveTransport],
  );

  const remove = useCallback<PeerConnectionHook["remove"]>(
    async (serverId, peerServerId) => {
      const client = resolveTransport(serverId);
      if (!client) return { ok: false, error: "offline" };
      try {
        const payload = await client.removePeerConnection({ peerServerId });
        return { ok: true, value: { removed: payload.removed } };
      } catch (error) {
        return failed(error);
      }
    },
    [resolveTransport],
  );

  const list = useCallback<PeerConnectionHook["list"]>(
    async (serverId) => {
      const client = resolveTransport(serverId);
      if (!client) return { ok: false, error: "offline" };
      try {
        const payload = await client.listPeerConnections();
        return { ok: true, value: payload.connections.map(toRow) };
      } catch (error) {
        return failed(error);
      }
    },
    [resolveTransport],
  );

  const listAudit = useCallback<PeerConnectionHook["listAudit"]>(
    async (serverId, input) => {
      const client = resolveTransport(serverId);
      if (!client) return { ok: false, error: "offline" };
      try {
        const payload = await client.listPeerAudit(input);
        return {
          ok: true,
          value: payload.events.map((event) => {
            const row: PeerAuditRow = {
              ts: event.ts,
              event: event.event,
              peerServerId: event.peerServerId,
            };
            if (event.reason) row.reason = event.reason;
            return row;
          }),
        };
      } catch (error) {
        return failed(error);
      }
    },
    [resolveTransport],
  );

  return { open, accept, decline, remove, list, listAudit };
}
