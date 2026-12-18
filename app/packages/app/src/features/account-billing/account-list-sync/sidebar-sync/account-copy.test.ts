import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AccountListEntries } from "@getpaseo/protocol/account-list-sync";
const userId = "11111111-1111-4111-8111-111111111111";
const f = vi.hoisted(() => ({
  userId: null as string | null,
  current: true,
  failing: false,
  requests: [] as unknown[],
  remote: {} as AccountListEntries,
  tick: () => {},
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({}),
  getAccountSessionGeneration: () => 1,
  isAccountSessionCurrent: () => f.current,
}));
vi.mock("@/features/account-billing/account/session/index", () => ({
  requestAccountStatus: async () => ({
    phase: f.userId ? "connected" : "signed-out",
    userId: f.userId,
  }),
  subscribeAccountStatusTicks: (listener: () => void) => {
    f.tick = listener;
    return () => {
      f.tick = () => {};
    };
  },
}));
vi.mock("./lists", () => ({
  preferencesFromAccountLists: (entries: AccountListEntries) => entries,
}));
vi.mock("../transport", () => ({
  exchangeAccountLists: async (request: unknown) => {
    f.requests.push(request);
    if (f.failing) throw new Error("ACCOUNT_SYNC_UNAVAILABLE");
    return { userId: f.userId, entries: f.remote };
  },
}));
import { useAccountListSyncStore } from "../store";
import { startAccountListCopy } from "./account-copy";
import { useSidebarSyncStore } from "./store";

const order = (key: string): AccountListEntries => ({
  projects: { kind: "order", scope: "projects", keys: [key] },
});
let stop = () => {};
const offer = vi.fn();
const settle = () => vi.advanceTimersByTimeAsync(1);
beforeEach(async () => {
  vi.useFakeTimers();
  await Promise.all([
    useAccountListSyncStore.persist.rehydrate(),
    useSidebarSyncStore.persist.rehydrate(),
  ]);
  Object.assign(f, { userId, current: true, failing: false, requests: [], remote: order("saved") });
  offer.mockClear();
  useSidebarSyncStore.setState({ copiedAccounts: [] });
  useAccountListSyncStore.setState({ pendingByAccount: {}, cachedByAccount: {} });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

test("reads the account once, sends nothing, and never asks again for that account", async () => {
  stop = startAccountListCopy(offer);
  await settle();
  expect(f.requests).toEqual([{ userId, changes: {} }]);
  expect(offer).toHaveBeenCalledWith(order("saved"));
  expect(useSidebarSyncStore.getState().copiedAccounts).toEqual([userId]);
  f.tick();
  await settle();
  expect(f.requests).toHaveLength(1);
});

test("a signed-out device never contacts the service", async () => {
  f.userId = null;
  stop = startAccountListCopy(offer);
  await settle();
  expect(f.requests).toEqual([]);
});

test("edits an older version had not sent yet win over the saved copy and are not uploaded", async () => {
  useAccountListSyncStore.setState({ pendingByAccount: { [userId]: order("unsent") } });
  stop = startAccountListCopy(offer);
  await settle();
  expect(offer).toHaveBeenCalledWith(order("unsent"));
  expect(f.requests).toEqual([{ userId, changes: {} }]);
  expect(useAccountListSyncStore.getState().pendingByAccount).toEqual({});
});

test("a failed read keeps what is queued and tries again later", async () => {
  f.failing = true;
  useAccountListSyncStore.setState({ pendingByAccount: { [userId]: order("unsent") } });
  stop = startAccountListCopy(offer);
  await settle();
  expect(offer).not.toHaveBeenCalled();
  expect(useAccountListSyncStore.getState().pendingByAccount[userId]).toEqual(order("unsent"));
  f.failing = false;
  await vi.advanceTimersByTimeAsync(6000);
  f.tick();
  await settle();
  expect(offer).toHaveBeenCalledTimes(1);
});

test("an answer that arrives after the session changed is dropped", async () => {
  f.current = false;
  stop = startAccountListCopy(offer);
  await settle();
  expect(offer).not.toHaveBeenCalled();
  expect(useSidebarSyncStore.getState().copiedAccounts).toEqual([]);
});
