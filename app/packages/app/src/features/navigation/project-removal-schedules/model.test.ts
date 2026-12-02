import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { describe, expect, it, vi } from "vitest";
import type { ProjectDescriptor } from "@/stores/session-store";
import { applyScheduleChange, checkProjectSchedules, type AffectedHost } from "./actions";
import { findSchedulesUsingProjects, listMoveDestinations, type HostRemovalScope } from "./model";

function project(
  projectId: string,
  projectRootPath: string,
  projectKind: ProjectDescriptor["projectKind"] = "git",
): ProjectDescriptor {
  return {
    projectId,
    projectRootPath,
    projectKind,
    projectDisplayName: projectId,
    projectCustomName: null,
  };
}

function schedule(
  id: string,
  cwd: string,
  overrides: Partial<ScheduleSummary> = {},
  isolation?: "local" | "worktree",
): ScheduleSummary {
  return {
    id,
    name: id,
    prompt: "Run the batch",
    cadence: { type: "cron", expression: "0 9 * * *" },
    target: { type: "new-agent", config: { provider: "claude", cwd, isolation } },
    status: "active",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    nextRunAt: null,
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    ...overrides,
  };
}

function scope(projects: ProjectDescriptor[], removed = "old"): HostRemovalScope {
  return { removedProjectIds: new Set([removed]), projects, workspaces: [] };
}

function ids(schedules: readonly ScheduleSummary[]): string[] {
  return schedules.map((entry) => entry.id);
}

describe("findSchedulesUsingProjects", () => {
  const projects = [project("old", "C:\\Work\\old"), project("other", "C:\\Work\\other")];

  it("matches Windows folders whatever the separators and letter case", () => {
    const found = findSchedulesUsingProjects(
      [
        schedule("same", "C:/work/OLD/"),
        schedule("inside", "C:\\Work\\old\\app"),
        schedule("sibling", "C:\\Work\\old-copy"),
        schedule("elsewhere", "C:\\Work\\other"),
      ],
      scope(projects),
    );
    expect(ids(found)).toEqual(["same", "inside"]);
  });

  it("keeps letter case significant for POSIX folders", () => {
    const found = findSchedulesUsingProjects(
      [schedule("same", "/work/Old"), schedule("different", "/work/old")],
      scope([project("old", "/work/Old")]),
    );
    expect(ids(found)).toEqual(["same"]);
  });

  it("ignores paused, finished and existing-agent schedules", () => {
    const found = findSchedulesUsingProjects(
      [
        schedule("paused", "C:\\Work\\old", { status: "paused" }),
        schedule("done", "C:\\Work\\old", { status: "completed" }),
        schedule("heartbeat", "C:\\Work\\old", {
          target: { type: "agent", agentId: "7b0f3a3e-6a53-4a53-9d0b-0d7a2a7d6a11" },
        }),
      ],
      scope(projects),
    );
    expect(found).toEqual([]);
  });

  it("leaves a folder to the remaining project that holds it most closely", () => {
    const found = findSchedulesUsingProjects(
      [schedule("parent", "/work/notes"), schedule("child", "/work/app/src")],
      scope([project("old", "/work"), project("app", "/work/app")]),
    );
    expect(ids(found)).toEqual(["parent"]);
  });

  it("includes folders of the removed project's workspaces", () => {
    const found = findSchedulesUsingProjects([schedule("worktree", "/trees/feature")], {
      ...scope([project("old", "/work/old")]),
      workspaces: [{ projectId: "old", workspaceDirectory: "/trees/feature" }],
    });
    expect(ids(found)).toEqual(["worktree"]);
  });
});

describe("listMoveDestinations", () => {
  const projects = [
    project("old", "/work/old"),
    project("repo", "/work/repo"),
    project("folder", "/work/folder", "non_git"),
    project("chats", "/home/a/.amble/chat-workspaces/Chats", "non_git"),
  ];

  it("offers the other projects, without the managed chat folder", () => {
    const found = listMoveDestinations(scope(projects), [schedule("a", "/work/old")]);
    expect(found.map((entry) => entry.projectId)).toEqual(["repo", "folder"]);
  });

  it("offers only Git projects when a schedule creates worktrees", () => {
    const found = listMoveDestinations(scope(projects), [
      schedule("a", "/work/old", {}, "worktree"),
    ]);
    expect(found.map((entry) => entry.projectId)).toEqual(["repo"]);
  });
});

describe("checkProjectSchedules", () => {
  const input = {
    targets: [{ serverId: "host", projectId: "old" }],
    getScope: () => ({ projects: [project("old", "/work/old")], workspaces: [] }),
    getHostName: () => "Desk",
  };

  it("lists the affected schedules by computer", async () => {
    const result = await checkProjectSchedules({
      ...input,
      getClient: () => ({
        scheduleList: async () => ({
          requestId: "r",
          schedules: [schedule("a", "/work/old")],
          error: null,
        }),
      }),
    });
    expect(result.unchecked).toBe(false);
    expect(result.hosts).toMatchObject([{ serverId: "host", hostName: "Desk" }]);
    expect(ids(result.hosts[0].schedules)).toEqual(["a"]);
  });

  it("says the check did not happen when the list fails", async () => {
    const result = await checkProjectSchedules({
      ...input,
      getClient: () => ({
        scheduleList: async () => ({ requestId: "r", schedules: [], error: "denied" }),
      }),
    });
    expect(result).toEqual({ hosts: [], unchecked: true });
  });

  it("stops waiting for a computer that does not answer", async () => {
    const result = await checkProjectSchedules({
      ...input,
      timeoutMs: 1,
      getClient: () => ({ scheduleList: () => new Promise<never>(() => {}) }),
    });
    expect(result).toEqual({ hosts: [], unchecked: true });
  });
});

describe("applyScheduleChange", () => {
  const host: AffectedHost = {
    serverId: "host",
    hostName: "Desk",
    schedules: [schedule("a", "/work/old"), schedule("b", "/work/old")],
    destinations: [],
  };
  const answer = (error: string | null) => ({ requestId: "r", schedule: null, error });

  it("returns only the schedules that did not change", async () => {
    const client = {
      schedulePause: vi.fn(async ({ id }: { id: string }) => answer(id === "b" ? "busy" : null)),
      scheduleUpdate: vi.fn(),
    };
    const result = await applyScheduleChange({
      hosts: [host],
      change: { kind: "pause" },
      getClient: () => client,
    });
    expect(result.failedNames).toEqual(["b"]);
    expect(ids(result.remaining[0].schedules)).toEqual(["b"]);
  });

  it("moves each schedule to its computer's chosen folder", async () => {
    const client = {
      schedulePause: vi.fn(),
      scheduleUpdate: vi.fn(async () => answer(null)),
    };
    const result = await applyScheduleChange({
      hosts: [host],
      change: { kind: "move", directories: { host: "/work/repo" } },
      getClient: () => client,
    });
    expect(result).toEqual({ remaining: [], failedNames: [] });
    expect(client.scheduleUpdate).toHaveBeenCalledWith({
      id: "a",
      newAgentConfig: { cwd: "/work/repo" },
    });
    expect(client.schedulePause).not.toHaveBeenCalled();
  });
});
