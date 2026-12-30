import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pino, { type Logger } from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ForgeService } from "../../../services/forge-service.js";
import type { StoredAgentRecord, AgentStorage } from "../../../server/agent/agent-storage.js";
import type { WorkspaceGitService } from "../../../server/workspace-git-service.js";
import {
  archiveByScope,
  DirtyWorktreeArchiveError,
  type ActiveWorkspaceRef,
  type ArchiveDependencies,
  type ArchiveResult,
} from "../../../server/workspace-archive-service.js";
import { createWorktree, type WorktreeConfig } from "../../../utils/worktree.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const cleanupPaths: string[] = [];

afterEach(() => {
  for (const target of cleanupPaths.splice(0)) {
    removeTempDirSync(target);
  }
});

function createLogger(): Logger {
  const logger = pino({ level: "silent" });
  vi.spyOn(logger, "info").mockImplementation(() => undefined);
  vi.spyOn(logger, "warn").mockImplementation(() => undefined);
  vi.spyOn(logger, "error").mockImplementation(() => undefined);
  return logger;
}

function createGitHubServiceStub(): ForgeService {
  return {
    listPullRequests: async () => [],
    listIssues: async () => [],
    searchIssuesAndPrs: async () => ({
      items: [],
      featuresEnabled: true,
      githubFeaturesEnabled: true,
    }),
    getPullRequest: async ({ number }) => ({
      number,
      title: `PR ${number}`,
      url: `https://github.com/acme/repo/pull/${number}`,
      state: "OPEN",
      body: null,
      baseRefName: "main",
      headRefName: `pr-${number}`,
      labels: [],
    }),
    getPullRequestHeadRef: async ({ number }) => `pr-${number}`,
    getPullRequestCheckoutTarget: async ({ number }) => ({
      number,
      baseRefName: "main",
      headRefName: `pr-${number}`,
      headOwnerLogin: null,
      headRepositorySshUrl: null,
      headRepositoryUrl: null,
      isCrossRepository: false,
    }),
    getCurrentPullRequestStatus: async () => null,
    createPullRequest: async () => ({
      number: 1,
      url: "https://github.com/acme/repo/pull/1",
    }),
    mergePullRequest: async () => ({ success: true }),
    isAuthenticated: async () => true,
    invalidate: () => {},
  };
}

function createGitRepo(): { tempDir: string; repoDir: string } {
  const tempDir = createTempDirSync("workspace-archive-service-", { cleanup: "manual" });
  cleanupPaths.push(tempDir);
  const repoDir = path.join(tempDir, "repo");
  mkdirSync(repoDir, { recursive: true });
  execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "pipe" });
  execFileSync("git", ["config", "user.email", "test@getpaseo.local"], {
    cwd: repoDir,
    stdio: "pipe",
  });
  execFileSync("git", ["config", "user.name", "Paseo Test"], {
    cwd: repoDir,
    stdio: "pipe",
  });
  execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "--allow-empty", "-m", "initial"], {
    cwd: repoDir,
    stdio: "pipe",
  });
  return { tempDir, repoDir };
}

async function createAmbleOwnedWorktree(
  repoDir: string,
  paseoHome: string,
  worktreeSlug: string,
): Promise<WorktreeConfig> {
  return createWorktree({
    cwd: repoDir,
    worktreeSlug,
    source: {
      kind: "branch-off",
      baseBranch: "main",
      branchName: worktreeSlug,
    },

    paseoHome,
  });
}

interface ArchiveDepsInput {
  paseoHome: string;
  activeWorkspaces: ActiveWorkspaceRef[];
  paseoWorktreesBaseRoot?: string;
  findWorkspaceIdForCwd?: (cwd: string) => Promise<string | null>;
}

interface ArchiveTestDependencies extends ArchiveDependencies {
  activeWorkspaces: ActiveWorkspaceRef[];
  archivedAgentIds: string[];
  archivedSnapshotIds: string[];
}

function createArchiveDeps(input: ArchiveDepsInput): ArchiveTestDependencies {
  const archivedWorkspaceIds = new Set<string>();
  const active = [...input.activeWorkspaces];
  const archivedAgentIds: string[] = [];
  const archivedSnapshotIds: string[] = [];

  return {
    paseoHome: input.paseoHome,
    paseoWorktreesBaseRoot: input.paseoWorktreesBaseRoot,
    github: createGitHubServiceStub(),
    workspaceGitService: {
      getSnapshot: vi.fn(async () => null),
      invalidateWorktrees: () => {},
      scheduleRefreshForCwd: () => {},
    } as unknown as Pick<
      WorkspaceGitService,
      "getSnapshot" | "invalidateWorktrees" | "scheduleRefreshForCwd"
    >,
    agentManager: {
      listAgents: () => [],
      getAgent: () => null,
      archiveAgent: vi.fn(async (agentId: string) => {
        archivedAgentIds.push(agentId);
        return { archivedAt: new Date().toISOString() };
      }),
      archiveSnapshot: vi.fn(async (agentId: string, _archivedAt: string) => {
        archivedSnapshotIds.push(agentId);
        return {};
      }),
    },
    agentStorage: {
      listByWorkspace: async (): Promise<StoredAgentRecord[]> => [],
    } as Pick<AgentStorage, "listByWorkspace">,
    findWorkspaceIdForCwd: input.findWorkspaceIdForCwd ?? vi.fn(async () => null),
    hasSkippedWorkspaceRecords: async () => false,
    listActiveWorkspaces: async () =>
      active.filter((workspace) => !archivedWorkspaceIds.has(workspace.workspaceId)),
    archiveWorkspaceRecord: async (workspaceId: string) => {
      archivedWorkspaceIds.add(workspaceId);
      const index = active.findIndex((workspace) => workspace.workspaceId === workspaceId);
      if (index !== -1) {
        active.splice(index, 1);
      }
    },
    emitWorkspaceUpdatesForWorkspaceIds: vi.fn(async () => {}),
    markWorkspaceArchiving: vi.fn(),
    clearWorkspaceArchiving: vi.fn(),
    killTerminalsForWorkspace: vi.fn(async () => {}),
    sessionLogger: createLogger(),
    activeWorkspaces: active,
    archivedAgentIds,
    archivedSnapshotIds,
  };
}

function assertArchiveResult(
  result: ArchiveResult,
  expected: {
    archivedWorkspaceIds: string[];
    removedDirectory: boolean;
  },
): void {
  expect(result.archivedWorkspaceIds).toEqual(expected.archivedWorkspaceIds);
  expect(result.removedDirectory).toBe(expected.removedDirectory);
}

describe("archiveByScope worktree safety (Amble)", () => {
  test("retains the directory if its marker disappears during lifecycle shutdown", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const paseoHome = path.join(tempDir, "home");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "late-marker");
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        {
          workspaceId: "ws-late",
          cwd: worktree.worktreePath,
          kind: "worktree",
          isPaseoOwnedWorktree: true,
          worktreeRoot: worktree.worktreePath,
          mainRepoRoot: repoDir,
        },
      ],
    });
    deps.stopWorkspaceSetup = async () => {
      rmSync(path.join(worktree.worktreePath, ".git"));
    };
    const result = await archiveByScope(deps, {
      scope: { kind: "workspace", workspaceId: "ws-late" },
      requestId: "late-marker",
    });
    expect(result.archivedWorkspaceIds).toEqual(["ws-late"]);
    expect(result.removedDirectory).toBe(false);
    expect(existsSync(worktree.worktreePath)).toBe(true);
  });

  test("pre-removal identity failure retains files without logging an untrusted Git path", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const paseoHome = path.join(tempDir, "home");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "late-private-marker");
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        {
          workspaceId: "ws-private",
          cwd: worktree.worktreePath,
          kind: "worktree",
          isPaseoOwnedWorktree: true,
          worktreeRoot: worktree.worktreePath,
          mainRepoRoot: repoDir,
        },
      ],
    });
    const untrustedPath = path.join(tempDir, "PRIVATE_GIT_PATH_SENTINEL");
    const listActive = deps.listActiveWorkspaces;
    let reads = 0;
    deps.listActiveWorkspaces = async () => {
      if (++reads === 2) {
        rmSync(path.join(worktree.worktreePath, ".git"));
        writeFileSync(path.join(worktree.worktreePath, ".git"), `gitdir: ${untrustedPath}\n`);
      }
      return listActive();
    };
    const result = await archiveByScope(deps, {
      scope: { kind: "workspace", workspaceId: "ws-private" },
      requestId: "private-marker",
    });
    expect(result.archivedWorkspaceIds).toEqual(["ws-private"]);
    expect(result.removedDirectory).toBe(false);
    expect(existsSync(worktree.worktreePath)).toBe(true);
    expect(reads).toBe(2);
    const warnings = vi.mocked(deps.sessionLogger!.warn).mock.calls;
    expect(warnings).not.toHaveLength(0);
    for (const [details, message] of warnings) {
      expect(details).not.toHaveProperty("err");
      expect(JSON.stringify([details, message])).not.toContain(untrustedPath);
    }
  });

  test("dirty owned worktree refuses before any archive or teardown side effect", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const paseoHome = path.join(tempDir, ".paseo");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "dirty-refusal");
    const changedPath = path.join(worktree.worktreePath, "draft.txt");
    writeFileSync(changedPath, "keep this work");
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [{ workspaceId: "ws-dirty", cwd: worktree.worktreePath, kind: "worktree" }],
    });
    deps.stopWorkspaceSetup = vi.fn(async () => {});
    deps.archiveWorkspaceRecord = vi.fn(deps.archiveWorkspaceRecord);

    await expect(
      archiveByScope(deps, {
        scope: { kind: "workspace", workspaceId: "ws-dirty" },
        requestId: "dirty-refusal",
      }),
    ).rejects.toMatchObject({
      code: "WORKSPACE_ARCHIVE_UNCOMMITTED_CHANGES",
      count: 1,
      paths: ["draft.txt"],
      fingerprint: expect.any(String),
    });
    expect(deps.stopWorkspaceSetup).not.toHaveBeenCalled();
    expect(deps.markWorkspaceArchiving).not.toHaveBeenCalled();
    expect(deps.archiveWorkspaceRecord).not.toHaveBeenCalled();
    expect(deps.agentManager.archiveAgent).not.toHaveBeenCalled();
    expect(deps.killTerminalsForWorkspace).not.toHaveBeenCalled();
    expect(readFileSync(changedPath, "utf8")).toBe("keep this work");
    expect(deps.activeWorkspaces).toHaveLength(1);
  });

  test("retainBackingDirectory archives a dirty owned worktree record without touching its files", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const paseoHome = path.join(tempDir, ".paseo");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "retained-dirty");
    const changedPath = path.join(worktree.worktreePath, "draft.txt");
    writeFileSync(changedPath, "keep this work");
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        { workspaceId: "ws-retained", cwd: worktree.worktreePath, kind: "worktree" },
        { workspaceId: "ws-owner", cwd: worktree.worktreePath, kind: "worktree" },
      ],
    });
    deps.stopWorkspaceSetup = vi.fn(async () => {});
    deps.archiveWorkspaceRecord = vi.fn(deps.archiveWorkspaceRecord);

    const result = await archiveByScope(deps, {
      scope: { kind: "workspace", workspaceId: "ws-retained" },
      requestId: "retained-dirty",
      retainBackingDirectory: true,
    });

    assertArchiveResult(result, {
      archivedWorkspaceIds: ["ws-retained"],
      removedDirectory: false,
    });
    expect(deps.stopWorkspaceSetup).toHaveBeenCalledWith("ws-retained");
    expect(deps.archiveWorkspaceRecord).toHaveBeenCalledWith("ws-retained", expect.any(String));
    expect(readFileSync(changedPath, "utf8")).toBe("keep this work");
    expect(existsSync(worktree.worktreePath)).toBe(true);
    expect(deps.activeWorkspaces.map((workspace) => workspace.workspaceId)).toEqual(["ws-owner"]);
  });

  test("matching fingerprint permits deletion; a changed dirty set refuses again", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const paseoHome = path.join(tempDir, ".paseo");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "fingerprint-refusal");
    writeFileSync(path.join(worktree.worktreePath, "first.txt"), "draft");
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        { workspaceId: "ws-fingerprint", cwd: worktree.worktreePath, kind: "worktree" },
      ],
    });
    const request = {
      scope: { kind: "workspace" as const, workspaceId: "ws-fingerprint" },
      requestId: "fingerprint-refusal",
    };
    const first = await archiveByScope(deps, request).catch((error: unknown) => error);
    expect(first).toBeInstanceOf(DirtyWorktreeArchiveError);
    const fingerprint = (first as DirtyWorktreeArchiveError).fingerprint!;
    writeFileSync(path.join(worktree.worktreePath, "second.txt"), "new draft");
    await expect(
      archiveByScope(deps, {
        ...request,
        confirmDiscardUncommittedChanges: true,
        uncommittedChangesFingerprint: fingerprint,
      }),
    ).rejects.toMatchObject({ count: 2, paths: ["first.txt", "second.txt"] });
    expect(deps.activeWorkspaces).toHaveLength(1);
    expect(existsSync(worktree.worktreePath)).toBe(true);

    const current = await archiveByScope(deps, request).catch((error: unknown) => error);
    const result = await archiveByScope(deps, {
      ...request,
      confirmDiscardUncommittedChanges: true,
      uncommittedChangesFingerprint: (current as DirtyWorktreeArchiveError).fingerprint!,
    });
    expect(result.removedDirectory).toBe(true);
    expect(existsSync(worktree.worktreePath)).toBe(false);
  });

  test("a manager-owned dirty worktree archives and leaves removal to the plugin", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const paseoHome = path.join(tempDir, ".paseo");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "manager-owned-dirty");
    writeFileSync(path.join(worktree.worktreePath, "manager-state.txt"), "plugin marker");
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        {
          workspaceId: "ws-manager-owned",
          cwd: worktree.worktreePath,
          kind: "worktree",
          isPaseoOwnedWorktree: true,
          worktreeRoot: worktree.worktreePath,
          mainRepoRoot: repoDir,
          worktreeManagerPluginId: "fixture-manager",
        },
      ],
    });
    deps.worktreeManagers = {
      removeWorktree: vi.fn(async () => null),
    };

    const result = await archiveByScope(deps, {
      scope: { kind: "workspace", workspaceId: "ws-manager-owned" },
      requestId: "manager-owned-dirty",
    });

    assertArchiveResult(result, {
      archivedWorkspaceIds: ["ws-manager-owned"],
      removedDirectory: false,
    });
    expect(result.directoryLeftBehind?.path).toBe(worktree.worktreePath);
    expect(existsSync(worktree.worktreePath)).toBe(true);
    expect(readFileSync(path.join(worktree.worktreePath, "manager-state.txt"), "utf8")).toBe(
      "plugin marker",
    );
  });

  test("tracked changes report relative paths and cap the displayed list at ten", async () => {
    const { tempDir, repoDir } = createGitRepo();
    const tracked = path.join(repoDir, "tracked.txt");
    writeFileSync(tracked, "original");
    execFileSync("git", ["add", "tracked.txt"], { cwd: repoDir, stdio: "pipe" });
    execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-m", "tracked"], {
      cwd: repoDir,
      stdio: "pipe",
    });
    const paseoHome = path.join(tempDir, ".paseo");
    const worktree = await createAmbleOwnedWorktree(repoDir, paseoHome, "tracked-refusal");
    writeFileSync(path.join(worktree.worktreePath, "tracked.txt"), "edited");
    for (let index = 0; index < 11; index++) {
      writeFileSync(path.join(worktree.worktreePath, `untracked-${index}.txt`), "draft");
    }
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        { workspaceId: "ws-tracked", cwd: worktree.worktreePath, kind: "worktree" },
      ],
    });
    const error = await archiveByScope(deps, {
      scope: { kind: "workspace", workspaceId: "ws-tracked" },
      requestId: "tracked-refusal",
    }).catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(DirtyWorktreeArchiveError);
    expect(error).toMatchObject({ count: 12 });
    expect((error as DirtyWorktreeArchiveError).paths).toHaveLength(10);
    expect((error as DirtyWorktreeArchiveError).paths).toContain("tracked.txt");
    expect(
      (error as DirtyWorktreeArchiveError).paths.every((entry) => !path.isAbsolute(entry)),
    ).toBe(true);
  });

  test("ignored-only worktree archives and status inspection failure refuses", async () => {
    const { tempDir, repoDir } = createGitRepo();
    writeFileSync(path.join(repoDir, ".gitignore"), "ignored.txt\n");
    execFileSync("git", ["add", ".gitignore"], { cwd: repoDir, stdio: "pipe" });
    execFileSync("git", ["-c", "commit.gpgsign=false", "commit", "-m", "ignore"], {
      cwd: repoDir,
      stdio: "pipe",
    });
    const paseoHome = path.join(tempDir, ".paseo");
    const ignored = await createAmbleOwnedWorktree(repoDir, paseoHome, "ignored-only");
    writeFileSync(path.join(ignored.worktreePath, "ignored.txt"), "cache");
    const ignoredDeps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        { workspaceId: "ws-ignored", cwd: ignored.worktreePath, kind: "worktree" },
      ],
    });
    expect(
      (
        await archiveByScope(ignoredDeps, {
          scope: { kind: "workspace", workspaceId: "ws-ignored" },
          requestId: "ignored-only",
        })
      ).removedDirectory,
    ).toBe(true);

    const unreadable = await createAmbleOwnedWorktree(repoDir, paseoHome, "status-failure");
    rmSync(path.join(unreadable.worktreePath, ".git"));
    const deps = createArchiveDeps({
      paseoHome,
      activeWorkspaces: [
        { workspaceId: "ws-status-failure", cwd: unreadable.worktreePath, kind: "worktree" },
      ],
    });
    deps.archiveWorkspaceRecord = vi.fn(deps.archiveWorkspaceRecord);
    await expect(
      archiveByScope(deps, {
        scope: { kind: "workspace", workspaceId: "ws-status-failure" },
        requestId: "status-failure",
      }),
    ).rejects.toMatchObject({ statusCheckFailed: true, fingerprint: null });
    expect(deps.archiveWorkspaceRecord).not.toHaveBeenCalled();
    expect(existsSync(unreadable.worktreePath)).toBe(true);
  });
});
