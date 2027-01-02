// A real daemon on a synthetic data folder: upgrade, restart, go back, upgrade again.
import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { AgentStorage, type StoredAgentRecord } from "../agent/agent-storage.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../workspace-registry.js";
import { RECORD_BACKUP_DIRECTORY } from "./index.js";

const AT = "2026-12-01T00:00:00.000Z";

test("a daemon keeps every chat and workspace through upgrading and going back", async () => {
  const logger = createTestLogger();
  const root = await createTempDir("record-daemon-", { cleanup: "manual" });
  const work = await createTempDir("record-work-", { cleanup: "manual" });
  const home = path.join(root, ".paseo");
  const agentsPath = path.join(home, "agents");
  await mkdir(path.join(home, "projects"), { recursive: true });

  // What an older Amble reads and writes: the same classes with no database.
  const olderAgents = () => new AgentStorage(agentsPath, logger);
  const olderWorkspaces = () =>
    new FileBackedWorkspaceRegistry(path.join(home, "projects", "workspaces.v2.json"), logger);
  const agent = (id: string): StoredAgentRecord => ({
    id,
    provider: "claude",
    cwd: work,
    workspaceId: "workspace-before",
    createdAt: AT,
    updatedAt: AT,
    labels: {},
    metadata: {},
    lastStatus: "closed",
    title: id,
    archivedQueueIds: ["queued-1"],
  });
  const workspace = (workspaceId: string) =>
    createPersistedWorkspaceRecord({
      workspaceId,
      projectId: "project",
      cwd: work,
      kind: "directory",
      displayName: workspaceId,
      createdAt: AT,
      updatedAt: AT,
    });

  await new FileBackedProjectRegistry(path.join(home, "projects", "projects.json"), logger).upsert(
    createPersistedProjectRecord({
      projectId: "project",
      rootPath: work,
      kind: "non_git",
      displayName: "project",
      createdAt: AT,
      updatedAt: AT,
    }),
  );
  await olderWorkspaces().upsert(workspace("workspace-before"));
  await olderAgents().upsert(agent("before"));

  const start = () => createTestPaseoDaemon({ paseoHomeRoot: root, workDir: work, cleanup: false });
  const titles = async (storage: AgentStorage) =>
    (await storage.listAll()).map((record) => record.title).sort();
  const rows = (table: string) => {
    const database = new DatabaseSync(path.join(home, "paseo.db"), { readOnly: true });
    try {
      return Number(database.prepare(`SELECT count(*) n FROM ${table}`).get()?.n);
    } finally {
      database.close();
    }
  };

  try {
    // First start after upgrading.
    let daemon = await start();
    expect(await titles(daemon.daemon.agentStorage)).toEqual(["before"]);
    await daemon.daemon.agentStorage.upsert(agent("after"));
    await daemon.close();
    expect(existsSync(path.join(home, RECORD_BACKUP_DIRECTORY, "projects"))).toBe(true);
    expect(rows("records_agents")).toBe(2);
    expect(rows("records_workspaces")).toBe(1);

    daemon = await start();
    expect(await titles(daemon.daemon.agentStorage)).toEqual(["after", "before"]);
    await daemon.close();

    // Going back.
    expect(await titles(olderAgents())).toEqual(["after", "before"]);
    expect((await olderAgents().get("before"))?.archivedQueueIds).toEqual(["queued-1"]);
    await olderAgents().upsert(agent("made-by-older"));
    await olderAgents().remove("after");
    await olderWorkspaces().upsert(workspace("workspace-older"));

    // Upgrading again.
    daemon = await start();
    expect(await titles(daemon.daemon.agentStorage)).toEqual(["before", "made-by-older"]);
    await daemon.close();
    expect(rows("records_agents")).toBe(2);
    expect((await olderWorkspaces().listAll()).map((record) => record.workspaceId).sort()).toEqual([
      "workspace-before",
      "workspace-older",
    ]);
    expect(rows("records_workspaces")).toBe(2);
  } finally {
    await removeTempDir(root);
    await removeTempDir(work);
  }
}, 120_000);
