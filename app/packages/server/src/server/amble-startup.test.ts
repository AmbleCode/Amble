import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pino from "pino";
import { expect, test } from "vitest";
import { createPaseoDaemon } from "./bootstrap.js";
import { resolvePaseoHome } from "./paseo-home.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";

test("Amble daemon starts and closes its loopback listener without changing adjacent data of another install", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-startup-"));
  let daemon: Awaited<ReturnType<typeof createPaseoDaemon>> | undefined;
  try {
    const upstream = path.join(root, ".paseo");
    const staticDir = path.join(root, "static");
    await mkdir(upstream);
    await mkdir(staticDir);
    const sentinel = path.join(upstream, "config.json");
    await writeFile(sentinel, "existing installation", "utf8");
    const paseoHome = resolvePaseoHome({ PASEO_HOME: path.join(root, ".amble") });
    daemon = await createPaseoDaemon(
      {
        listen: "127.0.0.1:0",
        paseoHome,
        agentStoragePath: path.join(paseoHome, "agents"),
        staticDir,
        hostnames: true,
        corsAllowedOrigins: [],
        mcpEnabled: false,
        mcpDebug: false,
        agentClients: createTestAgentClients(),
        relayEnabled: false,
        relayEndpoint: "disabled.invalid:443",
        appBaseUrl: "https://disabled.invalid",
        voiceLlmProvider: null,
        voiceLlmProviderExplicit: false,
        pluginsEnabled: false,
      },
      pino({ level: "silent" }),
    );
    await daemon.start();
    const target = daemon.getListenTarget();
    expect(target?.type).toBe("tcp");
    if (!target || target.type !== "tcp") throw new Error("Expected loopback TCP listener");
    const statusUrl = `http://127.0.0.1:${target.port}/api/status`;
    expect((await fetch(statusUrl, { signal: AbortSignal.timeout(5000) })).status).toBe(200);
    await daemon.stop();
    daemon = undefined;
    await expect(fetch(statusUrl, { signal: AbortSignal.timeout(5000) })).rejects.toThrow();
    expect(await readFile(sentinel, "utf8")).toBe("existing installation");
  } finally {
    await daemon?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
  // Add-ons are always on, so a dev checkout compiles all built-in plugins at startup:
  // measured ~44s on this Windows host. The guard here is listener lifecycle and adjacent
  // data safety, not startup speed.
}, 120000);
