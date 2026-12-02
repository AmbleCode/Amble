/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AccountListEntries } from "@getpaseo/protocol/account-list-sync";
vi.mock("./host-chat-watch", () => ({ HostChatSyncWatch: () => null }));
vi.mock("./sidebar-sync", () => ({ SidebarSyncWatch: () => null }));
vi.mock("./host-chat-store", () => ({
  useHostChatSyncStore: { persist: { hasHydrated: () => true, onFinishHydration: () => () => {} } },
}));
const fixture = vi.hoisted(() => ({
  userId: "11111111-1111-4111-8111-111111111111" as string | null,
  generation: 1,
  local: {} as AccountListEntries,
  remote: {} as AccountListEntries,
  listener: () => {},
  calls: 0,
  capacity: false,
  failing: false,
}));
const windowMode = vi.hoisted(() => ({ detached: false }));
vi.mock("@/workspace-tabs/window-mode", () => ({
  isDetachedPanelWindow: () => windowMode.detached,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({
    request: async () => ({
      phase: fixture.userId ? "connected" : "signed-out",
      userId: fixture.userId,
    }),
  }),
  getAccountSessionGeneration: () => fixture.generation,
  isAccountSessionCurrent: (userId: string, generation: number) =>
    fixture.userId === userId && fixture.generation === generation,
}));
// The watch reads account status through the shared device poller; keep the fixture-driven status and
// the 5 s tick cadence these cases advance with fake timers.
vi.mock("@/features/account-billing/account/session/index", () => ({
  requestAccountStatus: async () => ({
    phase: fixture.userId ? "connected" : "signed-out",
    userId: fixture.userId,
  }),
  subscribeAccountStatusTicks: (listener: () => void) => {
    const timer = setInterval(listener, 5000);
    return () => clearInterval(timer);
  },
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: {
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
vi.mock("@/stores/sidebar-order-store", () => ({
  useSidebarOrderStore: { persist: { hasHydrated: () => true, onFinishHydration: () => () => {} } },
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: { getState: () => ({ sessions: {} }), subscribe: () => () => {} },
}));
vi.mock("./lists", () => ({
  readDeviceLists: () => fixture.local,
  restoreDeviceLists: (entries: AccountListEntries) => {
    fixture.local = entries;
  },
  applyDeviceLists: (entries: AccountListEntries) => {
    fixture.local = entries;
    fixture.listener();
  },
  subscribeDeviceLists: (listener: () => void) => {
    fixture.listener = listener;
    return () => {
      fixture.listener = () => {};
    };
  },
}));
vi.mock("./transport", () => ({
  exchangeAccountLists: async () => {
    fixture.calls++;
    if (fixture.capacity) throw new Error("ACCOUNT_SYNC_LIMIT");
    if (fixture.failing) throw new Error("ACCOUNT_SYNC_UNAVAILABLE");
    return { userId: fixture.userId, entries: fixture.remote };
  },
}));
import { AccountListSyncWatch } from "./watch";
import { useAccountListSyncStore } from "./store";
const order = (key: string): AccountListEntries => ({
  '["order","projects",""]': { kind: "order", scope: "projects", keys: [key] },
});
beforeEach(async () => {
  vi.useFakeTimers();
  await useAccountListSyncStore.persist.rehydrate();
  fixture.userId = "11111111-1111-4111-8111-111111111111";
  fixture.generation = 1;
  fixture.local = order("local");
  fixture.remote = order("account");
  fixture.calls = 0;
  fixture.capacity = false;
  fixture.failing = false;
  useAccountListSyncStore.setState({
    enabled: true,
    localBackup: null,
    cachedByAccount: {},
    pendingByAccount: {},
    phase: "checking",
    userId: null,
  });
});
afterEach(() => {
  windowMode.detached = false;
  cleanup();
  vi.useRealTimers();
});
async function mount() {
  await act(async () => {
    render(<AccountListSyncWatch />);
  });
}
test("signed-out devices stay independent and never contact the sync service", async () => {
  fixture.userId = null;
  await mount();
  await act(async () => vi.advanceTimersByTimeAsync(10000));
  expect(fixture.local).toEqual(order("local"));
  expect(fixture.calls).toBe(0);
  expect(useAccountListSyncStore.getState().phase).toBe("signed-out");
});
test("disabling sync keeps the current lists independent and stops further exchanges", async () => {
  await mount();
  expect(fixture.local).toEqual(order("account"));
  await act(async () => useAccountListSyncStore.getState().setEnabled(false));
  expect(fixture.local).toEqual(order("account"));
  const calls = fixture.calls;
  await act(async () => vi.advanceTimersByTimeAsync(30000));
  expect(fixture.calls).toBe(calls);
  expect(useAccountListSyncStore.getState().phase).toBe("disabled");
});
test("a capacity refusal stops exchanges, keeps pending edits and reports the real condition", async () => {
  fixture.capacity = true;
  await mount();
  expect(useAccountListSyncStore.getState().phase).toBe("capacity");
  // No further exchange is attempted: the account cannot make progress by retrying.
  const calls = fixture.calls;
  await act(async () => vi.advanceTimersByTimeAsync(60000));
  expect(fixture.calls).toBe(calls);
  // Local work is still accepted and still pending.
  await act(async () => {
    fixture.local = order("local-again");
    fixture.listener();
  });
  expect(fixture.local).toEqual(order("local-again"));
  expect(
    useAccountListSyncStore.getState().pendingByAccount["11111111-1111-4111-8111-111111111111"],
  ).toEqual(order("local-again"));
  expect(useAccountListSyncStore.getState().phase).toBe("capacity");
});

test("a transport fault stays unavailable and keeps retrying", async () => {
  fixture.failing = true;
  await mount();
  expect(useAccountListSyncStore.getState().phase).toBe("unavailable");
  const calls = fixture.calls;
  await act(async () => vi.advanceTimersByTimeAsync(60000));
  expect(fixture.calls).toBeGreaterThan(calls);
});

test("sign-out restores the independent copy and another account gets its own state", async () => {
  await mount();
  expect(fixture.local).toEqual(order("account"));
  fixture.userId = null;
  fixture.generation++;
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(fixture.local).toEqual(order("local"));
  fixture.userId = "22222222-2222-4222-8222-222222222222";
  fixture.remote = order("second-account");
  fixture.generation++;
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(fixture.local).toEqual(order("second-account"));
  expect(
    useAccountListSyncStore.getState().cachedByAccount["11111111-1111-4111-8111-111111111111"],
  ).toEqual(order("account"));
});

test("a detached window leaves the account list and the main window's backup alone", async () => {
  windowMode.detached = true;
  // The backup is device storage shared with the main window that is currently syncing.
  useAccountListSyncStore.setState({ localBackup: order("main-window-backup") });
  await mount();
  await act(async () => vi.advanceTimersByTimeAsync(30000));
  expect(fixture.local).toEqual(order("local"));
  expect(fixture.calls).toBe(0);
  expect(useAccountListSyncStore.getState().localBackup).toEqual(order("main-window-backup"));
});
