/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { ComponentProps } from "react";
import { StrictMode } from "react";
import { createBottomSheetVisibilityTracker } from "../../../components/ui/isolated-bottom-sheet-modal/visibility-tracker";
import { systemBackPress } from "../../../components/ui/isolated-bottom-sheet-modal/back-press";
const sheetTrackers: ReturnType<typeof createBottomSheetVisibilityTracker>[] = [];
const fixture = vi.hoisted(() => ({
  viewers: [] as Record<string, unknown>[],
  alert: vi.fn(),
  platform: "android",
  appState: "active",
  listeners: [] as { callback: () => boolean; active: boolean }[],
  canGoBack: false,
  routerBack: vi.fn(),
  routerReplace: vi.fn(),
  navigate: vi.fn(),
  focusTab: vi.fn(),
  authorizedReturn: false,
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children: unknown }) => children,
  Alert: { alert: fixture.alert },
  Platform: {
    get OS() {
      return fixture.platform;
    },
  },
  AppState: {
    get currentState() {
      return fixture.appState;
    },
    addEventListener: () => ({ remove: vi.fn() }),
  },
  BackHandler: {
    addEventListener: (_name: string, callback: () => boolean) => {
      const listener = { callback, active: true };
      fixture.listeners.push(listener);
      return {
        remove: () => {
          listener.active = false;
        },
      };
    },
  },
  StyleSheet: { absoluteFillObject: {}, create: (value: unknown) => value },
}));
// Compose the real sheet adapter/ownership implementation; isolate its unrelated
// Gorhom presentation imports from this session test.
vi.mock("@/components/ui/isolated-bottom-sheet-modal", async () => {
  const { hasPresentedSheetBackHandler } =
    await import("../../../components/ui/isolated-bottom-sheet-modal/back-press");
  return { hasPresentedSheetBackHandler };
});
vi.mock("expo-router", () => ({
  // A new router wrapper per render catches subscription reordering on rerender.
  useRouter: () => ({
    canGoBack: () => fixture.canGoBack,
    back: fixture.routerBack,
    replace: fixture.routerReplace,
  }),
}));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => [] }));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToWorkspace: fixture.navigate,
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: (select: () => unknown) => select() }));
vi.mock("@/stores/workspace-layout-store", () => ({
  useWorkspaceLayoutStore: Object.assign((select: () => unknown) => select(), {
    getState: () => ({ focusTab: fixture.focusTab }),
  }),
}));
vi.mock("./agent-return-state", () => ({
  canReturnToDesktopAgent: () => fixture.authorizedReturn,
}));
vi.mock("@/features/preview-lifecycle/preview-idle", () => ({
  HostIdlePreview: ({ children }: { children: unknown }) => children,
}));
vi.mock("./viewer", () => ({
  DesktopViewer: (props: Record<string, unknown>) => {
    fixture.viewers.push(props);
    return null;
  },
}));
import { NativeDesktopSessionHost } from "./session-host.native";
import { useNativeDesktopSessions } from "./native-session-store";
import type { DesktopViewer } from "./viewer";
afterEach(() => {
  cleanup();
  for (const tracker of sheetTrackers.splice(0)) tracker.dispose();
  useNativeDesktopSessions.setState({ byHost: {} });
  fixture.viewers.length = 0;
  fixture.alert.mockClear();
  fixture.listeners.length = 0;
  fixture.platform = "android";
  fixture.appState = "active";
  fixture.canGoBack = false;
  fixture.authorizedReturn = false;
  fixture.routerBack.mockClear();
  fixture.routerReplace.mockClear();
  fixture.navigate.mockClear();
  fixture.focusTab.mockClear();
});
test("retired stop, idle and ended callbacks cannot remove or alert for a replacement desktop", () => {
  const { start, stop } = useNativeDesktopSessions.getState();
  start("host", "Computer", null);
  render(<NativeDesktopSessionHost />);
  const retired = fixture.viewers.at(-1) as ComponentProps<typeof DesktopViewer>;
  act(() => {
    stop("host");
    start("host", "Computer", null);
  });
  const replacement = useNativeDesktopSessions.getState().byHost.host;
  act(() => {
    retired.onStop?.();
    retired.onSessionEnded?.("STREAM_UNAVAILABLE");
  });
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(replacement);
  expect(fixture.alert).not.toHaveBeenCalled();
  const current = fixture.viewers.at(-1) as ComponentProps<typeof DesktopViewer>;
  act(() => current.onSessionEnded?.("STREAM_UNAVAILABLE"));
  expect(useNativeDesktopSessions.getState().byHost.host).toBeUndefined();
  expect(fixture.alert).toHaveBeenCalledOnce();
});

function hardwareBack(): boolean {
  for (const listener of fixture.listeners.toReversed()) {
    if (listener.active && listener.callback()) return true;
  }
  return false;
}

function startVisible(
  returnTarget: { serverId: string; workspaceId: string; tabId: string } | null = null,
) {
  const store = useNativeDesktopSessions.getState();
  store.start("host", "Computer", null, returnTarget);
  const session = useNativeDesktopSessions.getState().byHost.host;
  store.attach("host", session.generation, "retained-stream");
  return useNativeDesktopSessions.getState().byHost.host;
}

test("Android Back hides the visible desktop and preserves its media ownership", () => {
  const original = startVisible();
  render(<NativeDesktopSessionHost />);
  let handled = false;
  act(() => {
    handled = hardwareBack();
  });
  expect(handled).toBe(true);
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
  expect(fixture.routerReplace).toHaveBeenCalledExactlyOnceWith("/open-project");
  expect(fixture.alert).not.toHaveBeenCalled();
});

test("Back before a desktop session opens discards the viewer so the chooser returns", () => {
  useNativeDesktopSessions.getState().start("host", "Computer", null);
  render(<NativeDesktopSessionHost />);
  const viewer = fixture.viewers.at(-1) as ComponentProps<typeof DesktopViewer>;
  act(() => viewer.onBack?.());
  expect(useNativeDesktopSessions.getState().byHost.host).toBeUndefined();
  expect(fixture.routerReplace).toHaveBeenCalledExactlyOnceWith("/open-project");
});

test("hidden desktop yields Android Back without changing the underlying route", () => {
  const original = startVisible();
  useNativeDesktopSessions.getState().hide("host");
  render(<NativeDesktopSessionHost />);
  expect(hardwareBack()).toBe(false);
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
  expect(fixture.routerReplace).not.toHaveBeenCalled();
  expect(fixture.routerBack).not.toHaveBeenCalled();
});

test.each(["background", "inactive"])("desktop yields Android Back while %s", (state) => {
  const original = startVisible();
  render(<NativeDesktopSessionHost />);
  fixture.appState = state;
  expect(hardwareBack()).toBe(false);
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
  expect(fixture.routerReplace).not.toHaveBeenCalled();
});

test.each(["ios", "web"])("desktop registers no Android Back owner on %s", (platform) => {
  fixture.platform = platform;
  const original = startVisible();
  render(<NativeDesktopSessionHost />);
  expect(fixture.listeners).toEqual([]);
  expect(hardwareBack()).toBe(false);
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
});

test("a retired Back callback cannot hide or navigate a replacement generation", () => {
  startVisible();
  render(<NativeDesktopSessionHost />);
  const retired = fixture.listeners.find((listener) => listener.active)!.callback;
  act(() => {
    useNativeDesktopSessions.getState().stop("host");
    startVisible();
  });
  const replacement = useNativeDesktopSessions.getState().byHost.host;
  expect(retired()).toBe(false);
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(replacement);
  expect(fixture.routerReplace).not.toHaveBeenCalled();
});

test("unmount fences a queued old Back callback and removes its subscription", () => {
  startVisible();
  const view = render(<NativeDesktopSessionHost />);
  const retired = fixture.listeners.find((listener) => listener.active)!.callback;
  view.unmount();
  expect(fixture.listeners.filter((listener) => listener.active)).toEqual([]);
  expect(retired()).toBe(false);
  expect(fixture.routerReplace).not.toHaveBeenCalled();
});

test("StrictMode leaves one live Back owner and fences the retired effect", () => {
  startVisible();
  const view = render(
    <StrictMode>
      <NativeDesktopSessionHost />
    </StrictMode>,
  );
  expect(fixture.listeners.filter((listener) => listener.active)).toHaveLength(1);
  const retired = fixture.listeners.find((listener) => !listener.active)!;
  expect(retired.callback()).toBe(false);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(fixture.routerReplace).toHaveBeenCalledExactlyOnceWith("/open-project");
  view.unmount();
  expect(fixture.listeners.filter((listener) => listener.active)).toEqual([]);
});

test("Android Back uses the same current authorized captured Agent target as the header", () => {
  fixture.authorizedReturn = true;
  const target = { serverId: "host", workspaceId: "workspace", tabId: "draft-tab" };
  const original = startVisible(target);
  render(<NativeDesktopSessionHost />);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(fixture.focusTab).toHaveBeenCalledExactlyOnceWith("host:workspace", "draft-tab");
  expect(fixture.navigate).toHaveBeenCalledExactlyOnceWith({
    serverId: "host",
    workspaceId: "workspace",
    preserveFocusedTab: true,
  });
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
  expect(fixture.routerReplace).not.toHaveBeenCalled();
});

test("permission loss before Android Back retains the session and uses the ordinary route fallback", () => {
  fixture.authorizedReturn = true;
  startVisible({ serverId: "host", workspaceId: "workspace", tabId: "draft-tab" });
  render(<NativeDesktopSessionHost />);
  fixture.authorizedReturn = false;
  fixture.canGoBack = true;
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(fixture.focusTab).not.toHaveBeenCalled();
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(fixture.routerBack).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host.sessionId).toBe("retained-stream");
});

test("presented sheets keep their existing Back priority across desktop rerender and hide/show", () => {
  const original = startVisible();
  const view = render(<NativeDesktopSessionHost />);
  const dismiss = vi.fn();
  const tracker = createBottomSheetVisibilityTracker({
    onClose: vi.fn(),
    backPress: systemBackPress,
  });
  try {
    tracker.attachController({ present: vi.fn(), dismiss });
    tracker.syncDesired({ visible: true });
    tracker.handleSheetIndexChange(0);
    view.rerender(<NativeDesktopSessionHost />);
    act(() => {
      useNativeDesktopSessions.getState().hide("host");
      useNativeDesktopSessions.getState().show("host");
    });
    expect(fixture.listeners.filter((listener) => listener.active)).toHaveLength(2);
    expect(hardwareBack()).toBe(true);
    expect(dismiss).toHaveBeenCalledOnce();
    expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
    expect(fixture.routerReplace).not.toHaveBeenCalled();
    tracker.handleSheetDismiss();
    act(() => {
      expect(hardwareBack()).toBe(true);
    });
    expect(useNativeDesktopSessions.getState().byHost.host.visible).toBe(false);
  } finally {
    tracker.dispose();
  }
});

function presentSheet() {
  const dismiss = vi.fn();
  const tracker = createBottomSheetVisibilityTracker({
    onClose: vi.fn(),
    backPress: systemBackPress,
  });
  sheetTrackers.push(tracker);
  tracker.attachController({ present: vi.fn(), dismiss });
  tracker.syncDesired({ visible: true });
  tracker.handleSheetIndexChange(0);
  return { tracker, dismiss };
}

test("an already-presented sheet receives Back before a freshly mounted desktop", () => {
  const sheet = presentSheet();
  const original = startVisible();
  render(<NativeDesktopSessionHost />);
  // The newest native listener is the session; it must yield before the sheet.
  expect(fixture.listeners.at(-1)!.callback()).toBe(false);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(sheet.dismiss).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
  expect(fixture.routerReplace).not.toHaveBeenCalled();
  expect(fixture.routerBack).not.toHaveBeenCalled();
  sheet.tracker.handleSheetDismiss();
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
  expect(fixture.routerReplace).toHaveBeenCalledExactlyOnceWith("/open-project");
});

test("a retained sheet keeps Back priority when the desktop generation is replaced", () => {
  startVisible();
  render(<NativeDesktopSessionHost />);
  const retired = fixture.listeners.find((listener) => listener.active)!.callback;
  const sheet = presentSheet();
  act(() => {
    useNativeDesktopSessions.getState().stop("host");
    startVisible();
  });
  const replacement = useNativeDesktopSessions.getState().byHost.host;
  expect(retired()).toBe(false);
  expect(fixture.listeners.at(-1)!.callback()).toBe(false);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(sheet.dismiss).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(replacement);
  expect(fixture.routerReplace).not.toHaveBeenCalled();
  sheet.tracker.handleSheetDismiss();
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({
    ...replacement,
    visible: false,
  });
});

test("stacked presented sheets dismiss newest first before a later desktop returns", () => {
  const lower = presentSheet();
  const upper = presentSheet();
  const original = startVisible();
  render(<NativeDesktopSessionHost />);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(upper.dismiss).toHaveBeenCalledOnce();
  expect(lower.dismiss).not.toHaveBeenCalled();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
  upper.tracker.handleSheetDismiss();
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(lower.dismiss).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
  lower.tracker.handleSheetDismiss();
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
});

test("disposing a presented sheet releases Back to the current retained desktop", () => {
  const sheet = presentSheet();
  const retiredSheetBack = fixture.listeners.at(-1)!.callback;
  const original = startVisible();
  render(<NativeDesktopSessionHost />);
  sheet.tracker.dispose();
  sheet.tracker.dispose();
  expect(retiredSheetBack()).toBe(false);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(sheet.dismiss).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
});

test("StrictMode replay after a presented sheet still yields until the sheet closes", () => {
  const sheet = presentSheet();
  const original = startVisible();
  render(
    <StrictMode>
      <NativeDesktopSessionHost />
    </StrictMode>,
  );
  expect(fixture.listeners.filter((listener) => listener.active)).toHaveLength(2);
  for (const retiredListener of fixture.listeners.filter((listener) => !listener.active)) {
    expect(retiredListener.callback()).toBe(false);
  }
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(sheet.dismiss).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
  expect(fixture.routerReplace).not.toHaveBeenCalled();
  sheet.tracker.handleSheetDismiss();
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(useNativeDesktopSessions.getState().byHost.host.sessionId).toBe("retained-stream");
  expect(useNativeDesktopSessions.getState().byHost.host.visible).toBe(false);
});

test("sheet-first Back preserves the captured Agent target until current authorization is checked", () => {
  fixture.authorizedReturn = true;
  const sheet = presentSheet();
  const target = { serverId: "host", workspaceId: "workspace", tabId: "draft-tab" };
  const original = startVisible(target);
  render(<NativeDesktopSessionHost />);
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(sheet.dismiss).toHaveBeenCalledOnce();
  expect(fixture.focusTab).not.toHaveBeenCalled();
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual(original);
  sheet.tracker.handleSheetDismiss();
  fixture.authorizedReturn = false;
  fixture.canGoBack = true;
  act(() => {
    expect(hardwareBack()).toBe(true);
  });
  expect(fixture.focusTab).not.toHaveBeenCalled();
  expect(fixture.navigate).not.toHaveBeenCalled();
  expect(fixture.routerBack).toHaveBeenCalledOnce();
  expect(useNativeDesktopSessions.getState().byHost.host).toEqual({ ...original, visible: false });
});
