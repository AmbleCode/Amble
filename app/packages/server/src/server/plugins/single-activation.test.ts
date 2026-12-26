import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore } from "../daemon-config-store.js";
import { PluginService } from "./index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

/** A plugin that records every time the host activates it. */
async function countingPlugin(id: string): Promise<{ directory: string; log: string }> {
  const directory = await createTempDir("single-activation-plugin-", { cleanup: "manual" });
  roots.push(directory);
  const log = path.join(directory, "activations.log");
  await writeFile(path.join(directory, "paseo-plugin.json"), JSON.stringify({ id }));
  await writeFile(
    path.join(directory, "index.server.ts"),
    `import { appendFileSync } from "node:fs";
export default function contribute() {
  appendFileSync(${JSON.stringify(log)}, "x");
  return () => {};
}`,
  );
  return { directory, log };
}

const activations = async (log: string): Promise<number> =>
  (await readFile(log, "utf8").catch(() => "")).length;

async function service(plugins: Record<string, { source: "directory"; path: string }>) {
  const home = await createTempDir("single-activation-home-", { cleanup: "manual" });
  roots.push(home);
  const store = new DaemonConfigStore(home, {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    pluginsEnabled: true,
    plugins,
  });
  const created = new PluginService(pino({ level: "silent" }), store, "0.4.0", {
    settingsDirectory: path.join(home, "plugin-settings"),
  });
  created.bindPaseoSessionHost({
    async attachPluginSocket(_pluginId, socket) {
      const closed = new Promise<void>((resolve) => socket.once("close", resolve));
      socket.on("message", (data) => {
        if (typeof data !== "string" || JSON.parse(data).type !== "hello") return;
        socket.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "server_info",
                serverId: "single-activation",
                hostname: "single-activation",
                version: "0.4.0",
                features: {},
              },
            },
          }),
        );
      });
      return { closed };
    },
  });
  return created;
}

describe("a plugin is activated once", () => {
  it("concurrent service starts share one start and one activation", async () => {
    const { directory, log } = await countingPlugin("once");
    const host = await service({ once: { source: "directory", path: directory } });
    try {
      const first = host.start();
      // The second caller used to return at once, before the plugin was running.
      await host.start();
      await first;
      expect((await host.listPlugins()).map(({ id, status }) => [id, status])).toEqual([
        ["once", "running"],
      ]);
      expect(await activations(log)).toBe(1);
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("a second start request while the plugin is loading joins it", async () => {
    const { directory, log } = await countingPlugin("joined");
    const host = await service({});
    try {
      await host.start();
      const runtime = (host as unknown as { runtime: PluginRuntimePort }).runtime;
      const results = await Promise.allSettled([
        runtime.startPlugin("joined", directory, () => true),
        runtime.startPlugin("joined", directory, () => true),
      ]);
      expect(results.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await activations(log)).toBe(1);
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("still refuses to start a plugin that is already running", async () => {
    const { directory, log } = await countingPlugin("running");
    const host = await service({});
    try {
      await host.start();
      const runtime = (host as unknown as { runtime: PluginRuntimePort }).runtime;
      await runtime.startPlugin("running", directory, () => true);
      await expect(runtime.startPlugin("running", directory, () => true)).rejects.toThrow(
        "Plugin is already running: running",
      );
      expect(await activations(log)).toBe(1);
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("a failed activation can be retried instead of poisoning later starts", async () => {
    const { directory, log } = await countingPlugin("retry");
    const host = await service({});
    try {
      await host.start();
      const runtime = (host as unknown as { runtime: PluginRuntimePort }).runtime;
      await expect(runtime.startPlugin("retry", directory, () => false)).rejects.toThrow(
        "Plugin start cancelled: retry",
      );
      // The build is cancelled before the plugin's server code runs (d1881df385), so the
      // cancelled start leaves no activation behind and the retry activates it exactly once.
      expect(await activations(log)).toBe(0);
      await runtime.startPlugin("retry", directory, () => true);
      expect(await activations(log)).toBe(1);
    } finally {
      await host.stopAllPlugins();
    }
  });
});

interface PluginRuntimePort {
  startPlugin(pluginId: string, path: string, canPublish: () => boolean): Promise<void>;
}
