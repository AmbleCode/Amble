import { expect, test, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { botsComputerClient, botsDeviceBrowsers } from "./adapters";

const state = vi.hoisted(() => ({
  electron: true,
  browserHydrated: true,
  layoutHydrated: true,
  records: {
    selected: { title: "Browser" },
    private: { title: "Private", profilePartition: "private-session" },
  },
  getWorkspaceTabs: vi.fn(() => [
    { target: { kind: "browser", browserId: "selected" } },
    { target: { kind: "browser", browserId: "private" } },
  ]),
}));
vi.mock("@/constants/platform", () => ({ getIsElectron: () => state.electron }));
// These cases cover native tabs only; the host-browser choice has its own suite.
vi.mock("../host-capabilities", () => ({ supportsSongHostBrowser: () => false }));
vi.mock("@/desktop/browser/store", () => ({
  useBrowserStore: {
    persist: { hasHydrated: () => state.browserHydrated },
    getState: () => ({ browsersById: state.records }),
  },
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: {
    persist: { hasHydrated: () => state.layoutHydrated },
    getState: () => ({ getWorkspaceTabs: state.getWorkspaceTabs }),
  },
}));

test("unsupported old hosts never receive desktop/app RPCs; partial source errors stay truthful", async () => {
  const getDesktopStatus = vi.fn(async () => ({
    availability: {
      available: true,
      protocol: "native",
      screens: [{ id: "screen", label: "Screen" }],
    },
  }));
  const listStreamApps = vi.fn(async () => ({
    sources: [{ sourceId: "saved_app", title: "Saved app", available: false }],
  }));
  const client = { getDesktopStatus, listStreamApps } as unknown as DaemonClient;
  const unsupported = botsComputerClient(client, () => false);
  expect((await unsupported.sources()).items).toEqual([]);
  expect(getDesktopStatus).not.toHaveBeenCalled();
  expect(listStreamApps).not.toHaveBeenCalled();
  getDesktopStatus.mockRejectedValueOnce(new Error("Private native diagnostic"));
  const supported = botsComputerClient(client, () => true);
  const result = await supported.sources();
  expect(result.items).toEqual([
    {
      source: { kind: "host-app", sourceId: "saved_app" },
      label: "Quick Access · Saved app",
      available: false,
    },
  ]);
  expect(result.notes.join(" ")).toContain("SONG_COMPUTER_DESKTOP_UNAVAILABLE");
  expect(result.notes.join(" ")).not.toContain("Private native diagnostic");
});

test("terminal availability revocation is checked again before returning scoped results", async () => {
  let enabled = true;
  const listTerminals = vi.fn(async () => {
    enabled = false;
    return { terminals: [{ id: "terminal", name: "T", workspaceId: "workspace" }] };
  });
  const adapter = botsComputerClient(
    { listTerminals } as unknown as DaemonClient,
    () => false,
    () => enabled,
  );
  await expect(adapter.terminals("workspace")).rejects.toThrow(
    "SONG_COMPUTER_TERMINAL_UNAVAILABLE",
  );
  expect(listTerminals).toHaveBeenCalledWith(undefined, undefined, { workspaceId: "workspace" });
  await expect(adapter.terminals("workspace")).rejects.toThrow(
    "SONG_COMPUTER_TERMINAL_UNAVAILABLE",
  );
  expect(listTerminals).toHaveBeenCalledOnce();
});

test("device-browser discovery uses the exact host/workspace key, excludes private records, and waits for hydration", () => {
  const target = {
    dotId: "dot",
    binding: { serverId: "host-one", workspaceId: "workspace-one", source: null },
  };
  state.getWorkspaceTabs.mockClear();
  expect(botsDeviceBrowsers(target)).toMatchObject([
    { source: { kind: "device-browser", browserId: "selected" } },
  ]);
  const firstKey = state.getWorkspaceTabs.mock.calls[0];
  botsDeviceBrowsers({ ...target, binding: { ...target.binding, serverId: "host-two" } });
  expect(state.getWorkspaceTabs.mock.calls[1]).not.toEqual(firstKey);
  state.browserHydrated = false;
  expect(botsDeviceBrowsers(target)).toEqual([]);
  state.browserHydrated = true;
  state.electron = false;
  expect(botsDeviceBrowsers(target)).toEqual([]);
  state.electron = true;
});
