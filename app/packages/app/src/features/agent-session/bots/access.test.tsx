import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";
import { useDotsAccess } from "./access";

const f = vi.hoisted(() => ({
  loaded: true,
  hosts: [] as object[],
  path: "/dots",
  connections: vi.fn<() => Promise<object[]>>(),
  connectionListeners: new Set<() => void>(),
  accountListeners: new Set<() => void>(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRegistryLoaded: () => f.loaded,
  useHosts: () => f.hosts,
}));
vi.mock("expo-router", () => ({ usePathname: () => f.path }));
vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("@/features/account-billing/account/session/index", () => ({
  subscribeAccountSession: (listener: () => void) => {
    f.accountListeners.add(listener);
    return () => f.accountListeners.delete(listener);
  },
}));
vi.mock("@/features/mobile-viewer/client-preview", () => {
  const bridge = {
    connections: () => f.connections(),
    onConnectionsChanged: (listener: () => void) => {
      f.connectionListeners.add(listener);
      return () => f.connectionListeners.delete(listener);
    },
  };
  return { getClientPreviewBridge: () => bridge };
});

test("connection changes fail closed, stale reads cannot reallow Dots, and route/host changes recheck", async () => {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: "http://localhost" });
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  f.hosts = [];
  f.path = "/dots";
  f.connections.mockResolvedValue([]);
  let state = "";
  function Fixture() {
    state = useDotsAccess();
    return <div>{state}</div>;
  }
  try {
    await act(async () => root.render(<Fixture />));
    expect(state).toBe("allowed");
    let oldRead!: (apps: object[]) => void;
    f.connections.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          oldRead = resolve;
        }),
    );
    await act(async () => {
      for (const listener of f.connectionListeners) listener();
    });
    expect(state).toBe("loading");
    f.connections.mockResolvedValue([{ connectionId: "app-only" }]);
    await act(async () => {
      for (const listener of f.connectionListeners) listener();
    });
    expect(state).toBe("viewer");
    await act(async () => oldRead([]));
    expect(state).toBe("viewer");
    f.hosts = [{}];
    await act(async () => root.render(<Fixture />));
    expect(state).toBe("allowed");
    let freshRead!: (apps: object[]) => void;
    f.connections.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          freshRead = resolve;
        }),
    );
    f.hosts = [];
    await act(async () => root.render(<Fixture />));
    expect(state).toBe("loading");
    await act(async () => freshRead([{ connectionId: "app-only" }]));
    expect(state).toBe("viewer");
    f.path = "/new";
    f.connections.mockRejectedValueOnce(new Error("private details"));
    await act(async () => root.render(<Fixture />));
    expect(state).toBe("unavailable");
    f.connections.mockResolvedValue([]);
    await act(async () => {
      for (const listener of f.accountListeners) listener();
    });
    expect(state).toBe("allowed");
  } finally {
    await act(async () => root.unmount());
    expect(f.connectionListeners.size).toBe(0);
    expect(f.accountListeners.size).toBe(0);
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("no saved computer on a native phone mounts without the browser window event API", async () => {
  // React Native defines `window` as the global object, which has no addEventListener.
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: "http://localhost" });
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  vi.stubGlobal("window", {});
  f.hosts = [];
  f.path = "/dots";
  f.connections.mockResolvedValue([]);
  let state = "";
  function Fixture() {
    state = useDotsAccess();
    return <div>{state}</div>;
  }
  try {
    await act(async () => root.render(<Fixture />));
    expect(state).toBe("allowed");
  } finally {
    await act(async () => root.unmount());
    expect(f.connectionListeners.size).toBe(0);
    expect(f.accountListeners.size).toBe(0);
    dom.window.close();
    vi.unstubAllGlobals();
  }
});
