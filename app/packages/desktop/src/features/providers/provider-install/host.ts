import { connect } from "node:net";
import path from "node:path";
import { WebSocket } from "ws";
import { resolveDesktopDaemonStatus } from "../../../daemon/daemon-manager.js";
import { ProviderOverrideSchema } from "@getpaseo/protocol/provider-config";
import type { ProviderInstallationHost } from "./types.js";

export async function connectProviderInstallationHost(
  serverId: string,
): Promise<ProviderInstallationHost> {
  const status = await resolveDesktopDaemonStatus();
  const socketPath = status.listen?.replace(/^(?:unix|pipe):\/\//, "");
  if (
    status.status !== "running" ||
    !socketPath ||
    (!socketPath.startsWith("/") && !socketPath.startsWith("\\\\.\\pipe\\"))
  )
    throw new Error("PROVIDER_INSTALL_LOCAL_HOST_REQUIRED");
  const { DaemonClient } = await import("@getpaseo/client/internal/daemon-client");
  const client = new DaemonClient({
    url: "ws://localhost/ws",
    clientId: "amble-provider-installer",
    clientType: "cli",
    appVersion: "0.8.0",
    reconnect: { enabled: false },
    connectTimeoutMs: 5000,
    webSocketFactory: (url, options) => {
      const socket = new WebSocket(url, options?.protocols, {
        headers: options?.headers,
        createConnection: () => connect({ path: socketPath }),
      });
      return {
        get readyState() {
          return socket.readyState;
        },
        send: (data) => socket.send(data),
        close: (code, reason) => socket.close(code, reason),
        on: (event, listener) => {
          socket.on(event, listener);
        },
        off: (event, listener) => {
          socket.off(event, listener);
        },
      };
    },
  });
  try {
    await client.connect();
    if (client.getLastServerInfoMessage()?.serverId !== serverId)
      throw new Error("PROVIDER_INSTALL_LOCAL_HOST_REQUIRED");
  } catch (error) {
    await client.close();
    throw error;
  }
  const configuration = async (provider: string) =>
    (await client.getDaemonConfig()).config.providers?.[provider];
  return {
    check: async (provider: string) => (await client.setupProvider(provider, "check")).installed,
    configuration: async (provider: string) => {
      const current = await configuration(provider);
      if (current?.command) throw new Error("PROVIDER_INSTALL_CUSTOM_COMMAND");
      return JSON.stringify(current ?? null);
    },
    activate: async (
      provider: string,
      expectedConfig: string,
      command: string[],
      runtimePath: string,
      environmentDefaults?: Record<string, string>,
    ) => {
      const current = await configuration(provider);
      if (JSON.stringify(current ?? null) !== expectedConfig)
        throw new Error("PROVIDER_INSTALL_CONFIG_CHANGED");
      const override = ProviderOverrideSchema.parse(current ?? {});
      await client.patchDaemonConfig({
        providers: {
          [provider]: {
            command,
            env: {
              ...(!override.command && !override.env?.OPENCODE_DB
                ? environmentDefaults
                : undefined),
              ...override.env,
              PATH: [runtimePath, process.env.PATH ?? ""].join(path.delimiter),
            },
          },
        },
      });
    },
    close: () => client.close(),
  };
}
