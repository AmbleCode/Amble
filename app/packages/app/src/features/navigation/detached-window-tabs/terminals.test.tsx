/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { openDetachedWorkspaceTab } from "@/workspace-tabs/detach";
import { DETACHED_RECOVERY_PREFIX } from "@/workspace-tabs/detached-window-storage";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { useTerminalAutoOpenFilter } from "./index";

const fixture = vi.hoisted(() => ({
  detachedToken: null as string | null,
  active: [] as string[],
  open: vi.fn<(input: { token: string }) => Promise<void>>(),
}));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopHost: () => ({
    window: {
      detachedTabToken: fixture.detachedToken,
      activeDetachedTabs: async () => fixture.active,
      openDetachedTab: fixture.open,
      cancelDetachedTab: async () => undefined,
      completeDetachedTab: async () => undefined,
    },
  }),
}));
// These owners load React Native UI, which this project cannot parse.
vi.mock("@/plugins/registry", () => ({ pluginRegistry: { getSnapshot: () => [] } }));
vi.mock(
  "@/features/conversations/chat-history-source",
  () => import("@/features/conversations/chat-history-source/target"),
);
vi.mock("@/features/remote-desktop/whole-desktop/handoff", () => ({
  getRemoteDesktopHandoff: () => null,
  setRemoteDesktopHandoff: () => undefined,
}));
vi.mock("@/utils/host-routes", () => ({
  buildHostWorkspaceRoute: () => "/h/host/workspace/workspace",
}));
vi.mock("@/desktop/browser/store", () => ({
  useBrowserStore: { getState: () => ({ browsersById: {} }) },
}));
vi.mock("@/file-pane/editor/draft-persistence", async () => ({
  DraftSchema: (await import("zod")).z.unknown(),
  createFileDraftStorage: () => ({ write: async () => undefined }),
}));
vi.mock("@/stores/draft-store", async () => ({
  DraftRecordSchema: (await import("zod")).z.unknown(),
  flushDraftStorePersistence: async () => undefined,
  mergeHandoffDraftRecord: () => ({}),
  useDraftStore: { getState: () => ({ drafts: {} }) },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

const listeners = new Set<(event: { data: unknown }) => void>();
class FakeChannel {
  addEventListener(_name: string, listener: (event: { data: unknown }) => void) {
    listeners.add(listener);
  }
  removeEventListener(_name: string, listener: (event: { data: unknown }) => void) {
    listeners.delete(listener);
  }
  postMessage() {}
  close() {}
}

const workspaceKey = "host:workspace";
const token = "123e4567-e89b-42d3-a456-426614174000";
const directory = ["moved", "stays"];

function terminal(terminalId: string): WorkspaceTab {
  return {
    tabId: `terminal_${terminalId}`,
    target: { kind: "terminal", terminalId },
    createdAt: 1,
  };
}

/** What a detached window leaves in shared storage while it holds these tabs. */
function holdInDetachedWindow(tabs: WorkspaceTab[], windowToken = token) {
  const layout = {
    root: {
      kind: "pane",
      pane: { id: "main", tabs, tabIds: tabs.map((tab) => tab.tabId), focusedTabId: null },
    },
    focusedPaneId: "main",
  };
  window.localStorage.setItem(
    `${DETACHED_RECOVERY_PREFIX}${windowToken}`,
    JSON.stringify({
      version: 1,
      route: "/h/host/workspace/workspace",
      stores: {
        "workspace-layout-state": JSON.stringify({
          state: { layoutByWorkspace: { [workspaceKey]: layout } },
          version: 0,
        }),
      },
    }),
  );
}

function openTerminalIds() {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  return collectAllTabs(layout.root)
    .flatMap((tab) => (tab.target.kind === "terminal" ? [tab.target.terminalId] : []))
    .toSorted();
}

function reconcile(filter: (ids: readonly string[]) => string[]) {
  useWorkspaceLayoutStore.getState().reconcileTabs(workspaceKey, {
    agentsHydrated: true,
    terminalsHydrated: true,
    activeAgentIds: [],
    autoOpenAgentIds: [],
    knownTerminalIds: directory,
    standaloneTerminalIds: filter(directory),
  });
}

async function mountFilter() {
  const hook = renderHook(() => useTerminalAutoOpenFilter());
  await act(async () => undefined);
  return hook;
}

async function focusWindow() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
}

beforeEach(async () => {
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  window.localStorage.clear();
  fixture.detachedToken = null;
  fixture.active = [];
  fixture.open.mockReset();
  await useWorkspaceLayoutStore.persist.rehydrate();
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: {} });
});
afterEach(() => {
  cleanup();
  listeners.clear();
  vi.unstubAllGlobals();
});

test("a detached window never opens the terminals that live in other windows", async () => {
  fixture.detachedToken = token;
  useWorkspaceLayoutStore.getState().acceptDetachedTab(workspaceKey, terminal("moved"));
  const { result } = await mountFilter();
  reconcile(result.current);
  expect(openTerminalIds()).toEqual(["moved"]);
});

test("the window a terminal left does not open it again, during or after the move", async () => {
  const { result } = await mountFilter();
  reconcile(result.current);
  expect(openTerminalIds()).toEqual(["moved", "stays"]);
  const tab = terminal("moved");
  let duringMove: string[] = [];
  fixture.open.mockImplementation(async (request) => {
    // The new window has not stored the tab yet; the source reconciles on its own removal.
    reconcile(result.current);
    duringMove = openTerminalIds();
    fixture.active = [request.token];
    holdInDetachedWindow([tab], request.token);
    for (const listener of listeners)
      listener({ data: { type: "accepted", token: request.token } });
  });
  await openDetachedWorkspaceTab({
    serverId: "host",
    workspaceId: "workspace",
    tab,
    fileDraft: null,
    removeSource: () => useWorkspaceLayoutStore.getState().closeTab(workspaceKey, tab.tabId),
    restoreSource: () => undefined,
  });
  expect(duringMove).toEqual(["stays"]);
  await focusWindow();
  reconcile(result.current);
  expect(openTerminalIds()).toEqual(["stays"]);
});

test("a main window opened later leaves a detached window's terminal with it", async () => {
  holdInDetachedWindow([terminal("moved")]);
  fixture.active = [token];
  const { result } = await mountFilter();
  reconcile(result.current);
  expect(openTerminalIds()).toEqual(["stays"]);
});

test("closing the detached window makes its terminal available again", async () => {
  holdInDetachedWindow([terminal("moved")]);
  fixture.active = [token];
  const { result } = await mountFilter();
  reconcile(result.current);
  fixture.active = [];
  await focusWindow();
  reconcile(result.current);
  expect(openTerminalIds()).toEqual(["moved", "stays"]);
});

test("a failed move releases the terminal", async () => {
  const { result } = await mountFilter();
  fixture.open.mockRejectedValue(new Error("no window"));
  await expect(
    openDetachedWorkspaceTab({
      serverId: "host",
      workspaceId: "workspace",
      tab: terminal("moved"),
      fileDraft: null,
      removeSource: () => undefined,
      restoreSource: () => undefined,
    }),
  ).rejects.toThrow("no window");
  expect(result.current(directory)).toEqual(directory);
});

test("unreadable recovery copies hold nothing", async () => {
  window.localStorage.setItem(`${DETACHED_RECOVERY_PREFIX}${token}`, "{");
  fixture.active = [token];
  const { result } = await mountFilter();
  expect(result.current(directory)).toEqual(directory);
});
