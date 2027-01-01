// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// A built-in tunnel for the Connector, driven by a fake provider: nothing reaches the internet.
import { request } from "node:http";
import pino from "pino";
import { describe, expect, test } from "vitest";
import type { TunnelEvent, TunnelTarget } from "@getpaseo/plugin/server";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { TunnelManager } from "../../../../server/tunnels/manager.js";
import { createConnectorListenerApp } from "./local-listener.js";
import { ExternalConnectorService } from "./service.js";
import { createExternalConnectorStore } from "./store.js";
import { createConnectorTunnel } from "./tunnel.js";

const logger = pino({ level: "silent" });
const CONNECTOR = "/api/external-bots/connector";
const TUNNEL_HOST = "amble-fake.invalid";
const OWN = "https://own.invalid";

function fakeProvider(id = "tailscale-funnel") {
  const opened: Array<{ target: TunnelTarget; report(event: TunnelEvent): void; closed: boolean }> =
    [];
  return {
    opened,
    provider: {
      id,
      pluginId: "fake",
      label: "Fake",
      status: async () => ({ status: "available" as const }),
      open(_id: string, target: TunnelTarget, callbacks: { onEvent(event: TunnelEvent): void }) {
        const entry = { target, report: callbacks.onEvent, closed: false };
        opened.push(entry);
        return {
          close: async () => {
            entry.closed = true;
          },
        };
      },
    },
  };
}

function send(port: number, path: string, headers: Record<string, string> = {}) {
  return new Promise<number>((resolve, reject) => {
    const outgoing = request(
      { host: "127.0.0.1", port, method: "POST", path, headers },
      (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode ?? 0));
      },
    );
    outgoing.on("error", reject);
    outgoing.end("{}");
  });
}

async function createService(directory: string, tunnels: TunnelManager) {
  let service: ExternalConnectorService | undefined;
  service = new ExternalConnectorService({
    directory,
    logger,
    autoProcessDeliveries: false,
    tunnel: createConnectorTunnel({
      tunnels,
      handler: createConnectorListenerApp(() => service),
      logger,
    }),
  });
  await service.start();
  return service;
}

describe("Connector built-in tunnel", () => {
  test("opens only when chosen and turned on, serving Connector routes with sign-in", async () => {
    const directory = await createTempDir("connector-tunnel-");
    const tunnels = new TunnelManager();
    const fake = fakeProvider();
    tunnels.registerProvider(fake.provider);
    const service = await createService(directory, tunnels);
    try {
      expect(fake.opened).toHaveLength(0);
      await service.configure({ enabled: false, tunnelProviderId: "tailscale-funnel" });
      expect(fake.opened).toHaveLength(0);

      await service.configure({ enabled: true, tunnelProviderId: "tailscale-funnel" });
      expect(fake.opened).toHaveLength(1);
      expect((await service.status()).connectorUrl).toBeNull();
      const [tunnel] = fake.opened;
      tunnel!.report({ type: "ready", url: `https://${TUNNEL_HOST}`, stability: "ephemeral" });

      const status = await service.status();
      expect(status.connectorUrl).toBe(`https://${TUNNEL_HOST}${CONNECTOR}`);
      expect(status.oauth?.authorizationServer).toContain(`https://${TUNNEL_HOST}/`);
      expect(service.publicHostname()).toBe(TUNNEL_HOST);

      const { port } = tunnel!.target;
      expect(await send(port, CONNECTOR, { host: TUNNEL_HOST })).toBe(401);
      expect(await send(port, "/api/status", { host: TUNNEL_HOST })).toBe(404);
      expect(await send(port, "/mcp", { host: TUNNEL_HOST })).toBe(404);
      expect(await send(port, CONNECTOR, { host: "evil.invalid" })).toBe(403);

      await service.configure({ enabled: false });
      expect(tunnel!.closed).toBe(true);
      await expect(send(port, CONNECTOR)).rejects.toThrow();
    } finally {
      await service.dispose();
      await removeTempDir(directory);
    }
  });

  test("keeps the choice across restarts, and the owner's own address replaces it", async () => {
    const directory = await createTempDir("connector-tunnel-");
    const tunnels = new TunnelManager();
    const fake = fakeProvider();
    const first = await createService(directory, tunnels);
    // Provider plugins register after the Connector starts.
    await first.configure({ enabled: true, tunnelProviderId: "tailscale-funnel" });
    expect((await first.status()).tunnel?.state).toBe("error");
    await first.dispose();

    const second = await createService(directory, tunnels);
    try {
      tunnels.registerProvider(fake.provider);
      await expect.poll(() => fake.opened.length, { timeout: 10_000 }).toBe(1);

      await second.configure({ enabled: true, publicBaseUrl: OWN });
      expect(fake.opened[0]!.closed).toBe(true);
      const status = await second.status();
      expect(status.tunnelProviderId).toBeNull();
      expect(status.connectorUrl).toBe(`${OWN}${CONNECTOR}`);
    } finally {
      await second.dispose();
      await removeTempDir(directory);
    }
  });

  test("never opens Cloudflare, including a choice saved before it was disabled", async () => {
    const directory = await createTempDir("connector-tunnel-");
    const tunnels = new TunnelManager();
    const fake = fakeProvider("cloudflared");
    tunnels.registerProvider(fake.provider);
    const first = await createService(directory, tunnels);
    await expect(
      first.configure({ enabled: true, tunnelProviderId: "cloudflared" }),
    ).rejects.toThrow("This tunnel is not available");
    await expect(
      first.configure({ enabled: false, tunnelProviderId: "cloudflared" }),
    ).rejects.toThrow("This tunnel is not available");
    await first.configure({ enabled: true, publicBaseUrl: OWN });
    await first.dispose();
    const store = createExternalConnectorStore(directory);
    const saved = await store.load();
    saved.settings.tunnelProviderId = "cloudflared";
    await store.save(saved);

    const second = await createService(directory, tunnels);
    try {
      expect((await second.status()).connectorUrl).toBeNull();
      await expect(second.configure({ enabled: true })).rejects.toThrow(
        "This tunnel is not available",
      );
      await second.configure({ enabled: false });
      expect((await second.status()).enabled).toBe(false);
      expect(fake.opened).toHaveLength(0);
    } finally {
      await second.dispose();
      await removeTempDir(directory);
    }
  });
});
