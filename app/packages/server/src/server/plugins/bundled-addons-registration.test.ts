import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";
import { DaemonConfigStore } from "../daemon-config-store.js";
import { BundledAddonLoader } from "./builtin/addons.js";
import { PluginService } from "./index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function setup(initial: Record<string, unknown> = {}) {
  const home = await createTempDir("bundled-addons-home-", { cleanup: "manual" });
  const addons = await createTempDir("bundled-addons-root-", { cleanup: "manual" });
  roots.push(home, addons);
  await mkdir(path.join(addons, "sample"));
  await writeFile(
    path.join(addons, "sample", "paseo-plugin.json"),
    JSON.stringify({ id: "sample" }),
  );
  const store: DaemonConfigStore = new DaemonConfigStore(
    home,
    {
      mcp: { injectIntoAgents: true },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      pluginsEnabled: true,
      plugins: initial as never,
    },
    undefined,
    {
      reloadSource: { resolve: () => ({ mutable: store.get(), overrideControlledPaths: [] }) },
    },
  );
  const service = new PluginService(pino({ level: "silent" }), store, "0.0.0", {
    foundationVersion: "0.0.0",
    settingsDirectory: path.join(home, "plugin-settings"),
    bundledAddons: new BundledAddonLoader(addons, null),
  });
  const register = () =>
    (service as unknown as { registerBundledAddons(): Promise<void> }).registerBundledAddons();
  return { store, register, service, root: addons, directory: path.join(addons, "sample") };
}

describe("plugin catalog ownership", () => {
  it("marks add-ons that ship with Amble, and not a plugin the person added", async () => {
    const { register, service } = await setup({
      community: { source: "directory", path: "C:/plugins/community", enabled: true },
    });
    await register();
    const runtime = (service as unknown as { runtime: { catalog(): unknown } }).runtime;
    runtime.catalog = () => [{ id: "sample" }, { id: "community" }];

    expect(service.catalog()).toEqual([{ id: "sample", ambleOwned: true }, { id: "community" }]);
  });
});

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

  it("does not ask for a restart over the entry it saved while starting", async () => {
    const { store, register } = await setup();
    await register();
    expect((await store.reload()).restartRequiredPaths).toEqual([]);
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

  it("keeps a removed bundled add-on turned off instead of bringing it back", async () => {
    const { store, register, service } = await setup();
    await register();
    await service.removePlugin("sample");
    await register();
    expect(store.get().plugins?.sample?.enabled).toBe(false);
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

describe("bundled add-on registration with release installs", () => {
  async function setupWithHome(bundledVersion: string | null, initial: Record<string, unknown>) {
    const home = await createTempDir("bundled-release-home-", { cleanup: "manual" });
    const root = await createTempDir("bundled-release-root-", { cleanup: "manual" });
    roots.push(home, root);
    const directory = path.join(root, "sample");
    await mkdir(directory);
    await writeFile(path.join(directory, "paseo-plugin.json"), JSON.stringify({ id: "sample" }));
    if (bundledVersion)
      await writeFile(
        path.join(directory, "package.json"),
        JSON.stringify({ version: bundledVersion }),
      );
    const plugins = JSON.parse(
      JSON.stringify(initial).replaceAll("__HOME__", home.replaceAll("\\", "/")),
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
      plugins: plugins as never,
    });
    const service = new PluginService(pino({ level: "silent" }), store, "0.0.0", {
      foundationVersion: "0.0.0",
      settingsDirectory: path.join(home, "plugin-settings"),
      bundledAddons: new BundledAddonLoader(root, null),
      home,
    });
    const register = () =>
      (service as unknown as { registerBundledAddons(): Promise<void> }).registerBundledAddons();
    return { store, register, service, home, directory };
  }

  async function releaseFolder(home: string, version: string) {
    const folder = path.join(home, "addons", `sample-${version}-0a1b2c3d`);
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "paseo-plugin.json"), JSON.stringify({ id: "sample" }));
    return folder;
  }

  it("keeps a release install that is newer than the shipped copy", async () => {
    const { store, register, home } = await setupWithHome("0.1.0", {});
    const folder = await releaseFolder(home, "0.2.0");
    await store.patch(() => ({
      plugins: { sample: { source: "directory", path: folder, enabled: false } },
    }));
    await register();
    expect(store.get().plugins?.sample).toEqual({
      source: "directory",
      path: folder,
      enabled: false,
    });
    expect(existsSync(folder)).toBe(true);
  });

  it("keeps a release install when the shipped copy states no version, so nothing downgrades", async () => {
    const { store, register, home } = await setupWithHome(null, {});
    const folder = await releaseFolder(home, "0.2.0");
    await store.patch(() => ({ plugins: { sample: { source: "directory", path: folder } } }));
    await register();
    expect(store.get().plugins?.sample?.path).toBe(folder);
  });

  it.each(["0.2.0", "0.3.0"])(
    "returns to a shipped copy at %s, keeps the choice and removes the superseded download",
    async (shipped) => {
      const { store, register, home, directory } = await setupWithHome(shipped, {});
      const folder = await releaseFolder(home, "0.2.0");
      await store.patch(() => ({
        plugins: { sample: { source: "directory", path: folder, enabled: false } },
      }));
      await register();
      expect(store.get().plugins?.sample).toEqual({
        source: "directory",
        path: directory,
        enabled: false,
      });
      expect(existsSync(folder)).toBe(false);
    },
  );

  it("repoints a missing release folder to the shipped copy", async () => {
    const { store, register, home, directory } = await setupWithHome("0.1.0", {});
    const missing = path.join(home, "addons", "sample-0.9.0-0a1b2c3d");
    await store.patch(() => ({ plugins: { sample: { source: "directory", path: missing } } }));
    await register();
    expect(store.get().plugins?.sample?.path).toBe(directory);
  });

  it("repoints any other folder without deleting it", async () => {
    const { store, register, home, directory } = await setupWithHome("0.1.0", {});
    const own = path.join(home, "checkout", "sample-0.9.0-0a1b2c3d");
    await mkdir(own, { recursive: true });
    await store.patch(() => ({ plugins: { sample: { source: "directory", path: own } } }));
    await register();
    expect(store.get().plugins?.sample?.path).toBe(directory);
    expect(existsSync(own)).toBe(true);
  });

  it("reports the updatable version and bundled source", async () => {
    const { store, register, service, home, directory } = await setupWithHome("0.1.0", {});
    await register();
    expect(await service.addonSource("sample")).toEqual({
      path: directory,
      bundledVersion: "0.1.0",
    });
    expect((await service.listPlugins())[0]?.addonVersion).toBe("0.1.0");
    const folder = await releaseFolder(home, "0.2.0");
    await store.patch(() => ({ plugins: { sample: { source: "directory", path: folder } } }));
    expect(await service.addonSource("sample")).toEqual({ path: folder });
    expect((await service.listPlugins())[0]?.addonVersion).toBe("0.2.0");
  });
});

describe("add-ons that stopped shipping on 2026-12-02", () => {
  it("drops entries into the old shipped folder and keeps release installs and other folders", async () => {
    const home = await createTempDir("unbundled-home-", { cleanup: "manual" });
    const root = await createTempDir("unbundled-root-", { cleanup: "manual" });
    roots.push(home, root);
    const release = path.join(home, "addons", "video-editor-0.2.0-0a1b2c3d");
    await mkdir(release, { recursive: true });
    const elsewhere = path.join(home, "checkout", "amble-design");
    await mkdir(elsewhere, { recursive: true });
    const store = new DaemonConfigStore(home, {
      mcp: { injectIntoAgents: true },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      pluginsEnabled: true,
      plugins: {
        "amble-design": {
          source: "directory",
          path: path.join(root, "amble-design"),
          enabled: true,
        },
        "video-editor": {
          source: "directory",
          path: path.join(root, "video-editor"),
          enabled: false,
        },
      } as never,
    });
    const service = new PluginService(pino({ level: "silent" }), store, "0.0.0", {
      foundationVersion: "0.0.0",
      settingsDirectory: path.join(home, "plugin-settings"),
      // The installer that shipped them is gone: the folder no longer holds them.
      bundledAddons: new BundledAddonLoader(root),
      home,
    });
    const register = () =>
      (service as unknown as { registerBundledAddons(): Promise<void> }).registerBundledAddons();

    await register();
    expect(store.get().plugins?.["amble-design"]).toBeUndefined();
    expect(store.get().plugins?.["video-editor"]).toBeUndefined();
    // Only the add-on that was turned on is offered for reinstall; nothing downloads by itself.
    expect(await service.listReinstallOffers()).toEqual(["amble-design"]);
    expect(await service.listReinstallOffers()).toEqual(["amble-design"]);

    await store.patch(() => ({
      plugins: {
        "video-editor": { source: "directory", path: release, enabled: false },
        "amble-design": { source: "directory", path: elsewhere },
      },
    }));
    await register();
    expect(store.get().plugins?.["video-editor"]).toEqual({
      source: "directory",
      path: release,
      enabled: false,
    });
    expect(store.get().plugins?.["amble-design"]?.path).toBe(elsewhere);
    // Installed again: the offer is fulfilled and does not come back after a later uninstall.
    expect(await service.listReinstallOffers()).toEqual([]);
    await store.patch(() => ({ plugins: {} }));
    expect(await service.listReinstallOffers()).toEqual([]);
  });
});
