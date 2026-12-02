/** @vitest-environment jsdom */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { AppStreamViewer } from "./app-stream-viewer";
import type { AppStreamClient, AppStreamSession } from "./browser-channel";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: { create: (s: unknown) => s },
  };
});

function session(overrides: Partial<AppStreamSession> = {}): AppStreamSession {
  return {
    sourceId: "unity-my-game",
    sessionId: "engine-1",
    iceServers: [],
    encoder: "h264",
    softwareFallback: false,
    pointerSpace: "normalized",
    grant: "control" as const,
    sendSignal: vi.fn(async () => undefined),
    sendInput: vi.fn(async () => undefined),
    onSignal: vi.fn(() => () => undefined),
    close: vi.fn(async () => undefined),
    ...overrides,
  };
}

function client(opening: () => Promise<AppStreamSession>): AppStreamClient {
  return {
    openRendered: vi.fn(),
    openBuildDownloads: vi.fn(),
    enroll: vi.fn(),
    connections: () => [],
    refreshLinks: vi.fn(async () => ({ refreshed: 0, failed: 0 })),
    enrollTeam: vi.fn(async () => []),
    open: vi.fn(opening),
    openNative: vi.fn(),
  };
}

const mounted: { container: HTMLDivElement; root: ReturnType<typeof createRoot> }[] = [];
afterEach(async () => {
  for (const entry of mounted.splice(0)) await act(async () => entry.root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function render(node: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  mounted.push({ container, root });
  await act(async () => {
    root.render(node);
  });
  return {
    container,
    textContent: () => container.textContent ?? "",
    queryByTestId: (id: string) => container.querySelector(`[data-testid="${id}"]`),
  };
}

/** A peer with the handlers the viewer wires, so no real WebRTC is needed. */
function fakePeer() {
  return {
    send: vi.fn(async () => undefined),
    close: vi.fn(),
    setIceCandidateHandler: vi.fn(),
    setConnectionStateHandler: vi.fn(),
    setTrackHandler: vi.fn(),
  };
}

function createFakePeer() {
  return fakePeer() as never;
}

function unsupportedPeer() {
  return null;
}

test("a share with no stream says so plainly instead of showing a dead viewer", async () => {
  const view = await render(
    <AppStreamViewer
      client={client(() => Promise.reject(new Error("PREVIEW_CLIENT_UNAVAILABLE")))}
      connectionId="device-1"
    />,
  );
  expect(view.textContent()).toContain("view only inside Amble");
  expect(view.queryByTestId("app-stream-retry")).toBeNull();
  expect(view.queryByTestId("app-stream-connecting")).toBeNull();
});

test("a revoked grant is reported as needing a new invitation, not as a network fault", async () => {
  const view = await render(
    <AppStreamViewer
      client={client(() => Promise.reject(new Error("PREVIEW_ACCESS_DENIED")))}
      connectionId="device-1"
    />,
  );
  expect(view.textContent()).toContain("no longer have access");
  expect(view.queryByTestId("app-stream-error")).toBeTruthy();
});

test("a lost connection offers a retry, because a drop is not proof of revocation", async () => {
  const view = await render(
    <AppStreamViewer
      client={client(() => Promise.reject(new Error("PREVIEW_DISCONNECTED")))}
      connectionId="device-1"
    />,
  );
  expect(view.queryByTestId("app-stream-retry")).toBeTruthy();
  expect(view.textContent()).toContain("Reconnecting");
});

test("unmounting closes the session so the lease and engine session end", async () => {
  const open = session();
  const view = await render(
    <AppStreamViewer
      client={client(() => Promise.resolve(open))}
      connectionId="device-1"
      createPeer={createFakePeer}
    />,
  );
  expect(view.queryByTestId("app-stream-connecting")).toBeTruthy();
  await act(async () => mounted[0]!.root.unmount());
  expect(open.close).toHaveBeenCalled();
});

test("a browser with no WebRTC reports unsupported instead of an empty stage", async () => {
  const view = await render(
    <AppStreamViewer
      client={client(() => Promise.resolve(session()))}
      connectionId="device-1"
      createPeer={unsupportedPeer}
    />,
  );
  expect(view.textContent()).toContain("cannot open a live stream");
  expect(view.queryByTestId("app-stream-connecting")).toBeNull();
});
