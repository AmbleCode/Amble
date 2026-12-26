import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { createTestLogger } from "../test-utils/test-logger.js";
import { writeJsonFileAtomic } from "./atomic-file.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "./workspace-registry.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

async function fixture() {
  const home = await createTempDir("amble-placement-proof-", { cleanup: "manual" });
  onTestFinished(async () => {
    if (dirname(home) !== resolve(tmpdir()) || !basename(home).startsWith("amble-placement-proof-"))
      throw new Error("Invalid temporary registry target");
    await removeTempDir(home);
  });
  let beforeWrite: () => Promise<void> = async () => {};
  const writer = async (file: string, records: readonly unknown[]) => {
    await beforeWrite();
    await writeJsonFileAtomic(file, records);
  };
  const projects = new FileBackedProjectRegistry(join(home, "projects.json"), createTestLogger(), {
    writeRecords: writer,
  });
  const workspaces = new FileBackedWorkspaceRegistry(
    join(home, "workspaces.json"),
    createTestLogger(),
    {
      writeRecords: writer,
    },
  );
  const timestamp = new Date().toISOString();
  const project = createPersistedProjectRecord({
    projectId: "project",
    rootPath: home,
    kind: "non_git",
    displayName: "Project",
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const workspace = createPersistedWorkspaceRecord({
    workspaceId: "workspace",
    projectId: project.projectId,
    cwd: home,
    kind: "directory",
    displayName: "Workspace",
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  await projects.upsert(project);
  await workspaces.upsert(workspace);
  return {
    projects,
    workspaces,
    project,
    workspace,
    hold: (hook: () => Promise<void>) => {
      beforeWrite = hook;
    },
  };
}

test.each(["workspace", "project"] as const)(
  "retained %s placement proof rejects committed archive, remove and replacement",
  async (kind) => {
    const f = await fixture();
    const registry = kind === "workspace" ? f.workspaces : f.projects;
    const id = kind;
    const original = await registry.capturePlacement(id);
    await registry.archive(id, new Date().toISOString());
    expect(original.assertCurrent).toThrow("DEVELOPER_ACCESS_DENIED");
    await expect(registry.capturePlacement(id)).rejects.toThrow("DEVELOPER_ACCESS_DENIED");
    if (kind === "workspace") await f.workspaces.upsert(f.workspace);
    else await f.projects.upsert(f.project);
    const restored = await registry.capturePlacement(id);
    expect(restored.assertCurrent).not.toThrow();
    expect(original.assertCurrent).toThrow("DEVELOPER_ACCESS_DENIED");
    await registry.remove(id);
    expect(restored.assertCurrent).toThrow("DEVELOPER_ACCESS_DENIED");
    if (kind === "workspace")
      await f.workspaces.upsert({
        ...f.workspace,
        cwd: join(f.workspace.cwd, "new"),
      });
    else
      await f.projects.upsert({
        ...f.project,
        rootPath: join(f.project.rootPath, "new"),
      });
    expect(restored.assertCurrent).toThrow("DEVELOPER_ACCESS_DENIED");
    expect((await registry.capturePlacement(id)).assertCurrent).not.toThrow();
  },
);

test("placement proof preserves names, labels and unrelated records", async () => {
  const f = await fixture();
  const workspace = await f.workspaces.capturePlacement("workspace");
  const project = await f.projects.capturePlacement("project");
  await f.workspaces.upsert({
    ...f.workspace,
    title: "Renamed",
    labels: ["reviewed"],
  });
  await f.projects.upsert({ ...f.project, displayName: "Renamed project" });
  await f.workspaces.upsert({
    ...f.workspace,
    workspaceId: "unrelated",
    cwd: join(f.workspace.cwd, "elsewhere"),
  });
  expect(workspace.assertCurrent).not.toThrow();
  expect(project.assertCurrent).not.toThrow();
});

test.each(
  [false, true].flatMap((fail) => ["placement", "automation"].map((change) => ({ fail, change }))),
)(
  "$change write invalidates before persistence and failed=$fail never revives the proof",
  async ({ fail, change }) => {
    const f = await fixture();
    const proof = await f.workspaces.capturePlacement("workspace");
    let release!: () => void;
    let entered!: () => void;
    const gate = new Promise<void>((resolveGate) => {
      release = resolveGate;
    });
    const ready = new Promise<void>((resolveReady) => {
      entered = resolveReady;
    });
    f.hold(async () => {
      entered();
      await gate;
      if (fail) throw new Error("write unknown");
    });
    const write = f.workspaces.upsert({
      ...f.workspace,
      ...(change === "placement"
        ? { cwd: join(f.workspace.cwd, "replacement") }
        : {
            untrustedSource: {
              kind: "change_request" as const,
              forge: "github",
              number: 7,
              headRepository: "fork/repo",
            },
          }),
    });
    void write.catch(() => undefined);
    await ready;
    try {
      expect(proof.assertCurrent).toThrow("DEVELOPER_ACCESS_DENIED");
      await expect(f.workspaces.capturePlacement("workspace")).rejects.toThrow(
        "DEVELOPER_ACCESS_DENIED",
      );
    } finally {
      release();
    }
    if (fail) await expect(write).rejects.toThrow("write unknown");
    else await write;
    expect(proof.assertCurrent).toThrow("DEVELOPER_ACCESS_DENIED");
    if (fail)
      await expect(f.workspaces.capturePlacement("workspace")).rejects.toThrow(
        "DEVELOPER_ACCESS_DENIED",
      );
    else expect((await f.workspaces.capturePlacement("workspace")).assertCurrent).not.toThrow();
  },
);
