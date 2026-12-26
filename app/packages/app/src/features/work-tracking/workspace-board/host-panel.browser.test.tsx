import React, { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CoreRegistriesProvider } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import {
  workspaceBoardDefaultColumns,
  type WorkspaceBoardRequest,
  type WorkspaceBoardResult,
} from "@getpaseo/protocol/workspace-board";
import {
  HostWorkspaceBoardPanel,
  WorkspaceBoardHostModels,
  WorkspaceBoardHostModelsProvider,
} from "./index";

interface FixtureSession {
  serverInfo: {
    hostname: string;
    permissions: string[];
    features: {
      workspaceBoard: boolean;
      workspaceBoardLocalTasks?: boolean;
    };
  };
  projects: Map<string, { projectId: string; projectDisplayName: string; projectCustomName: null }>;
  workspaces: Map<
    string,
    {
      id: string;
      name: string;
      title: string;
      projectId: string;
      projectDisplayName: string;
    }
  >;
}

const boundary = vi.hoisted(() => {
  const workspaceBoard = vi.fn<(request: WorkspaceBoardRequest) => Promise<WorkspaceBoardResult>>();
  return {
    workspaceBoard,
    snapshot: {
      client: { workspaceBoard },
      clientGeneration: 1,
      connectionEpoch: 1,
      connectionStatus: "online",
    },
    hosts: [{ serverId: "host", label: "Fixture computer" }],
    setSessions: null as ((sessions: Record<string, FixtureSession>) => void) | null,
    demand: vi.fn(),
    release: vi.fn(),
    navigate: vi.fn(),
    sequence: 0,
  };
});

// Runtime/session/navigation/dialog/identity/theme boundaries are fixtures.
// Provider, registry, model, panel, subscriptions and draft controls are real.
vi.mock("@/runtime/host-runtime", () => {
  const runtime = {
    getSnapshot: () => boundary.snapshot,
    acquireDirectoryDemand: (serverId: string) => {
      boundary.demand(serverId);
      return boundary.release;
    },
    subscribeAll: () => () => undefined,
  };
  return {
    getHostRuntimeStore: () => runtime,
    useHostRuntimeSnapshot: () => boundary.snapshot,
    useHosts: () => boundary.hosts,
    useHostRegistryLoaded: () => true,
  };
});

vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  const useSessionStore = create<{ sessions: Record<string, FixtureSession> }>(() => ({
    sessions: {},
  }));
  boundary.setSessions = (sessions) => useSessionStore.setState({ sessions });
  return { useSessionStore };
});

vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToWorkspace: (input: unknown) => boundary.navigate(input),
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: async () => true }));
vi.mock("@/types/stream", () => ({
  generateMessageId: () => `strict-board-${++boundary.sequence}`,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "md" } }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) => (typeof styles === "function" ? styles(lightTheme) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof lightTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof lightTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme),
          ...uniProps?.(lightTheme),
        });
      },
  };
});

const mounted = new Map<Root, HTMLElement>();

beforeEach(() => {
  vi.clearAllMocks();
  boundary.sequence = 0;
  boundary.workspaceBoard.mockImplementation(async (request) => {
    if (request.action.op !== "snapshot")
      throw new Error("Unexpected board mutation in lifecycle fixture");
    return {
      kind: "snapshot",
      snapshot: {
        version: 1,
        projectId: request.action.projectId,
        revision: "strict-mode-revision",
        columns: workspaceBoardDefaultColumns(),
        cards: [
          {
            workspaceId: "alpha",
            columnId: "todo",
            rank: 0,
            progressComment: "Saved provider note",
            updatedAt: "2026-10-20T18:00:00.000Z",
          },
        ],
        updatedAt: "2026-10-20T18:00:00.000Z",
      },
    };
  });
  if (!boundary.setSessions) throw new Error("Real Zustand fixture store was not initialized");
  boundary.setSessions({
    host: {
      serverInfo: {
        hostname: "Fixture computer",
        permissions: ["workspace.write"],
        features: { workspaceBoard: true },
      },
      projects: new Map([
        [
          "project",
          { projectId: "project", projectDisplayName: "Fixture project", projectCustomName: null },
        ],
      ]),
      workspaces: new Map([
        [
          "alpha",
          {
            id: "alpha",
            name: "alpha",
            title: "Alpha workspace",
            projectId: "project",
            projectDisplayName: "Fixture project",
          },
        ],
      ]),
    },
  });
});

afterEach(async () => {
  await act(async () => {
    for (const root of mounted.keys()) root.unmount();
    await Promise.resolve();
  });
  for (const container of mounted.values()) container.remove();
  mounted.clear();
  vi.restoreAllMocks();
});

it.each(["provider", "local"] as const)(
  "keeps the real %s board cache and drafts alive through Strict Mode replay, then closes on unmount",
  async (owner) => {
    const get = vi.spyOn(WorkspaceBoardHostModels.prototype, "get");
    const registryClose = vi.spyOn(WorkspaceBoardHostModels.prototype, "close");
    const container = document.createElement("div");
    container.style.width = "900px";
    document.body.append(container);
    const root = createRoot(container);
    mounted.set(root, container);
    const panel = <HostWorkspaceBoardPanel serverId="host" projectId="project" />;
    await act(async () => {
      root.render(
        // Strict Mode is outermost, as at the app root: nested under another provider it does
        // not replay effects on the first mount.
        <StrictMode>
          <CoreRegistriesProvider>
            {owner === "provider" ? (
              <WorkspaceBoardHostModelsProvider>{panel}</WorkspaceBoardHostModelsProvider>
            ) : (
              panel
            )}
          </CoreRegistriesProvider>
        </StrictMode>,
      );
      await Promise.resolve();
    });

    // Establish that development Strict Mode actually replayed effects. These
    // spies call through; no registry or model implementation is substituted.
    expect(boundary.demand.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(boundary.release).toHaveBeenCalledOnce();
    expect(registryClose).not.toHaveBeenCalled();
    const selected = get.mock.results.find((result) => result.type === "return");
    if (!selected || selected.type !== "return")
      throw new Error("No real cached board model selected");
    const model = selected.value;
    const registry = get.mock.contexts.at(-1) as WorkspaceBoardHostModels;
    expect(registry).toBeInstanceOf(WorkspaceBoardHostModels);
    expect(registry.get("host", "project")).toBe(model);
    expect(
      get.mock.results.every((result) => result.type === "return" && result.value === model),
    ).toBe(true);
    await expect.poll(() => model.getState().status).toBe("ready");
    await expect.element(page.getByText("Alpha workspace", { exact: true })).toBeVisible();

    await page
      .getByRole("button", { name: "Edit progress note for Alpha workspace", exact: true })
      .click();
    const note = page.getByRole("textbox", {
      name: "Progress note for Alpha workspace",
      exact: true,
    });
    await note.fill("Unsent note after Strict Mode replay");
    expect(model.getDraftState().commentDrafts.alpha).toBe("Unsent note after Strict Mode replay");

    const notified = vi.fn();
    const unsubscribe = model.subscribe(notified);
    await act(async () => model.setColumnDraft("__new__", "Retained custom status"));
    expect(notified).toHaveBeenCalled();
    expect(model.getDraftState().columnDrafts.__new__).toBe("Retained custom status");
    const modelClose = vi.spyOn(model, "close");

    // Real unmount synchronously schedules disposal. Neither replay nor cleanup
    // may close the registry before the generation-lease microtask runs.
    act(() => {
      root.unmount();
      expect(registryClose).not.toHaveBeenCalled();
      expect(modelClose).not.toHaveBeenCalled();
      expect(model.getDraftState().commentDrafts.alpha).toBe(
        "Unsent note after Strict Mode replay",
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(registryClose).toHaveBeenCalledOnce();
    expect(modelClose).toHaveBeenCalledOnce();
    expect(model.getDraftState()).toEqual({ commentDrafts: {}, columnDrafts: {} });
    unsubscribe();
    expect(boundary.release).toHaveBeenCalledTimes(boundary.demand.mock.calls.length);
    expect(boundary.navigate).not.toHaveBeenCalled();
    mounted.delete(root);
    container.remove();
  },
);
