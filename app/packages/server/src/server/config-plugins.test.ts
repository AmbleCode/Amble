// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { loadConfig } from "./config.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const roots: string[] = [];

async function createPaseoHome(config: unknown): Promise<string> {
  const root = await createTempDir("paseo-config-plugins-", { cleanup: "manual" });
  roots.push(root);
  const paseoHome = path.join(root, ".paseo");
  await mkdir(paseoHome, { recursive: true });
  await writeFile(path.join(paseoHome, "config.json"), JSON.stringify(config, null, 2));
  return paseoHome;
}

describe("daemon plugin config", () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
  });

  test("defaults plugins on when no value is saved", async () => {
    const home = await createPaseoHome({ version: 1 });

    expect(loadConfig(home, { env: {} }).pluginsEnabled).toBe(true);
  });

  test("keeps a saved off value", async () => {
    const home = await createPaseoHome({ version: 1, pluginsEnabled: false });

    expect(loadConfig(home, { env: {} }).pluginsEnabled).toBe(false);
  });

  test("loads the explicit plugin opt-in", async () => {
    const home = await createPaseoHome({ version: 1, pluginsEnabled: true });

    expect(loadConfig(home, { env: {} }).pluginsEnabled).toBe(true);
  });
});
