import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { NativePreviewSheet } from "./native-preview-sheet";

vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    usePathname: () => "/",
    useFocusEffect: () => undefined,
    useNavigation: () => ({}),
    useSegments: () => [],
    Link: () => null,
  };
});

vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (
    <div data-visible={visible}>{children}</div>
  ),
}));
// Inactivity admission has its own suite; this fixture checks the sheet's panel ownership.
vi.mock("@/features/preview-lifecycle/preview-idle", () => ({
  HostIdlePreview: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./native-preview-screen", () => ({
  NativePreviewScreen: ({
    workspaceId,
    onOpenSource,
  }: {
    workspaceId: string;
    onOpenSource(location: { path: string; lineStart: number }): void;
  }) => {
    React.useEffect(() => () => cleanupSpy(), []);
    const openSource = React.useCallback(
      () => onOpenSource({ path: "ios/App.swift", lineStart: 7 }),
      [onOpenSource],
    );
    mountSpy();
    return (
      <div>
        <div data-testid="native-panel">{workspaceId}</div>
        <button type="button" onClick={openSource}>
          Open source fixture
        </button>
      </div>
    );
  },
}));
const mountSpy = vi.hoisted(() => vi.fn());
const cleanupSpy = vi.hoisted(() => vi.fn());
const layout = vi.hoisted(() => ({ openTab: vi.fn(() => "file-tab"), focusTab: vi.fn() }));
vi.mock("@/stores/workspace-layout-store", () => ({
  FOCUSED_PANE_PLACEMENT: { kind: "focused" },
  useWorkspaceLayoutStore: { getState: () => layout },
}));

test("compact source navigation opens through the existing layout owner and closes its sheet", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onClose = vi.fn();
  try {
    await act(async () =>
      root.render(
        <NativePreviewSheet
          visible
          onClose={onClose}
          serverId="host"
          workspaceId="workspace"
          projectId="project"
        />,
      ),
    );
    await act(async () => container.querySelector("button")!.click());
    expect(layout.openTab).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceKey: "host:workspace",
        target: { kind: "file", path: "ios/App.swift", lineStart: 7 },
        intent: "reveal",
      }),
    );
    expect(layout.focusTab).toHaveBeenCalledWith("host:workspace", "file-tab");
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("unmounts and replaces the native control panel with its owning context", async () => {
  mountSpy.mockClear();
  cleanupSpy.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <NativePreviewSheet
          visible={false}
          onClose={vi.fn()}
          serverId="host"
          workspaceId="workspace"
          projectId="project"
        />,
      ),
    );
    expect(container.querySelector('[data-testid="native-panel"]')).toBeNull();
    await act(async () =>
      root.render(
        <NativePreviewSheet
          visible
          onClose={vi.fn()}
          serverId="host"
          workspaceId="workspace"
          projectId="project"
        />,
      ),
    );
    expect(container.querySelector('[data-testid="native-panel"]')?.textContent).toBe("workspace");
    expect(mountSpy).toHaveBeenCalledOnce();
    await act(async () =>
      root.render(
        <NativePreviewSheet
          visible={false}
          onClose={vi.fn()}
          serverId="host"
          workspaceId="workspace"
          projectId="project"
        />,
      ),
    );
    expect(cleanupSpy).toHaveBeenCalledOnce();
    await act(async () =>
      root.render(
        <NativePreviewSheet
          visible
          onClose={vi.fn()}
          serverId="host-2"
          workspaceId="workspace-2"
          projectId="project-2"
        />,
      ),
    );
    expect(container.querySelector('[data-testid="native-panel"]')?.textContent).toBe(
      "workspace-2",
    );
    expect(mountSpy).toHaveBeenCalledTimes(2);
  } finally {
    root.unmount();
    container.remove();
  }
  expect(cleanupSpy).toHaveBeenCalledTimes(2);
});
