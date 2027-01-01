// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The tunnel the owner picks for the Connector. Follows the MCP Server tunnel (server/mcp-server,
// from getpaseo/paseo, Apache-2.0): the provider is handed a loopback listener of its own that
// serves only the Connector routes, never the daemon port.
import type { RequestListener } from "node:http";
import type { Logger } from "pino";
import type { TunnelExposure } from "@getpaseo/protocol/tunnels";
import type { TunnelManager } from "../../../../server/tunnels/manager.js";
import {
  closeListener,
  listenOnLoopback,
  type LoopbackListenerState,
} from "../../../../server/loopback-listener.js";

const EXPOSURE_ID = "amble-connector";

export interface ConnectorTunnelStatus {
  providerId: string;
  state: TunnelExposure["state"];
  url: string | null;
  error: string | null;
}

export interface ConnectorTunnel {
  /** Opens the tunnel through this provider, keeps it, or closes it when null. */
  reconcile(providerId: string | null): Promise<void>;
  status(): ConnectorTunnelStatus | null;
  /** The public HTTPS origin, once the provider has reported one. */
  origin(): string | null;
  close(): Promise<void>;
}

function httpsOrigin(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function createConnectorTunnel(options: {
  tunnels: Pick<TunnelManager, "expose" | "close" | "getExposure" | "subscribe">;
  /** Serves the Connector routes and nothing else. */
  handler: RequestListener;
  logger: Logger;
}): ConnectorTunnel {
  const { tunnels } = options;
  let listener: LoopbackListenerState = { kind: "stopped" };
  let wanted: string | null = null;
  let current: ConnectorTunnelStatus | null = null;
  let closed = false;
  let applying: Promise<void> = Promise.resolve();

  function track(exposure: TunnelExposure): void {
    if (exposure.providerId !== wanted) return;
    // TunnelManager drops an exposure once it ends, whether closed or failed.
    const ended = tunnels.getExposure(EXPOSURE_ID) === null;
    current = {
      providerId: exposure.providerId,
      state: exposure.state,
      url: ended ? null : exposure.url,
      error: exposure.error,
    };
  }

  async function shut(): Promise<void> {
    if (tunnels.getExposure(EXPOSURE_ID)) {
      await tunnels.close(EXPOSURE_ID).catch(() => undefined);
    }
    const open = listener;
    listener = { kind: "stopped" };
    await closeListener(open);
  }

  async function apply(): Promise<void> {
    const providerId = closed ? null : wanted;
    const exposure = tunnels.getExposure(EXPOSURE_ID);
    // One that reports an error stays open but may not recover, so applying again reopens it.
    if (providerId && exposure?.providerId === providerId && exposure.state !== "error") return;
    await shut();
    if (!providerId) {
      current = null;
      return;
    }
    current = { providerId, state: "connecting", url: null, error: null };
    try {
      listener = await listenOnLoopback(options.handler, 0);
      const opened = await tunnels.expose({
        id: EXPOSURE_ID,
        providerId,
        host: "127.0.0.1",
        port: listener.port,
        label: "Amble Connector",
        slug: "amble-connector",
        waitForReady: false,
      });
      // The provider may already have reported ready, which makes the returned snapshot stale.
      track(tunnels.getExposure(EXPOSURE_ID) ?? opened);
    } catch (error) {
      await shut();
      options.logger.warn({ err: error, providerId }, "Connector could not open its tunnel");
      // Provider plugins register late. A providers.changed event retries.
      current = {
        providerId,
        state: "error",
        url: null,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  function queue(): Promise<void> {
    applying = applying.then(apply).catch((error: unknown) => {
      options.logger.error({ err: error }, "Connector tunnel update failed");
    });
    return applying;
  }

  const unsubscribe = tunnels.subscribe((event) => {
    if (event.type === "providers.changed") {
      if (wanted) void queue();
      return;
    }
    if (event.exposure.id === EXPOSURE_ID) track(event.exposure);
  });

  return {
    reconcile(providerId) {
      if (closed) return applying;
      wanted = providerId;
      return queue();
    },
    status: () => current,
    origin: () => (current?.state === "error" ? null : httpsOrigin(current?.url ?? null)),
    close() {
      closed = true;
      unsubscribe();
      return queue();
    },
  };
}
