import React from "react";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useFocusEffect: () => undefined,
  useNavigation: () => ({}),
}));
// Exercise the shipped sharing section without importing the separate run-sheet graph.
vi.mock("@/features/models/remote-models", async () => {
  try {
    return await import("@/features/models/remote-models/section");
  } catch (error) {
    console.error("MOCK_FAIL remote-models", error);
    throw error;
  }
});
// Exercise the real continuity controls without the separate chat-notice route graph.
vi.mock("@/features/conversations/context-handoff", async () => {
  try {
    return await import("@/features/conversations/context-handoff/settings");
  } catch (error) {
    console.error("MOCK_FAIL context-handoff", error);
    throw error;
  }
});
vi.mock("@/features/models/local-models", async () => {
  try {
    return {
      groupLocalModelProviders: (await import("@/features/models/local-models/provider-groups"))
        .groupLocalModelProviders,
      LocalModelsSheet: () => null,
    };
  } catch (error) {
    console.error("MOCK_FAIL local-models", error);
    throw error;
  }
});
// Provider connection creation belongs to its own feature. This settings fixture
// exercises orchestration selection without mounting that feature's runtime graph.
vi.mock("@/features/connections/direct-provider-connections", async () => {
  try {
    return {
      ...(await import("@/features/connections/direct-provider-connections/automatic")),
      ...(await import("@/features/connections/direct-provider-connections/automatic/use-create-connection")),
      ...(await import("@/features/connections/direct-provider-connections/model-browser-groups")),
      // Pure source helpers the model section reads from the barrel.
      ...(await import("@/features/connections/direct-provider-connections/automatic/models")),
      ...(await import("@/features/connections/direct-provider-connections/key-sources")),
    };
  } catch (error) {
    console.error("MOCK_FAIL direct-provider-connections", error);
    throw error;
  }
});

const fixture = vi.hoisted(() => ({
  compact: false,
  guided: false,
  connected: true,
  supported: true,
  owner: true,
  themeMode: "light" as "light" | "dark",
  showConnectedComputersBoundary: true,
  config: {
    mcp: { injectIntoAgents: true },
    // COMPAT(agentReplyDelivery): absent on older hosts; set by reply-delivery tests.
    agentReplyDelivery: undefined as "steer" | "interrupt" | "queue" | undefined,
    browserTools: { enabled: false },
    autoContextHandoff: false,
    autoArchiveAfterMerge: false,
    metadataGeneration: { providers: [] as { provider: string; model?: string }[] },
    appendSystemPrompt: "Keep tasks scoped to the selected project.",
    features: {
      remoteAccess: { orchestration: { enabled: true, minimumRole: "developer" } },
    },
    orchestration: {
      enabled: true,
      orchestrator: { provider: "codex", model: "gpt-5.4-extremely-long-planning-model-name" },
      subAgents: [
        { provider: "codex", model: "gpt-5.4-mini-long-helper-name" },
        { provider: "claude", model: "opus-very-long-helper-model-name" },
      ],
    },
  },
  patchConfig: vi.fn(),
  client: {
    remoteModels: {
      getSelections: async () => ({ selections: [], sourceProviders: [] }),
    },
  },
  sessionState: {
    sessions: {
      host: {
        serverInfo: { permissions: ["daemon.manage"], features: { multitaskDispatch: true } },
      },
    },
  },
  providerEntries: [
    {
      provider: "codex",
      label: "Codex",
      status: "ready",
      enabled: true,
      models: [
        {
          provider: "codex",
          id: "gpt-5.4-extremely-long-planning-model-name",
          label: "GPT-5.4 Extremely Long Planning Model Name for Large Projects",
        },
        {
          provider: "codex",
          id: "gpt-5.4-mini-long-helper-name",
          label: "GPT-5.4 Mini Long Helper Model Name",
        },
      ],
    },
    {
      provider: "claude",
      label: "Claude",
      status: "ready",
      enabled: true,
      models: [
        {
          provider: "claude",
          id: "opus-very-long-helper-model-name",
          label: "Opus Very Long Helper Model Name",
        },
      ],
    },
  ],
}));

vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.themeMode === "dark" ? themes.darkTheme : themes.lightTheme);
  const lazy = (styles: unknown) =>
    new Proxy(
      {},
      {
        get: (_target, key) => (styles as (theme: unknown) => object)(theme())[key as never],
        has: (_target, key) => key in (styles as (theme: unknown) => object)(theme()),
        ownKeys: () => Reflect.ownKeys((styles as (theme: unknown) => object)(theme())),
        getOwnPropertyDescriptor: (_target, key) => ({
          ...Object.getOwnPropertyDescriptor((styles as (theme: unknown) => object)(theme()), key),
          configurable: true,
        }),
      },
    );
  return {
    useUnistyles: () => ({ theme: theme(), rt: {} }),
    UnistylesRuntime: { themeName: theme().colorScheme, setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) => (typeof styles === "function" ? lazy(styles) : styles),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});

// A full stand-in: the real runtime imports modules that import it back, so loading it
// from inside its own mock never finishes.
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({ acquireDirectoryDemand: () => () => undefined }),
  isHostRuntimeConnected: () => fixture.connected,
  useHosts: () => [
    { serverId: "host", label: "Robinson's very long computer name for shared work" },
  ],
  useHostProfile: (serverId: string) => ({ serverId, label: "Host" }),
  useHostMutations: () => ({}),
  useHostRegistryLoaded: () => true,
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeConnectionStatus: () => (fixture.connected ? "online" : "offline"),
  useHostRuntimeConnectionStatuses: () =>
    new Map([["host", fixture.connected ? "online" : "offline"]]),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  isHostRuntimeDirectoryLoading: () => false,
  getHostRuntimeConnectionStatusSince: () => null,
}));
vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: (_serverId: string, feature: string) =>
    feature !== "modelLending" && fixture.supported,
  useHostFeatureMap: () => new Map(),
  useHostFeatureAvailabilityMap: () => new Map(),
  hostSupportsFeature: (_serverInfo: unknown, feature: string) =>
    feature !== "modelLending" && fixture.supported,
}));
// The app shell provides these; the settings pages under test only need them to exist.
vi.mock("@/contexts/toast-api-context", () => {
  const toast = { show: vi.fn(), copied: vi.fn(), error: vi.fn() };
  return {
    useToast: () => toast,
    useOptionalToast: () => toast,
    ToastApiProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});
vi.mock("@/window-layout/window-safe-area", () => ({
  useWindowSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  WindowSafeArea: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/stores/session-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/stores/session-store")>();
  return {
    ...actual,
    useSessionStore: Object.assign(
      (selector: (state: unknown) => unknown) => selector(fixture.sessionState),
      { getState: () => ({ sessions: {} }), subscribe: () => () => undefined },
    ),
    normalizeWorkspaceDescriptor: (descriptor: unknown) => descriptor,
    selectAgentTurnPresentation: () => undefined,
    toDaemonServerInfo: (info: unknown) => info,
  };
});
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: fixture.config,
    isLoading: false,
    patchConfig: fixture.patchConfig,
  }),
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: fixture.providerEntries }),
  useProvidersSnapshot: () => ({
    entries: fixture.providerEntries,
    isLoading: false,
    isFetching: false,
    isRefreshing: false,
    refetchIfStale: vi.fn(),
    refresh: vi.fn(async () => undefined),
  }),
}));
vi.mock("@/features/remote-routes/host-remote-access-policy/viewer-grants", () => ({
  ViewerDesktopGrants: () => null,
}));
vi.mock("@/features/cross-host/cross-host-orchestration", async () => {
  try {
    const reactModule = await import("react");
    return {
      CrossHostOrchestrationSubsection: ({ disabled }: { disabled: boolean }) =>
        fixture.showConnectedComputersBoundary
          ? reactModule.createElement(
              "div",
              { "data-testid": "connected-computers-owner", "data-disabled": String(disabled) },
              "Connected computers and Run a task",
            )
          : null,
    };
  } catch (error) {
    console.error("MOCK_FAIL cross-host", error);
    throw error;
  }
});
vi.mock("react-i18next", async () => {
  try {
    const actual = await vi.importActual<Record<string, unknown>>("react-i18next");
    const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
    return {
      ...actual,
      useTranslation: () => ({
        t: (key: string, values?: Record<string, string>) => {
          const value = key
            .split(".")
            .reduce<unknown>(
              (node, part) =>
                node && typeof node === "object"
                  ? (node as Record<string, unknown>)[part]
                  : undefined,
              en,
            );
          if (typeof value !== "string") return values?.defaultValue ?? key;
          return value.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => values?.[name] ?? "");
        },
      }),
    };
  } catch (error) {
    console.error("MOCK_FAIL react-i18next", error);
    throw error;
  }
});

vi.mock("@/constants/layout", async () => {
  try {
    return {
      ...(await vi.importActual<typeof import("@/constants/layout")>("@/constants/layout")),
      useIsCompactFormFactor: () => fixture.compact,
    };
  } catch (error) {
    console.error("MOCK_FAIL constants-layout", error);
    throw error;
  }
});
vi.mock("@/agent-skills/use-agent-skills", () => ({
  useAgentSkills: () => ({
    connected: fixture.connected,
    supported: fixture.supported,
    refresh: vi.fn(),
    status: {
      state: "up-to-date",
      ops: [],
      available: ["lyre", "amble-advisor"],
      selection: { mode: "all" },
    },
    isWorking: false,
    reconcile: vi.fn(),
    uninstall: vi.fn(),
    saveSelection: vi.fn(),
  }),
}));
vi.mock("expo-router/react-navigation", () => ({
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
}));
vi.mock("./host-page", () => {
  return {
    HostAgentRuntimeSection: () => null,
    HostAiConnectionsPage: () => <div>Model connections</div>,
    HostAgentSoftwarePage: () => <div>Agent software</div>,
    HostAgentSkillsPage: () => <div>Skill catalog</div>,
    HostToolsPage: () => <div>MCP tools</div>,
    HostDevicesPage: () => <div>Devices</div>,
    HostRoutingPage: () => <div>Routing</div>,
    HostProvidersPage: () => <div>Providers</div>,
    HostUsagePage: () => <div>Usage</div>,
  };
});
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import { HostAiAgentsPage } from "./ai-agents-page";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { ContextHandoffSettings } from "@/features/conversations/context-handoff";
import { ComputerAccessSection } from "./computer-access-section";
import { HostPermissionsPage } from "./permissions-page";
import { HostWorkspacesPage } from "./workspaces-page";
import { clearSettingsReveal, getSettingsReveal, requestSettingsReveal } from "./settings-reveal";
import { permissionDestination } from "@/features/safety/permissions-settings";

const pageStyle = { maxWidth: 720, margin: "0 auto", padding: 16 };
const savedConfig = structuredClone(fixture.config);
beforeEach(() => {
  fixture.patchConfig.mockReset().mockImplementation(async () => structuredClone(fixture.config));
  fixture.config = structuredClone(savedConfig);
  fixture.compact = false;
  fixture.guided = false;
  fixture.connected = true;
});
afterEach(() => {
  cleanup();
  clearSettingsReveal();
  document.body.style.backgroundColor = "";
});
async function open(width = 1280, scheme: "light" | "dark" = "light") {
  await page.viewport(width, 900);
  fixture.compact = width <= 390;
  fixture.themeMode = scheme;
  document.body.style.backgroundColor = (
    scheme === "dark" ? darkTheme : lightTheme
  ).colors.surface0;
  return render(
    <div style={pageStyle}>
      <HostAiAgentsPage serverId="host" initialTab="orchestration" />
    </div>,
  );
}

function panel(children: React.ReactNode, focused = true) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <div style={pageStyle}>
        <PanelVisibilityProvider visible={focused}>{children}</PanelVisibilityProvider>
      </div>
    </QueryClientProvider>
  );
}
const permissions = (focused = true, serverId = "host") =>
  panel(<HostPermissionsPage serverId={serverId} />, focused);
const access = () => panel(<ComputerAccessSection serverId="host" />);
const workspaces = (focused = true, serverId = "host") =>
  panel(<HostWorkspacesPage serverId={serverId} />, focused);

test("Permissions and Workspaces expose their controls without enabling anything on open", async () => {
  await page.viewport(1280, 1000);
  const view = render(permissions());
  await expect.element(page.getByTestId("host-permissions-page")).toBeVisible();
  view.rerender(workspaces());
  await expect.element(page.getByTestId("metadata-generation-settings")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("Permissions links to the Bot permissions instead of showing them", async () => {
  await page.viewport(1280, 1200);
  render(permissions());
  await expect.element(page.getByTestId("permissions-open-bot-settings")).toBeVisible();
  for (const id of ["bot-takeover-setting", "computer-use-bots"])
    expect(document.querySelector(`[data-testid="${id}"]`)).toBeNull();
});

test("Devices owns the cross-computer access switches, not Permissions", async () => {
  await page.viewport(1280, 1200);
  const view = render(permissions());
  await expect.element(page.getByTestId("host-permissions-page")).toBeVisible();
  expect(document.querySelector('[data-testid^="host-remote-access-"]')).toBeNull();
  view.rerender(access());
  for (const capability of ["models", "orchestration", "files"])
    await expect
      .element(page.getByTestId(`host-remote-access-enabled-${capability}`))
      .toBeVisible();
  for (const capability of ["desktop", "desktopControl", "shareApp", "publish"])
    expect(
      document.querySelector(`[data-testid="host-remote-access-enabled-${capability}"]`),
    ).toBeNull();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("a permission link's row comes into view and takes focus on Devices", async () => {
  await page.viewport(1280, 700);
  requestSettingsReveal(permissionDestination("host", "orchestration").reveal);
  render(access());
  await waitFor(() => expect(getSettingsReveal()).toBeNull());
  const row = page.getByTestId("host-remote-access-orchestration").element();
  expect(row.contains(document.activeElement)).toBe(true);
  expect(row.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("Workspaces keeps the metadata Manual draft on return", async () => {
  await page.viewport(1280, 1200);
  fixture.patchConfig.mockImplementation(async (patch) => ({ ...fixture.config, ...patch }));
  const view = render(workspaces());
  await page.getByRole("button", { name: "Manual", exact: true }).click();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  view.rerender(workspaces(false));
  view.rerender(workspaces());
  await expect.element(page.getByText("Model", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Automatic", exact: true }).click();
  await waitFor(() =>
    expect(fixture.patchConfig).toHaveBeenCalledWith({ metadataGeneration: { providers: [] } }),
  );
});

test("Workspaces saves the archive-after-merge switch", async () => {
  fixture.patchConfig.mockImplementation(async (patch) => ({ ...fixture.config, ...patch }));
  render(workspaces());
  await page.getByTestId("host-page-auto-archive-merged-workspaces-switch").click();
  await waitFor(() =>
    expect(fixture.patchConfig).toHaveBeenCalledWith({ autoArchiveAfterMerge: true }),
  );
});

test("the continuity switch retains its capability and offline gates", async () => {
  const limits = () => panel(<ContextHandoffSettings serverId="host" />);
  delete (fixture.config as Partial<typeof fixture.config>).autoContextHandoff;
  const view = render(limits());
  expect(document.querySelector('[data-testid="autoContextHandoff-switch"]')).toBeNull();
  fixture.config.autoContextHandoff = false;
  fixture.connected = false;
  view.rerender(limits());
  await expect.element(page.getByTestId("autoContextHandoff-switch")).toBeDisabled();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test.each(["unfocus", "disconnect"])(
  "metadata closes its actual picker on %s and retains Manual",
  async (reason) => {
    await page.viewport(1280, 1200);
    const view = render(workspaces());
    await page.getByRole("button", { name: "Manual", exact: true }).click();
    await page.getByRole("button", { name: /Select model/ }).click();
    await expect.element(page.getByTestId("combobox-desktop-container")).toBeVisible();
    fixture.connected = reason !== "disconnect";
    view.rerender(workspaces(reason !== "unfocus"));
    await expect.element(page.getByTestId("combobox-desktop-container")).not.toBeInTheDocument();
    expect(fixture.patchConfig).not.toHaveBeenCalled();
    fixture.connected = true;
    view.rerender(workspaces());
    await expect
      .element(page.getByRole("button", { name: "Manual", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: /Select model/ }).click();
    await expect.element(page.getByTestId("combobox-desktop-container")).toBeVisible();
  },
);

test("Workspaces explains offline, and unknown computers render no controls", async () => {
  fixture.connected = false;
  const view = render(workspaces());
  await expect.element(page.getByTestId("host-workspaces-offline")).toBeVisible();
  view.rerender(workspaces(true, "unknown-host"));
  expect(document.querySelector('[data-testid="host-workspaces-page"]')).toBeNull();
  view.rerender(permissions(true, "unknown-host"));
  expect(document.querySelector('[data-testid="host-permissions-page"]')).toBeNull();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

for (const [width, scheme] of [
  [1280, "dark"],
  [390, "light"],
  [320, "dark"],
] as const) {
  test(`Permissions stays readable at ${width}px in ${scheme}`, async () => {
    await page.viewport(width, 1100);
    fixture.compact = width <= 390;
    fixture.themeMode = scheme;
    document.body.style.backgroundColor = (
      scheme === "dark" ? darkTheme : lightTheme
    ).colors.surface0;
    render(permissions());
    await expect.element(page.getByTestId("permissions-open-bot-settings")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../output/permissions-settings-029/${scheme}-${width}.png`,
      fullPage: true,
    });
  });
}
test("the tab composes editable orchestration and shared models", async () => {
  await open();
  await expect.element(page.getByRole("tab", { name: "Orchestration", exact: true })).toBeVisible();
  await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
  // Tools and instructions are owned once on Tools & prompts; this tab keeps orchestration.
  expect(document.querySelector('[data-testid="host-page-tools-row"]')).toBeNull();
  expect(document.querySelector('[data-testid="host-page-append-system-prompt-edit"]')).toBeNull();
  // Skills has its own tab and its own suite (`agent-skills/catalog.browser.test.tsx`); this page's
  // tab composition is covered here by orchestration and shared models.
  expect(document.querySelector('[data-testid="remote-models-section"]')).toBeNull();
  await page.getByTestId("orchestration-nav-remote-agent").click();
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  await page.getByTestId("orchestration-nav-local").click();
  await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
});

test("model choices lead the task and cross-computer access links to Devices", async () => {
  await open();
  const nodes = [
    page.getByTestId("orchestration-enabled-switch").element(),
    page.getByTestId("orchestration-sub-agent-claude-opus-very-long-helper-model-name").element(),
    page.getByTestId("orchestration-worker-limit").element(),
  ];
  for (let index = 1; index < nodes.length; index++) {
    expect(
      nodes[index - 1].compareDocumentPosition(nodes[index]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  }
  await page.getByTestId("orchestration-nav-cross-host").click();
  await expect.element(page.getByTestId("connected-computers-owner")).toBeVisible();
  await expect.element(page.getByTestId("host-permissions-open")).toBeVisible();
  expect(
    document.querySelectorAll('[data-testid="host-remote-access-enabled-orchestration"]'),
  ).toHaveLength(0);
});

test("inbound policy keeps its save error across disconnect and reconnect", async () => {
  fixture.patchConfig.mockRejectedValueOnce(new Error("permission denied"));
  const policy = () => (
    <HostRemoteAccessPolicy
      serverId="host"
      hostLabel="My computer"
      capabilities={["orchestration"]}
      variant="orchestration"
    />
  );
  const view = render(<div style={pageStyle}>{policy()}</div>);
  await page.getByTestId("host-remote-access-enabled-orchestration").click();
  const errorText = "Could not save cross-computer tasks access. Reconnect and try again.";
  await expect.element(page.getByText(errorText, { exact: true })).toBeVisible();
  fixture.connected = false;
  view.rerender(<div style={pageStyle}>{policy()}</div>);
  await expect.element(page.getByText("Cross-computer tasks", { exact: true })).toBeVisible();
  await expect.element(page.getByText(errorText, { exact: true })).toBeVisible();
  fixture.connected = true;
  view.rerender(<div style={pageStyle}>{policy()}</div>);
  await expect.element(page.getByText(errorText, { exact: true })).toBeVisible();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    features: { remoteAccess: { orchestration: { enabled: false, minimumRole: "owner" } } },
  });
});
test("submenu search reveals the owning section", async () => {
  await open();
  requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "host",
    anchor: "orchestration-across-computers",
  });
  await expect.element(page.getByTestId("connected-computers-owner")).toBeVisible();
  requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "host",
    anchor: "remote-models-section",
  });
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("submenu keyboard navigation selects and focuses the matching card", async () => {
  await open();
  await page.getByTestId("orchestration-nav-local").click();
  fireEvent.keyDown(page.getByTestId("orchestration-nav-local").element(), { key: "ArrowRight" });
  await expect
    .element(page.getByTestId("orchestration-nav-cross-host"))
    .toHaveAttribute("aria-selected", "true");
  await expect.element(page.getByTestId("orchestration-nav-cross-host")).toHaveFocus();
  fireEvent.keyDown(page.getByTestId("orchestration-nav-cross-host").element(), { key: "End" });
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  fireEvent.keyDown(page.getByTestId("orchestration-nav-remote-agent").element(), {
    key: "ArrowRight",
  });
  await expect.element(page.getByTestId("orchestration-nav-local")).toHaveFocus();
  await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("cross-computer actions retain the model settings save lock", async () => {
  let finish: ((value: typeof fixture.config) => void) | undefined;
  fixture.patchConfig.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await open();
  await page.getByTestId("orchestration-enabled-switch").click();
  await page.getByTestId("orchestration-nav-cross-host").click();
  await expect
    .element(page.getByTestId("connected-computers-owner"))
    .toHaveAttribute("data-disabled", "true");
  finish!(structuredClone(fixture.config));
  await expect
    .element(page.getByTestId("connected-computers-owner"))
    .toHaveAttribute("data-disabled", "false");
  expect(fixture.patchConfig).toHaveBeenCalledTimes(1);
});

test("an inactive page leaves search pending until its host and route are active", async () => {
  const view = await open();
  view.rerender(
    <div style={pageStyle}>
      <HostAiAgentsPage serverId="host" focused={false} initialTab="orchestration" />
    </div>,
  );
  const pending = requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "host",
    anchor: "remote-models-section",
  });
  fireEvent.click(page.getByTestId("orchestration-nav-cross-host").element());
  expect(getSettingsReveal()?.id).toBe(pending.id);
  expect(document.querySelector('[data-testid="remote-models-section"]')).toBeNull();
  view.rerender(
    <div style={pageStyle}>
      <HostAiAgentsPage serverId="host" focused initialTab="orchestration" />
    </div>,
  );
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "another-host",
    anchor: "orchestration-across-computers",
  });
  await expect
    .element(page.getByTestId("orchestration-nav-remote-agent"))
    .toHaveAttribute("aria-selected", "true");
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});
test("a change to the subagent reply setting keeps its section mounted", async () => {
  fixture.config.agentReplyDelivery = "steer";
  await open();
  fireEvent.click(page.getByTestId("orchestration-nav-cross-host").element());
  await expect.element(page.getByTestId("connected-computers-owner")).toBeVisible();
  fireEvent.click(page.getByTestId("orchestration-nav-local").element());
  await expect.element(page.getByTestId("agent-reply-delivery-card")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});
for (const scheme of ["light", "dark"] as const) {
  for (const width of [1280, 390, 320]) {
    test(`integrated Orchestration fits ${width}px in ${scheme}`, async () => {
      await open(width, scheme);
      await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
      await page.screenshot({
        path: `../../../output/orchestration-sections-20261008/${scheme}-${width}.png`,
        fullPage: false,
      });
      if (width === 1280) {
        await page.getByRole("tablist", { name: "Choose a section" }).screenshot({
          path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-tabs.png`,
        });
      } else {
        await page.getByTestId("ai-agents-page-chooser").screenshot({
          path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-chooser.png`,
        });
      }
      await page.getByTestId("orchestration-card").screenshot({
        path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-models.png`,
      });
      await page.getByTestId("orchestration-section-picker").screenshot({
        path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-navigation.png`,
      });
      await page.getByTestId("orchestration-nav-remote-agent").click();
      page.getByTestId("remote-models-section").element().scrollIntoView({ block: "end" });
      await page.getByTestId("remote-models-section").screenshot({
        path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-tools-models.png`,
      });
      await page.getByTestId("orchestration-nav-cross-host").click();
      await page.getByTestId("orchestration-across-computers").screenshot({
        path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-across.png`,
      });
    });
  }
}
test("offline retains each owner's recovery", async () => {
  fixture.connected = false;
  await open(320, "dark");
  await expect.element(page.getByTestId("orchestration-unavailable")).toBeVisible();
  await page.getByTestId("orchestration-nav-remote-agent").click();
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  await page.getByTestId("orchestration-nav-cross-host").click();
  await expect
    .element(
      page.getByTestId("orchestration-across-computers").getByTestId("host-permissions-open"),
    )
    .toBeVisible();
});
