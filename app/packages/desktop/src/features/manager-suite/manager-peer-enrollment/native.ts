import { createHash, randomUUID } from "node:crypto";
import { connect as connectSocket } from "node:net";
import { WebSocket } from "ws";
import { DaemonClient, type DaemonClientConfig } from "@getpaseo/client/internal/daemon-client";
import { readDaemonInstance, readLocalCredentialForTarget } from "@getpaseo/server/daemon-control";
import {
  resolveDesktopDaemonStatus,
  type DesktopDaemonStatus,
} from "../../../daemon/daemon-manager.js";
import {
  createOwnerRelaySocket,
  managerPeerOwnerConnections,
  type ManagerPeerOwnerConnection,
} from "../../remote-routes/remote-access/index.js";
import { ManagerPeerRouteSchema } from "@getpaseo/protocol/manager-peer-management";
import {
  isSharedRangeOverlayAddress,
  type OwnerOverlayOffer,
} from "@getpaseo/protocol/remote-access";
import type { ManagerPeerErrorCode } from "@getpaseo/protocol/manager-peer";
import { managerPeerTransport } from "./transport.js";
import {
  ManagerPeerEnrollment,
  type ManagerPeerClient,
  type ManagerPeerEndpoint,
} from "./service.js";

/**
 * A peer route may be stored by a host from an earlier release, which parses only a 100.64/10
 * overlay offer. An owner-chosen private VPN address (ADR-0323) is not forwarded to it.
 */
function peerOverlay(offer: OwnerOverlayOffer | undefined) {
  return offer && isSharedRangeOverlayAddress(offer.endpoint.address)
    ? { overlayOffer: offer }
    : {};
}

export interface NativeManagerPeerPorts {
  localStatus(): Promise<DesktopDaemonStatus>;
  localCredential(home: string, listen: string): string | null;
  localCurrent(status: DesktopDaemonStatus): Promise<boolean>;
  owners(): ManagerPeerOwnerConnection[];
  client(config: DaemonClientConfig): DaemonClient;
}

const fingerprint = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function managerPeerIpcPath(listen: string | null): string | undefined {
  if (!listen) return undefined;
  const path =
    listen.startsWith("pipe://") || listen.startsWith("unix://") ? listen.slice(7) : listen;
  return path.startsWith("\\\\.\\pipe\\") || path.startsWith("/") ? path : undefined;
}

function wrapClient(client: DaemonClient, hostId: string, pin?: string): ManagerPeerClient {
  let fault: ManagerPeerErrorCode | undefined;
  const pins = () => {
    const info = client.getLastServerInfoMessage();
    return [
      info?.studioLocalPreview?.daemonPublicKeyB64,
      info?.authenticatedLanOffer?.daemonPublicKeyB64,
    ].filter((value): value is string => !!value);
  };
  const reason = (): ManagerPeerErrorCode | undefined => {
    const info = client.getLastServerInfoMessage();
    if (!client.isConnected || info?.features?.managerPeer?.version !== 1)
      return "MANAGER_PEER_UNAVAILABLE";
    if (
      info.serverId !== hostId ||
      new Set(pins()).size > 1 ||
      !pins().every((value) => !pin || value === pin)
    )
      return "MANAGER_PEER_SCOPE_INVALID";
    if (
      !["daemon.manage", "workspace.read", "workspace.write"].every((permission) =>
        info.permissions?.some((value) => value === permission),
      )
    )
      return "MANAGER_PEER_ACCESS_DENIED";
    return undefined;
  };
  const unsubscribe = client.subscribe((event) => {
    if (event.type === "status" && event.payload.status === "server_info") {
      fault = reason();
      if (fault) void client.close();
    }
  });
  return {
    managerPeer: (input, requestId) => client.managerPeer(input, requestId),
    isReady: () => !fault && reason() === undefined,
    publicPin: () => pins()[0],
    unavailableReason: () => fault ?? reason() ?? "MANAGER_PEER_UNAVAILABLE",
    close: async () => {
      unsubscribe();
      await client.close();
    },
  };
}

async function connectPeer(client: DaemonClient, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  let abort!: () => void;
  const cancelled = new Promise<never>((_resolve, reject) => {
    abort = () => {
      void client.close();
      reject(new Error("MANAGER_PEER_REVOKED"));
    };
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    await Promise.race([client.connect(), cancelled]);
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

/** Public Main-only factory; callbacks permit bounded native transport tests without Electron. */
export async function nativeManagerPeerEndpoints(
  ports: NativeManagerPeerPorts,
): Promise<ManagerPeerEndpoint[]> {
  const endpoints: ManagerPeerEndpoint[] = [];
  const status = await ports.localStatus();
  const ipcPath = managerPeerIpcPath(status.listen);
  if (status.status === "running" && status.serverId && ipcPath && status.listen) {
    const credential = ports.localCredential(status.home, status.listen);
    if (credential) {
      const identity = fingerprint([
        status.home,
        status.serverId,
        status.pid,
        status.startedAt,
        status.listen,
        credential,
      ]);
      const current = async () =>
        (await ports.localCurrent(status)) &&
        ports.localCredential(status.home, status.listen!) === credential;
      endpoints.push({
        hostId: status.serverId,
        identity,
        isCurrent: current,
        open: async (signal) => {
          if (!(await current())) throw new Error("MANAGER_PEER_ACCESS_DENIED");
          const client = ports.client({
            url: "ws://localhost/ws",
            clientId: randomUUID(),
            clientType: "cli",
            reconnect: { enabled: false },
            runtimeMetricsIntervalMs: 0,
            suppressSendErrors: true,
            localCredential: async () => ((await current()) ? credential : undefined),
            transportFactory: (options) =>
              managerPeerTransport(
                new WebSocket(options.url, {
                  headers: options.headers,
                  createConnection: () => connectSocket({ path: ipcPath }),
                  perMessageDeflate: false,
                }),
              ),
          });
          try {
            await connectPeer(client, signal);
            if (!(await current())) throw new Error("MANAGER_PEER_ACCESS_DENIED");
            return wrapClient(client, status.serverId);
          } catch (error) {
            await client.close();
            throw error;
          }
        },
      });
    }
  }
  for (const owner of ports.owners()) {
    const hostId = owner.offer.serverId;
    if (hostId === status.serverId && endpoints.length) continue;
    const route = ManagerPeerRouteSchema.parse({
      offer: owner.offer,
      ...(owner.relayOffer ? { relayOffer: owner.relayOffer } : {}),
      ...(owner.lanOffer ? { lanOffer: owner.lanOffer } : {}),
      ...peerOverlay(owner.overlayOffer),
    });
    const identity = fingerprint([owner.identityKey, route]);
    const current = async () => {
      const latest = ports.owners().find((item) => item.offer.serverId === hostId);
      return (
        !!latest &&
        fingerprint([
          latest.identityKey,
          {
            offer: latest.offer,
            ...(latest.relayOffer ? { relayOffer: latest.relayOffer } : {}),
            ...(latest.lanOffer ? { lanOffer: latest.lanOffer } : {}),
            ...peerOverlay(latest.overlayOffer),
          },
        ]) === identity
      );
    };
    endpoints.push({
      hostId,
      identity,
      pin: owner.offer.daemonPublicKeyB64,
      route,
      isCurrent: current,
      open: async (signal) => {
        if (!(await current())) throw new Error("MANAGER_PEER_ACCESS_DENIED");
        const client = ports.client({
          url: `paseo+owner://host?serverId=${encodeURIComponent(hostId)}`,
          clientId: randomUUID(),
          clientType: "cli",
          reconnect: { enabled: false },
          runtimeMetricsIntervalMs: 0,
          suppressSendErrors: true,
          transportFactory: () => managerPeerTransport(createOwnerRelaySocket(hostId)),
        });
        try {
          await connectPeer(client, signal);
          if (!(await current())) throw new Error("MANAGER_PEER_ACCESS_DENIED");
          return wrapClient(client, hostId, owner.offer.daemonPublicKeyB64);
        } catch (error) {
          await client.close();
          throw error;
        }
      },
    });
  }
  return endpoints;
}

export interface ManagerPeerEnrollmentHandle {
  (): Promise<void>;
  drainForQuit(signal: AbortSignal): Promise<"settled" | "uncertain">;
}

export function startDesktopManagerPeerEnrollment(
  report: (code: string, cause?: string) => void,
): ManagerPeerEnrollmentHandle {
  const ports: NativeManagerPeerPorts = {
    localStatus: resolveDesktopDaemonStatus,
    localCredential: readLocalCredentialForTarget,
    localCurrent: async (status) => {
      const current = await readDaemonInstance(status.home);
      return (
        !!current &&
        current.pid === status.pid &&
        current.startedAt === status.startedAt &&
        current.serverId === status.serverId &&
        current.listen === status.listen
      );
    },
    owners: managerPeerOwnerConnections,
    client: (config) => new DaemonClient(config),
  };
  const service = new ManagerPeerEnrollment({
    endpoints: () => nativeManagerPeerEndpoints(ports),
    schedule: (callback, delay) => {
      const timer = setTimeout(callback, delay);
      timer.unref();
      return () => clearTimeout(timer);
    },
    report,
  });
  service.start();
  return Object.assign(() => service.close(), {
    drainForQuit: (signal: AbortSignal) => service.drainForQuit(signal),
  });
}
