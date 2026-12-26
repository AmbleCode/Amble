/** @vitest-environment jsdom */
import React from "react";
import type { HostRuntimeSnapshot } from "@/runtime/host-runtime";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspacePreviewIdleHost } from "./workspace-preview-idle-host";
vi.mock("@/hooks/use-daemon-config", () => ({ useDaemonConfig: () => ({ config: null }) }));
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useBrowserStore } from "@/desktop/browser/store";
import { setPanelInstanceAttributes } from "@/panels/panel-instance-attributes";
import type { WorkspaceTab } from "@/workspace-tabs/model";
import { workspaceRef } from "@/workspace/ref";
import {
  PREVIEW_IDLE_TIMEOUT_MS,
  PREVIEW_RELAY_IDLE_TIMEOUT_MS,
  WorkspacePreviewActivity,
  usePreviewActivity,
} from "@/features/preview-lifecycle/preview-idle";

const bridge = vi.hoisted(() => ({
  interaction: null as null | ((event: { browserId: string; workspaceId: string }) => void),
  unregister: vi.fn(async () => {}),
  unsubscribe: vi.fn(),
  removeGuest: vi.fn(),
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopHost: () => ({
    browser: {
      unregisterWorkspaceBrowser: bridge.unregister,
      onUserInteraction: (listener: typeof bridge.interaction) => {
        bridge.interaction = listener;
        return bridge.unsubscribe;
      },
    },
  }),
}));
vi.mock("@/desktop/browser/resident-webviews", () => ({
  removeResidentBrowserWebview: bridge.removeGuest,
}));

// The computer's saved limit; with nothing saved a Local preview stays open.
const daemon = vi.hoisted(() => {
  const twoHoursLocal = { previewIdle: { localMinutes: 120, relayMinutes: 30 } } as const;
  return { twoHoursLocal, config: twoHoursLocal as typeof twoHoursLocal | null };
});
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: daemon.config }),
}));

type RuntimeClient = NonNullable<HostRuntimeSnapshot["client"]>;
type ObservedRoute = ReturnType<RuntimeClient["getConnectionRoute"]>;
type ObservedClient = Pick<RuntimeClient, "isConnected" | "getConnectionRoute">;
const runtime = vi.hoisted(() => ({
  owners: new Map<
    string,
    {
      state: { route: ObservedRoute; connected: boolean };
      snapshot: {
        client: ObservedClient;
        connectionStatus: "online" | "offline";
        clientGeneration: number;
      };
    }
  >(),
  listeners: new Set<() => void>(),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({
    getSnapshot: (serverId: string) => runtime.owners.get(serverId)?.snapshot ?? null,
    subscribeAll: (listener: () => void) => {
      runtime.listeners.add(listener);
      return () => {
        runtime.listeners.delete(listener);
      };
    },
  }),
}));
// These are observations supplied by the admitted owner's public client port.
// Connection preferences, requested offers and URLs are never passed to the clock.
const relayRoute: ObservedRoute = { type: "relay", endpoint: "fixture-admitted-relay" };
const localRoute: ObservedRoute = { type: "directTcp", endpoint: "fixture-admitted-direct" };
function observeRoute(serverId: string, route: ObservedRoute, connected = true) {
  const existing = runtime.owners.get(serverId);
  if (existing) {
    existing.state.route = route;
    existing.state.connected = connected;
    existing.snapshot.connectionStatus = connected ? "online" : "offline";
  } else {
    const state = { route, connected };
    const client: ObservedClient = {
      get isConnected() {
        return state.connected;
      },
      getConnectionRoute: vi.fn(() => state.route),
    };
    runtime.owners.set(serverId, {
      state,
      snapshot: { client, connectionStatus: connected ? "online" : "offline", clientGeneration: 1 },
    });
  }
  for (const listener of Array.from(runtime.listeners)) listener();
}

const workspaceKey = "host:workspace";
const tabs = () => {
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  return layout ? collectAllTabs(layout.root) : [];
};
const add = (tab: WorkspaceTab, key = workspaceKey) =>
  useWorkspaceLayoutStore.getState().layoutByWorkspace[key]
    ? useWorkspaceLayoutStore.getState().restoreMovedTab(key, tab, "main", Infinity)
    : useWorkspaceLayoutStore.getState().acceptDetachedTab(key, tab);
const tab = (
  tabId: string,
  target: WorkspaceTab["target"],
  state?: WorkspaceTab["state"],
): WorkspaceTab => ({ tabId, target, createdAt: 0, state });

beforeEach(async () => {
  await useWorkspaceLayoutStore.persist.rehydrate();
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: {} });
  useBrowserStore.setState({ browsersById: {} });
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(0);
  runtime.owners.clear();
  daemon.config = daemon.twoHoursLocal;
  observeRoute("host", localRoute);
});
afterEach(() => {
  cleanup();
  expect(runtime.listeners.size).toBe(0);
  runtime.owners.clear();
  vi.useRealTimers();
});

it("closes Local idle preview types and releases both guests of a unified native tab", () => {
  const browser = useBrowserStore.getState().createBrowser();
  const unifiedBrowser = useBrowserStore.getState().createBrowser();
  add(tab("app", { kind: "browser", browserId: browser }, { ambleView: "studio" }));
  add(
    tab(
      "native",
      { kind: "native_preview", previewId: "native" },
      { scriptBrowserId: unifiedBrowser },
    ),
  );
  add(tab("desktop", { kind: "remote_desktop" }));
  add(tab("artifact", { kind: "file", path: "report.pdf" }));
  const agentTabId = useWorkspaceLayoutStore.getState().openTab({
    workspaceKey,
    target: { kind: "agent", agentId: "agent" },
    intent: "new",
    pin: true,
  });
  const retainedAgent = tabs().find((entry) => entry.tabId === agentTabId)!;
  expect(retainedAgent.target).toEqual({ kind: "agent", agentId: "agent" });
  render(
    <WorkspacePreviewIdleHost>
      <div />
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS));
  expect(tabs()).toEqual([retainedAgent]);
  expect(useBrowserStore.getState().browsersById).toEqual({});
  expect(bridge.removeGuest.mock.calls).toEqual([[browser], [unifiedBrowser]]);
  expect(bridge.unregister.mock.calls).toEqual([[browser], [unifiedBrowser]]);
});

it("closes background workspaces without needing a mounted panel", () => {
  add(tab("background", { kind: "remote_desktop" }), "host:other-workspace");
  render(
    <WorkspacePreviewIdleHost>
      <div>Current workspace</div>
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS));
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace["host:other-workspace"];
  expect(collectAllTabs(layout.root).map((entry) => entry.target.kind)).toEqual(["new_tab"]);
});

it("keeps unsaved artifact edits and closes them only after they are saved", () => {
  add(tab("artifact", { kind: "file", path: "report.csv" }));
  const identity = { workspace: workspaceRef("host", "workspace"), tabId: "artifact" };
  setPanelInstanceAttributes(identity, { modified: true });
  render(
    <WorkspacePreviewIdleHost>
      <div />
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS));
  expect(tabs()).toHaveLength(1);
  setPanelInstanceAttributes(identity, { modified: false });
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS));
  expect(tabs().map((entry) => entry.target.kind)).toEqual(["new_tab"]);
});

it("matches Electron interaction to the exact browser and workspace", () => {
  const browser = useBrowserStore.getState().createBrowser();
  add(tab("app", { kind: "browser", browserId: browser }));
  add(tab("desktop", { kind: "remote_desktop" }));
  render(
    <WorkspacePreviewIdleHost>
      <div />
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000));
  bridge.interaction!({ browserId: browser, workspaceId: "wrong-workspace" });
  bridge.interaction!({ browserId: "wrong-browser", workspaceId: "workspace" });
  bridge.interaction!({ browserId: browser, workspaceId: "workspace" });
  act(() => vi.advanceTimersByTime(60_000));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["app"]);
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000));
  expect(tabs().map((entry) => entry.target.kind)).toEqual(["new_tab"]);
});

it("routes pane interaction to the owning tab and cancels work when the root unmounts", () => {
  add(tab("desktop", { kind: "remote_desktop" }));
  const view = render(
    <WorkspacePreviewIdleHost>
      <WorkspacePreviewActivity workspaceKey={workspaceKey} tabId="desktop">
        <button type="button">Desktop</button>
      </WorkspacePreviewActivity>
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000));
  view.getByText("Desktop").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  act(() => vi.advanceTimersByTime(60_000));
  expect(tabs()).toHaveLength(1);
  view.unmount();
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS));
  expect(tabs()).toHaveLength(1);
  expect(bridge.unsubscribe).toHaveBeenCalledTimes(1);
});

it("keeps a Local preview open when the computer has no saved limit", () => {
  daemon.config = null;
  const browser = useBrowserStore.getState().createBrowser();
  add(tab("app", { kind: "browser", browserId: browser }));
  render(
    <WorkspacePreviewIdleHost>
      <div>Local preview</div>
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS * 2));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["app"]);
  expect(bridge.removeGuest).not.toHaveBeenCalled();
});

it("a ready Local owner closes its preview and guests after two idle hours", () => {
  observeRoute("host", localRoute);
  const browser = useBrowserStore.getState().createBrowser();
  add(tab("app", { kind: "browser", browserId: browser }));
  render(
    <WorkspacePreviewIdleHost>
      <div>Local preview</div>
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(31 * 60_000));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["app"]);
  expect(useBrowserStore.getState().browsersById[browser]).toBeDefined();
  expect(bridge.removeGuest).not.toHaveBeenCalled();
  expect(bridge.unregister).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 31 * 60_000 - 1));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["app"]);
  act(() => vi.advanceTimersByTime(1));
  expect(tabs().map((entry) => entry.target.kind)).toEqual(["new_tab"]);
  expect(bridge.removeGuest).toHaveBeenCalledExactlyOnceWith(browser);
  expect(bridge.unregister).toHaveBeenCalledExactlyOnceWith(browser);
});

it("becoming ready on Relay uses its shorter period from the original last interaction", () => {
  observeRoute("host", relayRoute, false);
  add(tab("desktop", { kind: "remote_desktop" }));
  const client = runtime.owners.get("host")!.snapshot.client;
  render(
    <WorkspacePreviewIdleHost>
      <div>Awaiting owner</div>
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(10 * 60_000));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["desktop"]);
  expect(client.getConnectionRoute).not.toHaveBeenCalled();
  act(() => observeRoute("host", relayRoute));
  act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 10 * 60_000 - 1));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["desktop"]);
  act(() => vi.advanceTimersByTime(1));
  expect(tabs().map((entry) => entry.target.kind)).toEqual(["new_tab"]);
});

it("current Local and Relay hosts keep independent preview clocks", () => {
  observeRoute("host", localRoute);
  observeRoute("other-host", relayRoute);
  const browser = useBrowserStore.getState().createBrowser();
  add(tab("local", { kind: "browser", browserId: browser }));
  add(tab("relay", { kind: "remote_desktop" }), "other-host:workspace");
  render(
    <WorkspacePreviewIdleHost>
      <div>Independent owners</div>
    </WorkspacePreviewIdleHost>,
  );
  act(() => vi.advanceTimersByTime(31 * 60_000));
  bridge.interaction!({ browserId: browser, workspaceId: "workspace" });
  act(() => vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 31 * 60_000));
  expect(tabs().map((entry) => entry.tabId)).toEqual(["local"]);
  const relayLayout = useWorkspaceLayoutStore.getState().layoutByWorkspace["other-host:workspace"];
  expect(collectAllTabs(relayLayout.root).map((entry) => entry.target.kind)).toEqual(["new_tab"]);
  act(() => vi.advanceTimersByTime(31 * 60_000));
  expect(tabs().map((entry) => entry.target.kind)).toEqual(["new_tab"]);
});

it("same-child owner survives Local/Relay/reconnect and Keep running renews only its clock", () => {
  observeRoute("host", localRoute);
  const browser = useBrowserStore.getState().createBrowser();
  add(tab("app", { kind: "browser", browserId: browser }));
  const opened = vi.fn(),
    disposed = vi.fn();
  function Guest() {
    const activity = usePreviewActivity();
    React.useEffect(() => {
      opened();
      return () => disposed();
    }, []);
    return (
      <>
        <iframe title="Retained preview resource" sandbox="" srcDoc="<p>Preview</p>" />
        <textarea aria-label="Preview draft" defaultValue="Draft" />
        <button type="button" onClick={activity}>
          Keep running
        </button>
      </>
    );
  }
  function Resident() {
    const present = useWorkspaceLayoutStore((state) => {
      const layout = state.layoutByWorkspace[workspaceKey];
      return Boolean(layout && collectAllTabs(layout.root).some((entry) => entry.tabId === "app"));
    });
    return present ? <Guest /> : null;
  }
  const view = render(
    <WorkspacePreviewIdleHost>
      <WorkspacePreviewActivity workspaceKey={workspaceKey} tabId="app">
        <Resident />
      </WorkspacePreviewActivity>
    </WorkspacePreviewIdleHost>,
  );
  const frame = view.getByTitle("Retained preview resource");
  const draft = view.getByRole("textbox") as HTMLTextAreaElement;
  draft.value = "Retain this draft";
  const retained = () => {
    expect(view.getByTitle("Retained preview resource")).toBe(frame);
    expect(view.getByRole("textbox")).toBe(draft);
    expect(draft.value).toBe("Retain this draft");
    expect(opened).toHaveBeenCalledTimes(1);
    expect(disposed).not.toHaveBeenCalled();
  };
  act(() => vi.advanceTimersByTime(5 * 60_000));
  retained();
  act(() => observeRoute("host", relayRoute));
  act(() => vi.advanceTimersByTime(5 * 60_000));
  act(() => observeRoute("host", localRoute));
  act(() => vi.advanceTimersByTime(5 * 60_000));
  retained();
  act(() => observeRoute("host", relayRoute));
  act(() => vi.advanceTimersByTime(5 * 60_000));
  // Real renderer forwards this explicit input through the existing public activity owner.
  act(() => view.getByRole("button", { name: "Keep running" }).click());
  act(() => observeRoute("host", undefined, false));
  act(() => vi.advanceTimersByTime(10 * 60_000));
  retained();
  act(() => vi.advanceTimersByTime(PREVIEW_RELAY_IDLE_TIMEOUT_MS - 10 * 60_000 - 1));
  retained();
  act(() => vi.advanceTimersByTime(1));
  expect(tabs().map((entry) => entry.target.kind)).toEqual(["new_tab"]);
  expect(opened).toHaveBeenCalledTimes(1);
  expect(disposed).toHaveBeenCalledTimes(1);
  expect(bridge.removeGuest).toHaveBeenCalledExactlyOnceWith(browser);
  expect(bridge.unregister).toHaveBeenCalledExactlyOnceWith(browser);
});
