import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { initializeWorkspaceManagementHost } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) await removeTempDir(directory);
});

async function fixture() {
  const hostHome = await createTempDir("amble-workspace-tools-host-", { cleanup: "manual" });
  directories.push(hostHome);
  return {
    hostHome,
    projects: { get: async () => null },
    workspaces: { get: async () => null, list: async () => [] },
  };
}

it("contains asynchronous environment storage initialization failure", async () => {
  const options = await fixture();
  const file = join(options.hostHome, "workspace-environments");
  await writeFile(file, "existing fixture file");
  const unavailable = vi.fn();
  expect(await initializeWorkspaceManagementHost(options, unavailable)).toBeUndefined();
  expect(unavailable).toHaveBeenCalledExactlyOnceWith();
  expect(await readFile(file, "utf8")).toBe("existing fixture file");
});

it("initializes and disposes an empty host without reporting unavailable", async () => {
  const options = await fixture();
  const unavailable = vi.fn();
  const host = await initializeWorkspaceManagementHost(options, unavailable);
  expect(host).toBeDefined();
  await host?.dispose();
  expect(unavailable).not.toHaveBeenCalled();
});
