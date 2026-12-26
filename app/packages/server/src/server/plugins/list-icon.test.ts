import { mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPluginListIcon } from "./provider-icon.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

describe("plugin list icon", () => {
  let root: string;
  let plugin: string;

  beforeEach(async () => {
    root = await createTempDir("plugin-icon-", { cleanup: "manual" });
    plugin = await mkdtemp(path.join(root, "plugin-"));
  });
  afterEach(() => removeTempDir(root));

  it("sends a manifest's PNG as a data URI", async () => {
    await writeFile(path.join(plugin, "icon.png"), "png");
    expect(await readPluginListIcon(plugin, "icon.png")).toBe("data:image/png;base64,cG5n");
  });

  it("sends nothing for a missing, oversized or outside file", async () => {
    await writeFile(path.join(root, "outside.png"), "png");
    await writeFile(path.join(plugin, "big.png"), Buffer.alloc(256 * 1024 + 1));
    for (const icon of [undefined, "missing.png", "big.png", "../outside.png"]) {
      expect(await readPluginListIcon(plugin, icon)).toBeUndefined();
    }
  });
});
