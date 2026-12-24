import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { compileDirectoryPlugin } from "./compiler.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function createPlugin(
  requirements: Record<string, unknown>,
  serverEntry = "index.server.ts",
) {
  const directory = await createTempDir("amble-plugin-compat-", { cleanup: "manual" });
  roots.push(directory);
  await writeFile(
    path.join(directory, "amble-plugin.json"),
    JSON.stringify({ id: "compat-example", requirements }),
  );
  await writeFile(path.join(directory, serverEntry), "export default () => () => undefined;");
  return directory;
}

describe("compileDirectoryPlugin compatibility inputs", () => {
  it("refuses a plugin whose required host capability is not offered", async () => {
    const directory = await createPlugin({ amble: "*", capabilities: ["chords-v1"] });
    await expect(
      compileDirectoryPlugin(directory, "0.11.2", undefined, { capabilities: [] }),
    ).rejects.toThrow("PLUGIN_CAPABILITY_UNAVAILABLE");
    await expect(
      compileDirectoryPlugin(directory, "0.11.2", undefined, { capabilities: ["chords-v1"] }),
    ).resolves.toMatchObject({ manifest: { id: "compat-example" } });
  });

  it("refuses a plugin that needs a newer Amble product version", async () => {
    const directory = await createPlugin({ amble: "*", product: ">=9.0.0" });
    await expect(
      compileDirectoryPlugin(directory, "0.11.2", undefined, { productVersion: "0.1.11" }),
    ).rejects.toThrow("PLUGIN_PRODUCT_INCOMPATIBLE");
    await expect(
      compileDirectoryPlugin(directory, "0.11.2", undefined, { productVersion: "9.1.0" }),
    ).resolves.toMatchObject({ manifest: { id: "compat-example" } });
  });

  it("accepts a compiled entry only for bundled add-ons", async () => {
    const directory = await createPlugin({ amble: "*" }, "index.server.js");
    await expect(compileDirectoryPlugin(directory, "0.11.2")).rejects.toThrow();
    await expect(
      compileDirectoryPlugin(directory, "0.11.2", undefined, { allowCompiledEntries: true }),
    ).resolves.toMatchObject({ manifest: { id: "compat-example" } });
  });
});
