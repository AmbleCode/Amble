/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
const f = vi.hoisted(() => ({
  ready: false,
  notify: [] as Array<() => void>,
  close: vi.fn(),
  start: vi.fn(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
vi.mock("@/stores/sidebar-view-store", () => ({
  useSidebarViewStore: {
    persist: {
      hasHydrated: () => f.ready,
      onFinishHydration: (listener: () => void) => {
        f.notify.push(listener);
        return () => {};
      },
    },
  },
}));
vi.mock("@/stores/sidebar-collapsed-sections-store", () => ({
  useSidebarCollapsedSectionsStore: {
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
vi.mock("@/stores/project-groups-store", () => ({
  useProjectGroups: {
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: {} }), subscribe: () => () => {} },
}));
vi.mock("@/stores/sidebar-order-store", () => ({
  useSidebarOrderStore: { persist: { hasHydrated: () => true, onFinishHydration: () => () => {} } },
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: {
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
vi.mock("@/workspace-tabs/window-mode", () => ({ isDetachedPanelWindow: () => false }));
vi.mock("./lists", () => ({
  isLocalListGrowth: () => false,
  readListPreferences: () => ({}),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getHosts: () => [], subscribeHostList: () => () => {} }),
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  observeLocalDaemonServerId: () => ({
    get: () => ({ status: "resolved", serverId: null }),
    subscribe: () => () => {},
  }),
}));
vi.mock("./account-copy", () => ({ startAccountListCopy: () => () => {} }));
vi.mock("./model", () => ({
  readSidebarPreferences: () => ({}),
  applySidebarPreferences: () => {},
  subscribeSidebarPreferences: () => () => {},
}));
vi.mock("./engine", () => ({
  startSidebarSync: (deps: unknown) => {
    f.start(deps);
    return { close: f.close, offer: () => {}, reapply: () => {} };
  },
}));
import { useAccountListSyncStore } from "../store";
import { useSidebarSyncStore } from "./store";
import { SidebarSyncWatch } from "./watch";
beforeEach(async () => {
  await Promise.all([
    useAccountListSyncStore.persist.rehydrate(),
    useSidebarSyncStore.persist.rehydrate(),
  ]);
  useAccountListSyncStore.setState({ enabled: true });
  useSidebarSyncStore.setState({ hasSynced: false });
  f.ready = false;
  f.notify = [];
  f.start.mockClear();
  f.close.mockClear();
});
afterEach(cleanup);
test("waits for every preference store, disposes on disable, restarts on reenable and unmounts", async () => {
  const mounted = render(<SidebarSyncWatch />);
  expect(f.start).not.toHaveBeenCalled();
  await act(async () => {
    f.ready = true;
    f.notify.forEach((fn) => fn());
  });
  expect(f.start).toHaveBeenCalledTimes(1);
  const deps = f.start.mock.calls[0][0] as { onSynchronized(): void };
  expect(useSidebarSyncStore.getState().hasSynced).toBe(false);
  await act(async () => {
    deps.onSynchronized();
  });
  expect(useSidebarSyncStore.getState().hasSynced).toBe(true);
  await act(async () => {
    useAccountListSyncStore.getState().setEnabled(false);
  });
  expect(f.close).toHaveBeenCalledTimes(1);
  await act(async () => {
    useAccountListSyncStore.getState().setEnabled(true);
  });
  expect(f.start).toHaveBeenCalledTimes(2);
  mounted.unmount();
  expect(f.close).toHaveBeenCalledTimes(2);
});
