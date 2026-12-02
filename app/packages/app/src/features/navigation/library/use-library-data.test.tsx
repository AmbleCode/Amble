// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Agent } from "@/stores/session-store";
import { useSessionStore } from "@/stores/session-store";
import { useLibraryData } from "./use-library-data";

vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  return {
    useSessionStore: create(() => ({
      sessions: { host: { agents: new Map(), workspaces: new Map(), agentStreamHead: new Map() } },
    })),
  };
});
vi.mock("@/runtime/host-runtime", () => {
  const hosts = [{ serverId: "host", label: "Computer" }];
  return {
    useHosts: () => hosts,
    isHostRuntimeConnected: () => true,
    getHostRuntimeStore: () => ({ subscribe: () => () => {}, getSnapshot: () => "online" }),
  };
});
vi.mock("@/types/host-connection", () => ({ hostDisplayName: () => "Computer" }));
vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => false }));
vi.mock("@/stores/mobile-host-selection-store", () => {
  const ids: string[] = [];
  return { useMobileHostSelection: () => ids };
});
vi.mock("@/stores/sidebar-order-store", () => {
  const pins: string[] = [];
  return { useSidebarOrderStore: () => pins };
});
vi.mock("@/projects/icons", () => {
  const icons = new Map();
  return { useProjectIcons: () => icons };
});
vi.mock("@/hooks/use-sidebar-workspace-entries", () => {
  const entries = new Map();
  return { useSidebarWorkspaceEntries: () => entries };
});
vi.mock("@/hooks/use-sidebar-workspaces-list", () => {
  const placement = {
    serverId: "host",
    workspaceId: "ws",
    workspaceKey: "host:ws",
    projectViewKey: "project",
    projectName: "Project",
    projectKind: "git",
    workspaceKind: "worktree",
    name: "main",
  };
  const list = {
    projects: [
      {
        viewKey: "project",
        projectName: "Project",
        projectKind: "git",
        iconWorkingDir: "/repo",
        hosts: [
          {
            serverId: "host",
            projectId: "project",
            iconWorkingDir: "/repo",
            worktreeSupport: "supported",
          },
        ],
        workspaces: [placement],
      },
    ],
    workspacePlacements: [placement],
    isLoading: false,
    refreshAll: () => {},
  };
  return { useSidebarWorkspacesList: () => list };
});
afterEach(cleanup);

function agent(overrides: Partial<Agent> = {}): Agent {
  return {
    serverId: "host",
    id: "agent",
    provider: "codex",
    workspaceId: "ws",
    title: "Current conversation",
    status: "running",
    turn: { phase: "open", turnId: "turn", startedAt: new Date(0), cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastActivityAt: new Date(0),
    lastUserMessageAt: null,
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: false,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    cwd: "/repo",
    model: null,
    parentAgentId: null,
    labels: {},
    projectPlacement: {
      projectKey: "project",
      projectName: "Project",
      workspaceName: "main",
    } as Agent["projectPlacement"],
    ...overrides,
  };
}

test("actual Library adapter ignores stream chunks but immediately updates working, attention and titles", () => {
  const initial = agent();
  act(() =>
    useSessionStore.setState(({ sessions }) => ({
      sessions: {
        ...sessions,
        host: { ...sessions.host!, agents: new Map([[initial.id, initial]]) },
      },
    })),
  );
  let renders = 0;
  const view = renderHook(() => {
    renders++;
    return useLibraryData();
  });
  const original = view.result.current;
  expect(original.allProjects[0]?.workingCount).toBe(1);
  expect(original.allProjects[0]?.workspaces[0]?.lastPromptPreview).toBe("Current conversation");
  const initialRenders = renders;
  for (let chunk = 0; chunk < 100; chunk++) {
    act(() =>
      useSessionStore.setState(({ sessions }) => ({
        sessions: { ...sessions, host: { ...sessions.host!, agentStreamHead: new Map() } },
      })),
    );
  }
  expect(renders).toBe(initialRenders);
  expect(view.result.current).toBe(original);

  const completed = agent({
    title: "Updated title",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    requiresAttention: true,
    attentionReason: "finished",
  });
  act(() =>
    useSessionStore.setState(({ sessions }) => ({
      sessions: {
        ...sessions,
        host: { ...sessions.host!, agents: new Map([[completed.id, completed]]) },
      },
    })),
  );
  expect(view.result.current.allProjects[0]?.workingCount).toBe(0);
  expect(view.result.current.allProjects[0]?.readyCount).toBe(1);
  expect(view.result.current.allProjects[0]?.workspaces[0]?.lastPromptPreview).toBe(
    "Updated title",
  );
});
