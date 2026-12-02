import { beforeEach, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { createComparisonPorts } from "./runtime";
import type { Comparison, ComparisonRun } from "./model";

const fixture = vi.hoisted(() => ({
  client: {
    createWorkspace: vi.fn(),
    createAgent: vi.fn(),
    workspaceGitToolsSnapshot: vi.fn(),
    fetchAgent: vi.fn(),
    cancelAgent: vi.fn(),
    checkoutMerge: vi.fn(),
  },
  runtime: {
    connectionStatus: "online",
    authFailureReason: null,
    clientGeneration: 1,
    connectionEpoch: 2,
  },
  permissions: ["workspace.read", "workspace.write", "workspace.manage"],
  workspaces: new Map<string, { id: string; projectId: string; workspaceDirectory: string }>(),
  accept: vi.fn(),
  archive: vi.fn(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ ...fixture.runtime, client: fixture.client }),
    acceptWorkspaceSnapshots: fixture.accept,
  }),
}));
vi.mock("@/stores/session-store", () => ({
  normalizeWorkspaceDescriptor: (workspace: unknown) => workspace,
  useSessionStore: {
    getState: () => ({
      sessions: {
        host: {
          clientGeneration: fixture.runtime.clientGeneration,
          projects: new Map([["project", {}]]),
          workspaces: fixture.workspaces,
          serverInfo: {
            permissions: fixture.permissions,
            features: { gitTools: true, workspaceMultiplicity: true },
          },
        },
      },
    }),
  },
}));
vi.mock("@/workspace/workspace-archive", () => ({ archiveWorkspaceAfterSuccess: fixture.archive }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getAllKeys: vi.fn(), getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000000" }));
const scope = { serverId: "host", workspaceId: "target", projectId: "project", cwd: "/repo" };
const run: ComparisonRun = {
  workspaceId: "run",
  agentId: "agent",
  branch: "compare-a",
  cwd: "/worktrees/a",
  profile: {
    id: "profile",
    name: "Chosen profile",
    provider: "configured-provider",
    model: "configured-model",
    modeId: "plan",
    featureValues: { configuredFeature: true },
  },
  status: "running",
  reviewedHead: null,
};
const record: Comparison = {
  version: 1,
  id: "comparison",
  task: "The exact task",
  createdAt: "2026-10-23T00:00:00Z",
  baseHead: "a".repeat(40),
  targetBranch: "main",
  phase: "running",
  selected: null,
  runs: [run, { ...run, workspaceId: "other" }],
};
const ports = (enabled = () => true) =>
  createComparisonPorts(scope, fixture.client as unknown as DaemonClient, () => true, enabled);
beforeEach(() => {
  vi.clearAllMocks();
  fixture.runtime.connectionEpoch = 2;
  fixture.runtime.connectionStatus = "online";
  fixture.permissions = ["workspace.read", "workspace.write", "workspace.manage"];
  fixture.workspaces.clear();
  fixture.workspaces.set("target", {
    id: "target",
    projectId: "project",
    workspaceDirectory: "/repo",
  });
  fixture.workspaces.set("run", {
    id: "run",
    projectId: "project",
    workspaceDirectory: "/worktrees/a",
  });
});
it("passes a pinned base and explicit branch to the existing workspace creation owner", async () => {
  fixture.client.createWorkspace.mockResolvedValue({
    error: null,
    workspace: fixture.workspaces.get("run"),
  });
  await ports().prepare({ comparison: record, run });
  expect(fixture.client.createWorkspace).toHaveBeenCalledWith(
    expect.objectContaining({
      workspaceId: run.workspaceId,
      source: expect.objectContaining({
        kind: "worktree",
        action: "branch-off",
        refName: record.baseHead,
        branchName: run.branch,
      }),
    }),
  );
});
it("uses the exact prompt/profile and explicitly disables auto-archive", async () => {
  fixture.client.createAgent.mockResolvedValue({
    id: run.agentId,
    workspaceId: run.workspaceId,
    cwd: run.cwd,
  });
  await ports().launch({ comparison: record, run });
  expect(fixture.client.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      agentId: run.agentId,
      workspaceId: run.workspaceId,
      initialPrompt: record.task,
      taskMode: "agent",
      autoArchive: false,
      config: expect.objectContaining({
        provider: run.profile.provider,
        model: run.profile.model,
        modeId: run.profile.modeId,
        featureValues: run.profile.featureValues,
      }),
    }),
  );
});
it("rechecks switch, connection epoch, project and retired hosted provider at dispatch", async () => {
  await expect(ports(() => false).launch({ comparison: record, run })).rejects.toThrow(
    "COMPARE_READ_ONLY",
  );
  const stale = ports();
  fixture.runtime.connectionEpoch++;
  await expect(stale.stop(run)).rejects.toThrow("COMPARE_ACCESS_UNAVAILABLE");
  fixture.workspaces.set("run", {
    id: "run",
    projectId: "foreign",
    workspaceDirectory: "/worktrees/a",
  });
  await expect(ports().launch({ comparison: record, run })).rejects.toThrow(
    "COMPARE_SCOPE_CHANGED",
  );
  fixture.workspaces.set("run", {
    id: "run",
    projectId: "project",
    workspaceDirectory: "/worktrees/a",
  });
  await expect(
    ports().launch({
      comparison: record,
      run: { ...run, profile: { ...run.profile, provider: "amble-ai" } },
    }),
  ).rejects.toThrow(
    "COMPARE_TASK_OR_PROVIDER_UNAVAILABLE",
  );
  expect(fixture.client.createAgent).not.toHaveBeenCalled();
});
it("does not expose metadata or RPCs to app-only/missing-permission sessions", () => {
  fixture.permissions = ["workspace.read"];
  expect(ports().canRead()).toBe(false);
  expect(ports().canWrite()).toBe(false);
});
it("reuses clean-target merge and archive without dirty-discard confirmation", async () => {
  fixture.client.checkoutMerge.mockResolvedValue({ error: null, success: true });
  const owner = ports();
  await owner.integrate(run, "main");
  expect(fixture.client.checkoutMerge).toHaveBeenCalledExactlyOnceWith(run.cwd, {
    baseRef: "main",
    strategy: "merge",
    requireCleanTarget: true,
  });
  expect(fixture.archive).not.toHaveBeenCalled();
  await owner.archive(run);
  expect(fixture.archive).toHaveBeenCalledExactlyOnceWith({
    client: fixture.client,
    workspace: { serverId: scope.serverId, workspaceId: run.workspaceId },
  });
});
