import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore } from "../daemon-config-store.js";
import { BundledAddonLoader } from "./builtin/addons.js";
import { PluginService } from "./index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const roots: string[] = [];
const hosts: PluginService[] = [];
afterEach(async () => {
  await Promise.all(hosts.splice(0).map((host) => host.stopAllPlugins()));
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function temporary(prefix: string): Promise<string> {
  const directory = await createTempDir(prefix, { cleanup: "manual" });
  roots.push(directory);
  return directory;
}

/** A plugin that records every time the host activates it. */
async function countingPlugin(id: string, directory: string, log: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "paseo-plugin.json"), JSON.stringify({ id }));
  await writeFile(
    path.join(directory, "index.server.ts"),
    `import { appendFileSync } from "node:fs";
export default function contribute() {
  appendFileSync(${JSON.stringify(log)}, "x");
  return () => {};
}`,
  );
}

const activations = async (log: string): Promise<number> =>
  (await readFile(log, "utf8").catch(() => "")).length;

/** One third-party plugin, one add-on from Amble's installer and one shipped with the app. */
async function computer(saved: { pluginsEnabled?: boolean } = {}) {
  const home = await temporary("plugin-switch-home-");
  const logs = await temporary("plugin-switch-logs-");
  const bundled = await temporary("plugin-switch-bundled-");
  const outside = path.join(await temporary("plugin-switch-third-"), "third");
  const installed = path.join(home, "addons", "installed-0.2.0-0a1b2c3d");
  const log = (id: string) => path.join(logs, `${id}.log`);
  await countingPlugin("third", outside, log("third"));
  await countingPlugin("installed", installed, log("installed"));
  await countingPlugin("shipped", path.join(bundled, "shipped"), log("shipped"));
  const plugins = {
    third: { source: "directory" as const, path: outside },
    installed: { source: "directory" as const, path: installed },
  };
  await writeFile(
    path.join(home, "config.json"),
    JSON.stringify({ version: 1, ...saved, plugins }),
  );

  const boot = async (pluginsEnabled: boolean) => {
    const store = new DaemonConfigStore(home, {
      mcp: { injectIntoAgents: true },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      pluginsEnabled,
      plugins,
    });
    const host = new PluginService(pino({ level: "silent" }), store, "0.4.0", {
      foundationVersion: "0.4.0",
      settingsDirectory: path.join(home, "plugin-settings"),
      bundledAddons: new BundledAddonLoader(bundled, null),
      home,
    });
    host.bindPaseoSessionHost({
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
                  serverId: "plugin-switch",
                  hostname: "plugin-switch",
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
    hosts.push(host);
    await host.start();
    return { host, store };
  };
  const statuses = async (host: PluginService) =>
    Object.fromEntries((await host.listPlugins()).map(({ id, status }) => [id, status]));

  return { home, boot, log, statuses };
}

/** Resolves once the starts and stops the switch queued have finished. */
const settled = (host: PluginService): Promise<unknown> =>
  (host as unknown as { enqueue(task: () => Promise<void>): Promise<unknown> }).enqueue(
    async () => {},
  );

const ALL_RUNNING = { third: "running", installed: "running", shipped: "running" };
const THIRD_PARTY_OFF = { third: "disabled", installed: "running", shipped: "running" };

describe("the per-computer plugin switch", () => {
  it("is on when nothing is saved", async () => {
    const { boot, statuses } = await computer();
    const { host } = await boot(true);

    expect(await statuses(host)).toEqual(ALL_RUNNING);
  });

  it("stops only third-party plugins when off and restarts them when on", async () => {
    const { boot, log, statuses } = await computer();
    const { host, store } = await boot(true);

    await store.patch({ pluginsEnabled: false });
    await settled(host);
    expect(await statuses(host)).toEqual(THIRD_PARTY_OFF);
    await expect(host.reloadPlugin("third")).rejects.toThrow("Plugins are globally disabled");

    await store.patch({ pluginsEnabled: true });
    await settled(host);
    expect(await statuses(host)).toEqual(ALL_RUNNING);
    expect(await activations(log("third"))).toBe(2);
    expect(await activations(log("installed"))).toBe(1);
    expect(await activations(log("shipped"))).toBe(1);
  });

  it("turns a value saved off before the switch returned back on, once", async () => {
    const { home, boot, log, statuses } = await computer({ pluginsEnabled: false });
    const first = await boot(false);

    expect(first.store.get().pluginsEnabled).toBe(true);
    expect(await statuses(first.host)).toEqual(ALL_RUNNING);
    expect(existsSync(path.join(home, "plugin-switch.json"))).toBe(true);

    await first.store.patch({ pluginsEnabled: false });
    await settled(first.host);
    expect(await statuses(first.host)).toEqual(THIRD_PARTY_OFF);
    await first.host.stopAllPlugins();

    const second = await boot(false);
    expect(second.store.get().pluginsEnabled).toBe(false);
    expect(await statuses(second.host)).toEqual(THIRD_PARTY_OFF);
    expect(await activations(log("third"))).toBe(1);
  });
});
