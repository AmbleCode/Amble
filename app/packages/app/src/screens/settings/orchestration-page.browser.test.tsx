import React from "react";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";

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
    browserTools: { enabled: false },
    autoContextHandoff: false,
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
vi.mock("lucide-react-native", async () => {
  // The real package's react-native entry pulls react-native-svg's Flow sources, which the
  // browser runner cannot parse. Read the shared stand-in and take the web glyphs the page paints.
  const actual = await vi.importActual<Record<string, unknown>>(
    "../../../test-stubs/lucide-react-native",
  );
  const web = await import("lucide-react");
  return {
    ...actual,
    X: web.X,
    Monitor: web.Monitor,
    Network: web.Network,
    ArrowDownToLine: web.ArrowDownToLine,
    Check: web.Check,
  };
});

// A full stand-in: the real runtime imports modules that import it back, so loading it
// from inside its own mock never finishes.
vi.mock("@/runtime/host-runtime", () => ({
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
  getHostRuntimeConnectionStatusSince: () => null,
}));
vi.mock("@/runtime/host-features", () => ({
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
vi.mock("@/keyboard/keyboard-action-dispatcher-context", async () => {
  try {
    const { createKeyboardActionDispatcher } =
      await import("@/keyboard/keyboard-action-dispatcher");
    const dispatcher = createKeyboardActionDispatcher();
    return { useKeyboardActionDispatcher: () => dispatcher };
  } catch (error) {
    console.error("MOCK_FAIL keyboard-dispatcher", error);
    throw error;
  }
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
import { HostAmbleToolsSection } from "./amble-tools-page";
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

function ambleTools(focused = true, serverId = "host") {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <div style={pageStyle}>
        <PanelVisibilityProvider visible={focused}>
          <HostAmbleToolsSection serverId={serverId} />
        </PanelVisibilityProvider>
      </div>
    </QueryClientProvider>
  );
}

test("Amble tools exposes existing controls and links without enabling anything on open", async () => {
  await page.viewport(1280, 1000);
  render(ambleTools());
  await expect.element(page.getByTestId("autoContextHandoff-switch")).toBeVisible();
  await expect.element(page.getByTestId("metadata-generation-settings")).toBeVisible();
  // The rows above this section on Tools & prompts own these; they are not repeated here.
  for (const testID of [
    "orchestration-tools-switch",
    "host-page-browser-tools-switch",
    "host-agent-skills-card",
    "host-page-append-system-prompt-edit",
  ])
    expect(document.querySelector(`[data-testid="${testID}"]`)).toBeNull();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  for (const section of ["skills", "terminals"]) {
    await page.getByTestId(`amble-tools-open-${section}`).click();
    expect(router.push).toHaveBeenLastCalledWith(`/settings/hosts/host/${section}`);
  }
});

test("Amble tools owns the cross-computer access switches", async () => {
  await page.viewport(1280, 1200);
  render(ambleTools());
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

test("a permission link's row comes into view and takes focus on Tools & prompts", async () => {
  await page.viewport(1280, 700);
  requestSettingsReveal(permissionDestination("host", "orchestration").reveal);
  render(ambleTools());
  await waitFor(() => expect(getSettingsReveal()).toBeNull());
  const row = page.getByTestId("host-remote-access-orchestration").element();
  expect(row.contains(document.activeElement)).toBe(true);
  expect(row.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test("Amble tools reuses the host continuity switch and keeps metadata Manual draft on return", async () => {
  await page.viewport(1280, 1200);
  fixture.patchConfig.mockImplementation(async (patch) => ({ ...fixture.config, ...patch }));
  const view = render(ambleTools());
  await expect.element(page.getByTestId("autoContextHandoff-switch")).toBeVisible();
  await expect.element(page.getByTestId("metadata-generation-settings")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  await page.getByTestId("autoContextHandoff-switch").click();
  await waitFor(() =>
    expect(fixture.patchConfig).toHaveBeenCalledWith({ autoContextHandoff: true }),
  );
  fixture.patchConfig.mockClear();
  await page.getByRole("button", { name: "Manual", exact: true }).click();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  view.rerender(ambleTools(false));
  view.rerender(ambleTools());
  await expect.element(page.getByText("Model", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Automatic", exact: true }).click();
  await waitFor(() =>
    expect(fixture.patchConfig).toHaveBeenCalledWith({ metadataGeneration: { providers: [] } }),
  );
});

test("Amble tools retains continuity capability and offline gates", async () => {
  delete (fixture.config as Partial<typeof fixture.config>).autoContextHandoff;
  const view = render(ambleTools());
  expect(document.querySelector('[data-testid="autoContextHandoff-switch"]')).toBeNull();
  fixture.config.autoContextHandoff = false;
  fixture.connected = false;
  view.rerender(ambleTools());
  await expect.element(page.getByTestId("autoContextHandoff-switch")).toBeDisabled();
  await expect.element(page.getByTestId("amble-tools-metadata")).not.toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

test.each(["unfocus", "disconnect"])(
  "metadata closes its actual picker on %s and retains Manual",
  async (reason) => {
    await page.viewport(1280, 1200);
    const view = render(ambleTools());
    await page.getByRole("button", { name: "Manual", exact: true }).click();
    await page.getByRole("button", { name: /Select model/ }).click();
    await expect.element(page.getByTestId("combobox-desktop-container")).toBeVisible();
    fixture.connected = reason !== "disconnect";
    view.rerender(ambleTools(reason !== "unfocus"));
    await expect.element(page.getByTestId("combobox-desktop-container")).not.toBeInTheDocument();
    expect(fixture.patchConfig).not.toHaveBeenCalled();
    fixture.connected = true;
    view.rerender(ambleTools());
    await expect
      .element(page.getByRole("button", { name: "Manual", exact: true }))
      .toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: /Select model/ }).click();
    await expect.element(page.getByTestId("combobox-desktop-container")).toBeVisible();
  },
);

test("Amble tools explains offline and unknown computers without editing controls", async () => {
  fixture.connected = false;
  const view = render(ambleTools());
  await expect.element(page.getByTestId("amble-tools-offline")).toBeVisible();
  await page.getByTestId("amble-tools-open-skills").click();
  expect(router.push).toHaveBeenLastCalledWith("/settings/hosts/host/skills");
  view.rerender(ambleTools(true, "unknown-host"));
  expect(document.querySelector('[data-testid="amble-tools-settings-page"]')).toBeNull();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
});

for (const [width, scheme] of [
  [1280, "dark"],
  [390, "light"],
  [320, "dark"],
] as const) {
  test(`Amble tools stays readable at ${width}px in ${scheme}`, async () => {
    await page.viewport(width, 1100);
    fixture.compact = width <= 390;
    fixture.themeMode = scheme;
    document.body.style.backgroundColor = (
      scheme === "dark" ? darkTheme : lightTheme
    ).colors.surface0;
    render(ambleTools());
    await expect.element(page.getByTestId("host-remote-access-models")).toBeVisible();
    await expect.element(page.getByTestId("amble-tools-open-terminals")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../output/amble-tools-settings-20261016/${scheme}-${width}.png`,
      fullPage: true,
    });
  });
}
test("the tab composes editable orchestration, tools, skills and shared models", async () => {
  await open();
  await expect.element(page.getByRole("tab", { name: "Orchestration", exact: true })).toBeVisible();
  await expect.element(page.getByTestId("orchestration-enabled-switch")).toBeVisible();
  await expect.element(page.getByTestId("orchestration-tools-switch")).toBeVisible();
  await expect.element(page.getByTestId("host-page-append-system-prompt-edit")).toBeVisible();
  // Skills is its own tab; the orchestration tab keeps tools and prompts.
  await page.getByRole("tab", { name: "Skills", exact: true }).click();
  await expect.element(page.getByTestId("ai-agents-panel-skills")).toBeVisible();
  await page.getByRole("tab", { name: "Orchestration", exact: true }).click();
  expect(document.querySelector('[data-testid="remote-models-section"]')).toBeNull();
  await page.getByTestId("orchestration-nav-remote-agent").click();
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  expect(fixture.patchConfig).not.toHaveBeenCalled();
  await page.getByTestId("orchestration-nav-local").click();
  await page.getByTestId("orchestration-tools-switch").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({ mcp: { injectIntoAgents: false } });
});

test("model choices lead the task and cross-computer access links to Permissions", async () => {
  await open();
  const nodes = [
    page.getByTestId("orchestration-enabled-switch").element(),
    page.getByTestId("orchestration-clear-orchestrator").element(),
    page.getByTestId("orchestration-sub-agent-claude-opus-very-long-helper-model-name").element(),
    page.getByTestId("orchestration-worker-limit").element(),
    page.getByTestId("host-page-inject-mcp-card").element(),
    page.getByTestId("host-agent-skills-card").element(),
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
test("the instruction editor saves the text and Reset restores the current saved value", async () => {
  await open();
  await page.getByTestId("host-page-append-system-prompt-edit").click();
  const input = page.getByTestId("host-page-append-system-prompt-input");
  await input.fill("Delegate independent tasks, then review results.");
  await page.getByTestId("host-page-append-system-prompt-reset").click();
  await expect.element(input).toHaveValue(savedConfig.appendSystemPrompt);
  await input.fill("Delegate independent tasks, then review results.");
  await page.getByTestId("host-page-append-system-prompt-save").click();
  expect(fixture.patchConfig).toHaveBeenCalledWith({
    appendSystemPrompt: "Delegate independent tasks, then review results.",
  });
  await waitFor(() =>
    expect(
      document.querySelector('[data-testid="host-page-append-system-prompt-sheet"]'),
    ).toBeNull(),
  );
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

test("submenu search reveals the owner and retains instruction drafts", async () => {
  await open();
  await page.getByTestId("host-page-append-system-prompt-edit").click();
  await page
    .getByTestId("host-page-append-system-prompt-input")
    .fill("Preserve this draft between sections");
  requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "host",
    anchor: "orchestration-across-computers",
  });
  await expect.element(page.getByTestId("connected-computers-owner")).toBeVisible();
  await waitFor(() =>
    expect(
      document.querySelector('[data-testid="host-page-append-system-prompt-sheet"]'),
    ).toBeNull(),
  );
  requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "host",
    anchor: "remote-models-section",
  });
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  const remotePanel = page.getByTestId("remote-models-section").element();
  requestSettingsReveal({
    kind: "host-section",
    section: "orchestration",
    serverId: "host",
    anchor: "host-page-append-system-prompt-edit",
  });
  await expect
    .element(page.getByTestId("host-page-append-system-prompt-input"))
    .toHaveValue("Preserve this draft between sections");
  expect(page.getByTestId("remote-models-section").element()).toBe(remotePanel);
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
  await page.getByTestId("orchestration-clear-orchestrator").click();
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
test("a denied tools change shows the saved value and allows retry", async () => {
  fixture.patchConfig.mockRejectedValueOnce(new Error("permission denied"));
  await open();
  await page.getByTestId("orchestration-tools-switch").click();
  await expect
    .element(page.getByTestId("orchestration-tools-save-error"))
    .toHaveTextContent("Unable to save orchestration settings");
  await expect
    .element(page.getByTestId("orchestration-tools-switch"))
    .toHaveAttribute("aria-checked", "true");
  await page.getByTestId("orchestration-tools-switch").click();
  expect(fixture.patchConfig).toHaveBeenLastCalledWith({ mcp: { injectIntoAgents: false } });
});
test("tab changes and background configuration preserve the open instruction draft", async () => {
  const view = await open();
  await page.getByTestId("host-page-append-system-prompt-edit").click();
  await page
    .getByTestId("host-page-append-system-prompt-input")
    .fill("My unsaved orchestration instructions");
  fixture.config = { ...fixture.config, appendSystemPrompt: "Changed in the background" };
  view.rerender(
    <div style={pageStyle}>
      <HostAiAgentsPage serverId="host" initialTab="orchestration" />
    </div>,
  );
  await expect
    .element(page.getByTestId("host-page-append-system-prompt-input"))
    .toHaveValue("My unsaved orchestration instructions");
  // The sheet is a portal. Route-driven selection must hide it with its owner.
  view.rerender(
    <div style={pageStyle}>
      <HostAiAgentsPage serverId="host" initialTab="connections" />
    </div>,
  );
  await waitFor(() =>
    expect(
      document.querySelector('[data-testid="host-page-append-system-prompt-sheet"]'),
    ).toBeNull(),
  );
  await page.getByRole("tab", { name: "Orchestration", exact: true }).click();
  await expect
    .element(page.getByTestId("host-page-append-system-prompt-input"))
    .toHaveValue("My unsaved orchestration instructions");
});
test("a denied save retains the draft and offers an explicit retry", async () => {
  fixture.patchConfig.mockRejectedValueOnce(new Error("permission denied"));
  await open();
  await page.getByTestId("host-page-append-system-prompt-edit").click();
  await page
    .getByTestId("host-page-append-system-prompt-input")
    .fill("Keep this failed-save draft");
  await page.getByTestId("host-page-append-system-prompt-save").click();
  await expect.element(page.getByTestId("orchestration-prompt-save-error")).toBeVisible();
  await expect
    .element(page.getByTestId("host-page-append-system-prompt-input"))
    .toHaveValue("Keep this failed-save draft");
  await page.getByTestId("host-page-append-system-prompt-save").click();
  expect(fixture.patchConfig).toHaveBeenCalledTimes(2);
});
for (const scheme of ["light", "dark"] as const) {
  for (const width of [1280, 390, 320]) {
    test(`integrated Orchestration fits ${width}px in ${scheme}`, async () => {
      await open(width, scheme);
      await expect.element(page.getByTestId("orchestration-tools-switch")).toBeVisible();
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
      await page.getByTestId("orchestration-nav-local").click();
      await page.getByTestId("host-page-inject-mcp-card").screenshot({
        path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-tools.png`,
      });
      // The browser harness stubs the native compact sheet. Capture the real web
      // editor on desktop; compact panel reachability is verified above.
      if (width === 1280) {
        await page.getByTestId("host-page-append-system-prompt-edit").click();
        await expect
          .element(page.getByTestId("host-page-append-system-prompt-input"))
          .toBeVisible();
        await page
          .getByTestId("host-page-append-system-prompt-input")
          .fill("Delegate independent tasks and review each result before integrating.");
        await page.getByRole("dialog").screenshot({
          path: `../../../output/orchestration-sections-20261008/${scheme}-${width}-editor.png`,
        });
      }
    });
  }
}
test("offline retains each owner's recovery and hides editing actions", async () => {
  fixture.connected = false;
  await open(320, "dark");
  await expect.element(page.getByTestId("orchestration-unavailable")).toBeVisible();
  expect(document.querySelector('[data-testid="host-page-append-system-prompt-edit"]')).toBeNull();
  expect(document.querySelector('[data-testid="orchestration-tools-switch"]')).toBeNull();
  await page.getByTestId("orchestration-nav-remote-agent").click();
  await expect.element(page.getByTestId("remote-models-section")).toBeVisible();
  await page.getByTestId("orchestration-nav-cross-host").click();
  await expect
    .element(
      page.getByTestId("orchestration-across-computers").getByTestId("host-permissions-open"),
    )
    .toBeVisible();
});
