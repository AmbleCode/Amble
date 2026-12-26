import React, { act, useCallback } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import type { Dot, BotsComputerBinding } from "../model";
import { BotsComputerSettings } from "./computer-settings";

// Keep the actual panel, controller, RPC adapter, controls and retained sheet.
// Only the existing host/navigation owners and native styling are fixtures.
const runtime = vi.hoisted(() => ({
  clients: new Map<string, unknown>(),
  hosts: [{ serverId: "host-a" }, { serverId: "host-b" }],
  push: vi.fn(),
  location: null as { kind: "local" | "cloud" } | null,
}));
const computerSheetHeader = { title: "Computer regression" };
vi.mock("@/features/agent-session/execution-location/use-execution-location", () => ({
  useExecutionLocation: () => runtime.location,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => undefined,
  useHostRuntimeConnectionStatus: () => "online",
  useHosts: () => runtime.hosts,
  useHostRuntimeConnectionStatuses: () =>
    new Map(runtime.hosts.map((host) => [host.serverId, true])),
  isHostRuntimeConnected: () => true,
  useHostRuntimeClient: (serverId: string) => runtime.clients.get(serverId) ?? null,
  useHostRuntimeIsConnected: () => true,
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({ connected: true }),
    getClient: (serverId: string) => runtime.clients.get(serverId),
  }),
}));
vi.mock("@/stores/session-store", () => {
  const getState = () => ({
    sessions: Object.fromEntries(
      runtime.hosts.map(({ serverId }) => [
        serverId,
        {
          serverInfo: {
            features: { streamWholeDesktop: true, streamRemoteApp: true },
            capabilities: { terminals: { enabled: true } },
          },
        },
      ]),
    ),
  });
  return {
    selectAgentTimelineState: () => undefined,
    getSessionAgentBase: () => undefined,
    useSessionStore: Object.assign(
      (select: (s: ReturnType<typeof getState>) => unknown) => select(getState()),
      { getState },
    ),
  };
});
vi.mock("expo-router", () => ({ router: { push: runtime.push } }));
vi.mock("@/types/host-connection", () => ({
  isLoopbackDirectTcpConnection: () => undefined,
  normalizeHostLabel: () => undefined,
  hostConnectionUri: () => undefined,
  resolveHostDisplayName: () => undefined,
  hostDisplayName: (host: { serverId: string }) => host.serverId,
}));
vi.mock("@/constants/platform", () => ({
  isWeb: true,
  isNative: false,
  isDev: false,
  getIsElectron: () => true,
  getIsElectronMac: () => false,
}));
vi.mock("@/desktop/browser/store", () => ({
  createWorkspaceBrowser: () => undefined,
  resolveBrowserRoutingMode: () => undefined,
  useBrowserStore: {
    persist: { hasHydrated: () => true },
    getState: () => ({ browsersById: { browser: { title: "Browser" } } }),
  },
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  FOCUSED_PANE_PLACEMENT: { mode: "focused" },
  collectAllPanes: () => undefined,
  findPaneContainingTab: () => undefined,
  createWorkspaceLayoutWithExplorerSidebar: () => undefined,
  selectIsExplorerSidebarVisible: () => undefined,
  selectExplorerSidebarPaneId: () => undefined,
  findPaneById: () => undefined,
  collectAllTabs: () => undefined,
  canDismissPaneInLayout: () => undefined,
  useWorkspaceLayoutStore: {
    persist: { hasHydrated: () => true },
    getState: () => ({
      getWorkspaceTabs: () => [{ target: { kind: "browser", browserId: "browser" } }],
    }),
  },
}));
vi.mock("react-i18next", async () => {
  const { botsComputerPaneResources } =
    await import("../../../../i18n/resources/bots-computer-pane");
  // Catalog keys resolve to the English text, as the app shows it.
  const text = (key: string) =>
    key
      .split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], {
        botsComputerPane: botsComputerPaneResources.en,
      });
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string, values: Record<string, string> = {}) => {
        if (key === "common.actions.close") return "Close";
        const resolved = typeof text(key) === "string" ? (text(key) as string) : key;
        return resolved.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name]);
      },
    }),
  };
});
vi.mock("react-native-svg", async () => {
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
    "LinearGradient",
    "RadialGradient",
    "Stop",
    "SvgXml",
  ].map((name) => {
    const tag = name === "ClipPath" ? "clipPath" : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  return { ...components, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme: lightTheme, rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      create: (
        styles: Record<string, unknown> | ((theme: typeof lightTheme) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(lightTheme)[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: typeof lightTheme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: typeof lightTheme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});

const noChats: never[] = [];
const getNoChats = () => noChats;
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const bindingFor = (serverId: string): BotsComputerBinding => ({
  serverId,
  workspaceId: `${serverId}-workspace`,
  source: { kind: "device-browser", browserId: "browser" },
});
const directory = (serverId: string, label: string) => ({
  entries: [
    {
      id: `${serverId}-workspace`,
      name: `${label} workspace`,
      projectDisplayName: `${label} project`,
      internal: false,
      archivingAt: null,
    },
  ],
  pageInfo: { hasMore: false, nextCursor: null },
});
const scenarios = (["refresh", "open"] as const).flatMap((operation) =>
  (["same-key", "host-switch"] as const).flatMap((selection) =>
    (["resolve", "reject"] as const).map((completion) => ({ operation, selection, completion })),
  ),
);

test.each(scenarios)(
  "retained computer $operation ignores old $completion after $selection hide/reopen and recovers",
  async ({ operation, selection, completion }) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(1440, 1000);
    runtime.push.mockClear();
    runtime.clients.clear();
    const oldDirectory = deferred<ReturnType<typeof directory>>();
    const oldEntered = deferred<void>();
    const freshDirectory = deferred<ReturnType<typeof directory>>();
    const freshEntered = deferred<void>();
    // Reads run by themselves, so an "open" starts from a computer that has already answered.
    let phase: "old" | "fresh" | "recovered" = operation === "refresh" ? "old" : "recovered";
    const makeClient = (serverId: string) => ({
      getLastServerInfoMessage: () => ({ features: {} }),
      fetchWorkspaces: vi.fn(async () => {
        if (phase === "old") {
          oldEntered.resolve(undefined);
          return oldDirectory.promise;
        }
        if (phase === "fresh") {
          freshEntered.resolve(undefined);
          return freshDirectory.promise;
        }
        return directory(serverId, "Fresh");
      }),
      getDesktopStatus: vi.fn(async () => ({ availability: { available: false } })),
      listStreamApps: vi.fn(async () => ({ sources: [] })),
      listTerminals: vi.fn(async () => ({ terminals: [] })),
    });
    const clientA = makeClient("host-a");
    const clientB = makeClient("host-b");
    runtime.clients.set("host-a", clientA);
    runtime.clients.set("host-b", clientB);
    const readCounts = () =>
      [clientA, clientB].flatMap((client) => [
        client.fetchWorkspaces.mock.calls.length,
        client.getDesktopStatus.mock.calls.length,
        client.listStreamApps.mock.calls.length,
        client.listTerminals.mock.calls.length,
      ]);
    let dot: Dot = {
      id: "specialist",
      name: "Specialist",
      instructions: "",
      spaceId: null,
      computerBinding: bindingFor("host-a"),
    };
    const save = vi.fn(async () => undefined);
    const close = vi.fn();
    const openCompanion = vi.fn();
    const changed = vi.fn();
    function Fixture({ visible }: { visible: boolean }) {
      const getCurrentDot = useCallback(() => dot, []);
      return (
        <AdaptiveModalSheet
          keepMounted
          visible={visible}
          onClose={close}
          header={computerSheetHeader}
        >
          <BotsComputerSettings
            dot={getCurrentDot()}
            getDot={getCurrentDot}
            chats={noChats}
            getChats={getNoChats}
            save={save}
            onChange={changed}
            onClose={close}
            onOpenCompanion={openCompanion}
          />
        </AdaptiveModalSheet>
      );
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRegistriesRoot(container);
    const openButton = () =>
      page.getByRole("button", { name: "Open Amble browser on this device", exact: true });
    const settleOld = async () => {
      await act(async () => {
        if (completion === "reject") oldDirectory.reject(new Error("Private old RPC failure"));
        else oldDirectory.resolve(directory("host-a", "Old result"));
        await Promise.allSettled([oldDirectory.promise]);
      });
    };
    try {
      await act(async () => root.render(<Fixture visible />));
      const retained = document.querySelector('[data-testid="bot-computer-panel"]');
      expect(retained).not.toBeNull();
      if (operation === "open") {
        await expect.element(openButton()).toBeEnabled();
        phase = "old";
        await openButton().click();
      }
      await oldEntered.promise;
      await expect.element(openButton()).toBeDisabled();
      await act(async () => root.render(<Fixture visible={false} />));
      expect(document.querySelector('[data-testid="bot-computer-panel"]')).toBe(retained);
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      const hiddenCounts = readCounts();
      if (selection === "host-switch") dot = { ...dot, computerBinding: bindingFor("host-b") };
      await act(async () => root.render(<Fixture visible={false} />));
      expect(readCounts()).toEqual(hiddenCounts);
      // Reopening reads again while the obsolete response is still out; no action is replayed.
      phase = "fresh";
      await act(async () => root.render(<Fixture visible />));
      expect(document.querySelector('[data-testid="bot-computer-panel"]')).toBe(retained);
      const selectedHost = selection === "host-switch" ? "host-b" : "host-a";

      await freshEntered.promise;
      await expect.element(openButton()).toBeDisabled();
      const beforeOldCompletion = readCounts();
      await settleOld();
      expect(readCounts()).toEqual(beforeOldCompletion);
      expect(runtime.push).not.toHaveBeenCalled();
      expect(openCompanion).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(document.querySelector('[role="alert"]')).toBeNull();
      expect(retained!.textContent).not.toContain("Old result");
      expect(retained!.textContent).not.toContain("Private old RPC failure");
      expect(retained!.textContent).not.toContain("BOT_COMPUTER_TARGET_CHANGED");

      phase = "recovered";
      await act(async () => freshDirectory.resolve(directory(selectedHost, "Fresh")));
      await expect.element(openButton()).toBeEnabled();
      expect(retained!.textContent).toContain("Fresh project");
      const shots = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
      if (
        shots &&
        operation === "refresh" &&
        selection === "same-key" &&
        completion === "resolve"
      ) {
        for (const [name, width] of [
          ["wide", 1440],
          ["compact", 390],
        ] as const) {
          await page.viewport(width, 1000);
          await page.screenshot({ path: `${shots}/computer-settings-${name}.png` });
        }
        await page.viewport(1440, 1000);
      }
      expect(retained!.textContent).toContain("Amble browser on this device · Browser");
      expect(document.querySelector('[role="alert"]')).toBeNull();
      expect(runtime.push).not.toHaveBeenCalled();
      // Current failures must still be visible; fencing cannot just hide all errors.
      save.mockRejectedValueOnce(new Error("DOTS_SAVE_REQUIRED"));
      await openButton().click();
      await expect.element(page.getByRole("alert")).toHaveTextContent("Not saved yet");
      expect(openCompanion).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      await expect.element(openButton()).toBeEnabled();
      await openButton().click();
      await expect.poll(() => openCompanion.mock.calls.length).toBe(1);
      expect(openCompanion).toHaveBeenCalledWith({ kind: "computer", tab: "screen" });
      expect(runtime.push).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledOnce();
      expect(changed).not.toHaveBeenCalled();
      expect(save).toHaveBeenCalledTimes(operation === "open" ? 3 : 2);
      expect(document.querySelector('[role="alert"]')).toBeNull();
    } finally {
      // Release fixture promises even if an earlier assertion fails; no RPC is replayed.
      oldDirectory.resolve(directory("host-a", "Old result"));
      freshDirectory.resolve(directory(dot.computerBinding!.serverId, "Fresh"));
      await act(async () => root.unmount());
      container.remove();
      runtime.clients.clear();
      vi.unstubAllGlobals();
    }
  },
);

test.each([
  { kind: "local" as const, rows: 0 },
  { kind: "cloud" as const, rows: 1 },
])("offers moving back to this computer only from the cloud ($kind)", async ({ kind, rows }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  runtime.location = { kind };
  runtime.clients.clear();
  const dot: Dot = {
    id: "specialist",
    name: "Specialist",
    instructions: "",
    spaceId: null,
    computerBinding: bindingFor("host-a"),
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsComputerSettings
          dot={dot}
          getDot={() => dot}
          chats={noChats}
          getChats={getNoChats}
          save={async () => undefined}
          onChange={() => undefined}
          onClose={() => undefined}
        />,
      ),
    );
    expect(container.querySelectorAll('[data-testid="bot-computer-remote-desktop"]')).toHaveLength(
      rows,
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
    runtime.location = null;
  }
});

test("a tab saved on another device opens the Bot's screen instead of failing", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  runtime.location = null;
  runtime.clients.clear();
  runtime.clients.set("host-a", {
    getLastServerInfoMessage: () => ({ features: { botLiveBrowser: true } }),
    fetchWorkspaces: async () => directory("host-a", "Main PC"),
    getDesktopStatus: async () => ({ availability: { available: false } }),
    listStreamApps: async () => ({ sources: [] }),
  });
  const dot: Dot = {
    id: "specialist",
    name: "Specialist",
    instructions: "",
    spaceId: null,
    computerBinding: {
      ...bindingFor("host-a"),
      source: { kind: "device-browser", browserId: "tab-on-main-pc" },
    },
  };
  const openCompanion = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        <BotsComputerSettings
          dot={dot}
          getDot={() => dot}
          chats={noChats}
          getChats={getNoChats}
          save={async () => undefined}
          onChange={() => undefined}
          onClose={() => undefined}
          onOpenCompanion={openCompanion}
        />,
      ),
    );
    const open = page.getByRole("button", { name: "Open the Bot’s screen" });
    await expect.element(open).toBeEnabled();
    expect(container.textContent).toContain("Not open on this device");
    expect(container.textContent).not.toContain("Browser unavailable");
    const shots = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
    if (shots) {
      await page.viewport(420, 900);
      await page.screenshot({ path: `${shots}/takeover-settings-other-device.png` });
    }
    await open.click();
    await expect.poll(() => openCompanion.mock.calls.length).toBe(1);
    expect(openCompanion).toHaveBeenCalledWith({ kind: "computer", tab: "screen" });
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    runtime.clients.clear();
    vi.unstubAllGlobals();
  }
});
