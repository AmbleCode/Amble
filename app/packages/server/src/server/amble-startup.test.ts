import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { expect, test } from "vitest";
import { createAmbleDaemon } from "./bootstrap.js";
import { resolveAmbleHome } from "./amble-home-compat.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

test("Amble daemon starts and closes its loopback listener without changing adjacent data of another install", async () => {
  const root = await createTempDir("amble-startup-", { cleanup: "manual" });
  let daemon: Awaited<ReturnType<typeof createAmbleDaemon>> | undefined;
  try {
    const upstream = path.join(root, ".amble");
    const staticDir = path.join(root, "static");
    await mkdir(upstream);
    await mkdir(staticDir);
    const sentinel = path.join(upstream, "config.json");
    await writeFile(sentinel, "existing installation", "utf8");
    const ambleHome = resolveAmbleHome({ AMBLE_HOME: path.join(root, ".amble") });
    daemon = await createAmbleDaemon(
      {
        listen: "127.0.0.1:0",
        ambleHome,
        agentStoragePath: path.join(ambleHome, "agents"),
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
    await removeTempDir(root);
  }
  // Add-ons are always on, so a dev checkout compiles all built-in plugins at startup:
  // measured ~44s on this Windows host. The guard here is listener lifecycle and adjacent
  // data safety, not startup speed.
}, 120000);
