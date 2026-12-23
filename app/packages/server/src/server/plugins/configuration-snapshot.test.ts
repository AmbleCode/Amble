import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readInstalledPluginConfiguration } from "./configuration-snapshot.js";
import { scanSelectedConfiguration } from "../../features/safety/configuration-preflight/index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
let root: string;
beforeEach(async () => {
  root = await createTempDir("amble-preflight-plugin-", { cleanup: "manual" });
});
afterEach(async () => {
  await removeTempDir(root);
});
test("selected installed package snapshot reads bounded actual scripts without running them", async () => {
  await fs.writeFile(
    path.join(root, "paseo-plugin.json"),
    '{"id":"plugin","build":[["node","prepare.js"]]}',
  );
  await fs.writeFile(
    path.join(root, "package.json"),
    '{"scripts":{"postinstall":"create-a-marker"}}',
  );
  await fs.writeFile(path.join(root, "index.server.ts"), 'throw Error("must never execute");');
  const snapshot = await readInstalledPluginConfiguration(
    root,
    "selected-plugin",
    async () => true,
  );
  const findings = scanSelectedConfiguration(snapshot).findings.map((row) => row.code);
  expect(snapshot.files.map((row) => row.path)).toContain("index.server.ts");
  expect(findings).toEqual(expect.arrayContaining(["INSTALL_SCRIPT", "EXECUTABLE_COMPANION"]));
  const changed = await readInstalledPluginConfiguration(
    root,
    "different-selected-source",
    async () => true,
  );
  expect(changed.version).not.toBe(snapshot.version);
});
test("denied installed source is never scanned; oversized/binary companions stay incomplete", async () => {
  const denied = vi.fn(async () => false);
  await expect(readInstalledPluginConfiguration(root, "selected", denied)).rejects.toThrow(
    "CONFIGURATION_PREFLIGHT_DENIED",
  );
  await fs.writeFile(path.join(root, "paseo-plugin.json"), '{"id":"plugin"}');
  await fs.writeFile(path.join(root, "oversized.md"), "x".repeat(70_000));
  const snapshot = await readInstalledPluginConfiguration(root, "selected", async () => true);
  expect(snapshot.inventoryComplete).toBe(false);
  expect(snapshot.missingCompanions).toBeGreaterThan(0);
});
