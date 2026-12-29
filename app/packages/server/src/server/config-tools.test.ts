// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";

import { DaemonConfigBrowserToolsPolicy } from "./browser-tools/policy.js";
import { loadConfig, resolveReloadableConfig } from "./config.js";
import { DaemonConfigStore } from "./daemon-config-store.js";
import { loadPersistedConfig } from "./persisted-config.js";
import { resolveDaemonToolsFromConfigOptions } from "./tools-config.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const roots: string[] = [];

async function createAmbleHome(config: unknown): Promise<string> {
  const root = await createTempDir("paseo-config-tools-", { cleanup: "manual" });
  roots.push(root);
  const paseoHome = path.join(root, ".paseo");
  await mkdir(paseoHome, { recursive: true });
  await writeFile(path.join(paseoHome, "config.json"), JSON.stringify(config, null, 2));
  return paseoHome;
}

describe("daemon.tools config resolution and backward compatibility", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
  });

  test("defaults tools.enabled to true and browser group to false on fresh installs", async () => {
    const home = await createAmbleHome({ version: 1 });
    const config = loadConfig(home, { env: {} });

    expect(config.tools).toEqual({
      enabled: true,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: true,
        schedules: true,
        changeRequests: true,
        browser: false,
      },
    });
    expect(config.mcpInjectIntoAgents).toBe(true);
    expect(config.browserToolsEnabled).toBe(false);
  });

  test("reads explicit daemon.tools config including individual group overrides", async () => {
    const home = await createAmbleHome({
      version: 1,
      daemon: {
        tools: {
          enabled: true,
          groups: {
            bots: true,
            publishing: true,
            remoteDesktop: true,
            crossHost: true,
            genui: true,
            amble: true,
            orchestration: false,
            schedules: false,
            changeRequests: true,
            browser: true,
          },
        },
      },
    });
    const config = loadConfig(home, { env: {} });

    expect(config.tools).toEqual({
      enabled: true,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: false,
        schedules: false,
        changeRequests: true,
        browser: true,
      },
    });
    expect(config.browserToolsEnabled).toBe(true);
  });

  test("falls back to legacy daemon.mcp.enabled and daemon.mcp.injectIntoAgents when daemon.tools is absent", async () => {
    const disabledMcpHome = await createAmbleHome({
      version: 1,
      daemon: { mcp: { enabled: false } },
    });
    expect(loadConfig(disabledMcpHome, { env: {} }).tools?.enabled).toBe(false);

    const disabledInjectHome = await createAmbleHome({
      version: 1,
      daemon: { mcp: { enabled: true, injectIntoAgents: false } },
    });
    expect(loadConfig(disabledInjectHome, { env: {} }).tools?.enabled).toBe(false);

    const enabledInjectHome = await createAmbleHome({
      version: 1,
      daemon: { mcp: { enabled: true, injectIntoAgents: true } },
    });
    expect(loadConfig(enabledInjectHome, { env: {} }).tools?.enabled).toBe(true);
  });

  test("falls back to legacy daemon.browserTools.enabled when daemon.tools.groups.browser is absent", async () => {
    const home = await createAmbleHome({
      version: 1,
      daemon: { browserTools: { enabled: true } },
    });
    const config = loadConfig(home, { env: {} });

    expect(config.tools).toEqual({
      enabled: true,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: true,
        schedules: true,
        changeRequests: true,
        browser: true,
      },
    });
    expect(config.browserToolsEnabled).toBe(true);
  });

  test("prefers explicit daemon.tools over legacy daemon.mcp and daemon.browserTools fields", async () => {
    const home = await createAmbleHome({
      version: 1,
      daemon: {
        mcp: { enabled: false, injectIntoAgents: false },
        browserTools: { enabled: true },
        tools: {
          enabled: true,
          groups: { browser: false },
        },
      },
    });
    const config = loadConfig(home, { env: {} });

    expect(config.tools).toEqual({
      enabled: true,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: true,
        schedules: true,
        changeRequests: true,
        browser: false,
      },
    });
    expect(config.browserToolsEnabled).toBe(false);
  });

  test("preserves legacy CLI override flags (--no-mcp, --no-inject-mcp)", async () => {
    const home = await createAmbleHome({
      version: 1,
      daemon: { tools: { enabled: true } },
    });

    expect(loadConfig(home, { env: {}, cli: { mcpEnabled: false } }).tools?.enabled).toBe(false);
    expect(loadConfig(home, { env: {}, cli: { mcpInjectIntoAgents: false } }).tools?.enabled).toBe(
      false,
    );
  });

  test("DaemonConfigStore patches tools, preserves group choices across master off/on, and syncs legacy fields", async () => {
    const home = await createAmbleHome({ version: 1 });
    const store = new DaemonConfigStore(home, {
      relay: { enabled: false },
      tools: {
        enabled: true,
        groups: {
          bots: true,
          publishing: true,
          remoteDesktop: true,
          crossHost: true,
          genui: true,
          amble: true,
          orchestration: true,
          schedules: true,
          changeRequests: true,
          browser: false,
        },
      },
      mcp: { enabled: true, injectIntoAgents: true },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
    });
    const browserPolicy = new DaemonConfigBrowserToolsPolicy(store);

    expect(browserPolicy.isEnabled()).toBe(false);

    await store.patch({ tools: { groups: { browser: true, schedules: false } } });
    expect(store.get().tools).toEqual({
      enabled: true,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: true,
        schedules: false,
        changeRequests: true,
        browser: true,
      },
    });
    expect(store.get().browserTools.enabled).toBe(true);
    expect(browserPolicy.isEnabled()).toBe(true);

    // Turning master switch off disables browser policy while preserving saved group selections.
    await store.patch({ tools: { enabled: false } });
    expect(store.get().tools).toEqual({
      enabled: false,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: true,
        schedules: false,
        changeRequests: true,
        browser: true,
      },
    });
    expect(store.get().mcp.injectIntoAgents).toBe(false);
    expect(browserPolicy.isEnabled()).toBe(false);

    // Turning master switch back on restores saved group selections.
    await store.patch({ tools: { enabled: true } });
    expect(store.get().tools?.groups).toEqual({
      bots: true,
      publishing: true,
      remoteDesktop: true,
      crossHost: true,
      genui: true,
      amble: true,
      orchestration: true,
      schedules: false,
      changeRequests: true,
      browser: true,
    });
    expect(store.get().mcp.injectIntoAgents).toBe(true);
    expect(browserPolicy.isEnabled()).toBe(true);
    expect(loadPersistedConfig(home).daemon?.tools).toEqual({
      enabled: true,
      groups: {
        schedules: false,
        browser: true,
      },
    });
  });

  test("legacy patches update tools and live reload applies daemon.tools changes without restart", async () => {
    const home = await createAmbleHome({ version: 1 });
    const toMutable = (persisted: ReturnType<typeof loadPersistedConfig>) => {
      const reloaded = resolveReloadableConfig(persisted, { env: {} });
      const tools = resolveDaemonToolsFromConfigOptions({
        tools: reloaded.tools,
        mcpEnabled: reloaded.mcpEnabled,
        mcpInjectIntoAgents: reloaded.mcpInjectIntoAgents,
        browserToolsEnabled: reloaded.browserToolsEnabled,
      });
      return {
        mutable: {
          relay: { enabled: false },
          tools,
          mcp: { enabled: reloaded.mcpEnabled ?? true, injectIntoAgents: tools.enabled },
          browserTools: { enabled: tools.groups.browser },
          providers: {},
          metadataGeneration: { providers: [] },
          autoArchiveAfterMerge: false,
          enableTerminalAgentHooks: false,
          appendSystemPrompt: "",
        },
        overrideControlledPaths: reloaded.overrideControlledPaths,
      };
    };
    const initial = loadPersistedConfig(home);
    const store = new DaemonConfigStore(home, toMutable(initial).mutable, undefined, {
      startupPersisted: initial,
      reloadSource: { resolve: toMutable },
    });

    await store.patch({ mcp: { injectIntoAgents: false }, browserTools: { enabled: true } });
    expect(store.get().tools).toEqual({
      enabled: false,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: true,
        schedules: true,
        changeRequests: true,
        browser: true,
      },
    });

    await store.patch({ tools: { enabled: false, groups: { browser: true } } });
    const persistedAfterPatch = loadPersistedConfig(home);
    await writeFile(
      path.join(home, "config.json"),
      JSON.stringify({
        ...persistedAfterPatch,
        daemon: {
          ...persistedAfterPatch.daemon,
          tools: {
            enabled: true,
            groups: { orchestration: false, schedules: true, changeRequests: false, browser: true },
          },
        },
      }),
    );

    const reloadResult = await store.reload();
    expect(reloadResult.restartRequiredPaths).toEqual([]);
    expect(reloadResult.appliedPaths).toEqual([
      "daemon.tools.enabled",
      "daemon.tools.groups.changeRequests",
      "daemon.tools.groups.orchestration",
    ]);
    expect(store.get().tools).toEqual({
      enabled: true,
      groups: {
        bots: true,
        publishing: true,
        remoteDesktop: true,
        crossHost: true,
        genui: true,
        amble: true,
        orchestration: false,
        schedules: true,
        changeRequests: false,
        browser: true,
      },
    });
  });
});

test("persists each new tool switch, preserves its neighbors and reloads it", async () => {
  const home = await createAmbleHome({ version: 1 });
  const store = new DaemonConfigStore(home, {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
  });
  for (const group of [
    "bots",
    "publishing",
    "remoteDesktop",
    "crossHost",
    "genui",
    "amble",
  ] as const) {
    await store.patch({ tools: { groups: { [group]: false } } });
    expect(store.get().tools?.groups?.[group]).toBe(false);
    expect(loadPersistedConfig(home).daemon?.tools?.groups?.[group]).toBe(false);
    expect(loadConfig(home, { env: {} }).tools?.groups[group]).toBe(false);
  }
  await store.patch({ tools: { enabled: false } });
  await store.patch({ tools: { enabled: true } });
  expect(store.get().tools?.groups?.bots).toBe(false);
  expect(store.get().tools?.groups?.browser).toBe(false);
});
