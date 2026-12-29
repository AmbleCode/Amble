import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLED_ADDON_IDS, BundledAddonLoader, UNBUNDLED_ADDON_IDS } from "./addons.js";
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

  it("lists only the shipped add-ons from the bundled folder", () => {
    const root = createTempDirSync("bundled-addons-", { cleanup: "manual" });
    for (const id of [
      "genui",
      "amble-design",
      "video-editor",
      "amble-teams",
      "terminal-appearance",
    ]) {
      mkdirSync(path.join(root, id));
      writeFileSync(path.join(root, id, "amble-plugin.json"), "{}");
    }
    expect(BUNDLED_ADDON_IDS).toEqual(["genui"]);
    expect(new BundledAddonLoader(root).list()).toEqual([
      { id: "genui", directory: path.join(root, "genui") },
    ]);
    expect(UNBUNDLED_ADDON_IDS).toEqual(expect.arrayContaining(["amble-design", "video-editor"]));
  });

  it("keeps the bundled, holdover and unbundled lists disjoint", () => {
    const all = [...BUNDLED_ADDON_IDS, ...UNBUNDLED_ADDON_IDS];
    expect(new Set(all).size).toBe(all.length);
  });
});
