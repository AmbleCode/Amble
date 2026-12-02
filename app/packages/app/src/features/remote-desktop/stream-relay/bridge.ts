import type {
  MutableDaemonConfig,
  RemoteDesktopStreamApp,
  SessionOutboundMessage,
} from "@getpaseo/protocol/messages";
import type { StreamIceServer } from "@getpaseo/protocol/remote-desktop";
import {
  StreamEngineDaemonMessageSchema,
  StreamEngineHostMessageSchema,
} from "@getpaseo/protocol/stream-engine";
import type { StreamEngineHostMessage } from "@getpaseo/protocol/stream-engine";
import type { DesktopStreamRelayBridge as DesktopStreamRelayHost } from "@/desktop/host";

/**
 * Renderer half of the remote-desktop host-engine bridge.
 *
 * The authenticated daemon session lives in this process, while capture and
 * input live in the Electron main process, so this relays `stream.engine.*` in
 * both directions: daemon commands go to main, engine messages go back over
 * the session. The host starts for the desktop-managed daemon only; configured
 * stream apps come from the daemon config and re-register when it changes.
 */

export interface StreamRelayDaemonClient {
  readonly isConnected: boolean;
  getDaemonConfig(): Promise<{ config: MutableDaemonConfig }>;
  sendStreamEngineMessage(message: StreamEngineHostMessage): void;
  subscribeRawMessages(handler: (message: SessionOutboundMessage) => void): () => void;
}

export interface StartStreamRelayBridgeInput {
  serverId: string;
  client: StreamRelayDaemonClient;
  host: DesktopStreamRelayHost;
  /**
   * Called with the number of capture sessions the host currently serves. The
   * renderer uses it for the capture-active "Remote viewing" sidebar note.
   */
  onActiveSessionsChanged?: (active: number) => void;
  /** Test seam; production checks the trusted Electron owner every ten seconds. */
  livenessIntervalMs?: number;
}

export interface StreamRelayBridgeHandle {
  stop(): Promise<void>;
}

export function readStreamApps(
  config: MutableDaemonConfig | null | undefined,
): RemoteDesktopStreamApp[] {
  return config?.remoteDesktop?.streamApps ?? [];
}

/** COMPAT(streamIce): added 2026-09-21; host-configured STUN/TURN servers. */
export function readStreamIceServers(
  config: MutableDaemonConfig | null | undefined,
): StreamIceServer[] {
  return config?.remoteDesktop?.iceServers ?? [];
}

/** The push payload is typed loosely; the app fields are re-validated in main. */
function readDaemonConfig(value: unknown): MutableDaemonConfig | null {
  return typeof value === "object" && value !== null ? (value as MutableDaemonConfig) : null;
}

export async function startStreamRelayBridge(
  input: StartStreamRelayBridgeInput,
): Promise<StreamRelayBridgeHandle> {
  const { client, host, serverId } = input;
  if (!client.isConnected) {
    throw new Error("STREAM_RELAY_DAEMON_DISCONNECTED");
  }
  if (typeof host.onMessage !== "function") {
    throw new Error("STREAM_RELAY_HOST_BRIDGE_UNAVAILABLE");
  }

  const { config } = await client.getDaemonConfig();
  let apps = readStreamApps(config);
  let iceServers = readStreamIceServers(config);
  let signature = JSON.stringify({ apps, iceServers });

  const activeSessions = new Set<string>();
  const notifySessions = () => input.onActiveSessionsChanged?.(activeSessions.size);

  // Subscribe before starting: the host registers during `start`, and the
  // registration request travels back through the host-message channel. A
  // listener attached afterwards could miss it (and the daemon's answer).
  const offHostSubscription = host.onMessage((message) => {
    const parsed = StreamEngineHostMessageSchema.safeParse(message);
    if (!parsed.success) return;
    if (parsed.data.type === "stream.engine.ended") {
      activeSessions.delete(parsed.data.payload.sessionId);
      notifySessions();
    } else if (
      parsed.data.type === "stream.engine.open.response" &&
      parsed.data.payload.result.status !== "opened"
    ) {
      activeSessions.delete(parsed.data.payload.sessionId);
      notifySessions();
    }
    try {
      client.sendStreamEngineMessage(parsed.data);
    } catch {
      // A disconnect between the host command and the write is not recoverable
      // here; the session teardown path stops the host.
    }
  });
  const offHost = () => {
    if (typeof offHostSubscription === "function") {
      offHostSubscription();
      return;
    }
    void offHostSubscription.then((unsubscribe) => unsubscribe?.()).catch(() => undefined);
  };

  const offClient = client.subscribeRawMessages((message) => {
    if (message.type === "status" && message.payload.status === "daemon_config_changed") {
      const nextConfig = readDaemonConfig(message.payload.config);
      const next = readStreamApps(nextConfig);
      const nextIce = readStreamIceServers(nextConfig);
      const nextSignature = JSON.stringify({ apps: next, iceServers: nextIce });
      if (nextSignature === signature) return;
      apps = next;
      iceServers = nextIce;
      signature = nextSignature;
      void host.update({ apps, iceServers }).catch(() => undefined);
      return;
    }
    const parsed = StreamEngineDaemonMessageSchema.safeParse(message);
    if (!parsed.success) return;
    if (parsed.data.type === "stream.engine.open.request") {
      activeSessions.add(parsed.data.sessionId);
      notifySessions();
    } else if (parsed.data.type === "stream.engine.stop") {
      activeSessions.delete(parsed.data.payload.sessionId);
      notifySessions();
    }
    void host.forward(parsed.data).catch(() => undefined);
  });

  try {
    await host.start({ serverId, apps, iceServers });
  } catch (error) {
    offClient();
    offHost();
    throw error;
  }

  let stopped = false;
  let recovery: Promise<void> | null = null;
  const healthTimer = host.status
    ? setInterval(() => {
        if (stopped || recovery || !client.isConnected) return;
        recovery = Promise.resolve()
          .then(() => host.status!())
          .then((status) => {
            if (stopped) return;
            // A saved app may gain or lose its capture window without a config change.
            if (status.active) return host.update({ apps, iceServers }).then(() => undefined);
            return host.start({ serverId, apps, iceServers }).then(() => undefined);
          })
          .catch(() => undefined)
          .finally(() => {
            recovery = null;
          });
      }, input.livenessIntervalMs ?? 10_000)
    : null;
  const stop = () => {
    if (stopped) return Promise.resolve();
    stopped = true;
    if (healthTimer) clearInterval(healthTimer);
    offClient();
    offHost();
    activeSessions.clear();
    notifySessions();
    const shutdown = recovery ? recovery.then(() => host.stop()) : host.stop();
    return shutdown.then(
      () => undefined,
      () => undefined,
    );
  };
  return { stop };
}
