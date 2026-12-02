import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { expect, test, vi } from "vitest";

const account = vi.hoisted(() => ({
  request: vi.fn(() => new Promise(() => {})),
  generation: 0,
  client: null as object | null,
  guards: [] as (() => boolean)[],
}));
vi.mock("react-native-unistyles", () => ({ withUnistyles: () => () => null }));
vi.mock("lucide-react-native", () => ({ ArrowLeftRight: () => null }));
vi.mock("@/components/ui/dropdown-menu", () => ({ DropdownMenuItem: () => null }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => (account.client ? { client: account.client } : null),
  getHostRuntimeStore: () => ({
    getSnapshot: () =>
      account.client ? { client: account.client, connectionStatus: "online" } : null,
  }),
}));
vi.mock("@/features/conversations/hosted-conversation-shares", () => ({
  createSessionLinkDependencies: (
    _client: object,
    _workspaceId: string,
    current: () => boolean,
  ) => {
    account.guards.push(current);
    return null;
  },
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountSessionGeneration: () => account.generation,
  subscribeAccountSession: () => () => {},
  getAccountBridge: () => account,
}));
vi.mock("./sheet", () => ({ SessionBundleSheet: () => null }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: { sessions: Record<string, unknown> }) => unknown) =>
    select({ sessions: {} }),
}));
import { useSessionBundleMenu } from "./menu";

test("local handoff opens immediately while cloud account status remains pending", () => {
  const dom = new JSDOM("<html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let menu!: ReturnType<typeof useSessionBundleMenu>;
  function Harness() {
    menu = useSessionBundleMenu("offline-host", "workspace");
    return null;
  }
  const root = createRoot(document.createElement("div"));
  try {
    act(() => root.render(<Harness />));
    expect(menu.sheet).toBeNull();
    act(() => menu.item.props.onSelect());
    expect(account.request).toHaveBeenCalledExactlyOnceWith({ action: "status" });
    expect(menu.sheet).not.toBeNull();
    expect(menu.sheet!.props.sharing).toBeNull();
    act(() => menu.sheet!.props.onClose());
    expect(menu.sheet).toBeNull();
  } finally {
    act(() => root.unmount());
    dom.window.close();
    vi.unstubAllGlobals();
  }
});

test("retained sharing access is invalidated by account generation even with the same connected client", () => {
  const dom = new JSDOM("<html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  account.client = {};
  account.guards = [];
  function Harness() {
    useSessionBundleMenu("host", "workspace");
    return null;
  }
  const root = createRoot(document.createElement("div"));
  try {
    act(() => root.render(<Harness />));
    const original = account.guards.at(-1)!;
    expect(original()).toBe(true);
    account.generation++;
    expect(original()).toBe(false);
    act(() => root.render(<Harness />));
    const current = account.guards.at(-1)!;
    expect(current).not.toBe(original);
    expect(current()).toBe(true);
  } finally {
    act(() => root.unmount());
    account.client = null;
    account.guards = [];
    dom.window.close();
    vi.unstubAllGlobals();
  }
});
