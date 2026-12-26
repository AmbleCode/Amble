import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore } from "../daemon-config-store.js";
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

/** A plugin that records what each activation can see of the connected Linear account. */
async function readingPlugin(id: string, directory: string, log: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "paseo-plugin.json"), JSON.stringify({ id }));
  await writeFile(
    path.join(directory, "index.server.ts"),
    `import { appendFileSync } from "node:fs";
export default function contribute(server: any) {
  const one = server.integrations.read("linear");
  const listed = server.integrations.list().find((entry: any) => entry.provider === "linear");
  appendFileSync(${JSON.stringify(log)}, JSON.stringify({ one, listed }) + "\\n");
  return () => {};
}`,
  );
}

const NOT_CONNECTED = { status: "missing", provider: "linear" };
const CONNECTED = { status: "connected", provider: "linear", credential: "throwaway-test-value" };

/** Two installed plugins on a computer with one connected account, made up for this test. */
async function computer() {
  const home = await temporary("plugin-accounts-home-");
  const logs = await temporary("plugin-accounts-logs-");
  const sources = await temporary("plugin-accounts-sources-");
  await mkdir(path.join(home, "integrations"), { recursive: true });
  await writeFile(
    path.join(home, "integrations", "linear.json"),
    JSON.stringify({ apiKey: CONNECTED.credential }),
  );
  const log = (id: string) => path.join(logs, `${id}.log`);
  const plugins: Record<string, { source: "directory"; path: string }> = {};
  for (const id of ["asked", "other"]) {
    await readingPlugin(id, path.join(sources, id), log(id));
    plugins[id] = { source: "directory", path: path.join(sources, id) };
  }
  await writeFile(path.join(home, "config.json"), JSON.stringify({ version: 1, plugins }));

  const boot = async () => {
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
    const host = new PluginService(pino({ level: "silent" }), store, "0.4.0", {
      foundationVersion: "0.4.0",
      settingsDirectory: path.join(home, "plugin-settings"),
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
                  serverId: "plugin-accounts",
                  hostname: "plugin-accounts",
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
    return host;
  };
  /** What each activation of a plugin saw, oldest first. */
  const seen = async (id: string) =>
    (await readFile(log(id), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  const access = async (host: PluginService) =>
    Object.fromEntries(
      (await host.listPlugins()).map(({ id, connectedAccounts }) => [id, connectedAccounts]),
    );

  return { home, sources, boot, seen, access };
}

const refused = { one: NOT_CONNECTED, listed: NOT_CONNECTED };
const allowed = { one: CONNECTED, listed: CONNECTED };

describe("a plugin's access to connected accounts", () => {
  it("is off until the owner allows that plugin, and off again when withdrawn", async () => {
    const { boot, seen, access } = await computer();
    const host = await boot();
    expect(await access(host)).toEqual({ asked: false, other: false });
    expect(await seen("asked")).toEqual([refused]);

    await host.setConnectedAccounts("asked", true);
    expect(await access(host)).toEqual({ asked: true, other: false });
    expect(await seen("asked")).toEqual([refused, allowed]);

    await host.setConnectedAccounts("asked", false);
    expect(await access(host)).toEqual({ asked: false, other: false });
    expect(await seen("asked")).toEqual([refused, allowed, refused]);
    expect(await seen("other")).toEqual([refused]);
  });

  it("is remembered when the host restarts", async () => {
    const { boot, seen } = await computer();
    const first = await boot();
    await first.setConnectedAccounts("asked", true);
    await first.stopAllPlugins();

    const second = await boot();
    expect((await seen("asked")).at(-1)).toEqual(allowed);
    expect((await seen("other")).at(-1)).toEqual(refused);

    await second.setConnectedAccounts("asked", false);
    await second.stopAllPlugins();
    await boot();
    expect((await seen("asked")).at(-1)).toEqual(refused);
  });

  it("does not pass to a later install under the same name", async () => {
    const { sources, boot, seen } = await computer();
    const host = await boot();
    await host.setConnectedAccounts("asked", true);

    await host.removePlugin("asked");
    await host.installDirectory({ path: path.join(sources, "asked") });

    expect((await seen("asked")).at(-1)).toEqual(refused);
  });
});
