import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { createMockStreamEngine } from "@getpaseo/protocol/remote-desktop.mock";
import type { MockStreamEngineHost } from "@getpaseo/protocol/remote-desktop.mock";
import type {
  StreamEngine,
  StreamEngineHost,
  StreamInputEvent,
  StreamSessionDescriptor,
  StreamSignal,
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import { useRemoteDesktopConsent } from "./consent";
import { RemoteAppViewer } from "./viewer.native";
import { useRemoteViewingStatus } from "./viewing-store";

/**
 * Native viewer wiring on the Phase A mock engine: the platform WebView stub
 * receives host signals, the page's answer/candidate/input/state messages
 * reach the client, and teardown stops the session. This is not device or
 * media evidence.
 */

const DEVICE = "viewer-local";

interface WebViewStubProps {
  source?: { html?: string };
  onMessage?: (event: { nativeEvent: { data: string } }) => void;
  onLoadEnd?: () => void;
  onError?: () => void;
}

interface SignalHandler {
  (message: { type: string; payload: { sessionId: string; signal: StreamSignal } }): void;
}

interface FakeClient {
  listStreamApps(): Promise<{ maxFrameRate: number }>;
  openStreamSession(input: {
    sourceId: string;
    grant: "view" | "control";
    requestedEncoder?: "software";
    maxFrameRate?: number;
  }): Promise<{ requestId: string; result: unknown }>;
  stopStreamSession(sessionId: string): Promise<{ requestId: string; result: unknown }>;
  sendStreamSignal(sessionId: string, signal: StreamSignal): Promise<boolean>;
  sendStreamInput(sessionId: string, event: StreamInputEvent): Promise<boolean>;
  resizeStreamWindow(
    sessionId: string,
    size: StreamWindowSizeRequest,
  ): Promise<StreamWindowSizeResult>;
  on(type: string, handler: SignalHandler): () => void;
  emitSignal(sessionId: string, signal: StreamSignal): void;
}

const fixture = vi.hoisted(() => ({
  client: undefined as unknown as FakeClient,
  host: undefined as unknown as StreamEngineHost,
  engine: undefined as unknown as StreamEngine,
  connected: true,
  connection: { type: "directTcp", endpoint: "192.168.1.9:6767" },
  props: undefined as WebViewStubProps | undefined,
  injected: [] as string[],
  inputs: [] as Array<{ sessionId: string; event: StreamInputEvent }>,
  handlers: new Set<SignalHandler>(),
  sessions: [] as StreamSessionDescriptor[],
  stopped: [] as string[],
  requestedFrameRates: [] as Array<number | undefined>,
  windowResize: undefined as boolean | undefined,
  resizeCalls: [] as Array<{ sessionId: string; size: StreamWindowSizeRequest }>,
  resizeResult: undefined as unknown as (
    size: StreamWindowSizeRequest,
  ) => Promise<StreamWindowSizeResult>,
}));

vi.mock("./policy", async (importOriginal) => {
  const policy = await importOriginal<typeof import("./policy")>();
  return {
    ...policy,
    REMOTE_APP_IOS_V1_DISABLED: !policy.isSpecificAppStreamAvailable("ios"),
  };
});

vi.mock("react-native-webview", async () => {
  const ReactModule = await import("react");
  const WebView = ReactModule.forwardRef<
    { injectJavaScript(script: string): void },
    Record<string, unknown>
  >((props, ref) => {
    fixture.props = props as WebViewStubProps;
    ReactModule.useImperativeHandle(ref, () => ({
      injectJavaScript: (script: string) => {
        fixture.injected.push(script);
      },
    }));
    return ReactModule.createElement("div", { "data-testid": "webview-stub" });
  });
  return { WebView };
});
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeSnapshot: () => ({ activeConnection: fixture.connection }),
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
  useHosts: () => [],
}));
vi.mock("./consent", async () => {
  const { create } = await import("zustand");
  const store = create<{ acceptedServerIds: string[]; accept: (id: string) => void }>(
    (set, get) => ({
      acceptedServerIds: [],
      accept: (id) => set({ acceptedServerIds: [...get().acceptedServerIds, id] }),
    }),
  );
  return {
    useRemoteDesktopConsent: store,
    hasRemoteDesktopConsent: (id: string) => store.getState().acceptedServerIds.includes(id),
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
  };
});
vi.mock("lucide-react-native", async () => await import("lucide-react"));

// Only the native sheet presenter is adapted to DOM. The real viewer, picker,
// AdaptiveModalSheet, header, form controls and transport admission remain in use.
// This proves Android UI wiring, not a physical-device keyboard or media stream.
vi.mock("@gorhom/bottom-sheet", async () => {
  const { forwardRef, useImperativeHandle, useState } = await import("react");
  const { darkTheme } = await import("@/styles/theme");
  const shared = (value: unknown) => ({ get: () => value });
  const BottomSheetModal = forwardRef<
    { present(): void; dismiss(): void },
    { children?: React.ReactNode }
  >(function BottomSheetModal({ children }, ref) {
    const [open, setOpen] = useState(false);
    useImperativeHandle(
      ref,
      () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }),
      [],
    );
    if (!open) return null;
    return React.createElement(
      "div",
      {
        "data-testid": "native-size-sheet-presenter",
        style: {
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          height: "80%",
          zIndex: 1000,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: darkTheme.colors.surface0,
          borderTopLeftRadius: darkTheme.borderRadius["2xl"],
          borderTopRightRadius: darkTheme.borderRadius["2xl"],
        },
      },
      children,
    );
  });
  return {
    BottomSheetModal,
    useBottomSheetModal: () => ({ dismissAll: vi.fn() }),
    BottomSheetModalProvider: ({ children }: { children?: React.ReactNode }) => children,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children?: React.ReactNode }) => children,
    BottomSheetView: ({ children }: { children?: React.ReactNode }) => children,
    BottomSheetTextInput: () => null,
    BottomSheetHandle: () => null,
    useBottomSheet: () => ({ close: vi.fn() }),
    useBottomSheetGestureHandlers: () => ({}),
    BottomSheetModalInternalProvider: ({ children }: { children?: React.ReactNode }) => children,
    INITIAL_CONTAINER_LAYOUT: { height: 0, offset: { top: 0, bottom: 0, left: 0, right: 0 } },
    useBottomSheetModalInternal: () => ({
      hostName: "stub",
      containerLayoutState: shared({ height: 0, offset: { top: 0, bottom: 0, left: 0, right: 0 } }),
      mountSheet: () => undefined,
      unmountSheet: () => undefined,
      willUnmountSheet: () => undefined,
    }),
    KEYBOARD_STATUS: { SHOWN: "SHOWN" },
    useBottomSheetInternal: () => ({
      animatedDetentsState: shared({ detents: [Math.round(window.innerHeight * 0.2)] }),
      animatedKeyboardState: shared({ heightWithinContainer: 0, status: "HIDDEN" }),
      animatedLayoutState: shared({ containerHeight: window.innerHeight, handleHeight: 0 }),
      animatedPosition: shared(Math.round(window.innerHeight * 0.2)),
    }),
  };
});

vi.mock("react-native-reanimated", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-reanimated")>();
  const { View } = await import("react-native");
  return {
    ...actual,
    default: { ...actual.default, View },
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (value: () => unknown) => ({ value: value() }),
    withTiming: (value: unknown) => value,
  };
});

const testContainers = new Set<HTMLDivElement>();

afterEach(() => {
  for (const container of testContainers) container.remove();
  testContainers.clear();
});

beforeEach(async () => {
  await page.viewport(1280, 800);
  await i18n.changeLanguage("en");
  const engine = createMockStreamEngine();
  fixture.engine = engine;
  fixture.host = engine.host;
  fixture.connected = true;
  fixture.connection = { type: "directTcp", endpoint: "192.168.1.9:6767" };
  fixture.props = undefined;
  fixture.injected = [];
  fixture.inputs = [];
  fixture.handlers = new Set();
  fixture.sessions = [];
  fixture.stopped = [];
  fixture.requestedFrameRates = [];
  fixture.windowResize = undefined;
  fixture.resizeCalls = [];
  fixture.resizeResult = async (size) =>
    size.kind === "restore"
      ? { status: "applied", width: 1280, height: 900 }
      : { status: "applied", width: Math.max(480, size.width), height: size.height };
  fixture.client = {
    listStreamApps: async () => ({ maxFrameRate: 120 }),
    openStreamSession: async (input: {
      sourceId: string;
      grant: "view" | "control";
      requestedEncoder?: "software";
      maxFrameRate?: number;
    }) => {
      fixture.requestedFrameRates.push(input.maxFrameRate);
      const outcome = engine.host.openSession({
        deviceId: DEVICE,
        paired: true,
        sourceId: input.sourceId,
        grant: input.grant,
        ...(input.requestedEncoder !== undefined
          ? { requestedEncoder: input.requestedEncoder }
          : {}),
        ...(input.maxFrameRate !== undefined ? { maxFrameRate: input.maxFrameRate } : {}),
      });
      if (outcome.status !== "opened") return { requestId: "open", result: outcome };
      fixture.sessions.push(outcome.session);
      return {
        requestId: "open",
        result: {
          status: "opened",
          ...outcome.session,
          ...(fixture.windowResize !== undefined ? { windowResize: fixture.windowResize } : {}),
          iceServers: [{ urls: "turn:relay.example", username: "user", credential: "secret" }],
        },
      };
    },
    stopStreamSession: async (sessionId: string) => {
      fixture.stopped.push(sessionId);
      engine.host.closeSession(sessionId);
      return { requestId: "stop", result: { status: "stopped" } };
    },
    sendStreamSignal: async (sessionId: string, signal: StreamSignal) =>
      engine.host.signalSession(sessionId, signal),
    sendStreamInput: async (sessionId: string, event: StreamInputEvent) => {
      fixture.inputs.push({ sessionId, event });
      return engine.host.sendInput(sessionId, event).status === "accepted";
    },
    resizeStreamWindow: async (sessionId, size) => {
      fixture.resizeCalls.push({ sessionId, size });
      return fixture.resizeResult(size);
    },
    on: (_type: string, handler: SignalHandler) => {
      fixture.handlers.add(handler);
      return () => {
        fixture.handlers.delete(handler);
      };
    },
    emitSignal: (sessionId: string, signal: StreamSignal) => {
      for (const handler of fixture.handlers)
        handler({ type: "stream.session.signal", payload: { sessionId, signal } });
    },
  };
  useRemoteDesktopConsent.setState({ acceptedServerIds: ["srv-local"] });
});

function mockHost(): MockStreamEngineHost {
  return fixture.host as MockStreamEngineHost;
}

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  testContainers.add(container);
  container.style.width = "390px";
  container.style.height = "640px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  await act(async () => {});
  return { container, root };
}

async function openViewer(props: Partial<React.ComponentProps<typeof RemoteAppViewer>> = {}) {
  const rendered = await render(
    <RemoteAppViewer serverId="srv-local" sourceId="unity-my-game" title="My Game" {...props} />,
  );
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(1));
  return { ...rendered, session: fixture.sessions[0]! };
}

async function pageMessage(message: Record<string, unknown>) {
  await act(async () => {
    fixture.props?.onMessage?.({ nativeEvent: { data: JSON.stringify(message) } });
  });
}

test("queues host signals until the page loads, then injects them", async () => {
  const { root, session } = await openViewer();
  await act(async () => {
    fixture.client.emitSignal(session.sessionId, { kind: "offer", sdp: "v=0" });
  });
  expect(fixture.injected).toEqual([]);
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  // ICE reaches the page before the offer that creates the peer.
  expect(fixture.injected[0]).toContain("__lyreRemoteAppIce");
  expect(fixture.injected[1]).toContain("__lyreRemoteAppSignal");
  expect(fixture.injected[1]).toContain('"kind":"offer"');
  await act(async () => root.unmount());
});

test("relays the page's answer and candidates to the host", async () => {
  const { root, session } = await openViewer();
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "answer", signal: { kind: "answer", sdp: "answer-sdp" } });
  await pageMessage({
    type: "candidate",
    signal: { kind: "candidate", candidate: "candidate:1", sdpMid: "0" },
  });
  await vi.waitFor(() => expect(mockHost().signalsFor(session.sessionId)).toBe(2));
  await act(async () => root.unmount());
});

test("sends control input from the page and ignores it on a view session", async () => {
  const control = await openViewer({ grant: "control" });
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "input", event: { kind: "key", key: "Space", down: true } });
  await vi.waitFor(() => expect(fixture.inputs).toHaveLength(1));
  expect(fixture.inputs[0]!.sessionId).toBe(control.session.sessionId);
  expect(mockHost().inputsAcceptedFor(control.session.sessionId)).toBe(1);
  await act(async () => control.root.unmount());

  fixture.injected = [];
  fixture.inputs = [];
  fixture.sessions = [];
  fixture.handlers = new Set();
  const view = await openViewer({ grant: "view" });
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "input", event: { kind: "key", key: "Space", down: true } });
  expect(fixture.inputs).toHaveLength(0);
  await act(async () => view.root.unmount());
});

test("reports ready with the negotiated software-fallback badge", async () => {
  const { container, root } = await openViewer({ requestedEncoder: "software" });
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "ready" });
  expect(container.querySelector('[data-testid="remote-app-software-fallback"]')).not.toBeNull();
  expect(container.textContent).not.toContain("Connecting to");
  await act(async () => root.unmount());
});

test("phone saved-app viewer reconnects with the selected frame rate", async () => {
  const { root } = await openViewer();
  expect(fixture.requestedFrameRates).toEqual([undefined]);
  await page.getByRole("button", { name: "Frame rate options" }).click();
  await page.getByRole("menuitem", { name: "Up to 60 fps" }).click();
  await vi.waitFor(() => expect(fixture.requestedFrameRates).toEqual([undefined, 60]));
  await act(async () => root.unmount());
});

test("reconnects on a failed transport and stops the session on unmount", async () => {
  const { container, root } = await openViewer({ reconnectDelayMs: 1 });
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "state", state: "failed" });
  expect(container.querySelector('[data-testid="remote-app-reconnecting"]')).not.toBeNull();
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(2));
  expect(fixture.stopped).toEqual(["stream-1"]);
  await act(async () => root.unmount());
});

test("surfaces a page error with a retry control", async () => {
  const { container, root } = await openViewer();
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "error", code: "STREAM_UNAVAILABLE" });
  expect(container.textContent).toContain("STREAM_UNAVAILABLE");
  expect(container.querySelector('[data-testid="remote-app-retry"]')).not.toBeNull();
  await act(async () => root.unmount());
});

test("requires explicit consent before opening a session", async () => {
  useRemoteDesktopConsent.setState({ acceptedServerIds: [] });
  const { container, root } = await render(
    <RemoteAppViewer serverId="srv-local" sourceId="unity-my-game" title="My Game" />,
  );
  expect(container.querySelector('[data-testid="remote-app-gate"]')).not.toBeNull();
  expect(fixture.sessions).toHaveLength(0);
  await page.getByText("Start viewing").click();
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(1));
  await act(async () => root.unmount());
});

test("shows the live capture indicator while the stream is ready", async () => {
  const { container, root } = await openViewer();
  await act(async () => {
    fixture.props?.onLoadEnd?.();
  });
  await pageMessage({ type: "ready" });
  expect(container.querySelector('[data-testid="remote-app-live-indicator"]')).not.toBeNull();
  expect(useRemoteViewingStatus.getState().viewers).toEqual([
    { serverId: "srv-local", label: "My Game", role: "viewer" },
  ]);
  await act(async () => root.unmount());
});

test("refuses a relay connection on a LAN-only platform", async () => {
  fixture.connection = { type: "relay", endpoint: "relay.lyrestudio.net" };
  const { container, root } = await render(
    <RemoteAppViewer serverId="srv-local" sourceId="unity-my-game" title="My Game" appleLanOnly />,
  );
  expect(container.querySelector('[data-testid="remote-app-gate"]')).not.toBeNull();
  expect(container.textContent).toContain("local network");
  expect(fixture.sessions).toHaveLength(0);
  await act(async () => root.unmount());
});

test("iPhone LAN app viewing keeps consent, local media and view-only input", async () => {
  useRemoteDesktopConsent.setState({ acceptedServerIds: [] });
  const { container, root } = await render(
    <RemoteAppViewer
      serverId="srv-local"
      sourceId="unity-my-game"
      title="My Game"
      grant="view"
      appleLanOnly
    />,
  );
  try {
    expect(fixture.sessions).toHaveLength(0);
    expect(container.textContent).toContain("Share this app's screen?");
    await page.getByText("Start viewing").click();
    await vi.waitFor(() => expect(fixture.sessions).toHaveLength(1));
    await act(async () => fixture.props?.onLoadEnd?.());
    expect(fixture.injected.some((script) => script.includes("__lyreRemoteAppIce([])"))).toBe(true);
    await pageMessage({ type: "ready" });
    await pageMessage({ type: "input", event: { kind: "key", key: "KeyA", down: true } });
    expect(fixture.inputs).toHaveLength(0);
    expect(container.querySelector('[data-testid="remote-app-live-indicator"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("iPhone off-LAN direct routes remain closed before peer creation", async () => {
  fixture.connection = { type: "relay", endpoint: "relay.lyrestudio.net" };
  const { container, root } = await render(
    <RemoteAppViewer serverId="srv-local" sourceId="unity-my-game" title="My Game" appleLanOnly />,
  );
  try {
    expect(container.textContent).toContain("local network");
    expect(fixture.sessions).toHaveLength(0);
    expect(fixture.props).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

const SIZE_OUT = "../../../../../../../output/remote-app-size";

async function readyNativeViewer() {
  await act(async () => fixture.props?.onLoadEnd?.());
  await pageMessage({ type: "ready" });
}

test("Android App size sends portrait presets, custom and restore without reopening its stream", async () => {
  await page.viewport(390, 844);
  fixture.windowResize = true;
  const { container, root, session } = await openViewer({ grant: "control" });
  container.style.height = "844px";
  document.body.style.margin = "0";
  try {
    await readyNativeViewer();
    await expect.element(page.getByRole("button", { name: "App size", exact: true })).toBeVisible();
    await page.screenshot({ path: `${SIZE_OUT}/viewer-entry-android-390.png` });
    await page.getByRole("button", { name: "App size", exact: true }).click();
    await expect.element(page.getByTestId("app-size-picker")).toBeVisible();
    expect(fixture.resizeCalls).toEqual([]);
    await page.getByRole("button", { name: "720p", exact: true }).click();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls).toEqual([
      { sessionId: session.sessionId, size: { kind: "resize", width: 720, height: 1280 } },
    ]);
    await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("720 × 1280");
    await page.getByRole("button", { name: "Custom", exact: true }).click();
    await page.getByTestId("app-size-width").fill("420");
    await page.getByTestId("app-size-height").fill("900");
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls.at(-1)).toEqual({
      sessionId: session.sessionId,
      size: { kind: "resize", width: 420, height: 900 },
    });
    await expect.element(page.getByTestId("app-size-requested")).toHaveTextContent("420 × 900");
    await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("480 × 900");
    for (const label of ["360p", "720p", "1080p", "4K", "Safe Area", "Full", "Custom"]) {
      await expect.element(page.getByRole("button", { name: label, exact: true })).toBeVisible();
    }
    await page.screenshot({ path: `${SIZE_OUT}/viewer-size-android-390.png` });
    await page.getByRole("button", { name: "Restore original size", exact: true }).click();
    expect(fixture.resizeCalls.at(-1)).toEqual({
      sessionId: session.sessionId,
      size: { kind: "restore" },
    });
    await expect
      .element(page.getByTestId("app-size-confirmed"))
      .toHaveTextContent("Restored on computer: 1280 × 900");
    expect(fixture.sessions).toHaveLength(1);
    expect(fixture.stopped).toEqual([]);
    expect(fixture.requestedFrameRates).toEqual([undefined]);
  } finally {
    await act(async () => root.unmount());
  }
});

test.each([
  {
    grant: "control" as const,
    windowResize: undefined,
    reason: "This host cannot resize this app window",
  },
  { grant: "view" as const, windowResize: true, reason: "Control access is required" },
])(
  "Android App size sends nothing for $grant access with windowResize=$windowResize",
  async ({ grant, windowResize, reason }) => {
    await page.viewport(390, 844);
    fixture.windowResize = windowResize;
    const { root } = await openViewer({ grant });
    try {
      await readyNativeViewer();
      await page.getByRole("button", { name: "App size", exact: true }).click();
      await expect.element(page.getByRole("alert")).toHaveTextContent(reason);
      await page.getByRole("button", { name: "720p", exact: true }).click();
      await expect.element(page.getByTestId("app-size-apply")).toBeDisabled();
      await expect.element(page.getByTestId("app-size-restore")).toBeDisabled();
      expect(fixture.resizeCalls).toEqual([]);
      expect(fixture.sessions).toHaveLength(1);
      expect(fixture.stopped).toEqual([]);
    } finally {
      await act(async () => root.unmount());
    }
  },
);

test("Android App size rebinds after reconnect and ignores the former session's late result", async () => {
  await page.viewport(390, 844);
  fixture.windowResize = true;
  let finishOld!: (result: StreamWindowSizeResult) => void;
  fixture.resizeResult = () =>
    new Promise((resolve) => {
      finishOld = resolve;
    });
  const { root, session } = await openViewer({ grant: "control", reconnectDelayMs: 1 });
  try {
    await readyNativeViewer();
    await page.getByRole("button", { name: "App size", exact: true }).click();
    await page.getByRole("button", { name: "720p", exact: true }).click();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls[0]?.sessionId).toBe(session.sessionId);
    await pageMessage({ type: "state", state: "failed" });
    await vi.waitFor(() => expect(fixture.sessions).toHaveLength(2));
    await readyNativeViewer();
    await act(async () => finishOld({ status: "applied", width: 1777, height: 999 }));
    await expect.element(page.getByTestId("app-size-confirmed")).not.toBeInTheDocument();
    fixture.resizeResult = async () => ({ status: "applied", width: 480, height: 640 });
    await page.getByRole("button", { name: "360p", exact: true }).click();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls.at(-1)).toEqual({
      sessionId: fixture.sessions[1]!.sessionId,
      size: { kind: "resize", width: 360, height: 640 },
    });
    await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("480 × 640");
    expect(fixture.sessions).toHaveLength(2);
    expect(fixture.stopped).toEqual([session.sessionId]);
  } finally {
    await act(async () => root.unmount());
  }
});
