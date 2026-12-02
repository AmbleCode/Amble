/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
import { useAccountListSyncStore } from "../store";
import { useSidebarSyncStore } from "./store";
import { usePreserveSyncedSidebarFilters } from "./filter-policy";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
test("older/local Hosts keep filter cleanup; joined shared state survives offline until disabled", async () => {
  await Promise.all([
    useAccountListSyncStore.persist.rehydrate(),
    useSidebarSyncStore.persist.rehydrate(),
  ]);
  useAccountListSyncStore.setState({ enabled: true });
  useSidebarSyncStore.setState({ hasSynced: false });
  const hook = renderHook(usePreserveSyncedSidebarFilters);
  expect(hook.result.current).toBe(false);
  await act(async () => {
    useSidebarSyncStore.setState({ hasSynced: true });
  });
  expect(hook.result.current).toBe(true);
  await act(async () => {
    useAccountListSyncStore.getState().setEnabled(false);
  });
  expect(hook.result.current).toBe(false);
  await act(async () => {
    useAccountListSyncStore.getState().setEnabled(true);
  });
  expect(hook.result.current).toBe(true);
});
test("delayed policy hydration cannot prune shared selections during startup", async () => {
  await useAccountListSyncStore.persist.rehydrate();
  let ready = false;
  let finish = () => {};
  vi.spyOn(useSidebarSyncStore.persist, "hasHydrated").mockImplementation(() => ready);
  vi.spyOn(useSidebarSyncStore.persist, "onFinishHydration").mockImplementation((listener) => {
    finish = () => listener(useSidebarSyncStore.getState());
    return () => {};
  });
  useAccountListSyncStore.setState({ enabled: true });
  useSidebarSyncStore.setState({ hasSynced: false });
  const hook = renderHook(usePreserveSyncedSidebarFilters);
  expect(hook.result.current).toBe(true);
  await act(async () => {
    ready = true;
    useSidebarSyncStore.setState({ hasSynced: true });
    finish();
  });
  expect(hook.result.current).toBe(true);
});
