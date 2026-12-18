/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AccountListEntries } from "@getpaseo/protocol/account-list-sync";
vi.mock("./host-chat-watch", () => ({ HostChatSyncWatch: () => null }));
vi.mock("./sidebar-sync", () => ({ SidebarSyncWatch: () => null }));
vi.mock("./host-chat-store", () => ({
  useHostChatSyncStore: { persist: { hasHydrated: () => true, onFinishHydration: () => () => {} } },
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: {
    persist: { hasHydrated: () => true, onFinishHydration: () => () => {} },
  },
}));
const windowMode = vi.hoisted(() => ({ detached: false }));
vi.mock("@/workspace-tabs/window-mode", () => ({
  isDetachedPanelWindow: () => windowMode.detached,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
import { AccountListSyncWatch } from "./watch";
import { useAccountListSyncStore } from "./store";
const backup: AccountListEntries = {
  '["order","projects",""]': { kind: "order", scope: "projects", keys: ["before-sign-in"] },
};
beforeEach(async () => {
  await useAccountListSyncStore.persist.rehydrate();
  useAccountListSyncStore.setState({ localBackup: backup });
});
afterEach(() => {
  windowMode.detached = false;
  cleanup();
});
test("a backup left by an older version is dropped instead of being put back", async () => {
  await act(async () => {
    render(<AccountListSyncWatch />);
  });
  expect(useAccountListSyncStore.getState().localBackup).toBeNull();
});
test("a detached window leaves the main window's stored state alone", async () => {
  windowMode.detached = true;
  await act(async () => {
    render(<AccountListSyncWatch />);
  });
  expect(useAccountListSyncStore.getState().localBackup).toEqual(backup);
});
