import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore } from "../daemon-config-store.js";
import { BundledAddonLoader } from "./builtin/addons.js";
import { PluginService } from "./index.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function setup(initial: Record<string, unknown> = {}) {
  const home = await mkdtemp(path.join(tmpdir(), "bundled-addons-home-"));
  const addons = await mkdtemp(path.join(tmpdir(), "bundled-addons-root-"));
  roots.push(home, addons);
  await mkdir(path.join(addons, "sample"));
  await writeFile(
    path.join(addons, "sample", "paseo-plugin.json"),
    JSON.stringify({ id: "sample" }),
  );
  const store = new DaemonConfigStore(home, {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    pluginsEnabled: true,
    plugins: initial as never,
  });
  const service = new PluginService(pino({ level: "silent" }), store, "0.0.0", {
    foundationVersion: "0.0.0",
    settingsDirectory: path.join(home, "plugin-settings"),
    bundledAddons: new BundledAddonLoader(addons, null),
  });
  const register = () =>
    (service as unknown as { registerBundledAddons(): Promise<void> }).registerBundledAddons();
  return { store, register, root: addons, directory: path.join(addons, "sample") };
}

describe("bundled add-on registration", () => {
  it("adds a valid, enabled directory entry for a bundled add-on", async () => {
    const { store, register, directory } = await setup();
    await register();
    expect(store.get().plugins?.sample).toEqual({
      source: "directory",
      enabled: true,
      path: directory,
    });
  });

  it("repoints a moved add-on and keeps the person's disabled choice", async () => {
    const { store, register, directory } = await setup({
      sample: { source: "directory", path: "C:/old/location", enabled: false },
    });
    await register();
    expect(store.get().plugins?.sample).toEqual({
      source: "directory",
      enabled: false,
      path: directory,
    });
  });

  it("drops a dangling entry for an add-on that no longer ships and the retired OmniRoute entry, and nothing else", async () => {
    const { store, register, root } = await setup({
      "amble-teams": {
        source: "directory",
        path: path.join("__ROOT__", "amble-teams"),
        enabled: true,
      },
      omniroute: {
        source: "directory",
        path: "C:/Users/someone/home/addons/omniroute-0.1.0-ab12",
        enabled: true,
      },
      "amble-design": { source: "directory", path: "C:/old/location", enabled: false },
    });
    // Point the dangling entry at the real fixture root: inside the bundled root, directory missing.
    await store.patch((config) => ({
      plugins: {
        ...config.plugins,
        "amble-teams": { source: "directory", path: path.join(root, "amble-teams"), enabled: true },
      },
    }));
    await register();
    const plugins = store.get().plugins ?? {};
    expect(plugins["amble-teams"]).toBeUndefined();
    // OmniRoute was removed (ADR-0246): its saved entry goes wherever it points.
    expect(plugins.omniroute).toBeUndefined();
    expect(plugins["amble-design"]?.enabled).toBe(false);
  });
});
