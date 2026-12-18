import type { DaemonTransportFactory } from "@getpaseo/client/internal/daemon-client-transport-types";
import { DaemonClient, type DaemonClientConfig } from "@getpaseo/client/internal/daemon-client";
import { createPluginDaemonTransportFactory } from "../plugins/daemon-transport.js";
import type { PluginProcessRequest } from "../plugins/plugin-process-protocol.js";
import { PluginSessionSocket } from "../plugins/session-socket.js";
import { createPluginClientId } from "../plugins/plugin-session-identity.js";
import type { TestPaseoDaemon } from "./paseo-daemon.js";

let sequence = 0;

/**
 * Connects the way plugin code inside the daemon does. Only such a session may reach a saved host
 * through this daemon; connections from devices are refused.
 */
export async function connectComputerCode(
  instance: TestPaseoDaemon,
  config: Partial<DaemonClientConfig> = {},
): Promise<DaemonClient> {
  const pluginId = `computer-code-${++sequence}`;
  const handlers = new Set<(message: PluginProcessRequest) => void>();
  const socket = new PluginSessionSocket({
    send(message, callback) {
      for (const handler of handlers) handler(message);
      callback?.(null);
      return true;
    },
  });
  await instance.daemon.attachPluginSocket(pluginId, socket);
  const transportFactory: DaemonTransportFactory = createPluginDaemonTransportFactory({
    send(message) {
      if (message.type === "paseo_frame") socket.receive(message.data, message.isBinary);
      else if (message.type === "paseo_close") socket.peerClosed();
    },
    onMessage(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  });
  const client = new DaemonClient({
    url: `ipc://plugin/${pluginId}`,
    clientId: createPluginClientId(pluginId),
    clientType: "cli",
    reconnect: { enabled: false },
    livenessHeartbeat: false,
    ...config,
    transportFactory,
  });
  await client.connect();
  return client;
}
