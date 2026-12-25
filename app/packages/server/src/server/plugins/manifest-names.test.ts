import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { readPluginManifest } from "./manifest.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const dirs: string[] = [];
async function pluginDir(files: Record<string, unknown>): Promise<string> {
  const dir = await createTempDir("amble-manifest-", { cleanup: "manual" });
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), JSON.stringify(body));
  }
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => removeTempDir(dir)));
});

describe("plugin manifest file name", () => {
  test("reads amble-plugin.json", async () => {
    const dir = await pluginDir({ "amble-plugin.json": { id: "demo" } });
    expect((await readPluginManifest(dir)).id).toBe("demo");
  });

  test("does not read the earlier Paseo manifest name", async () => {
    const dir = await pluginDir({ ["paseo-plugin.json"]: { id: "legacy" } });
    await expect(readPluginManifest(dir)).rejects.toThrow("amble-plugin.json");
  });

  test("reports the Amble name when neither exists", async () => {
    const dir = await pluginDir({});
    await expect(readPluginManifest(dir)).rejects.toThrow("amble-plugin.json");
  });
});
