import { createHash } from "node:crypto";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { WorkspaceCleanupCancelledError } from "./errors.js";
import { scanWorkspaceCleanup } from "./scan.js";
import { createRealRepoFixture, removeOwnedTempDir, type RealRepoFixture } from "./test-support.js";
import type {
  CleanupAgentEvidence,
  CleanupGitEvidence,
  CleanupProjectRecord,
  CleanupWorkspaceActivity,
  CleanupWorkspaceRecord,
  WorkspaceCleanupScanDependencies,
} from "./types.js";

function headOid(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const NOW = Date.parse("2026-10-20T12:00:00.000Z");
const IDLE = "2026-09-01T10:00:00.000Z";

let fixture: RealRepoFixture;

beforeEach(async () => {
  fixture = await createRealRepoFixture();
});

afterEach(async () => {
  await removeOwnedTempDir(fixture.root, "amble-cleanup-repo-");
});

function project(input: {
  projectId: string;
  name: string;
  rootPath: string;
}): CleanupProjectRecord {
  return { ...input, archivedAt: null };
}

function workspace(input: {
  workspaceId: string;
  projectId: string;
  cwd: string;
  kind: CleanupWorkspaceRecord["kind"];
  name: string;
  branch?: string | null;
  owned?: boolean;
  pinnedAt?: string | null;
  updatedAt?: string;
  origin?: CleanupWorkspaceRecord["origin"];
}): CleanupWorkspaceRecord {
  return {
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    cwd: input.cwd,
    kind: input.kind,
    name: input.name,
    branch: input.branch ?? null,
    createdAt: "2026-08-01T10:00:00.000Z",
    updatedAt: input.updatedAt ?? IDLE,
    archivedAt: null,
    pinnedAt: input.pinnedAt ?? null,
    isPaseoOwnedWorktree: input.owned ?? input.kind === "worktree",
    ...(input.origin ? { origin: input.origin } : {}),
  };
}

const cleanGit: CleanupGitEvidence = {
  state: "clean",
  review: "merged",
  ahead: 0,
  behind: 0,
  checkedAt: "2026-10-20T11:00:00.000Z",
  headOid: headOid("clean"),
  checkoutIdentity: "checkout-p1",
  mergedIntoBase: true,
};

function fixtureDependencies(options?: {
  agentEvidence?: CleanupAgentEvidence[];
  agentFailure?: boolean;
  activityEvidence?: CleanupWorkspaceActivity[];
  activityFailure?: boolean;
  omitActivityPort?: boolean;
  extraProjects?: CleanupProjectRecord[];
  extraWorkspaces?: CleanupWorkspaceRecord[];
  gitById?: Record<string, CleanupGitEvidence>;
  maxWorkspaces?: number;
  includesOriginReasons?: boolean;
}): WorkspaceCleanupScanDependencies {
  const projects = [
    project({ projectId: "p1", name: "Shop", rootPath: fixture.repoRoot }),
    project({ projectId: "p2", name: "Docs", rootPath: join(fixture.root, "docs") }),
    ...(options?.extraProjects ?? []),
  ];
  const workspaces: CleanupWorkspaceRecord[] = [
    workspace({
      workspaceId: "w-main",
      projectId: "p1",
      cwd: fixture.repoRoot,
      kind: "local_checkout",
      name: "Main",
      branch: "main",
    }),
    workspace({
      workspaceId: "w-clean",
      projectId: "p1",
      cwd: fixture.cleanWorktree,
      kind: "worktree",
      name: "Billing retry",
      branch: "topic/clean",
    }),
    workspace({
      workspaceId: "w-dirty",
      projectId: "p1",
      cwd: fixture.dirtyWorktree,
      kind: "worktree",
      name: "Draft billing",
      branch: "topic/dirty",
    }),
    workspace({
      workspaceId: "w-missing",
      projectId: "p1",
      cwd: join(fixture.root, "gone"),
      kind: "worktree",
      name: "Removed folder",
      branch: "topic/gone",
    }),
    workspace({
      workspaceId: "w-docs",
      projectId: "p2",
      cwd: join(fixture.root, "docs"),
      kind: "directory",
      name: "Notes",
    }),
    ...(options?.extraWorkspaces ?? []),
  ];
  const agents: CleanupAgentEvidence[] = options?.agentEvidence ?? [
    { workspaceId: "w-main", running: 0, lastActivityAt: null },
    { workspaceId: "w-clean", running: 0, lastActivityAt: IDLE },
    { workspaceId: "w-dirty", running: 1, lastActivityAt: NOW.toString() },
    { workspaceId: "w-missing", running: 0, lastActivityAt: IDLE },
    { workspaceId: "w-docs", running: 0, lastActivityAt: IDLE },
  ];
  const activity: CleanupWorkspaceActivity[] = options?.activityEvidence ?? [
    { workspaceId: "w-main", activeTerminals: 0, setupRunning: false },
    { workspaceId: "w-clean", activeTerminals: 0, setupRunning: false },
    { workspaceId: "w-dirty", activeTerminals: 0, setupRunning: false },
    { workspaceId: "w-missing", activeTerminals: 0, setupRunning: false },
    { workspaceId: "w-docs", activeTerminals: 0, setupRunning: false },
  ];
  return {
    listProjects: async () => projects,
    listWorkspaces: async () => workspaces,
    listAgentEvidence: async () => {
      if (options?.agentFailure) throw new Error("agent store unavailable");
      return agents;
    },
    ...(options?.omitActivityPort
      ? {}
      : {
          listWorkspaceActivity: async () => {
            if (options?.activityFailure) throw new Error("terminal store unavailable");
            return activity;
          },
        }),
    readGitEvidence: async (record) => {
      const explicit = options?.gitById?.[record.workspaceId];
      if (explicit) return explicit;
      if (record.workspaceId === "w-dirty") {
        return {
          state: "dirty",
          review: "open",
          ahead: 2,
          behind: 0,
          checkedAt: NOW.toString(),
          headOid: headOid("dirty"),
          checkoutIdentity: "checkout-p1",
          mergedIntoBase: false,
        };
      }
      return {
        ...cleanGit,
        headOid: headOid(record.workspaceId),
        checkoutIdentity: "checkout-p1",
      };
    },
    now: () => NOW,
    ...(options?.maxWorkspaces ? { maxWorkspaces: options.maxWorkspaces } : {}),
    ...(options?.includesOriginReasons
      ? { includesOriginReasons: () => options.includesOriginReasons === true }
      : {}),
  };
}

test("scans a real repository and keeps protected rows with truthful blockers", async () => {
  const result = await scanWorkspaceCleanup(fixtureDependencies(), { projectIds: ["p1"] });
  const byId = new Map(result.candidates.map((candidate) => [candidate.workspaceId, candidate]));

  const clean = byId.get("w-clean")!;
  expect(clean.tier).toBe("ready");
  expect(clean.blockers).toEqual([]);
  expect(clean.reasons).toEqual(expect.arrayContaining(["inactive", "clean", "merged-review"]));
  expect(clean.size.status).toBe("measured");
  expect(clean.size.bytes).toBeGreaterThan(0);
  expect(clean.idleDays).toBe(49);

  const main = byId.get("w-main")!;
  expect(main.tier).toBe("protected");
  expect(main.blockers).toContain("main-workspace");

  const dirty = byId.get("w-dirty")!;
  expect(dirty.tier).toBe("protected");
  expect(dirty.blockers).toEqual(
    expect.arrayContaining(["dirty-files", "open-review", "unpushed-commits", "running-agent"]),
  );

  const missing = byId.get("w-missing")!;
  expect(missing.tier).toBe("protected");
  expect(missing.blockers).toContain("workspace-unavailable");

  expect(byId.has("w-docs")).toBe(false);
  expect(result.status).toBe("partial");
  expect(JSON.stringify(result)).not.toContain(fixture.root);
  expect(JSON.stringify(result)).not.toContain("draft.txt");
});

test("labels Bot and schedule workspaces only for clients that accept origin reasons", async () => {
  const extraWorkspaces = [
    workspace({
      workspaceId: "w-bot",
      projectId: "p1",
      cwd: fixture.cleanWorktree,
      kind: "worktree",
      name: "Bots: research",
      branch: "topic/bot",
      origin: "bot-run",
    }),
    workspace({
      workspaceId: "w-schedule",
      projectId: "p1",
      cwd: fixture.cleanWorktree,
      kind: "worktree",
      name: "Nightly check",
      branch: "topic/schedule",
      origin: "automation-run",
    }),
    workspace({
      workspaceId: "w-person",
      projectId: "p1",
      cwd: fixture.cleanWorktree,
      kind: "worktree",
      name: "My branch",
      branch: "topic/person",
    }),
  ];
  const evidence = extraWorkspaces.map((entry) => ({
    workspaceId: entry.workspaceId,
    running: 0,
    lastActivityAt: IDLE,
  }));
  const activity = extraWorkspaces.map((entry) => ({
    workspaceId: entry.workspaceId,
    activeTerminals: 0,
    setupRunning: false,
  }));
  const accepted = await scanWorkspaceCleanup(
    fixtureDependencies({
      extraWorkspaces,
      agentEvidence: evidence,
      activityEvidence: activity,
      includesOriginReasons: true,
    }),
    { projectIds: ["p1"] },
  );
  const acceptedById = new Map(
    accepted.candidates.map((candidate) => [candidate.workspaceId, candidate]),
  );
  expect(acceptedById.get("w-bot")?.reasons).toContain("bot-run");
  expect(acceptedById.get("w-schedule")?.reasons).toContain("automation-run");
  expect(acceptedById.get("w-person")?.reasons).not.toContain("bot-run");
  expect(acceptedById.get("w-person")?.reasons).not.toContain("automation-run");

  const legacy = await scanWorkspaceCleanup(
    fixtureDependencies({
      extraWorkspaces,
      agentEvidence: evidence,
      activityEvidence: activity,
    }),
    { projectIds: ["p1"] },
  );
  for (const candidate of legacy.candidates) {
    expect(candidate.reasons).not.toContain("bot-run");
    expect(candidate.reasons).not.toContain("automation-run");
  }
});

test("project scope is exact and a foreign project cannot leak into the response", async () => {
  const result = await scanWorkspaceCleanup(fixtureDependencies(), { projectIds: ["p2"] });
  expect(result.candidates.map((candidate) => candidate.workspaceId)).toEqual(["w-docs"]);
  expect(result.candidates[0]?.projectName).toBe("Docs");
  expect(result.candidates[0]?.tier).toBe("protected");
  expect(result.candidates[0]?.blockers).toContain("not-a-git-checkout");

  const unavailable = await scanWorkspaceCleanup(fixtureDependencies(), {
    projectIds: ["p-unknown"],
  });
  expect(unavailable.candidates).toEqual([]);
  expect(unavailable.errors).toEqual([
    expect.objectContaining({
      projectId: "p-unknown",
      code: "WORKSPACE_CLEANUP_PROJECT_UNAVAILABLE",
    }),
  ]);
});

test("unknown agent evidence protects every row instead of guessing", async () => {
  const result = await scanWorkspaceCleanup(fixtureDependencies({ agentFailure: true }), {
    projectIds: ["p1"],
  });
  expect(result.status).toBe("partial");
  for (const candidate of result.candidates) {
    expect(candidate.tier).toBe("protected");
    expect(candidate.blockers).toContain("unknown-agent-state");
  }
});

test("open terminals and a running setup script protect their own rows", async () => {
  const extraWorkspaces = [
    workspace({
      workspaceId: "w-term",
      projectId: "p1",
      cwd: fixture.cleanWorktree,
      kind: "worktree",
      name: "Terminal row",
      branch: "topic/term",
    }),
    workspace({
      workspaceId: "w-setup",
      projectId: "p1",
      cwd: fixture.cleanWorktree,
      kind: "worktree",
      name: "Setup row",
      branch: "topic/setup",
    }),
  ];
  const activity: CleanupWorkspaceActivity[] = [
    { workspaceId: "w-term", activeTerminals: 1, setupRunning: false },
    { workspaceId: "w-setup", activeTerminals: 0, setupRunning: true },
  ];
  const result = await scanWorkspaceCleanup(
    fixtureDependencies({
      extraWorkspaces,
      activityEvidence: activity,
      agentEvidence: [
        { workspaceId: "w-term", running: 0, lastActivityAt: IDLE },
        { workspaceId: "w-setup", running: 0, lastActivityAt: IDLE },
      ],
    }),
    { projectIds: ["p1"] },
  );
  const byId = new Map(result.candidates.map((candidate) => [candidate.workspaceId, candidate]));
  expect(byId.get("w-term")?.blockers).toContain("active-terminals");
  expect(byId.get("w-setup")?.blockers).toContain("setup-running");
});

test("an absent or failing activity port is unknown and protected for every row", async () => {
  for (const options of [{ omitActivityPort: true }, { activityFailure: true }]) {
    const result = await scanWorkspaceCleanup(fixtureDependencies(options), { projectIds: ["p1"] });
    for (const candidate of result.candidates) {
      expect(candidate.tier).toBe("protected");
      expect(candidate.blockers).toContain("unknown-activity-state");
      expect(candidate.activity.state).toBe("unknown");
    }
  }
});

test("unmerged, unknown-upstream and identity-poor branches are protected", async () => {
  const extraWorkspaces = ["w-nopr", "w-nomerge", "w-unknown-upstream", "w-notgit", "w-nohead"].map(
    (workspaceId) =>
      workspace({
        workspaceId,
        projectId: "p1",
        cwd: fixture.cleanWorktree,
        kind: "worktree",
        name: workspaceId,
        branch: `topic/${workspaceId}`,
      }),
  );
  const gitById: Record<string, CleanupGitEvidence> = {
    "w-nopr": {
      ...cleanGit,
      review: "none",
      headOid: headOid("nopr"),
      mergedIntoBase: true,
    },
    "w-nomerge": {
      ...cleanGit,
      review: "none",
      headOid: headOid("nomerge"),
      mergedIntoBase: false,
    },
    "w-unknown-upstream": {
      ...cleanGit,
      ahead: null,
      headOid: headOid("unknown-upstream"),
      mergedIntoBase: true,
    },
    "w-notgit": {
      ...cleanGit,
      state: "not-git",
      review: "unknown",
      headOid: null,
      checkoutIdentity: null,
      mergedIntoBase: null,
    },
    "w-nohead": {
      ...cleanGit,
      headOid: null,
      mergedIntoBase: true,
    },
  };
  const result = await scanWorkspaceCleanup(
    fixtureDependencies({
      extraWorkspaces,
      gitById,
      agentEvidence: extraWorkspaces.map((entry) => ({
        workspaceId: entry.workspaceId,
        running: 0,
        lastActivityAt: IDLE,
      })),
      activityEvidence: extraWorkspaces.map((entry) => ({
        workspaceId: entry.workspaceId,
        activeTerminals: 0,
        setupRunning: false,
      })),
    }),
    { projectIds: ["p1"] },
  );
  const byId = new Map(result.candidates.map((candidate) => [candidate.workspaceId, candidate]));
  expect(byId.get("w-nopr")?.tier).toBe("review");
  expect(byId.get("w-nopr")?.blockers).toEqual([]);
  expect(byId.get("w-nomerge")?.blockers).toContain("branch-not-merged");
  expect(byId.get("w-unknown-upstream")?.blockers).toContain("unknown-upstream");
  expect(byId.get("w-notgit")?.blockers).toContain("not-a-git-checkout");
  expect(byId.get("w-nohead")?.blockers).toContain("unknown-git-status");
});

test("bounds the scan and reports truncation", async () => {
  const result = await scanWorkspaceCleanup(fixtureDependencies({ maxWorkspaces: 2 }), {
    projectIds: ["p1"],
  });
  expect(result.candidates).toHaveLength(2);
  expect(result.truncated).toBe(true);
  expect(result.status).toBe("partial");
});

test("cancellation stops before a partial result is returned", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    scanWorkspaceCleanup(fixtureDependencies(), {
      projectIds: ["p1"],
      signal: controller.signal,
    }),
  ).rejects.toBeInstanceOf(WorkspaceCleanupCancelledError);
});

test("progress is monotonic and reaches the exact total", async () => {
  const progress: Array<{ scanned: number; total: number }> = [];
  await scanWorkspaceCleanup(fixtureDependencies(), {
    projectIds: ["p1"],
    onProgress: (entry) => progress.push(entry),
  });
  expect(progress.length).toBeGreaterThan(0);
  expect(progress.at(-1)).toEqual({ scanned: 4, total: 4 });
  let previous = 0;
  for (const entry of progress) {
    expect(entry.scanned).toBeGreaterThanOrEqual(previous);
    previous = entry.scanned;
  }
});
