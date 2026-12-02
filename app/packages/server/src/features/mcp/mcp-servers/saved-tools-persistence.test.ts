import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { createDaemonTestContext } from "../../../server/test-utils/daemon-test-context.js";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { loadPersistedConfig } from "../../../server/persisted-config.js";
import { ConnectorAccountStore } from "../../connections/connectors/store.js";
import { ConnectorsService, managedServerName } from "../../connections/connectors/service.js";
import { applyMcpRegistryWrite, type McpRegistryWrite } from "./index.js";

const tool = { type: "stdio" as const, command: "never-executed" };
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function openStore() {
  const home = mkdtempSync(path.join(tmpdir(), "amble-saved-tools-"));
  dirs.push(home);
  const store = new DaemonConfigStore(home, {
    relay: { enabled: true },
    mcp: { injectIntoAgents: false },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
  });
  return { home, store };
}

/** The wiring the host settings session and the connector catalogue use. */
function save(store: DaemonConfigStore, write: McpRegistryWrite) {
  return applyMcpRegistryWrite({
    current: store.get().mcp?.servers ?? {},
    write,
    persist: (resolved) => void store.patchSync({ mcp: { ...resolved } }),
  });
}

const listed = (store: DaemonConfigStore) => Object.keys(store.get().mcp?.servers ?? {}).sort();
const onDisk = (home: string) =>
  Object.keys(loadPersistedConfig(home).daemon?.mcp?.servers ?? {}).sort();

/** Lets a queued write start, so it is between reading the file and committing. */
async function whileWriting() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("saved tools", () => {
  test("a real host keeps other tools on save and removes only the named one", async () => {
    const ctx = await createDaemonTestContext({ pluginsEnabled: false, mcpEnabled: false });
    const names = async () =>
      (await ctx.client.listMcpRegistry()).servers.map((server) => server.name).sort();
    try {
      await ctx.client.setMcpRegistry({
        servers: {
          first: {
            type: "http",
            url: "http://127.0.0.1:1/mcp",
            headers: { Authorization: "fixture-private-auth" },
          },
        },
      });
      await ctx.client.setMcpRegistry({ servers: { second: tool } });
      expect(await names()).toEqual(["first", "second"]);
      expect(onDisk(ctx.daemon.paseoHome)).toEqual(["first", "second"]);

      // Editing one tool leaves the other, and its secret, as they were.
      await ctx.client.setMcpRegistry({ servers: { second: { ...tool, command: "edited" } } });
      expect(await names()).toEqual(["first", "second"]);
      expect(loadPersistedConfig(ctx.daemon.paseoHome).daemon?.mcp?.servers?.first).toMatchObject({
        headers: { Authorization: "fixture-private-auth" },
      });

      const removed = await ctx.client.setMcpRegistry({ removeServers: ["second"] });
      expect(removed.ok).toBe(true);
      expect(await names()).toEqual(["first"]);
      expect(onDisk(ctx.daemon.paseoHome)).toEqual(["first"]);

      await ctx.client.setMcpRegistry({ removeServers: ["first"] });
      expect(await names()).toEqual([]);
      expect(onDisk(ctx.daemon.paseoHome)).toEqual([]);
    } finally {
      await ctx.cleanup();
    }
  });

  test("connecting and disconnecting a connector leaves the other saved tools", async () => {
    const { home, store } = openStore();
    save(store, { servers: { mine: tool } });
    const connectors = new ConnectorsService({
      accounts: new ConnectorAccountStore(path.join(home, "connectors", "accounts.json")),
      registry: {
        read: () => store.get().mcp?.servers ?? {},
        write: (write) => save(store, write),
      },
      fetch: async () => ({ ok: true, status: 200 }),
    });
    const managed = managedServerName("github");

    await connectors.connect({ connectorId: "github", key: "ghp_fixture" });
    expect(listed(store)).toEqual([managed, "mine"].sort());
    expect(onDisk(home)).toEqual([managed, "mine"].sort());

    await connectors.disconnect("github");
    expect(listed(store)).toEqual(["mine"]);
    expect(onDisk(home)).toEqual(["mine"]);
  });

  test("a save made while an earlier configuration write is in progress is kept", async () => {
    const { home, store } = openStore();
    const earlier = store.patch({ appendSystemPrompt: "written at startup" });
    await whileWriting();
    save(store, { servers: { mine: tool } });
    await earlier;

    expect(listed(store)).toEqual(["mine"]);
    expect(onDisk(home)).toEqual(["mine"]);
    // The earlier write is kept too.
    expect(store.get().appendSystemPrompt).toBe("written at startup");
    expect(loadPersistedConfig(home).daemon?.appendSystemPrompt).toBe("written at startup");
  });

  test("a save made while a configuration reload is moving listeners is kept", async () => {
    let release = () => {};
    const moving = new Promise<void>((resolve) => (release = resolve));
    const initial = {
      relay: { enabled: true },
      mcp: { injectIntoAgents: false },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    };
    const home = mkdtempSync(path.join(tmpdir(), "amble-saved-tools-"));
    dirs.push(home);
    const store = new DaemonConfigStore(home, initial, undefined, {
      reloadSource: {
        resolve: (persisted) => ({
          mutable: {
            ...initial,
            mcp: { injectIntoAgents: false, servers: persisted.daemon?.mcp?.servers },
          },
          overrideControlledPaths: [],
        }),
      },
    });
    let started = () => {};
    const reached = new Promise<void>((resolve) => (started = resolve));
    store.attachListeners({
      apply: async () => {
        started();
        await moving;
        return { applied: false, restartRequired: false };
      },
    } as unknown as Parameters<DaemonConfigStore["attachListeners"]>[0]);

    const reload = store.reload();
    await reached;
    save(store, { servers: { mine: tool } });
    release();
    await reload;

    expect(listed(store)).toEqual(["mine"]);
    expect(onDisk(home)).toEqual(["mine"]);
  });

  test("a removal made while an earlier configuration write is in progress stays removed", async () => {
    const { home, store } = openStore();
    save(store, { servers: { kept: tool, removed: tool } });
    const earlier = store.patch({ appendSystemPrompt: "written at startup" });
    await whileWriting();
    save(store, { removeServers: ["removed"] });
    await earlier;

    expect(listed(store)).toEqual(["kept"]);
    expect(onDisk(home)).toEqual(["kept"]);
  });
});
