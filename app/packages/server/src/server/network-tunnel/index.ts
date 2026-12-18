// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { networkInterfaces } from "node:os";
import type pino from "pino";
import { DEFAULT_DAEMON_PORT } from "@getpaseo/protocol/daemon-endpoints";
import type { DaemonPermission } from "../authorization/index.js";
import {
  NetworkTunnelTicketStore,
  type IssuedTunnelTicket,
  type NetworkTunnelTicketStoreOptions,
  type TunnelTicketIdentity,
} from "./internal/ticket-store.js";
import {
  resolveAndValidateTunnelDestination,
  type HostResolver,
} from "./internal/destination-policy.js";
import { TunnelSession, type TunnelSocketLike } from "./internal/tunnel-session.js";

export type { IssuedTunnelTicket, TunnelSocketLike, TunnelTicketIdentity };

/** Ports Amble's paired-device listeners use by default, whether or not one is open now. */
const PAIRED_LISTENER_PORTS = [6791, 6792];

/**
 * Why a public tunnel provider may not be given this target, or null when it may. It is the
 * destination rule routed browser tabs follow, widened to this computer's network addresses.
 */
export async function refusePublicTunnelTarget(
  host: string,
  port: number,
  amblePorts: readonly number[],
  options: { resolveHost?: HostResolver; ownAddresses?: readonly string[] } = {},
): Promise<string | null> {
  const protectedPorts = [...PAIRED_LISTENER_PORTS, ...amblePorts];
  const ownAddresses =
    options.ownAddresses ??
    Object.values(networkInterfaces()).flatMap((entries) =>
      (entries ?? []).map((entry) => entry.address),
    );
  const result = await resolveAndValidateTunnelDestination(
    host,
    port,
    options.resolveHost,
    protectedPorts,
    ownAddresses,
  );
  if (result.ok) return null;
  if (result.code === "policy_denied") return result.message;
  // A name this computer cannot resolve might still resolve for the provider.
  const guarded = [DEFAULT_DAEMON_PORT, 6767, ...protectedPorts].includes(port);
  return result.code === "dns_failed" && guarded ? result.message : null;
}

export interface NetworkTunnelServiceOptions {
  ticketStore?: NetworkTunnelTicketStoreOptions;
  maxConcurrentStreams?: number;
  maxFramePayloadBytes?: number;
  initialStreamWindowBytes?: number;
  initialConnectionWindowBytes?: number;
  connectTimeoutMs?: number;
  idleTimeoutMs?: number;
  idleCheckIntervalMs?: number;
  resolveHost?: HostResolver;
  /** Ports of this daemon's own listeners, refused on loopback in addition to the defaults. */
  protectedLoopbackPorts?: () => readonly number[];
}

export class NetworkTunnelService {
  private readonly tickets: NetworkTunnelTicketStore;
  private readonly activeSessions = new Set<TunnelSession>();
  private readonly options: NetworkTunnelServiceOptions;

  constructor(options: NetworkTunnelServiceOptions = {}) {
    this.options = options;
    this.tickets = new NetworkTunnelTicketStore(options.ticketStore);
  }

  get activeSessionCount(): number {
    return this.activeSessions.size;
  }

  createTicket(identity: {
    principalId: string;
    permissions: readonly DaemonPermission[];
    sessionId?: string;
  }): IssuedTunnelTicket {
    return this.tickets.issue(identity);
  }

  redeemTicket(ticket: string): TunnelTicketIdentity | null {
    return this.tickets.redeem(ticket);
  }

  attachTunnelSocket(
    ws: TunnelSocketLike,
    params: {
      principalId: string;
      sessionId?: string;
      logger: pino.Logger;
    },
  ): TunnelSession {
    const session = new TunnelSession({
      ws,
      principalId: params.principalId,
      sessionId: params.sessionId,
      logger: params.logger,
      maxConcurrentStreams: this.options.maxConcurrentStreams,
      maxFramePayloadBytes: this.options.maxFramePayloadBytes,
      initialStreamWindowBytes: this.options.initialStreamWindowBytes,
      initialConnectionWindowBytes: this.options.initialConnectionWindowBytes,
      connectTimeoutMs: this.options.connectTimeoutMs,
      idleTimeoutMs: this.options.idleTimeoutMs,
      idleCheckIntervalMs: this.options.idleCheckIntervalMs,
      resolveHost: this.options.resolveHost,
      protectedLoopbackPorts: this.options.protectedLoopbackPorts?.(),
      onClose: () => {
        this.activeSessions.delete(session);
      },
    });
    if (!session.isClosed) {
      this.activeSessions.add(session);
    }
    return session;
  }

  revokePrincipal(principalId: string): void {
    this.tickets.revokePrincipal(principalId);
    for (const session of Array.from(this.activeSessions)) {
      if (session.principalId === principalId) {
        session.close(4401, "Tunnel permission revoked");
      }
    }
  }

  revokeSession(sessionId: string): void {
    this.tickets.revokeSession(sessionId);
    for (const session of Array.from(this.activeSessions)) {
      if (session.sessionId === sessionId) {
        session.close(4401, "Tunnel permission revoked");
      }
    }
  }

  close(): void {
    this.tickets.clear();
    for (const session of Array.from(this.activeSessions)) {
      session.close(1001, "Server shutting down");
    }
    this.activeSessions.clear();
  }
}
