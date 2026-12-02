import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  EnvironmentData,
  EnvironmentScope,
  EnvironmentSnapshot,
  WorkspaceEnvironmentsRequest,
} from "@getpaseo/protocol/workspace-environments";
import { i18n } from "@/i18n/i18next";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { HostWorkspaceEnvironmentsPanel, WorkspaceEnvironmentsHostModelsProvider } from "./index";
import { WorkspaceEnvironmentsHostModels } from "./host-models";

interface FixtureSession {
  serverInfo: {
    permissions: string[];
    features: { workspaceEnvironments: boolean };
  };
  workspaces: Map<
    string,
    {
      id: string;
      projectId: string;
      projectDisplayName: string;
      name: string;
      archivingAt: null;
    }
  >;
}

const boundary = vi.hoisted(() => {
  const workspaceEnvironments =
    vi.fn<
      (
        scope: EnvironmentScope,
        command: WorkspaceEnvironmentsRequest["command"],
      ) => Promise<EnvironmentData>
    >();
  return {
    client: { workspaceEnvironments },
    hosts: [{ serverId: "host", label: "Fixture computer", connections: [] }],
    setSessions: null as ((sessions: Record<string, FixtureSession>) => void) | null,
    hostListeners: new Set<() => void>(),
    subscribeHosts: vi.fn(),
    stopHosts: vi.fn(),
    navigate: vi.fn(),
    probe: vi.fn(),
  };
});

// Only transport, session state and navigation are substituted. The public host
// provider/panel, retained activity, cache, model, editor and controls are real.
vi.mock("@/runtime/host-runtime", () => {
  const snapshot = { connectionStatus: "online", client: boundary.client };
  const runtime = {
    getHosts: () => boundary.hosts,
    getSnapshot: (id: string) => (id === "host" ? snapshot : null),
    getClient: (id: string) => (id === "host" ? boundary.client : null),
    subscribeHostList(listener: () => void) {
      boundary.subscribeHosts();
      boundary.hostListeners.add(listener);
      return () => {
        boundary.stopHosts();
        boundary.hostListeners.delete(listener);
      };
    },
  };
  return {
    getHostRuntimeStore: () => runtime,
    useHostRuntimeClient: runtime.getClient,
    useHostRuntimeIsConnected: (id: string) => id === "host",
    useHosts: runtime.getHosts,
    useHostMutations: () => ({ probeAndUpsertRemoteSshConnection: boundary.probe }),
    isHostRuntimeConnected: (value: { connectionStatus: string } | null) =>
      value?.connectionStatus === "online",
  };
});

vi.mock("@/stores/session-store", async () => {
  const { create } = await import("zustand");
  const useSessionStore = create<{ sessions: Record<string, FixtureSession> }>(() => ({
    sessions: {},
  }));
  boundary.setSessions = (sessions) => useSessionStore.setState({ sessions });
  return {
    useSessionStore,
    normalizeWorkspaceDescriptor: (value: unknown) => value,
  };
});
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToWorkspace: (value: unknown) => boundary.navigate(value),
}));

const scope = { projectId: "project", workspaceId: "workspace" };
const snapshot: EnvironmentSnapshot = {
  kind: "snapshot",
  contents: '{"version":1,"recipes":[]}',
  catalog: { version: 1, recipes: [] },
  catalogHash: "a".repeat(64),
  runtime: null,
  diagnostic: null,
};
const mounted = new Map<Root, HTMLDivElement>();

function setPermissions(permissions: string[]) {
  if (!boundary.setSessions) throw new Error("Session fixture was not initialized");
  boundary.setSessions({
    host: {
      serverInfo: { permissions, features: { workspaceEnvironments: true } },
      workspaces: new Map([
        [
          scope.workspaceId,
          {
            id: scope.workspaceId,
            projectId: scope.projectId,
            projectDisplayName: "Fixture project",
            name: "Fixture workspace",
            archivingAt: null,
          },
        ],
      ]),
    },
  });
}

function observeModels() {
  const get = vi.spyOn(WorkspaceEnvironmentsHostModels.prototype, "get");
  const dispose = vi.spyOn(WorkspaceEnvironmentsHostModels.prototype, "dispose");
  return {
    get,
    dispose,
    selected() {
      const result = get.mock.results.find((entry) => entry.type === "return");
      const cache = get.mock.contexts.at(-1);
      if (
        !result ||
        result.type !== "return" ||
        !(cache instanceof WorkspaceEnvironmentsHostModels)
      )
        throw new Error("No real retained environment model selected");
      return { model: result.value, cache };
    },
  };
}

function createOwner() {
  const container = document.createElement("div");
  container.style.width = "1000px";
  container.style.height = "900px";
  container.style.display = "flex";
  document.body.append(container);
  const root = createRoot(container);
  mounted.set(root, container);
  return { root, container };
}

async function renderOwner(root: Root, active = true) {
  await act(async () => {
    root.render(
      <StrictMode>
        <WorkspaceEnvironmentsHostModelsProvider>
          <RetainedPanelActivity active={active}>
            <HostWorkspaceEnvironmentsPanel serverId="host" {...scope} active={active} />
          </RetainedPanelActivity>
        </WorkspaceEnvironmentsHostModelsProvider>
      </StrictMode>,
    );
    await Promise.resolve();
  });
}

async function unmountOwner(root: Root) {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  mounted.get(root)?.remove();
  mounted.delete(root);
}

function editor() {
  return page.getByRole("textbox", { name: "Environment recipes JSON", exact: true });
}

async function expectReady() {
  await expect.element(editor()).toBeVisible();
  await expect.element(editor()).not.toHaveAttribute("readonly");
  await expect.element(page.getByText("No saved environment for this workspace.")).toBeVisible();
}

function deferredResponse() {
  let resolve!: (value: EnvironmentData) => void;
  const promise = new Promise<EnvironmentData>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await page.viewport(1200, 1000);
  vi.clearAllMocks();
  boundary.hostListeners.clear();
  boundary.client.workspaceEnvironments.mockReset().mockImplementation(async (_scope, command) => {
    if (command.kind !== "list")
      throw new Error("Unexpected mutation in environment lifetime fixture");
    return snapshot;
  });
  setPermissions(["daemon.manage", "workspace.write"]);
});

afterEach(async () => {
  for (const root of mounted.keys()) await unmountOwner(root);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("StrictMode replay retains one real cache/model and a usable loaded editor with its draft", async () => {
  const observed = observeModels();
  const owner = createOwner();
  await renderOwner(owner.root);
  await expectReady();

  // These call-through spies prove that effects actually replayed; no lifecycle
  // implementation is mocked and no manually refreshed model bypasses the host.
  expect(boundary.subscribeHosts.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(boundary.stopHosts).toHaveBeenCalledTimes(1);
  expect(boundary.hostListeners.size).toBe(1);
  expect(observed.dispose).not.toHaveBeenCalled();
  const { model, cache } = observed.selected();
  expect(cache.get("host", scope)).toBe(model);
  expect(
    observed.get.mock.results.every((entry) => entry.type === "return" && entry.value === model),
  ).toBe(true);
  expect(boundary.client.workspaceEnvironments).toHaveBeenCalledWith(scope, { kind: "list" });

  const draft = '{"version":1,"recipes":[';
  await act(async () => {
    await editor().fill(draft);
  });
  await expect.poll(() => model.getSnapshot().draft.text).toBe(draft);
  await renderOwner(owner.root);
  await expect.element(editor()).toHaveValue(draft);
  expect(cache.get("host", scope)).toBe(model);
  expect(observed.dispose).not.toHaveBeenCalled();
});

test("an initially hidden real panel waits for selection, then retains its editor draft while ports pause", async () => {
  const observed = observeModels();
  const owner = createOwner();
  await renderOwner(owner.root, false);
  expect(boundary.client.workspaceEnvironments).not.toHaveBeenCalled();
  const { model, cache } = observed.selected();
  expect(model.getSnapshot().load.snapshot).toBeNull();

  await renderOwner(owner.root);
  await expectReady();
  const input = owner.container.querySelector<HTMLTextAreaElement>(
    'textarea[aria-label="Environment recipes JSON"]',
  );
  expect(input).not.toBeNull();
  const draft = '{"version":1,"recipes":[] }\n ';
  await act(async () => {
    await editor().fill(draft);
  });
  await expect.poll(() => model.getSnapshot().draft.text).toBe(draft);

  const delayed = deferredResponse();
  boundary.client.workspaceEnvironments.mockReturnValueOnce(delayed.promise);
  await act(async () => {
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
  });
  expect(model.getSnapshot().pending).toBe("list");
  await renderOwner(owner.root, false);
  const hiddenCalls = boundary.client.workspaceEnvironments.mock.calls.length;
  await model.refresh();
  await model.connect();
  expect(boundary.client.workspaceEnvironments).toHaveBeenCalledTimes(hiddenCalls);
  await expect.element(page.getByTestId("host-workspace-environments-panel")).not.toBeVisible();
  expect(owner.container.querySelector('textarea[aria-label="Environment recipes JSON"]')).toBe(
    input,
  );
  await act(async () => {
    delayed.resolve({ ...snapshot, contents: "LATE_HIDDEN_FIXTURE_SOURCE" });
    await delayed.promise;
  });
  expect(model.getSnapshot().load.snapshot?.contents).toBe(snapshot.contents);
  expect(model.getSnapshot().draft.text).toBe(draft);

  await renderOwner(owner.root);
  await expectReady();
  await expect.element(editor()).toHaveValue(draft);
  expect(owner.container.querySelector('textarea[aria-label="Environment recipes JSON"]')).toBe(
    input,
  );
  expect(cache.get("host", scope)).toBe(model);
  expect(observed.dispose).not.toHaveBeenCalled();
});

test("real unmount disposes the cache/model once and suppresses an outstanding transport reply", async () => {
  const observed = observeModels();
  const owner = createOwner();
  await renderOwner(owner.root);
  await expectReady();
  const { model } = observed.selected();
  const disposeModel = vi.spyOn(model, "dispose");
  const listener = vi.fn();
  const stopListener = model.subscribe(listener);
  const delayed = deferredResponse();
  boundary.client.workspaceEnvironments.mockReturnValueOnce(delayed.promise);
  await act(async () => {
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
  });
  expect(model.getSnapshot().pending).toBe("list");

  await unmountOwner(owner.root);
  expect(observed.dispose).toHaveBeenCalledTimes(1);
  expect(disposeModel).toHaveBeenCalledTimes(1);
  expect(boundary.hostListeners.size).toBe(0);
  expect(boundary.stopHosts).toHaveBeenCalledTimes(boundary.subscribeHosts.mock.calls.length);
  const retired = model.getSnapshot();
  listener.mockClear();
  const calls = boundary.client.workspaceEnvironments.mock.calls.length;
  await act(async () => {
    delayed.resolve({ ...snapshot, contents: "LATE_UNMOUNTED_FIXTURE_SOURCE" });
    await delayed.promise;
  });
  await model.refresh();
  expect(model.getSnapshot()).toBe(retired);
  expect(listener).not.toHaveBeenCalled();
  expect(boundary.client.workspaceEnvironments).toHaveBeenCalledTimes(calls);
  expect(observed.dispose).toHaveBeenCalledTimes(1);
  expect(disposeModel).toHaveBeenCalledTimes(1);
  expect(boundary.navigate).not.toHaveBeenCalled();
  stopListener();
});

test("permission revocation still fences the real model synchronously without waiting for disposal", async () => {
  const observed = observeModels();
  const owner = createOwner();
  await renderOwner(owner.root);
  await expectReady();
  const { model } = observed.selected();
  const draft = '{"version":';
  await act(async () => {
    await editor().fill(draft);
  });
  const delayed = deferredResponse();
  boundary.client.workspaceEnvironments.mockReturnValueOnce(delayed.promise);
  await act(async () => {
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
  });
  act(() => setPermissions(["workspace.write"]));
  expect(model.getSnapshot().load.snapshot).toBeNull();
  expect(model.getSnapshot().draft.text).toBe(draft);
  expect(model.getSnapshot().review).toBeNull();
  const calls = boundary.client.workspaceEnvironments.mock.calls.length;
  await model.refresh();
  await model.connect();
  await act(async () => {
    delayed.resolve({ ...snapshot, contents: "LATE_REVOKED_FIXTURE_SOURCE" });
    await delayed.promise;
  });
  expect(boundary.client.workspaceEnvironments).toHaveBeenCalledTimes(calls);
  expect(model.getSnapshot().load.snapshot).toBeNull();
  expect(model.getSnapshot().draft.text).toBe(draft);
  expect(observed.dispose).not.toHaveBeenCalled();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Host management and workspace write access are required");
});
