import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Callout {
  id: string;
  title: string;
  description?: React.ReactNode;
  priority?: number;
  dismissible?: boolean;
  actions?: readonly { label: string; onPress: () => void }[];
}

const h = vi.hoisted(() => ({
  hosts: [] as { serverId: string; label: string }[],
  localId: "L" as string | null,
  connected: new Map<string, boolean>(),
  clients: new Map<
    string,
    { agentDesktopSessions: (action: string, id?: string) => Promise<unknown> }
  >(),
  live: new Map<string, unknown>(),
  disposed: [] as string[],
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => h.hosts,
  useHostRuntimeClient: (serverId: string) => h.clients.get(serverId) ?? null,
  useHostRuntimeIsConnected: (serverId: string) => h.connected.get(serverId) === true,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => false }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => h.localId }));
vi.mock("@/contexts/sidebar-callout-context", () => ({
  useSidebarCallouts: () => ({
    show: (options: Callout) => {
      h.live.set(options.id, options);
      return () => {
        h.live.delete(options.id);
        h.disposed.push(options.id);
      };
    },
  }),
}));

import { AgentRemoteDesktopHost } from "./host";

const live = (id: string): Callout | undefined => h.live.get(id) as Callout | undefined;
let root: Root | null = null;

beforeEach(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.useFakeTimers();
  h.hosts = [];
  h.localId = "L";
  h.connected.clear();
  h.clients.clear();
  h.live.clear();
  h.disposed = [];
});

afterEach(() => {
  if (root) act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount(): Promise<void> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(React.createElement(AgentRemoteDesktopHost));
    await vi.advanceTimersByTimeAsync(0);
  });
}
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

function row(over: Record<string, unknown> = {}) {
  return {
    sessionId: "s1",
    agentId: "a1",
    screenId: "screen:1",
    state: "pending",
    requestedAtMs: Date.now(),
    ...over,
  };
}

describe("AgentRemoteDesktopHost", () => {
  it("shows the approval prompt for this computer and the viewing note for another, each on its own callout", async () => {
    h.hosts = [
      { serverId: "L", label: "Local" },
      { serverId: "R", label: "Studio Mac" },
    ];
    h.connected.set("L", true).set("R", true);
    h.clients.set("L", { agentDesktopSessions: async () => ({ sessions: [row()] }) });
    h.clients.set("R", {
      agentDesktopSessions: async () => ({ sessions: [row({ sessionId: "s2", state: "active" })] }),
    });
    await mount();

    const prompt = live("agent-remote-desktop-approval:L");
    expect(prompt?.title).toBe("Let an agent view this computer?");
    expect(prompt?.priority).toBe(200);
    expect(prompt?.dismissible).toBe(false);
    expect(prompt?.actions?.map((a) => a.label)).toEqual(["Allow viewing", "Don't allow"]);
    const note = live("agent-remote-desktop:R");
    expect(note?.title).toBe("An agent is viewing Studio Mac");
    expect(note?.dismissible).toBe(false);
    expect(note?.actions?.map((a) => a.label)).toEqual(["Stop"]);
    expect(live("agent-remote-desktop-approval:R")).toBeUndefined();
  });

  it("sends Allow, Don't allow and Stop to the host that owns the session, then refreshes", async () => {
    h.hosts = [{ serverId: "R", label: "Studio Mac" }];
    h.connected.set("R", true);
    const calls: [string, string | undefined][] = [];
    let state = "pending";
    h.clients.set("R", {
      agentDesktopSessions: async (action, id) => {
        calls.push([action, id]);
        if (action === "approve") state = "active";
        return { sessions: [row({ state })] };
      },
    });
    await mount();
    expect(calls).toEqual([["list", undefined]]);

    await act(async () => {
      live("agent-remote-desktop-approval:R")!.actions![0]!.onPress();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls).toEqual([
      ["list", undefined],
      ["approve", "s1"],
      ["list", undefined],
    ]);
    expect(live("agent-remote-desktop-approval:R")).toBeUndefined();
    expect(live("agent-remote-desktop:R")).toBeDefined();

    await act(async () => {
      live("agent-remote-desktop:R")!.actions![0]!.onPress();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls.slice(3, 4)).toEqual([["stop", "s1"]]);
  });

  it("Don't allow sends deny", async () => {
    h.hosts = [{ serverId: "R", label: "Studio Mac" }];
    h.connected.set("R", true);
    const calls: string[] = [];
    let denied = false;
    h.clients.set("R", {
      agentDesktopSessions: async (action) => {
        calls.push(action);
        if (action === "deny") denied = true;
        return { sessions: denied ? [] : [row()] };
      },
    });
    await mount();
    await act(async () => {
      live("agent-remote-desktop-approval:R")!.actions![1]!.onPress();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(calls).toContain("deny");
    expect(live("agent-remote-desktop-approval:R")).toBeUndefined();
  });

  it("a request that is past the approval window is not offered", async () => {
    h.hosts = [{ serverId: "R", label: "Studio Mac" }];
    h.connected.set("R", true);
    h.clients.set("R", {
      agentDesktopSessions: async () => ({
        sessions: [row({ requestedAtMs: Date.now() - 125_000 })],
      }),
    });
    await mount();
    expect(live("agent-remote-desktop-approval:R")).toBeUndefined();
  });

  it("a host that refuses shows nothing and is retried with a growing delay", async () => {
    h.hosts = [{ serverId: "R", label: "Viewer host" }];
    h.connected.set("R", true);
    const agentDesktopSessions = vi.fn(async () => {
      throw new Error("STREAM_ACCESS_DENIED");
    });
    h.clients.set("R", { agentDesktopSessions });
    await mount();
    expect(agentDesktopSessions).toHaveBeenCalledTimes(1);
    await advance(5_999);
    expect(agentDesktopSessions).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(agentDesktopSessions).toHaveBeenCalledTimes(2);
    await advance(11_999);
    expect(agentDesktopSessions).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(agentDesktopSessions).toHaveBeenCalledTimes(3);
    expect(h.live.size).toBe(0);
  });

  it("a failed poll keeps the last rows, and a recovered one replaces them", async () => {
    h.hosts = [{ serverId: "R", label: "Studio Mac" }];
    h.connected.set("R", true);
    let mode: "ok" | "fail" | "empty" = "ok";
    h.clients.set("R", {
      agentDesktopSessions: async () => {
        if (mode === "fail") throw new Error("offline");
        return { sessions: mode === "ok" ? [row({ state: "active" })] : [] };
      },
    });
    await mount();
    expect(live("agent-remote-desktop:R")).toBeDefined();
    mode = "fail";
    await advance(3_000);
    expect(live("agent-remote-desktop:R")).toBeDefined();
    mode = "empty";
    await advance(6_000);
    expect(live("agent-remote-desktop:R")).toBeUndefined();
  });

  it("does not poll a host that is not connected, and starts when it connects", async () => {
    h.hosts = [{ serverId: "R", label: "Studio Mac" }];
    const agentDesktopSessions = vi.fn(async () => ({ sessions: [] }));
    h.clients.set("R", { agentDesktopSessions });
    await mount();
    await advance(10_000);
    expect(agentDesktopSessions).not.toHaveBeenCalled();
    h.connected.set("R", true);
    await act(async () => {
      root!.render(React.createElement(AgentRemoteDesktopHost));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(agentDesktopSessions).toHaveBeenCalledTimes(1);
  });

  it("removes its callouts and stops polling when it unmounts", async () => {
    h.hosts = [{ serverId: "R", label: "Studio Mac" }];
    h.connected.set("R", true);
    const agentDesktopSessions = vi.fn(async () => ({ sessions: [row({ state: "active" })] }));
    h.clients.set("R", { agentDesktopSessions });
    await mount();
    expect(live("agent-remote-desktop:R")).toBeDefined();
    act(() => root!.unmount());
    root = null;
    expect(h.live.size).toBe(0);
    const calls = agentDesktopSessions.mock.calls.length;
    await advance(30_000);
    expect(agentDesktopSessions.mock.calls.length).toBe(calls);
  });
});
