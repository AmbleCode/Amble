import { useCallback } from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { WorkspaceEnvironmentsModel } from "./model";

const fixture = vi.hoisted(() => ({
  sessions: {} as Record<string, { workspaces: Map<string, unknown>; serverInfo: unknown }>,
  clients: {} as Record<string, unknown>,
  hosts: [] as unknown[],
  origin: "source-host",
  connected: true,
  desktop: true,
  model: null as WorkspaceEnvironmentsModel | null,
  ensureConnected: vi.fn(),
  mergeWorkspaces: vi.fn(),
  navigate: vi.fn(),
  createWorkspace: vi.fn(),
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => null,
  isElectronRuntime: () => fixture.desktop,
  isElectronRuntimeMac: () => false,
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: (id: string) => fixture.clients[id] ?? null,
  useHostRuntimeIsConnected: (id: string) => Boolean(fixture.clients[id]) && fixture.connected,
  useHosts: () => fixture.hosts,
  isHostRuntimeConnected: (snapshot: { connected?: boolean }) => snapshot?.connected === true,
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ connected: fixture.connected }),
    getClient: (id: string) => fixture.clients[id] ?? null,
    getHosts: () => fixture.hosts,
    ensureConnected: fixture.ensureConnected,
    subscribeHostList: () => () => undefined,
  }),
}));
vi.mock("@/stores/session-store", () => {
  const getState = () => ({ sessions: fixture.sessions, mergeWorkspaces: fixture.mergeWorkspaces });
  return {
    useSessionStore: Object.assign(
      (selector: (value: ReturnType<typeof getState>) => unknown) => selector(getState()),
      { getState, subscribe: () => () => undefined },
    ),
    normalizeWorkspaceDescriptor: (value: unknown) => value,
  };
});
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToWorkspace: fixture.navigate,
}));
vi.mock("./panel", () => ({
  WorkspaceEnvironmentsPanel: ({ model }: { model: WorkspaceEnvironmentsModel }) => {
    fixture.model = model;
    const connect = useCallback(() => {
      void model.connect();
    }, [model]);
    return (
      <button type="button" onClick={connect}>
        Connect environment fixture
      </button>
    );
  },
}));
vi.mock("@/hosts/add-host/internal/add-remote-ssh-host-modal", () => ({
  AddRemoteSshHostModal: ({ initialTargetUri }: { initialTargetUri: string }) => (
    <div role="dialog" aria-label="SSH review fixture">
      {initialTargetUri}
    </div>
  ),
}));

import { HostWorkspaceEnvironmentsPanel } from "./host-panel";
import { WorkspaceEnvironmentsHostModelsProvider } from "./host-models-provider";
import { RetainedPanelActivity } from "@/components/retained-panel";

const scope = { projectId: "project", workspaceId: "workspace" };
const runtime = {
  runtimeId: "runtime",
  scope,
  recipeId: "recipe",
  recipeName: "Recipe",
  recipeHash: "a".repeat(64),
  revision: 2,
  state: "running",
  updatedAt: 1,
  operationId: "create-op",
  lastAction: "create",
  availableActions: ["destroy"],
  connectionType: "amble",
  diagnostic: null,
};
let connection = {
  type: "amble",
  connectionId: "socket:/tmp/amble.sock",
  projectRoot: "/workspace",
} as Record<string, unknown>;
beforeEach(() => {
  fixture.connected = true;
  fixture.desktop = true;
  fixture.origin = `source-${crypto.randomUUID()}`;
  fixture.model = null;
  fixture.ensureConnected.mockReset();
  fixture.mergeWorkspaces.mockReset();
  fixture.navigate.mockReset();
  fixture.createWorkspace
    .mockReset()
    .mockResolvedValue({ workspace: { id: "remote-workspace" }, error: null });
  connection = { type: "amble", connectionId: "socket:/tmp/amble.sock", projectRoot: "/workspace" };
  const workspace = {
    id: "workspace",
    projectId: "project",
    name: "Local workspace",
    projectDisplayName: "Project",
    archivingAt: null,
  };
  fixture.sessions = {
    [fixture.origin]: {
      workspaces: new Map([["workspace", workspace]]),
      serverInfo: {
        features: { workspaceEnvironments: true },
        permissions: ["daemon.manage", "workspace.write"],
      },
    },
  };
  fixture.hosts = [
    { serverId: fixture.origin, label: "Source computer", connections: [] },
    {
      serverId: "remote",
      label: "Remote computer",
      connections: [{ id: "socket:/tmp/amble.sock" }],
    },
  ];
  fixture.clients = {
    [fixture.origin]: {
      workspaceEnvironments: vi.fn(async (_scope: unknown, command: { kind: string }) =>
        command.kind === "connect"
          ? {
              kind: "connection",
              target: { scope, runtimeId: "runtime", runtimeRevision: 2, connection },
            }
          : {
              kind: "snapshot",
              contents: '{"version":1,"recipes":[]}',
              catalog: { version: 1, recipes: [] },
              catalogHash: "a".repeat(64),
              runtime,
              diagnostic: null,
            },
      ),
    },
    remote: { createWorkspace: fixture.createWorkspace },
  };
});
afterEach(cleanup);

test("opens an existing saved host, then creates/navigates only after explicit confirmed remote workspace open", async () => {
  const view = render(<HostWorkspaceEnvironmentsPanel serverId={fixture.origin} {...scope} />, {
    wrapper: WorkspaceEnvironmentsHostModelsProvider,
  });
  await waitFor(() => expect(fixture.model?.getSnapshot().load.status).toBe("loaded"));
  fireEvent.click(view.getByRole("button", { name: "Connect environment fixture" }));
  await waitFor(() =>
    expect(fixture.ensureConnected).toHaveBeenCalledWith("remote", { verify: true }),
  );
  expect(fixture.createWorkspace).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Open environment workspace" }));
  await waitFor(() =>
    expect(fixture.navigate).toHaveBeenCalledWith({
      serverId: "remote",
      workspaceId: "remote-workspace",
    }),
  );
  expect(fixture.createWorkspace).toHaveBeenCalledWith({
    source: { kind: "directory", path: "/workspace" },
    idempotencyKey: "environment-runtime-2",
  });
});

test("does not fabricate a connection when the saved client connection is missing", async () => {
  fixture.hosts = [{ serverId: fixture.origin, label: "Source computer", connections: [] }];
  const view = render(<HostWorkspaceEnvironmentsPanel serverId={fixture.origin} {...scope} />, {
    wrapper: WorkspaceEnvironmentsHostModelsProvider,
  });
  await waitFor(() => expect(fixture.model?.getSnapshot().load.status).toBe("loaded"));
  fireEvent.click(view.getByRole("button", { name: "Connect environment fixture" }));
  await waitFor(() =>
    expect(fixture.model?.getSnapshot().error?.code).toBe("ENVIRONMENT_CONNECTION_FAILED"),
  );
  expect(fixture.ensureConnected).not.toHaveBeenCalled();
  expect(fixture.createWorkspace).not.toHaveBeenCalled();
});

test("SSH Connect only opens the existing reviewed form with a validated prefill", async () => {
  connection = {
    type: "ssh",
    host: "dev.example.test",
    port: 2222,
    username: "dev",
    projectRoot: "/workspace",
  };
  const view = render(<HostWorkspaceEnvironmentsPanel serverId={fixture.origin} {...scope} />, {
    wrapper: WorkspaceEnvironmentsHostModelsProvider,
  });
  await waitFor(() => expect(fixture.model?.getSnapshot().load.status).toBe("loaded"));
  fireEvent.click(view.getByRole("button", { name: "Connect environment fixture" }));
  await waitFor(() =>
    expect(view.getByRole("dialog", { name: "SSH review fixture" }).textContent).toBe(
      "ssh://dev@dev.example.test:2222",
    ),
  );
  expect(fixture.ensureConnected).not.toHaveBeenCalled();
  expect(fixture.createWorkspace).not.toHaveBeenCalled();
});

test("a late remote workspace response cannot navigate after its originating workspace hides", async () => {
  let resolve!: (result: unknown) => void;
  fixture.createWorkspace.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = render(<HostWorkspaceEnvironmentsPanel serverId={fixture.origin} {...scope} />, {
    wrapper: WorkspaceEnvironmentsHostModelsProvider,
  });
  await waitFor(() => expect(fixture.model?.getSnapshot().load.status).toBe("loaded"));
  fireEvent.click(view.getByRole("button", { name: "Connect environment fixture" }));
  await waitFor(() =>
    expect(view.getByRole("button", { name: "Open environment workspace" })).toBeTruthy(),
  );
  fireEvent.click(view.getByRole("button", { name: "Open environment workspace" }));
  await waitFor(() => expect(fixture.createWorkspace).toHaveBeenCalledTimes(1));
  view.rerender(
    <HostWorkspaceEnvironmentsPanel serverId={fixture.origin} {...scope} active={false} />,
  );
  resolve({ workspace: { id: "late-workspace" }, error: null });
  await new Promise((done) => setTimeout(done, 0));
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(fixture.mergeWorkspaces).not.toHaveBeenCalled();
});

test("inherited hidden-panel activity fences the feature even when its own active prop is true", () => {
  render(
    <RetainedPanelActivity active={false}>
      <HostWorkspaceEnvironmentsPanel serverId={fixture.origin} {...scope} />
    </RetainedPanelActivity>,
    { wrapper: WorkspaceEnvironmentsHostModelsProvider },
  );
  expect(
    (fixture.clients[fixture.origin] as { workspaceEnvironments: ReturnType<typeof vi.fn> })
      .workspaceEnvironments,
  ).not.toHaveBeenCalled();
});
