/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DRIVING_POLL_MS,
  FAILED_POLL_MS,
  WATCHING_POLL_MS,
  useAgentDesktopView,
} from "./use-agent-desktop-view";
import { useDesktopWatching } from "./watch";

const state = vi.hoisted(() => ({
  status: "running",
  supported: true,
  computerUse: true,
  permissions: ["daemon.manage"] as string[],
  connection: "online",
  appVisible: true,
  panelActive: true,
}));

const getPreview = vi.hoisted(() => vi.fn<(agentId: string) => Promise<unknown>>());

vi.mock("@/components/retained-panel", () => ({
  useRetainedPanelActive: () => state.panelActive,
}));
vi.mock("@/hooks/use-app-visible", () => ({ useAppVisible: () => state.appVisible }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => state.supported }));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getClient: () => ({ getComputerDesktopPreview: getPreview }),
  }),
  useHostRuntimeConnectionStatus: () => state.connection,
  useHostRuntimeClient: () => null,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (value: unknown) => unknown) =>
    select({
      sessions: {
        server: {
          agents: new Map([["agent-1", { status: state.status }]]),
          agentDetails: new Map(),
          serverInfo: {
            features: { computerUse: { enabled: state.computerUse } },
            permissions: state.permissions,
          },
        },
      },
    }),
}));

const driving = {
  error: null,
  app: "Notes",
  screenId: "screen-1",
  frame: { dataBase64: "AA==", mimeType: "image/jpeg", width: 2, height: 1 },
  paused: null,
};

function open() {
  return renderHook(() => useAgentDesktopView("server", "agent-1"));
}

const settle = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe("live picture of an agent's computer use", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(state, {
      status: "running",
      supported: true,
      computerUse: true,
      permissions: ["daemon.manage"],
      connection: "online",
      appVisible: true,
      panelActive: true,
    });
    useDesktopWatching.setState({ open: 0 });
    getPreview.mockReset();
    getPreview.mockResolvedValue(driving);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each<[string, () => void]>([
    ["the agent is not running", () => (state.status = "idle")],
    ["the computer is too old to offer it", () => (state.supported = false)],
    ["computer use is off", () => (state.computerUse = false)],
    ["this person does not manage the computer", () => (state.permissions = ["daemon.read"])],
    ["the computer is offline", () => (state.connection = "offline")],
    ["the app is in the background", () => (state.appVisible = false)],
    ["the chat is not on screen", () => (state.panelActive = false)],
    ["Remote Desktop is already open on it", () => useDesktopWatching.setState({ open: 1 })],
  ])("asks for no picture while %s", async (_name, arrange) => {
    arrange();
    const { result, unmount } = open();
    await settle(FAILED_POLL_MS * 2);
    expect(getPreview).not.toHaveBeenCalled();
    expect(result.current).toBeNull();
    unmount();
  });

  it("shows the picture while the agent controls an application, and asks again", async () => {
    const { result, unmount } = open();
    await settle();
    expect(getPreview).toHaveBeenCalledExactlyOnceWith("agent-1");
    expect(result.current).toEqual({
      app: "Notes",
      screenId: "screen-1",
      frame: driving.frame,
      paused: null,
    });
    await settle(DRIVING_POLL_MS);
    expect(getPreview).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("drops a held picture as soon as the person stops managing the computer", async () => {
    const { result, rerender, unmount } = open();
    await settle();
    expect(result.current).not.toBeNull();
    state.permissions = ["daemon.read"];
    rerender();
    expect(result.current).toBeNull();
    await settle(FAILED_POLL_MS * 2);
    expect(getPreview).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("shows nothing and asks less often while the agent controls no application", async () => {
    getPreview.mockResolvedValue({ error: null, app: null });
    const { result, unmount } = open();
    await settle();
    expect(result.current).toBeNull();
    await settle(WATCHING_POLL_MS - 1);
    expect(getPreview).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(getPreview).toHaveBeenCalledTimes(2);
    unmount();
  });

  it.each<[string, () => void]>([
    ["refuses", () => getPreview.mockResolvedValue({ error: "denied" })],
    ["cannot be reached", () => getPreview.mockRejectedValue(new Error("closed"))],
  ])("shows nothing and waits longest when the computer %s", async (_name, arrange) => {
    arrange();
    const { result, unmount } = open();
    await settle();
    expect(result.current).toBeNull();
    await settle(FAILED_POLL_MS - 1);
    expect(getPreview).toHaveBeenCalledTimes(1);
    await settle(1);
    expect(getPreview).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("stops asking when the chat closes", async () => {
    const { unmount } = open();
    await settle();
    unmount();
    await settle(FAILED_POLL_MS * 2);
    expect(getPreview).toHaveBeenCalledTimes(1);
  });
});
