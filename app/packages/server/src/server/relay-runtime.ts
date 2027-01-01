// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type pino from "pino";
import type { ExternalSocketMetadata } from "./websocket-server.js";
import {
  startRelayTransport,
  type RelaySocketLike,
  type RelayTransportController,
  type RelayTransportStatus,
} from "./relay-transport.js";
import { relayHostResumeToken } from "./relay-host-token.js";

export interface RelayRuntimeConfig {
  enabled: boolean;
  endpoint: string;
  publicEndpoint: string;
  useTls: boolean;
  publicUseTls: boolean;
}

export type RelayAddresses = Omit<RelayRuntimeConfig, "enabled">;

export interface RelayRuntimeStatus {
  state: "off" | RelayTransportStatus["state"];
  lastError: string | null;
  /** Clients connected through the relay the host is configured to use now. */
  connectedClientCount: number;
}

/** The sessions that reached the host over the relay. */
export interface RelayClients {
  count(): number;
  disconnect(): void;
}

interface RelayRuntimeOptions {
  clients?: RelayClients;
  config: RelayRuntimeConfig;
  logger: pino.Logger;
  attachSocket(ws: RelaySocketLike, metadata?: ExternalSocketMetadata): Promise<void>;
  serverId: string;
  /** Secret of the host's identity key; derives the relay resume token, never sent. */
  identitySecretKey?: Uint8Array;
  startTransport?: typeof startRelayTransport;
}

export interface RelayRuntime {
  getConfig(): RelayRuntimeConfig;
  /** Turning off takes effect on the next event loop turn, so a reply on the relay goes out first. */
  setEnabled(enabled: boolean): void;
  /** Moves to another relay, also on the next event loop turn. Never turns the relay on. */
  reconfigure(addresses: RelayAddresses): void;
  status(): RelayRuntimeStatus;
  /** Whether switching to `next` drops everyone connected through the relay. */
  interruptsClients(next: RelayRuntimeConfig): boolean;
  stop(): Promise<void>;
}

interface Connection {
  endpoint: string;
  useTls: boolean;
  transport: RelayTransportController;
}

export function createRelayRuntime(options: RelayRuntimeOptions): RelayRuntime {
  const startTransport = options.startTransport ?? startRelayTransport;
  const retiring = new Set<Promise<void>>();
  let config = options.config;
  let connection: Connection | null = null;
  let scheduledSwitch: ReturnType<typeof setImmediate> | null = null;
  let startError: string | null = null;

  function connectionServes(target: RelayRuntimeConfig): boolean {
    if (!connection) return !target.enabled;
    return (
      target.enabled &&
      connection.endpoint === target.endpoint &&
      connection.useTls === target.useTls
    );
  }

  function connect(): void {
    const { endpoint, useTls } = config;
    const transport = startTransport({
      logger: options.logger,
      attachSocket: options.attachSocket,
      relayEndpoint: endpoint,
      relayUseTls: useTls,
      serverId: options.serverId,
      ...(options.identitySecretKey
        ? {
            hostResumeToken: relayHostResumeToken({
              secretKey: options.identitySecretKey,
              serverId: options.serverId,
              relayEndpoint: endpoint,
              relayUseTls: useTls,
            }),
          }
        : {}),
    });
    connection = { endpoint, useTls, transport };
    startError = null;
  }

  function disconnect(): void {
    if (!connection) return;
    const { transport } = connection;
    connection = null;
    // Sessions go first. A session whose socket closed on its own would wait for a reconnect.
    options.clients?.disconnect();
    const stopped: Promise<void> = transport
      .stop()
      .catch((error) => {
        options.logger.warn({ err: error }, "Failed to stop relay transport");
      })
      .finally(() => retiring.delete(stopped)) as Promise<void>;
    retiring.add(stopped);
  }

  function switchConnection(): void {
    scheduledSwitch = null;
    if (connectionServes(config)) return;
    disconnect();
    if (!config.enabled) return;
    try {
      connect();
    } catch (error) {
      startError = error instanceof Error ? error.message : String(error);
      options.logger.error({ err: error }, "Failed to start relay transport");
    }
  }

  function scheduleSwitch(): void {
    if (scheduledSwitch || connectionServes(config)) return;
    scheduledSwitch = setImmediate(switchConnection);
  }

  function setEnabled(enabled: boolean): void {
    if (config.enabled === enabled) return;
    config = { ...config, enabled };
    if (!enabled) {
      startError = null;
      scheduleSwitch();
      return;
    }
    if (connection) {
      scheduleSwitch();
      return;
    }
    try {
      connect();
    } catch (error) {
      config = { ...config, enabled: false };
      throw error;
    }
  }

  function reconfigure(addresses: RelayAddresses): void {
    const { endpoint, publicEndpoint, useTls, publicUseTls } = addresses;
    config = { enabled: config.enabled, endpoint, publicEndpoint, useTls, publicUseTls };
    scheduleSwitch();
  }

  function status(): RelayRuntimeStatus {
    if (!config.enabled) return { state: "off", lastError: null, connectedClientCount: 0 };
    if (connection && connectionServes(config)) {
      return {
        ...connection.transport.status(),
        connectedClientCount: options.clients?.count() ?? 0,
      };
    }
    if (startError !== null && !scheduledSwitch) {
      return { state: "error", lastError: startError, connectedClientCount: 0 };
    }
    return { state: "connecting", lastError: null, connectedClientCount: 0 };
  }

  async function stop(): Promise<void> {
    if (scheduledSwitch) clearImmediate(scheduledSwitch);
    scheduledSwitch = null;
    const current = connection;
    connection = null;
    await Promise.all([current?.transport.stop(), ...retiring]);
  }

  if (config.enabled) connect();

  return {
    getConfig: () => config,
    setEnabled,
    reconfigure,
    status,
    interruptsClients: (next) => connection !== null && !connectionServes(next),
    stop,
  };
}
