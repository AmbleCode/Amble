/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useBrowserStore } from "@/desktop/browser/store";
import { createBrowserRecord } from "@/desktop/browser/store/state";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import type { WorkspaceTab } from "./model";
import { DETACHED_RECOVERY_PREFIX, getDetachedWindowStorage } from "./detached-window-storage";
import { recoverClosedDetachedWindows } from "./detached-recovery";

const fixture = vi.hoisted(() => ({
  active: [] as string[],
  query: vi.fn(),
  data: new Map<string, string>(),
}));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ window: { activeDetachedTabs: fixture.query } }),
}));
vi.mock("@/plugins/registry", () => ({ pluginRegistry: { getSnapshot: () => [] } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => fixture.data.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      fixture.data.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      fixture.data.delete(key);
    }),
  },
}));

const key = "host:workspace";
const route = "/h/host/workspace/workspace";
const token = "123e4567-e89b-42d3-a456-426614174000";
const recordKey = `${DETACHED_RECOVERY_PREFIX}${token}`;
const agent: WorkspaceTab = {
  tabId: "agent-chat",
  target: { kind: "agent", agentId: "chat" },
  createdAt: 1,
  state: { selected: "kept" },
};
const browserTab: WorkspaceTab = {
  tabId: "browser-tab",
  target: { kind: "browser", browserId: "browser" },
  createdAt: 2,
};
const browser = {
  ...createBrowserRecord({
    browserId: "browser",
    initialUrl: "https://example.test/latest",
    now: 2,
  }),
  title: "Latest detached page",
  viewport: { mode: "fixed" as const, width: 900, height: 600 },
};

function envelope(state: unknown) {
  return JSON.stringify({ state, version: 0 });
}
function snapshot(tabs = [agent, browserTab], savedKey = key) {
  return {
    version: 1,
    route,
    stores: {
      "workspace-layout-state": envelope({
        layoutByWorkspace: {
          [savedKey]: {
            root: {
              kind: "pane",
              pane: {
                id: "detached-pane",
                tabs,
                tabIds: tabs.map((tab) => tab.tabId),
                focusedTabId: tabs[0]?.tabId ?? null,
              },
            },
            focusedPaneId: "detached-pane",
          },
        },
      }),
      "workspace-browser-store": envelope({ browsersById: { browser } }),
    },
  };
}
function save(value = snapshot(), id = recordKey) {
  window.localStorage.setItem(id, JSON.stringify(value));
}
function restoredTabs() {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[key];
  return layout ? collectAllTabs(layout.root) : [];
}

beforeEach(async () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  delete window.ambleDesktop;
  fixture.data.clear();
  fixture.active = [];
  fixture.query.mockReset().mockImplementation(async () => fixture.active);
  await useWorkspaceLayoutStore.persist.rehydrate();
  await useBrowserStore.persist.rehydrate();
  useWorkspaceLayoutStore.setState({
    layoutByWorkspace: {},
    hiddenAgentIdsByWorkspace: {},
    movedAgentIdsByWorkspace: {},
    pinnedAgentIdsByWorkspace: {},
  });
  useBrowserStore.setState({ browsersById: {} });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete window.ambleDesktop;
});

test("detached stores keep session isolation and mirror the latest sanitized state durably", async () => {
  window.history.replaceState(null, "", route);
  window.ambleDesktop = { window: { detachedTabToken: token } } as NonNullable<
    Window["ambleDesktop"]
  >;
  const storage = getDetachedWindowStorage()!;
  const value = snapshot();
  for (const [name, raw] of Object.entries(value.stores)) await storage.setItem(name, raw);
  const latest = { ...browser, url: "https://example.test/newer" };
  await storage.setItem("workspace-browser-store", envelope({ browsersById: { browser: latest } }));
  expect(await storage.getItem("workspace-layout-state")).toBe(
    value.stores["workspace-layout-state"],
  );
  window.sessionStorage.clear();
  expect(
    JSON.parse(window.localStorage.getItem(recordKey)!).stores["workspace-browser-store"],
  ).toContain("https://example.test/newer");
  expect(fixture.data.get("workspace-browser-store")).not.toContain("example.test/newer");
});

test("ordinary windows retain their existing storage owner", () => {
  expect(getDetachedWindowStorage()).toBeNull();
  expect(window.localStorage.getItem(recordKey)).toBeNull();
});

test("reopening returns every closed window's tabs and browser state to the main layout", async () => {
  save();
  const extra: WorkspaceTab = {
    ...agent,
    tabId: "second-agent",
    target: { kind: "agent", agentId: "second" },
  };
  save(snapshot([extra]), `${DETACHED_RECOVERY_PREFIX}second-window`);
  useWorkspaceLayoutStore.setState({
    hiddenAgentIdsByWorkspace: { [key]: new Set(["chat"]) },
    movedAgentIdsByWorkspace: { [key]: new Set(["chat"]) },
  });
  window.sessionStorage.clear();
  await recoverClosedDetachedWindows();
  expect(restoredTabs()).toEqual(expect.arrayContaining([agent, browserTab, extra]));
  expect(useBrowserStore.getState().browsersById.browser).toEqual(browser);
  expect(useWorkspaceLayoutStore.getState().hiddenAgentIdsByWorkspace[key]?.has("chat")).not.toBe(
    true,
  );
  expect(useWorkspaceLayoutStore.getState().movedAgentIdsByWorkspace[key]?.has("chat")).not.toBe(
    true,
  );
  expect(window.localStorage.getItem(recordKey)).toBeNull();
  expect(fixture.data.get("workspace-layout-state")).toContain("second-agent");
  expect(fixture.data.get("workspace-browser-store")).toContain("https://example.test/latest");
});

test("opening a main window leaves currently detached windows alone", async () => {
  save();
  fixture.active = [token];
  await recoverClosedDetachedWindows();
  expect(restoredTabs()).toHaveLength(0);
  expect(useBrowserStore.getState().browsersById).toEqual({});
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
});

test("failed main authority queries preserve the recovery copy", async () => {
  save();
  fixture.query.mockRejectedValueOnce(new Error("offline"));
  await expect(recoverClosedDetachedWindows()).rejects.toThrow("offline");
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
  expect(restoredTabs()).toHaveLength(0);
});

test("failed main-store hydration cannot consume a recovery copy", async () => {
  save();
  vi.spyOn(useBrowserStore.persist, "hasHydrated").mockReturnValue(false);
  await expect(recoverClosedDetachedWindows()).rejects.toThrow(
    "AMBLE_DETACHED_RECOVERY_UNAVAILABLE",
  );
  expect(restoredTabs()).toHaveLength(0);
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
});

test("recovery is idempotent and preserves newer main-window state", async () => {
  save();
  await recoverClosedDetachedWindows();
  const newer = { ...browser, url: "https://example.test/main-newer" };
  useBrowserStore.setState({ browsersById: { browser: newer } });
  save();
  await recoverClosedDetachedWindows();
  expect(restoredTabs().filter((tab) => tab.tabId === agent.tabId)).toHaveLength(1);
  expect(useBrowserStore.getState().browsersById.browser).toEqual(newer);
});

test("malformed and foreign-scope snapshots are retained without importing tabs", async () => {
  save(snapshot([agent], "other:workspace"));
  window.localStorage.setItem(`${DETACHED_RECOVERY_PREFIX}malformed`, "{");
  await recoverClosedDetachedWindows();
  expect(restoredTabs()).toHaveLength(0);
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
});

test("cancelling startup leaves the recovery copy untouched", async () => {
  save();
  await recoverClosedDetachedWindows(() => true);
  expect(restoredTabs()).toHaveLength(0);
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
});

test("failed persistence retains the copy and a retry does not duplicate recovered tabs", async () => {
  save();
  await expect(
    recoverClosedDetachedWindows(
      () => false,
      async () => {
        throw new Error("storage unavailable");
      },
    ),
  ).rejects.toThrow("storage unavailable");
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
  await recoverClosedDetachedWindows();
  expect(restoredTabs().filter((tab) => tab.tabId === agent.tabId)).toHaveLength(1);
  expect(restoredTabs().filter((tab) => tab.tabId === browserTab.tabId)).toHaveLength(1);
  expect(window.localStorage.getItem(recordKey)).toBeNull();
});

test("missing browser resources keep their recovery record for retry", async () => {
  const value = snapshot();
  value.stores["workspace-browser-store"] = envelope({ browsersById: {} });
  save(value);
  await recoverClosedDetachedWindows();
  expect(restoredTabs()).toContainEqual(agent);
  expect(restoredTabs()).not.toContainEqual(browserTab);
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
});

test("a changed recovery copy is not consumed by an older restore", async () => {
  save();
  const setItem = vi.mocked(AsyncStorage.setItem);
  setItem.mockImplementationOnce(async (name, value) => {
    fixture.data.set(name, value);
    window.localStorage.setItem(
      recordKey,
      JSON.stringify({ ...snapshot(), route: `${route}?later` }),
    );
  });
  await recoverClosedDetachedWindows();
  expect(window.localStorage.getItem(recordKey)).not.toBeNull();
});
