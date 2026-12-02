/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PreviewQuickAccessAction } from "@/features/mobile-viewer/client-preview/contracts";
import { previewAgentActivity } from "./preview-quick-access-model";
import { usePreviewQuickAccess } from "./preview-quick-access";

interface TestAgent {
  workspaceId: string;
  status: string;
  pendingPermissions: readonly unknown[];
  archivedAt?: string | null;
  requiresAttention?: boolean;
  attentionReason?: "finished" | "error" | "permission" | null;
}
const quick = vi.hoisted(() => ({
  selection: null as { serverId: string; workspaceId: string } | null,
  sessions: {} as Record<string, { agents: Map<string, TestAgent> }>,
  open: vi.fn(),
  push: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  dispose: vi.fn(),
  listWorkspaces: vi.fn(),
  listeners: new Set<(action: PreviewQuickAccessAction) => void>(),
  sessionChanged: null as (() => void) | null,
}));
vi.mock("@/hooks/use-sidebar-workspaces-list", () => ({
  useSidebarWorkspacesList: quick.listWorkspaces,
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  useActiveWorkspaceSelection: () => quick.selection,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: quick.sessions }),
    subscribe: quick.subscribe,
  },
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  openRemotePreview: quick.open,
  updatePreviewQuickAccess: quick.push,
  subscribePreviewQuickAccessActions: (listener: (action: PreviewQuickAccessAction) => void) => {
    quick.listeners.add(listener);
    return () => {
      quick.listeners.delete(listener);
      quick.dispose();
    };
  },
}));
const emit = (action: PreviewQuickAccessAction) =>
  act(() => {
    for (const listener of quick.listeners) listener(action);
  });
const running: TestAgent = { workspaceId: "ws-a", status: "running", pendingPermissions: [] };
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  quick.listeners.clear();
  quick.selection = { serverId: "host-a", workspaceId: "ws-a" };
  quick.sessions = { "host-a": { agents: new Map([["agent-a", { ...running }]]) } };
  quick.subscribe.mockImplementation((listener: () => void) => {
    quick.sessionChanged = listener;
    return quick.unsubscribe;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("activity reports current work or unread attention without stale completion claims", () => {
  const idle = { status: "idle", pendingPermissions: [] };
  expect(previewAgentActivity([])).toBeNull();
  expect(previewAgentActivity([idle])).toBeNull();
  expect(previewAgentActivity([{ ...idle, status: "running" }])).toBe("working");
  expect(
    previewAgentActivity([{ ...idle, requiresAttention: true, attentionReason: "finished" }]),
  ).toBe("finished");
  expect(
    previewAgentActivity([{ ...idle, requiresAttention: false, attentionReason: "error" }]),
  ).toBeNull();
  expect(
    previewAgentActivity([{ ...idle, requiresAttention: true, attentionReason: "error" }]),
  ).toBe("error");
  expect(
    previewAgentActivity([
      { ...idle, status: "running" },
      { ...idle, pendingPermissions: [{}] },
    ]),
  ).toBe("needs-input");
});
it("publishes scoped Agent activity without listing apps", () => {
  renderHook(() => usePreviewQuickAccess({ active: true, serverId: "host-a" }));
  expect(quick.push).toHaveBeenCalledExactlyOnceWith({
    projects: [],
    activity: { serverId: "host-a", workspaceId: "ws-a", state: "working" },
  });
  expect(quick.listWorkspaces).not.toHaveBeenCalled();
});
it("ignores the retired app-switching action, including another host", () => {
  renderHook(() => usePreviewQuickAccess({ active: true, serverId: "host-a" }));
  quick.push.mockClear();
  emit({ action: "open-project", serverId: "host-a", workspaceId: "ws-a" });
  emit({ action: "open-project", serverId: "host-b", workspaceId: "ws-b" });
  expect(quick.open).not.toHaveBeenCalled();
  expect(quick.push).not.toHaveBeenCalled();
  emit({ action: "refresh" });
  expect(quick.push).toHaveBeenCalledOnce();
});
it("excludes archived, other-workspace and other-host Agent activity", () => {
  quick.sessions["host-a"].agents = new Map([
    ["idle", { ...running, status: "idle" }],
    ["archived", { ...running, archivedAt: "2026-10-10" }],
    ["other-workspace", { ...running, workspaceId: "ws-b", pendingPermissions: [{}] }],
  ]);
  const view = renderHook(({ serverId }) => usePreviewQuickAccess({ active: true, serverId }), {
    initialProps: { serverId: "host-a" },
  });
  expect(quick.push).toHaveBeenLastCalledWith({ projects: [] });
  quick.sessions["host-a"].agents.set("idle", { ...running });
  view.rerender({ serverId: "host-b" });
  expect(quick.push).toHaveBeenLastCalledWith({ projects: [] });
});
it("refreshes real activity and cancels obsolete workspace updates", async () => {
  const view = renderHook(() => usePreviewQuickAccess({ active: true, serverId: "host-a" }));
  quick.sessions["host-a"].agents.set("agent-a", { ...running, pendingPermissions: [{}] });
  act(() => quick.sessionChanged!());
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(quick.push).toHaveBeenLastCalledWith({
    projects: [],
    activity: { serverId: "host-a", workspaceId: "ws-a", state: "needs-input" },
  });
  act(() => quick.sessionChanged!());
  quick.selection = { serverId: "host-a", workspaceId: "ws-b" };
  view.rerender();
  quick.push.mockClear();
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(quick.push).not.toHaveBeenCalled();
});
it("inactive and unmounted views stop activity updates and native subscriptions", async () => {
  const view = renderHook(({ active }) => usePreviewQuickAccess({ active, serverId: "host-a" }), {
    initialProps: { active: false },
  });
  expect(quick.push).not.toHaveBeenCalled();
  expect(quick.subscribe).not.toHaveBeenCalled();
  view.rerender({ active: true });
  act(() => quick.sessionChanged!());
  quick.push.mockClear();
  view.rerender({ active: false });
  emit({ action: "refresh" });
  await act(async () => vi.advanceTimersByTimeAsync(900));
  expect(quick.push).not.toHaveBeenCalled();
  expect(quick.listeners.size).toBe(0);
  expect(quick.unsubscribe).toHaveBeenCalledOnce();
  expect(quick.dispose).toHaveBeenCalledOnce();
  view.unmount();
});
