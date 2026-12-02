/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PreviewWorkspaceRequest } from "@/features/mobile-viewer/client-preview";
import { useLibraryView } from "@/components/sidebar/library-view";
import { useMobileToolsState } from "./tools-state";
import { usePreviewWorkspaceNavigation } from "./preview-workspace-navigation";

const mocks = vi.hoisted(() => ({
  listeners: new Set<(event: PreviewWorkspaceRequest) => void>(),
  library: vi.fn(),
  agent: vi.fn(),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  subscribePreviewWorkspaceRequests: (listener: (event: PreviewWorkspaceRequest) => void) => {
    mocks.listeners.add(listener);
    return () => mocks.listeners.delete(listener);
  },
}));
vi.mock("@/stores/panel-store", () => ({
  usePanelStore: {
    getState: () => ({ showMobileAgentList: mocks.library, showMobileAgent: mocks.agent }),
  },
}));
const request: PreviewWorkspaceRequest = {
  serverId: "host-a",
  workspaceId: "workspace-a",
  action: "library",
  expanded: false,
};
const emit = (event = request) =>
  act(() => {
    for (const listener of mocks.listeners) listener(event);
  });
function input() {
  return { active: true, serverId: "host-a", workspaceId: "workspace-a", onAgent: vi.fn() };
}
beforeEach(() => {
  vi.clearAllMocks();
  useLibraryView.getState().setView("working");
  useMobileToolsState.getState().close();
});
afterEach(cleanup);

it("opens Library without selecting an agent and keeps the development surface open", () => {
  const props = input();
  renderHook(() => usePreviewWorkspaceNavigation(props));
  useMobileToolsState.getState().open("host-a", "workspace-a");
  emit();
  expect(useLibraryView.getState().view).toBe("library");
  expect(mocks.library).toHaveBeenCalledOnce();
  expect(props.onAgent).not.toHaveBeenCalled();
  expect(useMobileToolsState.getState().target).toEqual({
    serverId: "host-a",
    workspaceId: "workspace-a",
  });
});
it("opens the standard running agent", () => {
  const props = input();
  renderHook(() => usePreviewWorkspaceNavigation(props));
  useMobileToolsState.getState().open("host-a", "workspace-a");
  emit({ ...request, action: "agent" });
  expect(props.onAgent).toHaveBeenCalledOnce();
  expect(mocks.agent).toHaveBeenCalledOnce();
  expect(mocks.library).not.toHaveBeenCalled();
  expect(useMobileToolsState.getState().target).toEqual({
    serverId: "host-a",
    workspaceId: "workspace-a",
  });
});
it("opens the standard running agent and workspace tools for the same authorized workspace", () => {
  const props = input();
  renderHook(() => usePreviewWorkspaceNavigation(props));
  emit({ ...request, action: "agent" });
  expect(props.onAgent).toHaveBeenCalledOnce();
  expect(mocks.agent).toHaveBeenCalledOnce();
  expect(mocks.library).not.toHaveBeenCalled();
  emit({ ...request, action: "tools" });
  expect(useMobileToolsState.getState().target).toEqual({
    serverId: "host-a",
    workspaceId: "workspace-a",
  });
});
it("ignores inactive, other-host, other-workspace, screenshot and capture events, and unsubscribes", () => {
  const props = input();
  const view = renderHook(usePreviewWorkspaceNavigation, { initialProps: props });
  emit({ ...request, serverId: "host-b" });
  emit({ ...request, workspaceId: "workspace-b" });
  emit({ ...request, action: "screenshot" });
  emit({ ...request, action: "capture" });
  view.rerender({ ...props, active: false });
  emit();
  view.rerender({ ...props, serverId: "host-b" });
  emit();
  view.unmount();
  emit();
  expect(mocks.library).not.toHaveBeenCalled();
  expect(props.onAgent).not.toHaveBeenCalled();
  expect(mocks.listeners.size).toBe(0);
});
