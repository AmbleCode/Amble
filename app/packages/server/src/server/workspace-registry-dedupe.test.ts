import path from "node:path";
import { mkdirSync, readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { createTestLogger } from "../test-utils/test-logger.js";
import { AgentStorage } from "./agent/agent-storage.js";
import { createNoopWorkspaceGitService } from "./test-utils/workspace-git-service-stub.js";
import {
  archiveStaleDuplicateWorkspaces,
  STALE_DUPLICATE_WORKSPACE_MIN_IDLE_MS,
  WORKSPACE_DEDUPE_DISABLE_ENV,
} from "./workspace-registry-dedupe.js";
import { bootstrapWorkspaceRegistries } from "./workspace-registry-bootstrap.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "./workspace-registry.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const NOW = new Date("2026-11-07T12:00:00.000Z");
const OLD = "2026-09-01T00:00:00.000Z";
const RECENT = "2026-11-06T00:00:00.000Z";
const PROJECT_ID = "prj_dedupe";

describe("archiveStaleDuplicateWorkspaces", () => {
  let tmpDir: string;
  let cwd: string;
  let paseoHome: string;
  let agentStorage: AgentStorage;
  let projectRegistry: FileBackedProjectRegistry;
  let workspaceRegistry: FileBackedWorkspaceRegistry;
  const logger = createTestLogger();

  beforeEach(async () => {
    tmpDir = createTempDirSync("workspace-dedupe-", { cleanup: "manual" });
    cwd = path.join(tmpDir, "project");
    mkdirSync(cwd, { recursive: true });
    paseoHome = path.join(tmpDir, ".paseo");
    agentStorage = new AgentStorage(path.join(paseoHome, "agents"), logger);
    projectRegistry = new FileBackedProjectRegistry(
      path.join(paseoHome, "projects", "projects.json"),
      logger,
    );
    workspaceRegistry = new FileBackedWorkspaceRegistry(
      path.join(paseoHome, "projects", "workspaces.json"),
      logger,
    );
    await agentStorage.initialize();
    await projectRegistry.initialize();
    await workspaceRegistry.initialize();
    await projectRegistry.upsert(
      createPersistedProjectRecord({
        projectId: PROJECT_ID,
        rootPath: cwd,
        kind: "non_git",
        displayName: "project",
        createdAt: OLD,
        updatedAt: OLD,
      }),
    );
  });

  afterEach(() => {
    delete process.env[WORKSPACE_DEDUPE_DISABLE_ENV];
    removeTempDirSync(tmpDir);
  });

  async function addWorkspace(
    workspaceId: string,
    overrides: Partial<Parameters<typeof createPersistedWorkspaceRecord>[0]> = {},
  ): Promise<void> {
    await workspaceRegistry.upsert(
      createPersistedWorkspaceRecord({
        workspaceId,
        projectId: PROJECT_ID,
        cwd,
        kind: "directory",
        displayName: "project",
        createdAt: OLD,
        updatedAt: OLD,
        ...overrides,
      }),
    );
  }

  async function addAgent(id: string, workspaceId: string, archivedAt: string | null = null) {
    await agentStorage.upsert({
      id,
      provider: "codex",
      cwd,
      workspaceId,
      createdAt: OLD,
      updatedAt: OLD,
      lastActivityAt: OLD,
      lastUserMessageAt: null,
      title: null,
      labels: {},
      lastStatus: "idle",
      lastModeId: null,
      config: null,
      runtimeInfo: { provider: "codex", sessionId: null },
      persistence: null,
      archivedAt,
    });
  }

  function run(overrides: { platform?: NodeJS.Platform; minIdleMs?: number } = {}) {
    return archiveStaleDuplicateWorkspaces({
      workspaceRegistry,
      agentStorage,
      logger,
      now: () => NOW,
      ...overrides,
    });
  }

  async function activeIds(): Promise<string[]> {
    return (await workspaceRegistry.listAll())
      .filter((record) => !record.archivedAt)
      .map((record) => record.workspaceId)
      .sort();
  }

  test("archives stale duplicates of one directory and keeps the oldest record", async () => {
    await addWorkspace("wks_b", { createdAt: "2026-09-02T00:00:00.000Z" });
    await addWorkspace("wks_a", { createdAt: "2026-09-01T00:00:00.000Z" });
    await addWorkspace("wks_c", { createdAt: "2026-09-03T00:00:00.000Z" });

    const result = await run();

    expect(result.duplicateGroups).toBe(1);
    expect(result.archived.map((entry) => entry.workspaceId).sort()).toEqual(["wks_b", "wks_c"]);
    expect(await activeIds()).toEqual(["wks_a"]);
    for (const id of ["wks_b", "wks_c"]) {
      const record = await workspaceRegistry.get(id);
      expect(record).toMatchObject({
        workspaceId: id,
        cwd,
        archivedAt: NOW.toISOString(),
        supersededByWorkspaceId: "wks_a",
      });
    }
  });

  test("never deletes a record: every id stays in the registry file and resolvable", async () => {
    await addWorkspace("wks_a");
    await addWorkspace("wks_dup");
    await run();

    const onDisk = JSON.parse(
      readFileSync(path.join(paseoHome, "projects", "workspaces.json"), "utf8"),
    ) as Array<{ workspaceId: string; archivedAt: string | null }>;
    expect(onDisk.map((record) => record.workspaceId).sort()).toEqual(["wks_a", "wks_dup"]);
    expect(await workspaceRegistry.get("wks_dup")).not.toBeNull();
    // A layout or link holding the archived id is redirected to the record that took over.
    expect(await workspaceRegistry.resolveSupersededWorkspaceId("wks_dup")).toBe("wks_a");
    expect(await workspaceRegistry.resolveSupersededWorkspaceId("wks_a")).toBe("wks_a");
    expect(await workspaceRegistry.resolveSupersededWorkspaceId("wks_unknown")).toBe("wks_unknown");
  });

  test("archiving is reversible: a restored duplicate is active again and no longer redirects", async () => {
    await addWorkspace("wks_a");
    await addWorkspace("wks_dup");
    await run();

    // Restoring clears archivedAt and refreshes updatedAt, as the restore flow does.
    await workspaceRegistry.update("wks_dup", (record) => ({
      ...record,
      archivedAt: null,
      updatedAt: NOW.toISOString(),
    }));

    expect(await activeIds()).toEqual(["wks_a", "wks_dup"]);
    expect(await workspaceRegistry.resolveSupersededWorkspaceId("wks_dup")).toBe("wks_dup");
    // A restored record is not archived again until it has been idle for the full window.
    expect((await run()).archived).toEqual([]);
    const later = await archiveStaleDuplicateWorkspaces({
      workspaceRegistry,
      agentStorage,
      logger,
      now: () => new Date(NOW.getTime() + STALE_DUPLICATE_WORKSPACE_MIN_IDLE_MS + 1),
    });
    expect(later.archived.map((entry) => entry.workspaceId)).toEqual(["wks_dup"]);
  });

  test("keeps the record an agent belongs to as canonical, even when it is newer", async () => {
    await addWorkspace("wks_old_empty", { createdAt: "2026-08-01T00:00:00.000Z" });
    await addWorkspace("wks_new_used", { createdAt: "2026-09-01T00:00:00.000Z" });
    await addAgent("agent-1", "wks_new_used");

    await run();

    expect(await activeIds()).toEqual(["wks_new_used"]);
    expect((await workspaceRegistry.get("wks_old_empty"))?.supersededByWorkspaceId).toBe(
      "wks_new_used",
    );
  });

  test("keeps every record that has agents, archived agents included", async () => {
    await addWorkspace("wks_a", { createdAt: "2026-08-01T00:00:00.000Z" });
    await addWorkspace("wks_b");
    await addWorkspace("wks_c");
    await addAgent("agent-a", "wks_a");
    await addAgent("agent-b", "wks_b");
    await addAgent("agent-c-archived", "wks_c", OLD);

    const result = await run();

    expect(result.archived).toEqual([]);
    expect(await activeIds()).toEqual(["wks_a", "wks_b", "wks_c"]);
  });

  test("never archives a record the user customized", async () => {
    await addWorkspace("wks_a", { createdAt: "2026-08-01T00:00:00.000Z" });
    await addWorkspace("wks_titled", { title: "My notes" });
    await addWorkspace("wks_pinned", { pinnedAt: OLD });
    await addWorkspace("wks_labelled", { labels: ["urgent"] });
    await addWorkspace("wks_background", { background: true });

    const result = await run();

    // The customized records outrank the empty one for the canonical slot, and none of
    // the others may be archived: the user touched each of them.
    expect(await activeIds()).toEqual([
      "wks_background",
      "wks_labelled",
      "wks_pinned",
      "wks_titled",
    ]);
    expect(result.archived.map((entry) => entry.workspaceId)).toEqual(["wks_a"]);
  });

  test("never touches same-directory siblings that differ by name, kind or worktree", async () => {
    await addWorkspace("wks_a", { createdAt: "2026-08-01T00:00:00.000Z" });
    await addWorkspace("wks_named_differently", { displayName: "workspace-b" });
    await addWorkspace("wks_other_kind", { kind: "local_checkout" });
    await addWorkspace("wks_worktree", {
      kind: "worktree",
      isPaseoOwnedWorktree: true,
      worktreeRoot: cwd,
      mainRepoRoot: cwd,
      branch: "feature",
    });

    const result = await run();

    expect(result.archived).toEqual([]);
    expect(await activeIds()).toHaveLength(4);
  });

  test("leaves recent duplicates alone until they have been idle", async () => {
    await addWorkspace("wks_a", { createdAt: "2026-08-01T00:00:00.000Z" });
    await addWorkspace("wks_recent", { createdAt: RECENT, updatedAt: RECENT });

    expect((await run()).archived).toEqual([]);

    const later = await archiveStaleDuplicateWorkspaces({
      workspaceRegistry,
      agentStorage,
      logger,
      now: () => new Date(Date.parse(RECENT) + STALE_DUPLICATE_WORKSPACE_MIN_IDLE_MS + 1),
    });
    expect(later.archived.map((entry) => entry.workspaceId)).toEqual(["wks_recent"]);
  });

  test("does not group records of different projects or different directories", async () => {
    const otherCwd = path.join(tmpDir, "other");
    mkdirSync(otherCwd);
    await projectRegistry.upsert(
      createPersistedProjectRecord({
        projectId: "prj_other",
        rootPath: cwd,
        kind: "non_git",
        displayName: "project",
        createdAt: OLD,
        updatedAt: OLD,
      }),
    );
    await addWorkspace("wks_a");
    await addWorkspace("wks_other_project", { projectId: "prj_other" });
    await addWorkspace("wks_other_dir", { cwd: otherCwd });

    expect((await run()).archived).toEqual([]);
  });

  test("groups win32 directories that differ only by case or a trailing separator", async () => {
    await addWorkspace("wks_a", { cwd: "C:\\Work\\App", createdAt: "2026-08-01T00:00:00.000Z" });
    await addWorkspace("wks_dup", { cwd: "c:\\work\\app\\" });

    const result = await run({ platform: "win32" });

    expect(result.archived.map((entry) => entry.workspaceId)).toEqual(["wks_dup"]);
  });

  test("is idempotent and does nothing when the env opt-out is set", async () => {
    await addWorkspace("wks_a");
    await addWorkspace("wks_dup");

    process.env[WORKSPACE_DEDUPE_DISABLE_ENV] = "1";
    expect((await run()).archived).toEqual([]);
    expect(await activeIds()).toEqual(["wks_a", "wks_dup"]);

    delete process.env[WORKSPACE_DEDUPE_DISABLE_ENV];
    expect((await run()).archived).toHaveLength(1);
    expect((await run()).archived).toEqual([]);
  });

  test("a registry write failure is reported and does not throw", async () => {
    await addWorkspace("wks_a");
    await addWorkspace("wks_dup");
    const failing = {
      list: () => workspaceRegistry.listAll(),
      archiveSupersededDuplicates: async () => {
        throw new Error("disk full");
      },
    } as unknown as FileBackedWorkspaceRegistry;

    await expect(
      archiveStaleDuplicateWorkspaces({
        workspaceRegistry: failing,
        agentStorage,
        logger,
        now: () => NOW,
      }),
    ).resolves.toMatchObject({ archived: [] });
    expect(await activeIds()).toEqual(["wks_a", "wks_dup"]);
  });

  test("daemon bootstrap runs the migration over existing registries", async () => {
    await addWorkspace("wks_a", { createdAt: "2026-08-01T00:00:00.000Z" });
    for (let index = 0; index < 20; index += 1) {
      await addWorkspace(`wks_dup_${index}`);
    }
    await addAgent("agent-1", "wks_a");

    await bootstrapWorkspaceRegistries({
      paseoHome,
      agentStorage,
      projectRegistry,
      workspaceRegistry,
      workspaceGitService: createNoopWorkspaceGitService(),
      logger,
    });

    expect(await activeIds()).toEqual(["wks_a"]);
    expect(await workspaceRegistry.listAll()).toHaveLength(21);
    const agent = await agentStorage.get("agent-1");
    expect(agent?.workspaceId).toBe("wks_a");
  });
});
