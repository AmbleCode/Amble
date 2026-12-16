/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  target: undefined as
    | undefined
    | { kind: "desktop" }
    | { kind: "host-app"; sourceId: string }
    | { kind: "native-preview" },
  ready: true,
  resumeDesktop: vi.fn(),
  present: vi.fn(),
  push: vi.fn(),
  focus: vi.fn(),
  openTab: vi.fn(),
  tools: vi.fn(),
  error: vi.fn(),
  tabs: [] as { tabId: string; target: { kind: "native_preview"; previewId: string } }[],
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, Keyboard: { dismiss: vi.fn() } }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  presentWorkspacePreview: fixture.present,
}));
vi.mock("@/features/remote-desktop/whole-desktop/viewing/index", () => ({
  resumeNativeDesktopSession: fixture.resumeDesktop,
}));
vi.mock("@/features/mobile-viewer/app-launcher", () => ({
  useAppTargetPreferencesReady: () => fixture.ready,
  useAppTargetPreferences: (select: (state: unknown) => unknown) =>
    select({ byHost: { host: fixture.target } }),
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: {
    getState: () => ({
      getWorkspaceTabs: () => fixture.tabs,
      focusTab: fixture.focus,
      openTab: fixture.openTab,
    }),
  },
}));
vi.mock("@/features/app-development/app-preview/native/index", () => ({
  createNativePreviewTabTarget: () => ({ kind: "native_preview", previewId: "new-native" }),
}));
vi.mock("@/stores/panel-store", () => ({
  usePanelStore: { getState: () => ({ showMobileAgent: vi.fn() }) },
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = { useToast: () => ({ error: fixture.error }) };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("./tools-state", () => ({
  useMobileToolsState: { getState: () => ({ open: fixture.tools }) },
}));
import { useResumeViewAction } from "./resume-view";

const selection = { serverId: "host", workspaceId: "workspace" };
beforeEach(() => {
  vi.clearAllMocks();
  fixture.target = undefined;
  fixture.ready = true;
  fixture.tabs = [];
  fixture.present.mockResolvedValue(false);
  fixture.resumeDesktop.mockReturnValue(false);
  fixture.openTab.mockReturnValue("opened-native");
});
afterEach(cleanup);

test("Desktop swipe resumes the existing session without starting another route", async () => {
  fixture.target = { kind: "desktop" };
  fixture.resumeDesktop.mockReturnValue(true);
  const view = renderHook(() => useResumeViewAction(selection));
  await act(async () => view.result.current());
  expect(fixture.resumeDesktop).toHaveBeenCalledExactlyOnceWith("host");
  expect(fixture.push).not.toHaveBeenCalled();
  expect(fixture.present).not.toHaveBeenCalled();
});

test("expired Desktop opens its existing chooser without an auto-start target", async () => {
  fixture.target = { kind: "desktop" };
  const view = renderHook(() => useResumeViewAction(selection));
  await act(async () => view.result.current());
  expect(fixture.push).toHaveBeenCalledExactlyOnceWith({
    pathname: "/remote-desktop",
    params: { serverId: "host" },
  });
});

test("a missing project viewer reveals setup without picking or starting another service", async () => {
  const view = renderHook(() => useResumeViewAction(selection));
  await act(async () => view.result.current());
  expect(fixture.present).toHaveBeenCalledExactlyOnceWith(selection, { expanded: true });
  expect(fixture.tools).toHaveBeenCalledExactlyOnceWith("host", "workspace");
  expect(fixture.push).not.toHaveBeenCalled();
});

test("the exact retained native preview tab is selected without another reservation", async () => {
  fixture.present.mockResolvedValue(true);
  fixture.tabs = [
    {
      tabId: "chosen-native",
      target: { kind: "native_preview", previewId: "existing-reservation" },
    },
  ];
  const view = renderHook(() => useResumeViewAction(selection, "chosen-native"));
  await act(async () => view.result.current());
  expect(fixture.focus).toHaveBeenCalledExactlyOnceWith("host:workspace", "chosen-native");
  expect(fixture.tools).not.toHaveBeenCalled();
  expect(fixture.present).not.toHaveBeenCalled();
});

test("Native preview as the App target reserves one simulator tab instead of the web viewer", async () => {
  fixture.target = { kind: "native-preview" };
  const view = renderHook(() => useResumeViewAction(selection));
  await act(async () => view.result.current());
  expect(fixture.present).not.toHaveBeenCalled();
  expect(fixture.openTab).toHaveBeenCalledExactlyOnceWith({
    workspaceKey: "host:workspace",
    target: { kind: "native_preview", previewId: "new-native" },
    intent: "new",
  });
  expect(fixture.focus).toHaveBeenCalledExactlyOnceWith("host:workspace", "opened-native");
});

test("pending resume ignores repeated swipes and late fallback after workspace selection changes", async () => {
  let finish!: (value: boolean) => void;
  fixture.present.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  const view = renderHook(
    ({ workspaceId }) => useResumeViewAction({ serverId: "host", workspaceId }),
    { initialProps: { workspaceId: "workspace" } },
  );
  act(() => {
    view.result.current();
    view.result.current();
  });
  expect(fixture.present).toHaveBeenCalledOnce();
  view.rerender({ workspaceId: "new-workspace" });
  await act(async () => finish(false));
  expect(fixture.tools).not.toHaveBeenCalled();
  expect(fixture.focus).not.toHaveBeenCalled();
});

test("revoked or failed resume after unmount cannot display recovery in another view", async () => {
  let fail!: (error: Error) => void;
  fixture.present.mockImplementation(
    () =>
      new Promise<boolean>((_resolve, reject) => {
        fail = reject;
      }),
  );
  const view = renderHook(() => useResumeViewAction(selection));
  act(() => view.result.current());
  view.unmount();
  await act(async () => fail(new Error("PREVIEW_ACCESS_REVOKED")));
  expect(fixture.error).not.toHaveBeenCalled();
  expect(fixture.tools).not.toHaveBeenCalled();
});

test("unhydrated target preferences cannot resume a different default viewer", async () => {
  fixture.ready = false;
  const view = renderHook(() => useResumeViewAction(selection));
  await act(async () => view.result.current());
  expect(fixture.present).not.toHaveBeenCalled();
  expect(fixture.resumeDesktop).not.toHaveBeenCalled();
});

test("saved resume callbacks cannot act after a new workspace or unmount", async () => {
  fixture.target = { kind: "desktop" };
  const view = renderHook(
    ({ workspaceId }) => useResumeViewAction({ serverId: "host", workspaceId }),
    { initialProps: { workspaceId: "workspace" } },
  );
  const oldWorkspace = view.result.current;
  view.rerender({ workspaceId: "new-workspace" });
  await act(async () => oldWorkspace());
  view.rerender({ workspaceId: "workspace" });
  await act(async () => oldWorkspace());
  const retired = view.result.current;
  view.unmount();
  await act(async () => retired());
  expect(fixture.resumeDesktop).not.toHaveBeenCalled();
  expect(fixture.push).not.toHaveBeenCalled();
  expect(fixture.present).not.toHaveBeenCalled();
});
