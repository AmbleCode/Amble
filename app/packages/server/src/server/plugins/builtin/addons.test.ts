import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BUNDLED_ADDON_IDS,
  BundledAddonLoader,
  removeRetiredGenerativeUi,
  UNBUNDLED_ADDON_IDS,
} from "./addons.js";
import type { DaemonConfigStore } from "../../daemon-config-store.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

describe("BundledAddonLoader", () => {
  it("lists directories that carry a plugin manifest, sorted by id", () => {
    const root = createTempDirSync("bundled-addons-", { cleanup: "manual" });
    for (const id of ["zeta", "alpha"]) {
      mkdirSync(path.join(root, id));
      writeFileSync(path.join(root, id, "paseo-plugin.json"), "{}");
    }
    mkdirSync(path.join(root, "not-an-addon"));
    writeFileSync(path.join(root, "stray.txt"), "");
    expect(new BundledAddonLoader(root, null).list()).toEqual([
      { id: "alpha", directory: path.join(root, "alpha") },
      { id: "zeta", directory: path.join(root, "zeta") },
    ]);
  });

  it("lists nothing when the root is missing", () => {
    expect(new BundledAddonLoader(path.join(os.tmpdir(), "no-such-addons-root")).list()).toEqual(
      [],
    );
  });

  it("ships no add-on, whatever the bundled folder still holds", () => {
    const root = createTempDirSync("bundled-addons-", { cleanup: "manual" });
    for (const id of ["genui", "amble-design", "video-editor"]) {
      mkdirSync(path.join(root, id));
      writeFileSync(path.join(root, id, "amble-plugin.json"), "{}");
    }
    expect(BUNDLED_ADDON_IDS).toEqual([]);
    expect(new BundledAddonLoader(root).list()).toEqual([]);
    expect(UNBUNDLED_ADDON_IDS).toEqual(expect.arrayContaining(["amble-design", "video-editor"]));
  });

  it("keeps the bundled, holdover and unbundled lists disjoint", () => {
    const all = [...BUNDLED_ADDON_IDS, ...UNBUNDLED_ADDON_IDS];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("removing Generative UI on upgrade", () => {
  function setup(entryPath: string | null) {
    const home = createTempDirSync("retired-genui-", { cleanup: "manual" });
    for (const folder of ["plugin-settings", "plugin-data"]) {
      mkdirSync(path.join(home, folder, "genui"), { recursive: true });
      mkdirSync(path.join(home, folder, "other"), { recursive: true });
    }
    let plugins: Record<string, unknown> = {
      other: { source: "directory", path: home, enabled: true },
      ...(entryPath ? { genui: { source: "directory", path: entryPath, enabled: true } } : {}),
    };
    const configStore = {
      get: () => ({ plugins }),
      patch: vi.fn(async (change: (config: object) => { plugins: typeof plugins }) => {
        plugins = change({ plugins }).plugins;
      }),
    };
    const run = () =>
      removeRetiredGenerativeUi(
        new BundledAddonLoader(path.join(home, "bundled")),
        configStore as unknown as DaemonConfigStore,
        path.join(home, "plugin-settings"),
        { info: () => undefined },
      );
    const kept = (folder: string) => existsSync(path.join(home, folder));
    return { home, run, kept, plugins: () => plugins };
  }

  it.each([
    ["a folder that is gone", () => path.join(os.tmpdir(), "no-such-install", "genui")],
    [
      "an installed app's copy",
      () => {
        const root = createTempDirSync("install-", { cleanup: "manual" });
        const folder = path.join(root, "resources", "addons", "genui");
        mkdirSync(folder, { recursive: true });
        return folder;
      },
    ],
  ])("drops %s with its settings and data", async (_name, entryPath) => {
    const state = setup(entryPath());
    await state.run();
    await state.run();
    expect(Object.keys(state.plugins())).toEqual(["other"]);
    expect(state.kept("plugin-settings/genui")).toBe(false);
    expect(state.kept("plugin-data/genui")).toBe(false);
    expect(state.kept("plugin-settings/other")).toBe(true);
    expect(state.kept("plugin-data/other")).toBe(true);
  });

  it("leaves a copy the person installed from their own folder", async () => {
    const own = createTempDirSync("own-genui-", { cleanup: "manual" });
    const state = setup(own);
    await state.run();
    expect(Object.keys(state.plugins())).toEqual(["other", "genui"]);
    expect(state.kept("plugin-settings/genui")).toBe(true);
  });
});
