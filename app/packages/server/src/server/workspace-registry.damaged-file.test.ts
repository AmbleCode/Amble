import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createTestLogger } from "../test-utils/test-logger.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "./workspace-registry.js";

const logger = createTestLogger();
const timestamp = "2026-01-01T00:00:00.000Z";

function project(projectId: string) {
  return createPersistedProjectRecord({
    projectId,
    rootPath: path.join(os.tmpdir(), projectId),
    kind: "non_git",
    displayName: projectId,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

function workspace(workspaceId: string) {
  return createPersistedWorkspaceRecord({
    workspaceId,
    projectId: "project",
    cwd: path.join(os.tmpdir(), workspaceId),
    kind: "local_checkout",
    displayName: workspaceId,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
}

const registries = [
  {
    name: "projects",
    open: (file: string) => new FileBackedProjectRegistry(file, logger),
    add: (file: FileBackedProjectRegistry, id: string) => file.upsert(project(id)),
    ids: async (registry: FileBackedProjectRegistry) =>
      (await registry.list()).map((record) => record.projectId),
    record: project,
  },
  {
    name: "workspaces",
    open: (file: string) => new FileBackedWorkspaceRegistry(file, logger),
    add: (file: FileBackedWorkspaceRegistry, id: string) => file.upsert(workspace(id)),
    ids: async (registry: FileBackedWorkspaceRegistry) =>
      (await registry.listAll()).map((record) => record.workspaceId),
    record: workspace,
  },
] as const;

let directory: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "damaged-registry-"));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(directory, { recursive: true, force: true });
});

async function copies(name: string): Promise<string[]> {
  const entries = await fs.readdir(directory);
  return Promise.all(
    entries
      .filter((entry) => entry.startsWith(`${name}.json.corrupt-`))
      .map((entry) => fs.readFile(path.join(directory, entry), "utf8")),
  );
}

describe.each(registries)("damaged $name registry", ({ name, open, add, ids, record }) => {
  const file = () => path.join(directory, `${name}.json`);
  // The `describe.each` union cannot express that `open` and `add` belong together.
  const registry = () => open(file()) as never;

  test.each([
    ["truncated", () => JSON.stringify([record("kept")]).slice(0, -20)],
    ["zero-filled", () => "\0".repeat(64)],
    ["partly invalid", () => JSON.stringify([record("kept"), { broken: true }])],
  ])("keeps a copy of a %s file before writing over it", async (_label, contents) => {
    const damaged = contents();
    await fs.writeFile(file(), damaged);
    const store = registry();

    await expect(ids(store)).resolves.toEqual([]);
    await add(store, "new");
    await add(store, "newer");

    await expect(ids(open(file()) as never)).resolves.toEqual(["new", "newer"]);
    await expect(copies(name)).resolves.toEqual([damaged]);
  });

  test("reading a damaged file changes nothing on disk", async () => {
    await fs.writeFile(file(), "[{");

    await ids(registry());

    await expect(fs.readdir(directory)).resolves.toEqual([`${name}.json`]);
    await expect(fs.readFile(file(), "utf8")).resolves.toBe("[{");
  });

  test("leaves the damaged file alone when it cannot be copied", async () => {
    await fs.writeFile(file(), "[{");
    const store = registry();
    vi.spyOn(fs, "copyFile").mockRejectedValue(
      Object.assign(new Error("disk full"), { code: "ENOSPC" }),
    );

    await expect(add(store, "new")).rejects.toThrow("disk full");

    await expect(fs.readFile(file(), "utf8")).resolves.toBe("[{");
  });

  test("does not replace a file it could not read, and recovers once it can", async () => {
    await add(registry(), "kept");
    const saved = await fs.readFile(file(), "utf8");
    const busy = Object.assign(new Error("resource busy"), { code: "EBUSY" });
    const read = vi.spyOn(fs, "readFile").mockRejectedValue(busy);
    const store = registry();

    await expect(ids(store)).resolves.toEqual([]);
    await expect(add(store, "new")).rejects.toThrow("resource busy");
    read.mockRestore();

    await expect(fs.readFile(file(), "utf8")).resolves.toBe(saved);
    await add(store, "new");
    await expect(ids(store)).resolves.toEqual(["kept", "new"]);
  });
});
