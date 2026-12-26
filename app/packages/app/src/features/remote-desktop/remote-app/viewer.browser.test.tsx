import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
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
import { RemoteAppViewer } from "./viewer.web";
import type { RemotePeer } from "./signals";
import { useKeyboardShortcuts } from "@/keyboard/use-shortcuts";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { useActionHandler } from "@/actions";

vi.mock("expo-router", () => ({
  usePathname: () => "/remote-desktop",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/hooks/use-keyboard-shortcut-overrides", () => ({
  useKeyboardShortcutOverrides: () => ({ overrides: {} }),
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  getLastWorkspaceSelection: () => null,
  useActiveWorkspaceSelection: () => null,
  navigateToWorkspace: vi.fn(),
  navigateToLastWorkspace: vi.fn(() => false),
}));

function ShortcutSubscriber() {
  // The viewer fixture has no app shell; register its real shortcuts-dialog action here.
  useActionHandler("paseo/shortcuts-dialog.toggle", toggleShortcutHelp);
  useKeyboardShortcuts({
    enabled: true,
    isMobile: false,
    badgeModifierKey: null,
    claimKeyDown: () => false,
    keyUp: () => {},
    blur: () => {},
    handled: () => {},
  });
  return null;
}

function toggleShortcutHelp() {
  const state = useKeyboardShortcutsStore.getState();
  state.setShortcutsDialogOpen(!state.shortcutsDialogOpen);
}

/**
 * Desktop viewer flow on the Phase A mock engine: launcher-opened session
 * token, host offer -> answer, track -> ready, input echo through the client
 * contract, and teardown on unmount/revocation. This is UI wiring evidence on
 * the mock; it is not capture, media or device evidence.
 */

const DEVICE = "viewer-local";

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
  handlers: new Set<SignalHandler>(),
  sessions: [] as StreamSessionDescriptor[],
  stopped: [] as string[],
  inputs: [] as Array<{ sessionId: string; event: StreamInputEvent }>,
  windowResize: undefined as boolean | undefined,
  resizeCalls: [] as Array<{ sessionId: string; size: StreamWindowSizeRequest }>,
  resizeResult: undefined as unknown as (
    size: StreamWindowSizeRequest,
  ) => Promise<StreamWindowSizeResult>,
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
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

const testContainers = new Set<HTMLDivElement>();
const testRoots = new Set<ReturnType<typeof createRegistriesRoot>>();

afterEach(async () => {
  for (const root of testRoots) await act(async () => root.unmount());
  testRoots.clear();
  for (const container of testContainers) container.remove();
  testContainers.clear();
});

beforeEach(async () => {
  useKeyboardShortcutsStore.setState({
    shortcutsDialogOpen: false,
    commandCenterOpen: false,
    capturingShortcut: false,
  });
  await page.viewport(1280, 800);
  await i18n.changeLanguage("en");
  const engine = createMockStreamEngine({
    capabilities: {
      encoders: ["nvenc", "software"],
      softwareFallback: true,
      pointerSpace: "normalized",
    },
  });
  fixture.engine = engine;
  fixture.host = engine.host;
  fixture.connected = true;
  fixture.handlers = new Set();
  fixture.sessions = [];
  fixture.stopped = [];
  fixture.inputs = [];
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
});

function mockHost(): MockStreamEngineHost {
  return fixture.host as MockStreamEngineHost;
}

type TestPeer = RemotePeer & {
  emitTrack(): void;
  emitConnectionState(state: "connected" | "disconnected" | "failed" | "other"): void;
};

// Module scope keeps the peer factory stable across renders, so the viewer's
// effect does not churn and the react-perf lint rule is satisfied.
let activePeer: TestPeer | undefined;
function createActivePeer(): RemotePeer | null {
  return activePeer ?? null;
}

function fakePeer() {
  let trackHandler: ((event: { streams: readonly unknown[] }) => void) | undefined;
  let connectionHandler:
    | ((state: "connected" | "disconnected" | "failed" | "other") => void)
    | undefined;
  const peer = {
    setRemoteDescription: vi.fn(async () => {}),
    createAnswer: vi.fn(async () => ({ sdp: "answer-sdp" })),
    setLocalDescription: vi.fn(async () => {}),
    addIceCandidate: vi.fn(async () => {}),
    localDescription: { sdp: "answer-sdp" },
    setIceCandidateHandler: vi.fn(),
    setTrackHandler: (handler: (event: { streams: readonly unknown[] }) => void) => {
      trackHandler = handler;
    },
    setConnectionStateHandler: (
      handler: (state: "connected" | "disconnected" | "failed" | "other") => void,
    ) => {
      connectionHandler = handler;
    },
    close: vi.fn(),
    emitTrack: () => trackHandler?.({ streams: [new MediaStream()] }),
    emitConnectionState: (state: "connected" | "disconnected" | "failed" | "other") =>
      connectionHandler?.(state),
  };
  return peer as unknown as TestPeer;
}

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  testContainers.add(container);
  document.body.appendChild(container);
  const root = createRegistriesRoot(container);
  testRoots.add(root);
  await act(async () => {
    root.render(element);
  });
  await act(async () => {});
  return { container, root };
}

async function openViewer(
  props: Partial<React.ComponentProps<typeof RemoteAppViewer>> = {},
  withShortcuts = false,
) {
  const peer = fakePeer();
  activePeer = peer;
  const build = () => (
    <>
      {withShortcuts ? <ShortcutSubscriber /> : null}
      <RemoteAppViewer
        serverId="srv-local"
        sourceId="unity-my-game"
        title="My Game"
        createPeer={createActivePeer}
        {...props}
      />
    </>
  );
  const rendered = await render(build());
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(1));
  const session = fixture.sessions[0]!;
  return {
    ...rendered,
    rerender: () =>
      act(async () => {
        rendered.root.render(build());
      }),
    peer,
    session,
  };
}

test("Quick Access app input keeps question marks without opening Amble shortcut help", async () => {
  const { container, root, peer, session } = await openViewer({ grant: "control" }, true);
  try {
    await act(async () => peer.emitTrack());
    const video = container.querySelector("video")!;
    video.focus();
    const key = { key: "?", code: "Slash", shiftKey: true, bubbles: true };
    video.dispatchEvent(new KeyboardEvent("keydown", key));
    video.dispatchEvent(new KeyboardEvent("keyup", key));
    expect(useKeyboardShortcutsStore.getState().shortcutsDialogOpen).toBe(false);
    expect(fixture.inputs).toEqual(
      expect.arrayContaining([
        {
          sessionId: session.sessionId,
          event: { kind: "key", key: "?", code: "Slash", down: true },
        },
        {
          sessionId: session.sessionId,
          event: { kind: "key", key: "?", code: "Slash", down: false },
        },
      ]),
    );

    const disconnect = page.getByRole("button", { name: "Disconnect" }).element() as HTMLElement;
    disconnect.focus();
    disconnect.dispatchEvent(new KeyboardEvent("keydown", key));
    expect(useKeyboardShortcutsStore.getState().shortcutsDialogOpen).toBe(true);
    expect(fixture.sessions).toHaveLength(1);
    expect(fixture.stopped).toHaveLength(0);
  } finally {
    await act(async () => root.unmount());
  }
});

test("opens a token, answers the host offer, and renders the track", async () => {
  const { container, root, peer, session } = await openViewer();
  expect(session.sessionId).toBe("stream-1");

  await act(async () => {
    fixture.client.emitSignal(session.sessionId, { kind: "offer", sdp: "v=0" });
  });
  await vi.waitFor(() => expect(mockHost().signalsFor(session.sessionId)).toBe(1));
  expect(peer.setRemoteDescription).toHaveBeenCalledWith({ type: "offer", sdp: "v=0" });
  expect(peer.createAnswer).toHaveBeenCalled();

  await act(async () => {
    peer.emitTrack();
  });
  expect(container.textContent).not.toContain("Connecting to");

  await act(async () => root.unmount());
  expect(fixture.stopped).toEqual([session.sessionId]);
});

test("changing app interaction waits for its prior session to stop", async () => {
  const originalStop = fixture.client.stopStreamSession;
  let finishStop!: () => void;
  fixture.client.stopStreamSession = (sessionId) =>
    new Promise((resolve) => {
      finishStop = () => void originalStop(sessionId).then(resolve);
    });
  activePeer = fakePeer();
  const build = (grant: "view" | "control") => (
    <RemoteAppViewer
      serverId="srv-local"
      sourceId="unity-my-game"
      grant={grant}
      createPeer={createActivePeer}
    />
  );
  const { root } = await render(build("view"));
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(1));
  await act(async () => root.render(build("control")));
  await vi.waitFor(() => expect(typeof finishStop).toBe("function"));
  expect(fixture.sessions).toHaveLength(1);
  await act(async () => finishStop());
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(2));
  expect(fixture.sessions[1]?.grant).toBe("control");
  await act(async () => root.unmount());
  await act(async () => finishStop());
});

test("echoes input on a control session and counts the mock frames", async () => {
  const { root, session } = await openViewer({ grant: "control" });
  const client = fixture.engine.createClient(DEVICE, true);
  client.attach(session);
  const frames = client.framesReceived();
  expect(client.sendInput({ kind: "key", key: "Space", down: true })).toEqual({
    status: "accepted",
  });
  expect(client.framesReceived()).toBe(frames + 1);
  expect(mockHost().inputsAcceptedFor(session.sessionId)).toBe(1);
  await act(async () => root.unmount());
});

test("revocation ends the engine session and later signals are refused", async () => {
  const { root, session } = await openViewer();
  await act(async () => {
    fixture.host.revokeDevice(DEVICE);
  });
  expect(fixture.host.getSession(session.sessionId)).toBeNull();
  expect(
    await fixture.client.sendStreamSignal(session.sessionId, { kind: "answer", sdp: "v=0" }),
  ).toBe(false);
  await act(async () => root.unmount());
});

test("shows the software-fallback badge when the host negotiates software", async () => {
  const { container, root, peer, session } = await openViewer({ requestedEncoder: "software" });
  expect(session.softwareFallback).toBe(true);
  await act(async () => {
    peer.emitTrack();
  });
  expect(container.querySelector('[data-testid="remote-app-software-fallback"]')).not.toBeNull();
  await act(async () => root.unmount());
});

test("reconnects with a fresh session when the peer connection drops", async () => {
  const { container, root, peer } = await openViewer({ reconnectDelayMs: 50 });
  await act(async () => {
    peer.emitConnectionState("failed");
  });
  expect(container.querySelector('[data-testid="remote-app-reconnecting"]')).not.toBeNull();
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(2));
  expect(fixture.stopped).toEqual(["stream-1"]);
  await act(async () => root.unmount());
});

test("reports reconnecting while the host runtime is away and reopens after", async () => {
  const { container, root, rerender } = await openViewer({ reconnectDelayMs: 1 });
  fixture.connected = false;
  await rerender();
  expect(container.querySelector('[data-testid="remote-app-reconnecting"]')).not.toBeNull();
  expect(fixture.stopped).toEqual(["stream-1"]);

  fixture.connected = true;
  await rerender();
  await vi.waitFor(() => expect(fixture.sessions.length).toBe(2));
  await act(async () => root.unmount());
});

test("creates the peer with the host's ICE servers", async () => {
  const received: Array<readonly { urls: string | string[] }[] | undefined> = [];
  const peer = fakePeer();
  const { root } = await openViewer({
    createPeer: (servers) => {
      received.push(servers);
      return peer;
    },
  });
  expect(received[0]).toEqual([
    { urls: "turn:relay.example", username: "user", credential: "secret" },
  ]);
  await act(async () => root.unmount());
});

test("sends normalized pointer input on a control session", async () => {
  const { container, root, session } = await openViewer({ grant: "control" });
  const video = container.querySelector("video");
  if (!video) throw new Error("expected the viewer video element");
  video.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 200,
      bottom: 100,
      width: 200,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  await act(async () => {
    video.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 100, clientY: 50, button: 0, bubbles: true }),
    );
  });
  await vi.waitFor(() => expect(fixture.inputs).toHaveLength(1));
  expect(fixture.inputs[0]).toMatchObject({
    sessionId: session.sessionId,
    event: { kind: "pointer", x: 8192, y: 8192, down: true, space: "normalized" },
  });
  await act(async () => root.unmount());
});

test("does not wire pointer input on a view session", async () => {
  const { container, root } = await openViewer({ grant: "view" });
  const video = container.querySelector("video");
  if (!video) throw new Error("expected the viewer video element");
  video.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 200,
      bottom: 100,
      width: 200,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  await act(async () => {
    video.dispatchEvent(
      new PointerEvent("pointerdown", { clientX: 100, clientY: 50, button: 0, bubbles: true }),
    );
  });
  expect(fixture.inputs).toHaveLength(0);
  await act(async () => root.unmount());
});

test("a denied open shows the public denial code with a retry control", async () => {
  activePeer = fakePeer();
  const { container, root } = await render(
    <RemoteAppViewer
      serverId="srv-local"
      sourceId="not-a-configured-app"
      title="Missing"
      createPeer={createActivePeer}
    />,
  );
  await vi.waitFor(() => expect(container.textContent).toContain("STREAM_SIBLING_DENIED"));
  expect(container.querySelector('[data-testid="remote-app-retry"]')).not.toBeNull();
  await act(async () => root.unmount());
});

const SIZE_OUT = "../../../../../../../output/remote-app-size";

async function openAppSizeFromOptions() {
  await page.getByRole("button", { name: "Preview options", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Display/ }).click();
  await page.getByRole("menuitem", { name: "App size", exact: true }).click();
  await expect.element(page.getByTestId("app-size-picker")).toBeVisible();
}

async function settlePresentation() {
  await Promise.all(
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .map((animation) => animation.finished.catch(() => undefined)),
  );
}

test("web App size applies presets, custom and restore to the admitted session without restarting it", async () => {
  fixture.windowResize = true;
  const { container, root, peer, session } = await openViewer({ grant: "control" });
  container.style.cssText = "display:flex;flex-direction:column;width:1280px;height:800px";
  document.body.style.margin = "0";
  try {
    await act(async () => peer.emitTrack());
    await page.getByRole("button", { name: "Preview options", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Display/ }).click();
    await expect
      .element(page.getByRole("menuitem", { name: "App size", exact: true }))
      .toBeVisible();
    await settlePresentation();
    await page.screenshot({ path: `${SIZE_OUT}/viewer-display-web-1280.png` });
    await page.getByRole("menuitem", { name: "App size", exact: true }).click();
    expect(fixture.resizeCalls).toEqual([]);
    await page.getByRole("button", { name: "720p", exact: true }).click();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls).toEqual([
      { sessionId: session.sessionId, size: { kind: "resize", width: 1280, height: 720 } },
    ]);
    await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("1280 × 720");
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
    await settlePresentation();
    await page.screenshot({ path: `${SIZE_OUT}/viewer-size-web-1280.png` });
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
    expect(peer.close).not.toHaveBeenCalled();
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
  "web App size sends nothing for $grant access with windowResize=$windowResize",
  async ({ grant, windowResize, reason }) => {
    fixture.windowResize = windowResize;
    const { root, peer } = await openViewer({ grant });
    try {
      await act(async () => peer.emitTrack());
      await openAppSizeFromOptions();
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

test("web App size rebinds after reconnect and ignores the former session's late result", async () => {
  fixture.windowResize = true;
  let finishOld!: (result: StreamWindowSizeResult) => void;
  fixture.resizeResult = () =>
    new Promise((resolve) => {
      finishOld = resolve;
    });
  const { root, peer, session } = await openViewer({ grant: "control", reconnectDelayMs: 1 });
  try {
    await act(async () => peer.emitTrack());
    await openAppSizeFromOptions();
    await page.getByRole("button", { name: "720p", exact: true }).click();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls[0]?.sessionId).toBe(session.sessionId);
    await act(async () => peer.emitConnectionState("failed"));
    await vi.waitFor(() => expect(fixture.sessions).toHaveLength(2));
    await act(async () => peer.emitTrack());
    await act(async () => finishOld({ status: "applied", width: 1777, height: 999 }));
    await expect.element(page.getByTestId("app-size-confirmed")).not.toBeInTheDocument();
    fixture.resizeResult = async () => ({ status: "applied", width: 640, height: 360 });
    await page.getByRole("button", { name: "360p", exact: true }).click();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(fixture.resizeCalls.at(-1)).toEqual({
      sessionId: fixture.sessions[1]!.sessionId,
      size: { kind: "resize", width: 640, height: 360 },
    });
    await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("640 × 360");
    expect(fixture.sessions).toHaveLength(2);
    expect(fixture.stopped).toEqual([session.sessionId]);
  } finally {
    await act(async () => root.unmount());
  }
});

test("app quality defaults to native pixels and reconnects only the view for explicit caps", async () => {
  const settleQualityMenu = async () => {
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await vi.waitFor(() => {
      const animations = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getTiming().iterations !== Infinity &&
            (animation.playState === "running" || animation.pending),
        );
      expect(animations).toHaveLength(0);
      let element = page
        .getByRole("menuitem", {
          name: "Native app resolution",
          exact: true,
        })
        .element() as HTMLElement | null;
      while (element) {
        expect(getComputedStyle(element).opacity).toBe("1");
        element = element.parentElement;
      }
    });
  };
  await page.viewport(1280, 800);
  const open = vi.spyOn(fixture.client, "openStreamSession");
  const { container, root, peer, session } = await openViewer({ grant: "control" });
  container.style.cssText = "display:flex;flex-direction:column;width:100%;height:780px";
  try {
    await act(async () => peer.emitTrack());
    expect(open.mock.calls[0]![0]).not.toHaveProperty("maxWidth");
    expect(open.mock.calls[0]![0]).not.toHaveProperty("maxBitrateKbps");
    await page.getByRole("button", { name: "Preview options", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Video quality/ }).click();
    await expect
      .element(page.getByRole("menuitem", { name: "Native app resolution", exact: true }))
      .toBeVisible();
    await settleQualityMenu();
    await page.screenshot({ path: "../../../../.vitest-screenshots/app-video-quality-1280.png" });
    await page.getByRole("menuitem", { name: "Up to 1080p", exact: true }).click();
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(open.mock.calls[1]![0]).toMatchObject({ maxWidth: 1920, maxHeight: 1080 });
    expect(fixture.stopped).toContain(session.sessionId);
    await act(async () => peer.emitTrack());
    await page.viewport(390, 800);
    await page.getByRole("button", { name: "Preview options", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Video quality/ }).click();
    await settleQualityMenu();
    await page.screenshot({ path: "../../../../.vitest-screenshots/app-video-quality-390.png" });
    await page.getByRole("menuitem", { name: "Up to 30 Mbps", exact: true }).click();
    await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(3));
    expect(open.mock.calls[2]![0]).toMatchObject({
      maxWidth: 1920,
      maxHeight: 1080,
      maxBitrateKbps: 30000,
    });
    expect(fixture.resizeCalls).toEqual([]);
  } finally {
    await act(async () => root.unmount());
  }
});
