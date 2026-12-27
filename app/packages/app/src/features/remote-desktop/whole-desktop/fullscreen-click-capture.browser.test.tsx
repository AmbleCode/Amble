import { act, createElement, type ElementType, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { DesktopViewer } from "./viewer.web";
import type { RemotePeer } from "@/features/remote-desktop/remote-app";

type ConnectionStateHandler = Parameters<NonNullable<RemotePeer["setConnectionStateHandler"]>>[0];

const mocks = vi.hoisted(() => ({
  qualityReady: true,
  viewingPreference: {
    fit: "contain" as const,
    zoom: 1,
    pointerMode: "direct" as const,
    trackpadSensitivity: "normal" as const,
    captureSystemShortcuts: false,
    swapMouseButtons: false,
    reverseScrolling: false,
    sendGamepad: false,
    showStats: false,
    showCompactStats: false,
    showKeyboardTools: false,
    showWarnings: true,
    showLocalCursor: false,
    muteWhenInactive: true,
    audioMuted: false,
  },
  listeners: new Set<() => void>(),
  setCaptureSystemShortcuts(next: boolean | ((value: boolean) => boolean)) {
    const value =
      typeof next === "function" ? next(mocks.viewingPreference.captureSystemShortcuts) : next;
    mocks.viewingPreference = { ...mocks.viewingPreference, captureSystemShortcuts: value };
    for (const listener of mocks.listeners) listener();
  },
}));

// The viewer's device switches are covered by their own tests; this one only needs their defaults.
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({
    settings: {
      remoteDesktopAppRow: null,
      remoteDesktopOneSurfaceKeyboard: false,
      remoteDesktopPointerAcceleration: false,
    },
    isLoading: false,
    error: null,
    updateSettings: async () => undefined,
  }),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => true,
}));
vi.mock("@/hooks/use-keyboard-shortcut-overrides", () => ({
  useKeyboardShortcutOverrides: () => ({ overrides: {} }),
}));
vi.mock("@/components/retained-panel", () => ({
  useRetainedPanelActive: () => true,
  RetainedPanelActivity: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock("@/mobile-panels", () => ({
  ViewSwitchGesture: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock("./agent-return-web", () => ({
  useDesktopAgentReturnScope: () => null,
  useDesktopAgentReturnAction: () => ({ available: false, returnToAgent: () => false }),
}));
vi.mock("./quality-preferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./quality-preferences")>();
  const React = await import("react");
  const preference = {
    resolution: null,
    bitrateKbps: null,
    frameRate: null,
    videoPreference: "detail" as const,
  };
  const quality = {
    preference,
    requestPreference: preference,
    get ready() {
      return mocks.qualityReady;
    },
    update: vi.fn(),
    saveLiveBitrate: vi.fn(),
    getCapturePreference: () => preference,
    beginCalibration: () => null,
  };
  const setters = {
    setFit: vi.fn(),
    setZoom: vi.fn(),
    setPointerMode: vi.fn(),
    setTrackpadSensitivity: vi.fn(),
    setShowStats: vi.fn(),
    setShowCompactStats: vi.fn(),
    setShowKeyboardTools: vi.fn(),
    setShowWarnings: vi.fn(),
    setShowLocalCursor: vi.fn(),
    setMuteWhenInactive: vi.fn(),
    setCaptureSystemShortcuts: mocks.setCaptureSystemShortcuts,
    setSwapMouseButtons: vi.fn(),
    setReverseScrolling: vi.fn(),
  };
  return {
    ...actual,
    // One object for the whole file: a fresh one per render re-runs the viewer's effects forever.
    useDesktopViewerQualityPreferences: () => quality,
    useDesktopViewerViewingPreferences: () => {
      const [, setTick] = React.useState(0);
      React.useEffect(() => {
        const listener = () => setTick((n) => n + 1);
        mocks.listeners.add(listener);
        return () => {
          mocks.listeners.delete(listener);
        };
      }, []);
      return { preference: mocks.viewingPreference, ...setters };
    },
  };
});
vi.mock("react-native-unistyles", async (original) => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    ...(await original<typeof import("react-native-unistyles")>()),
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    withUnistyles:
      (component: ElementType, map?: (theme: typeof darkTheme) => object) =>
      (props: Record<string, unknown>) =>
        createElement(component, {
          ...map?.(darkTheme),
          ...(typeof props.uniProps === "function" ? props.uniProps(darkTheme) : {}),
          ...props,
        }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  useDropdownMenuClose: () => () => undefined,
  DropdownMenuSubTrigger: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    disabled,
    selected,
    onSelect,
  }: {
    children?: ReactNode;
    disabled?: boolean;
    selected?: boolean;
    onSelect?: () => void;
  }) => (
    <button type="button" disabled={disabled} aria-pressed={selected} onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
}));
vi.mock("@/features/remote-desktop/remote-app", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/remote-desktop/remote-app")>();
  return {
    ...actual,
    RemotePreviewToolbar: ({
      extraActions,
      optionPages,
      options,
      status,
    }: {
      status?: string;
      extraActions?: ReactNode;
      optionPages?: Array<{ id: string; content: ReactNode }>;
      options?: ReactNode;
    }) => (
      <div>
        <span>{status}</span>
        {extraActions}
        {options}
        {optionPages?.map((pageItem) => (
          <div key={pageItem.id}>{pageItem.content}</div>
        ))}
      </div>
    ),
  };
});

function createVideoStream(): MediaStream {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 180;
  const ctx = canvas.getContext("2d");
  ctx?.fillRect(0, 0, 320, 180);
  return canvas.captureStream(5);
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let fullscreenEl: Element | null = null;
const cleanups: Array<() => void> = [];

beforeEach(async () => {
  await page.viewport(1024, 768);
  mocks.viewingPreference = {
    ...mocks.viewingPreference,
    captureSystemShortcuts: false,
  };
  fullscreenEl = null;
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () => fullscreenEl,
  });
  cleanups.push(() => {
    Reflect.deleteProperty(document, "fullscreenElement");
  });
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
  cleanups.splice(0).forEach((fn) => fn());
  vi.restoreAllMocks();
});

function mountViewer(
  options: { keyboardLock?: { lock: () => Promise<void>; unlock: () => void } } = {},
) {
  if (options.keyboardLock) {
    Object.defineProperty(navigator, "keyboard", {
      configurable: true,
      value: options.keyboardLock,
    });
  } else {
    Object.defineProperty(navigator, "keyboard", {
      configurable: true,
      value: undefined,
    });
  }
  cleanups.push(() => {
    Reflect.deleteProperty(navigator, "keyboard");
  });

  const sentInputs: StreamInputEvent[] = [];
  const stream = createVideoStream();
  cleanups.push(() => {
    for (const track of stream.getTracks()) track.stop();
  });

  const client = {
    isConnected: true,
    getDesktopStatus: vi.fn(async () => ({
      availability: {
        available: true,
        protocol: "native" as const,
        reason: null,
        grant: "desktop-control" as const,
        screens: [{ id: "screen-1", label: "Display 1", width: 1920, height: 1080 }],
      },
    })),
    openDesktopSession: vi.fn(async ({ grant }: { grant: "desktop-control" | "desktop-view" }) => ({
      result: {
        status: "opened" as const,
        session: {
          sessionId: `session-${grant}`,
          protocol: "native" as const,
          grant,
          transport: "token-1",
          iceServers: [],
        },
      },
    })),
    connectDesktopSession: vi.fn(),
    stopDesktopSession: vi.fn(async () => {}),
    sendDesktopSignal: vi.fn(async () => true),
    sendDesktopNativeInput: vi.fn((_id: string, event: StreamInputEvent) => {
      sentInputs.push(event);
    }),
    on: vi.fn(() => () => {}),
  } as unknown as DaemonClient;

  let onTrack: ((event: { streams: readonly unknown[] }) => void) | undefined;
  let onConnectionState: ConnectionStateHandler | undefined;
  const createNativePeer = (): RemotePeer => ({
    setRemoteDescription: async () => {},
    createAnswer: async () => ({ sdp: "v=0" }),
    setLocalDescription: async () => {},
    localDescription: { sdp: "v=0" },
    addIceCandidate: async () => {},
    setIceCandidateHandler: () => {},
    setTrackHandler: (handler) => {
      onTrack = handler;
    },
    setConnectionStateHandler: (handler) => {
      onConnectionState = handler;
    },
    close: () => {},
  });

  container = document.createElement("div");
  container.style.cssText = "width:800px;height:600px";
  document.body.appendChild(container);
  root = createRegistriesRoot(container);
  act(() => {
    root!.render(
      <DesktopViewer
        serverId="host-1"
        title="Studio Mac"
        onStop={() => {}}
        viewerClient={client}
        createNativePeer={createNativePeer}
      />,
    );
  });

  return {
    sentInputs,
    async waitLive(mode: "Control" | "View only" = "Control") {
      await vi.waitFor(() => expect(onTrack).toBeDefined());
      act(() => {
        onTrack?.({ streams: [stream] });
        onConnectionState?.("connected");
      });
      const video = container!.querySelector("video")!;
      await vi.waitFor(() => {
        expect(video.videoWidth).toBe(320);
      });
      await expect.element(page.getByText(`Live · ${mode}`)).toBeVisible();
      return video;
    },
  };
}

test("single fullscreen switch gates both keyboard lock and mouse-click capture, while view-only stays view-only", async () => {
  const keyboardLock = { lock: vi.fn(async () => {}), unlock: vi.fn() };
  const fixture = mountViewer({ keyboardLock });
  const video = await fixture.waitLive();

  const toggle = page.getByRole("button", {
    name: "Capture keyboard and mouse clicks (fullscreen only)",
    exact: true,
  });
  await expect.element(toggle).toBeEnabled();

  const dispatchMouse = (type: string, fields: Record<string, unknown> = {}) => {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), fields);
    video.dispatchEvent(event);
    return event.defaultPrevented;
  };

  // Switch OFF, windowed: browser contextmenu/autoscroll/wheel are not suppressed, while normal Control clicks still send.
  expect(dispatchMouse("contextmenu")).toBe(false);
  expect(dispatchMouse("mousedown", { button: 1 })).toBe(false);
  expect(dispatchMouse("auxclick", { button: 2 })).toBe(false);
  expect(dispatchMouse("wheel", { deltaY: 120 })).toBe(false);
  const rect = video.getBoundingClientRect();
  video.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    }),
  );
  video.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      cancelable: true,
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    }),
  );
  expect(fixture.sentInputs.some((e) => e.kind === "pointer" && e.down === true)).toBe(true);

  // Switch ON, still windowed: neither keyboard lock nor fullscreen mouse capture engages yet.
  await toggle.click();
  expect(keyboardLock.lock).not.toHaveBeenCalled();
  expect(dispatchMouse("contextmenu")).toBe(false);
  expect(dispatchMouse("mousedown", { button: 1 })).toBe(false);

  // Enter fullscreen with switch ON: BOTH keyboard lock and mouse-click capture engage.
  const viewerRoot = container!.querySelector('[data-testid="whole-desktop-viewer"]')!;
  fullscreenEl = viewerRoot;
  video.focus();
  act(() => {
    document.dispatchEvent(new Event("fullscreenchange"));
  });
  await vi.waitFor(() => expect(keyboardLock.lock).toHaveBeenCalledOnce());
  expect(dispatchMouse("contextmenu")).toBe(true);
  expect(dispatchMouse("mousedown", { button: 1 })).toBe(true);
  expect(dispatchMouse("auxclick", { button: 2 })).toBe(true);
  expect(dispatchMouse("wheel", { deltaY: 120 })).toBe(true);

  // View only in fullscreen with the switch still ON: no clicks sent or captured. The toolbar is
  // hidden in fullscreen, so leave it to change the mode and come back.
  const setFullscreen = (element: Element | null) => {
    fullscreenEl = element;
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
  };
  setFullscreen(null);
  await page.getByRole("button", { name: "View only", exact: true }).first().click();
  const viewVideo = await fixture.waitLive("View only");
  setFullscreen(viewerRoot);
  const beforeViewOnly = fixture.sentInputs.length;
  const viewCtx = Object.assign(new Event("contextmenu", { bubbles: true, cancelable: true }), {});
  viewVideo.dispatchEvent(viewCtx);
  expect(viewCtx.defaultPrevented).toBe(false);
  viewVideo.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    }),
  );
  expect(fixture.sentInputs).toHaveLength(beforeViewOnly);
});

test("fullscreen switch stays enabled for mouse-click capture when Keyboard Lock API is unavailable", async () => {
  const fixture = mountViewer({ keyboardLock: undefined });
  await fixture.waitLive();
  const toggle = page.getByRole("button", {
    name: "Capture keyboard and mouse clicks (fullscreen only)",
    exact: true,
  });
  await expect.element(toggle).toBeEnabled();
});
