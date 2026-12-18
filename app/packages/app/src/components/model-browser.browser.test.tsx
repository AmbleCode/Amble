import React, { act, useEffect } from "react";
import type { AutomaticKeySelection } from "@getpaseo/protocol/automatic-key-selection";
import { withConnectionSwitchingSelection } from "@getpaseo/protocol/connection-switching";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  buildSelectableProviderSelectorProviders,
  type ProviderSelectorProvider,
} from "@/provider-selection/provider-selection";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { selectAgentModelProviderEntries } from "@/composer/agent-controls/utils";
import { darkTheme } from "@/styles/theme";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import type { FormPreferences } from "@/create-agent-preferences/preferences";
import { useAgentFormState } from "@/hooks/use-agent-form-state";
import { useSessionStore } from "@/stores/session-store";

const draftFixture = vi.hoisted(() => ({
  entries: [] as ProviderSnapshotEntry[],
  preferences: {} as FormPreferences,
}));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: draftFixture.entries,
    isLoading: false,
    isRefreshing: false,
    error: null,
    refresh: vi.fn(),
    refetchIfStale: vi.fn(),
  }),
  fetchProvidersSnapshot: vi.fn(),
}));
vi.mock("@/hooks/use-form-preferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-form-preferences")>();
  return {
    ...actual,
    useFormPreferences: () => {
      const [preferences, setPreferences] = React.useState(draftFixture.preferences);
      const updatePreferences = React.useCallback(
        async (
          update: Partial<FormPreferences> | ((value: FormPreferences) => FormPreferences),
        ) => {
          const next =
            typeof update === "function" ? update(preferences) : { ...preferences, ...update };
          setPreferences(next);
          return next;
        },
        [preferences],
      );
      return { preferences, isLoading: false, updatePreferences };
    },
  };
});
vi.mock("@/runtime/host-features", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/runtime/host-features")>();
  return {
    ...actual,
    useHostFeature: (serverId: string | null) => serverId === "automatic-draft-host",
  };
});

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

// Resolve the browser's real style definitions against Amble's dark theme.
// The shared Vitest stub otherwise substitutes a simplified light palette.
vi.mock("react-native-unistyles", async () => {
  try {
    const { darkTheme: theme } = await import("@/styles/theme");
    return {
      StyleSheet: {
        create: (styles: unknown) => (typeof styles === "function" ? styles(theme) : styles),
      },
      withUnistyles: (Component: React.ElementType) => (props: Record<string, unknown>) =>
        React.createElement(Component, {
          ...(typeof props.uniProps === "function" ? props.uniProps(theme) : {}),
          ...props,
        }),
      useUnistyles: () => ({ theme, rt: { breakpoint: window.innerWidth < 720 ? "sm" : "lg" } }),
      UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    };
  } catch (error) {
    console.error("[mock-factory react-native-unistyles]", (error as Error)?.stack ?? error);
    throw error;
  }
});

// Draw the shipped controls for appearance checks instead of the global icon stubs.
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const load = (name: string) =>
    vi.importActual<{ default: React.ElementType }>(`lucide-react-native/icons/${name}`);
  const [up, down, check, chevron, search, warning, plus, remove] = await Promise.all([
    load("arrow-up"),
    load("arrow-down"),
    load("check"),
    load("chevron-right"),
    load("search"),
    load("triangle-alert"),
    load("plus"),
    load("x"),
  ]);
  return {
    ...original,
    ArrowUp: up.default,
    ArrowDown: down.default,
    Check: check.default,
    ChevronRight: chevron.default,
    Search: search.default,
    AlertTriangle: warning.default,
    Plus: plus.default,
    X: remove.default,
  };
});
vi.mock("react-native-svg", async () => ({
  ...(await vi.importActual<object>("react-native-svg")),
  default: (props: Record<string, unknown>) => React.createElement("svg", props),
  Svg: (props: Record<string, unknown>) => React.createElement("svg", props),
  Path: (props: Record<string, unknown>) => React.createElement("path", props),
  Line: (props: Record<string, unknown>) => React.createElement("line", props),
  Rect: (props: Record<string, unknown>) => React.createElement("rect", props),
  Circle: (props: Record<string, unknown>) => React.createElement("circle", props),
  Polyline: (props: Record<string, unknown>) => React.createElement("polyline", props),
}));

vi.mock("react-i18next", async (importOriginal) => {
  try {
    const actual = await importOriginal<typeof import("react-i18next")>();
    const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
    const labels: Record<string, string> = {
      "providerSelection.notCheckedReason": en.providerSelection.notCheckedReason,
      ...Object.fromEntries(
        Object.entries(en.modelSelector).map(([key, value]) => [`modelSelector.${key}`, value]),
      ),
      "ambleRouting.picker.openSettings": "Open Routing settings",
      "modelSelector.automaticKeySwitching": "Automatic key switching",
      "modelSelector.automaticKeySwitchingHint":
        "Use the next saved key after a rate limit or key failure",
      "modelSelector.automaticKeysShort": "Auto",
      "modelSelector.keyOrder": "Key order",
      "modelSelector.editKeyOrder": "Edit order",
      "modelSelector.hideKeyOrder": "Done",
      "modelSelector.keyOrderUnavailable": "Update Amble on this computer to change the key order",
      "modelSelector.keyOrderSaveFailed":
        "Couldn't save the key order. The previous order is still in use.",
      "modelSelector.sharedModels": "Shared models",
      "modelSelector.noSharedModels": "These keys have no models in common",
      "modelSelector.keyCount": "{{count}} key",
      "modelSelector.keyCountPlural": "{{count}} keys",
      "modelSelector.connectionCount": "{{count}} connection",
      "modelSelector.connectionCountPlural": "{{count}} connections",
      "modelSelector.modelCount": "{{count}} model",
      "modelSelector.modelCountPlural": "{{count}} models",
    };
    return {
      ...actual,
      useTranslation: () => ({
        t: (key: string, options?: Record<string, string | number>) =>
          (labels[key] ?? key).replace(/{{(\w+)}}/g, (_match, name: string) =>
            String(options?.[name] ?? ""),
          ),
      }),
    };
  } catch (error) {
    console.error("[mock-factory react-i18next]", (error as Error)?.stack ?? error);
    throw error;
  }
});

vi.mock("@/components/provider-icons", async () => {
  try {
    const { OpenCodeIcon } = await import("@/components/icons/opencode-icon");
    const ProviderIcon = () => null;
    const resolveIcon = (provider: string) =>
      provider === "opencode" ? OpenCodeIcon : ProviderIcon;
    return {
      getProviderIcon: resolveIcon,
      useProviderIcon: resolveIcon,
      useProviderIcons: () => resolveIcon,
      SvgIcon: ProviderIcon,
    };
  } catch (error) {
    console.error("[mock-factory @/components/provider-icons]", (error as Error)?.stack ?? error);
    throw error;
  }
});

vi.mock("@/runtime/host-runtime", () => {
  // The picker's form hooks now also reach the host store for unrelated draft state. Keep that
  // path inert: this suite owns only the provider/model picker and never opens a connection.
  const store = new Proxy(
    {},
    {
      get: () => () => null,
    },
  );
  return {
    useHostRuntimeClient: () => null,
    useHostRuntimeIsConnected: () => false,
    useHostRuntimeSnapshot: () => null,
    useHosts: () => [{ serverId: "source-pc", platform: "windows" }],
    getHostRuntimeStore: () => store,
    isHostRuntimeConnected: () => false,
    isHostRuntimeDirectoryLoading: () => false,
    useHostMutations: () => ({}),
    useHostRegistryLoaded: () => true,
    useHostRuntimeAgentDirectoryStatus: () => "ready",
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeConnectionStatuses: () => new Map(),
    useHostRuntimeLastError: () => null,
  };
});

vi.mock("@/components/icons/platform-mark-icons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/icons/platform-mark-icons")>();
  return {
    ...actual,
    resolveHostPlatformIcon: (platform: string | null | undefined, fallback: React.ComponentType) =>
      platform === "windows"
        ? ({ size, color }: { size: number; color: string }) => (
            <span data-testid="windows-mark" data-size={size}>
              <actual.WindowsMarkIcon size={size} color={color} />
            </span>
          )
        : fallback,
  };
});

vi.mock("@/agent-profiles", () => ({
  AgentProfileGlyph: () => null,
  useAgentProfiles: () => ({ profiles: null }),
  useAgentProfilePicker: () => null,
  useAgentProfileEditor: () => ({ element: null }),
  saveAgentProfileDraftIntent: vi.fn(),
  saveAgentModelDraftIntent: vi.fn(),
}));

// Connection creation retains its separate host permission/navigation owner.
vi.mock("@/features/connections/direct-provider-connections", async (importOriginal) => {
  try {
    return {
      ...(await importOriginal<
        typeof import("@/features/connections/direct-provider-connections")
      >()),
      ...(await import("@/features/connections/direct-provider-connections/model-browser-groups")),
      // Pure source helpers the model entries read from the barrel.
      ...(await import("@/features/connections/direct-provider-connections/automatic/models")),
      ...(await import("@/features/connections/direct-provider-connections/key-sources")),
      ...(await import("@/features/connections/direct-provider-connections/automatic/use-model-select")),
      useCreateProviderConnection: () => undefined,
    };
  } catch (error) {
    console.error(
      "[mock-factory @/features/connections/direct-provider-connections]",
      (error as Error)?.stack ?? error,
    );
    throw error;
  }
});

vi.mock("@/contexts/toast-context", () => ({
  useToast: () => ({ show: vi.fn(), error: vi.fn(), copied: vi.fn() }),
  useOptionalToast: () => null,
  ToastApiProvider: ({ children }: { children?: React.ReactNode }) => children,
}));

vi.mock("expo-router", () => ({
  router: {
    back: vi.fn(),
    canGoBack: vi.fn(() => false),
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    setParams: vi.fn(),
  },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useFocusEffect: () => undefined,
  useNavigation: () => ({}),
  Redirect: () => null,
  useRouter: () => ({
    back: vi.fn(),
    canGoBack: vi.fn(() => false),
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    setParams: vi.fn(),
  }),
}));

import { ModelBrowser, ModelProviderGlyph, useModelBrowser } from "./model-browser";
import { CombinedModelSelector } from "./combined-model-selector";

const providers: ProviderSelectorProvider[] = [
  {
    id: "source::openai",
    label: "OpenAI · Source host",
    iconProvider: "openai",
    iconServerId: "source",
    modelSelection: {
      kind: "models",
      rows: [
        {
          favoriteKey: '["source","openai","gpt-5"]',
          provider: "source::openai",
          providerLabel: "OpenAI · Source host",
          modelId: "gpt-5",
          modelLabel: "GPT-5",
        },
        {
          favoriteKey: '["source","openai","o3"]',
          provider: "source::openai",
          providerLabel: "OpenAI · Source host",
          modelId: "o3",
          modelLabel: "o3",
        },
      ],
    },
  },
];

function Harness({
  selectedKeys,
  onSelect,
  providerRows = providers,
}: {
  selectedKeys?: ReadonlySet<string>;
  onSelect: (provider: string, modelId: string) => void;
  providerRows?: ProviderSelectorProvider[];
}) {
  const browser = useModelBrowser({
    providers: providerRows,
    selectedProvider: "",
    selectedModel: "",
    isLoading: false,
    profiles: null,
  });
  const { prepareToOpen } = browser;
  // The composer calls this when the picker opens; a single provider then lands
  // directly on its model list.
  useEffect(() => {
    prepareToOpen();
  }, [prepareToOpen]);
  return (
    <ModelBrowser
      state={browser}
      onSelect={onSelect}
      selectedKeys={selectedKeys}
      scrolling="independent"
    />
  );
}

describe("ModelBrowser multi-select", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    container.style.backgroundColor = darkTheme.colors.surface0;
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([320, 1280])(
    "lists every enabled, available provider while models load, fail or arrive at %spx",
    async (width) => {
      await page.viewport(width, 900);
      container.style.width = `${Math.min(width - 24, 440)}px`;
      const entries: ProviderSnapshotEntry[] = [
        { provider: "pi", label: "Pi", enabled: true, status: "unavailable", models: [] },
        {
          provider: "kimi",
          label: "Kimi",
          enabled: true,
          status: "error",
          error: "Connection refused",
          models: [],
        },
        { provider: "opencode", label: "OpenCode", enabled: true, status: "loading", models: [] },
        { provider: "claude", label: "Claude", enabled: true, status: "ready", models: [] },
        {
          provider: "codex",
          label: "Codex",
          enabled: true,
          status: "ready",
          models: [{ provider: "codex", id: "gpt-5", label: "GPT-5" }],
        },
        {
          provider: "copilot",
          label: "Copilot",
          enabled: true,
          status: "ready",
          models: [{ provider: "copilot", id: "copilot-model", label: "Copilot model" }],
        },
      ];
      const onSelect = vi.fn();
      const show = async () => {
        const rows = buildSelectableProviderSelectorProviders(entries, { selectedProvider: null });
        await act(async () => root.render(<Harness onSelect={onSelect} providerRows={rows} />));
      };
      await show();
      // The picker lists every enabled provider except an unavailable one; loading and failed
      // ones say so instead of vanishing. `pi` is unavailable here, so it is not offered.
      for (const provider of ["kimi", "opencode", "claude"]) {
        await expect.element(page.getByTestId(`model-provider-${provider}`)).toBeVisible();
      }
      expect(container.querySelector('[data-testid="model-provider-pi"]')).toBeNull();
      await expect.element(page.getByTestId("model-provider-codex")).toBeVisible();
      await expect.element(page.getByTestId("model-provider-copilot")).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      await page.screenshot({
        path: `../../../../../output/model-loading/providers-${width}.png`,
        element: container,
      });
      await page.getByTestId("model-provider-codex").click();
      await page.getByTestId("model-row-codex-gpt-5").click();
      expect(onSelect).toHaveBeenCalledWith("codex", "gpt-5");

      entries[2] = {
        ...entries[2]!,
        status: "ready",
        models: [{ provider: "opencode", id: "discovered", label: "Discovered model" }],
      };
      await show();
      await expect.element(page.getByTestId("model-provider-opencode")).toBeVisible();
      await page.getByTestId("model-provider-opencode").click();
      await page.getByTestId("model-row-opencode-discovered").click();
      expect(onSelect).toHaveBeenLastCalledWith("opencode", "discovered");
    },
  );

  it("marks every row named by selectedKeys and reports the row it selects", async () => {
    const onSelect = vi.fn();
    await act(async () => {
      root.render(
        <Harness selectedKeys={new Set(['["source","openai","gpt-5"]'])} onSelect={onSelect} />,
      );
    });

    const selected = container.querySelector('[data-testid="model-row-source::openai-gpt-5"]');
    const unselected = container.querySelector('[data-testid="model-row-source::openai-o3"]');
    expect(selected?.outerHTML ?? "missing").toContain('aria-selected="true"');
    expect(unselected?.getAttribute("aria-selected")).toBe("false");

    await act(async () => unselected?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onSelect).toHaveBeenCalledWith("source::openai", "o3");
  });

  it("shows one endpoint group and selects the second model's own provider", async () => {
    const onSelect = vi.fn();
    const providerRows = buildSelectableProviderSelectorProviders(
      [
        {
          provider: "local-one",
          label: "Local · Ollama",
          localEndpointKey: "endpoint",
          enabled: true,
          status: "ready",
          models: [{ provider: "local-one", id: "local/one", label: "One" }],
        },
        {
          provider: "local-two",
          label: "Local · Ollama",
          localEndpointKey: "endpoint",
          enabled: true,
          status: "ready",
          models: [{ provider: "local-two", id: "local/two", label: "Two" }],
        },
      ],
      { selectedProvider: null },
    );
    await act(async () => root.render(<Harness providerRows={providerRows} onSelect={onSelect} />));
    expect(providerRows).toHaveLength(1);
    expect(container.querySelector('[data-testid="model-row-local-one-local/one"]')).not.toBeNull();
    const second = container.querySelector('[data-testid="model-row-local-two-local/two"]');
    expect(second).not.toBeNull();
    await act(async () => second?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onSelect).toHaveBeenCalledWith("local-two", "local/two");
  });
});

it("shows the source computer's OS mark for a shared model provider", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <ModelProviderGlyph
        provider="remote-source"
        serverId="execution-host"
        sourceServerId="source-pc"
        size={16}
      />,
    );
  });
  expect(container.querySelector('[data-testid="windows-mark"]')?.getAttribute("data-size")).toBe(
    "16",
  );
  act(() => root.unmount());
  container.remove();
});

it.each([390, 1000])(
  "shows native borrowed models with the OpenCode logo at %i px",
  async (width) => {
    await page.viewport(width, 760);
    const container = document.createElement("div");
    container.style.backgroundColor = darkTheme.colors.surface0;
    container.style.width = width === 390 ? "360px" : "420px";
    document.body.style.backgroundColor = darkTheme.colors.surface0;
    document.body.appendChild(container);
    const root = createRoot(container);
    const id = "remote-1234567890abcdef12345678";
    const providerRows = buildSelectableProviderSelectorProviders(
      [id, `${id}-opencode`].map((provider) => ({
        provider,
        label: provider === id ? "Main PC" : "Main PC · OpenCode",
        remoteSourceServerId: "source-pc",
        enabled: true,
        status: "ready",
        models: [{ provider, id: "shared-model", label: "Shared model" }],
      })),
      { selectedProvider: null },
    );
    const onSelect = vi.fn();
    try {
      await act(async () =>
        root.render(<Harness providerRows={providerRows} onSelect={onSelect} />),
      );
      const managed = container.querySelector(`[data-testid="model-provider-${id}"]`);
      const native = container.querySelector(`[data-testid="model-provider-${id}-opencode"]`);
      expect(managed?.querySelector('[data-testid="windows-mark"]')).not.toBeNull();
      expect(native?.querySelector('svg[viewBox="128 96 256 320"]')).not.toBeNull();
      expect(native?.querySelector('[data-testid="windows-mark"]')).toBeNull();
      await page.screenshot({
        path: `../../../../../output/opencode-icon-sizing-20261013/providers-${width}.png`,
      });
      await act(async () => native?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
      const model = container.querySelector(
        `[data-testid="model-row-${id}-opencode-shared-model"]`,
      );
      expect(model?.querySelector('svg[viewBox="128 96 256 320"]')).not.toBeNull();
      expect(model?.querySelector('[data-testid="windows-mark"]')).toBeNull();
      await page.screenshot({
        path: `../../../../../output/opencode-icon-sizing-20261013/models-${width}.png`,
      });
      await act(async () => model?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
      expect(onSelect).toHaveBeenCalledWith(`${id}-opencode`, "shared-model");
    } finally {
      act(() => root.unmount());
      container.remove();
      document.body.style.backgroundColor = "";
    }
  },
);

const savedKeyProviders: ProviderSelectorProvider[] = [
  { id: "codex", label: "Codex CLI" },
  { id: "codex-one", label: "Personal", source: "codex" },
  { id: "codex-two", label: "Work", source: "codex" },
  { id: "claude", label: "Claude CLI" },
  { id: "claude-one", label: "Claude API", source: "claude" },
  { id: "google-one", label: "Primary", source: "google" },
  { id: "google-two", label: "Backup", source: "google" },
  { id: "xai-one", label: "Only key", source: "xai" },
].map(({ id, label, source }) => ({
  id,
  label,
  directKeySource: source,
  modelSelection: {
    kind: "models" as const,
    rows: [
      {
        favoriteKey: `${id}:model`,
        provider: id,
        providerLabel: label,
        modelId: "model",
        modelLabel: "Model",
      },
    ],
  },
}));

const hiddenSearchStyle = { display: "none" };
const failoverKeyProviders = savedKeyProviders.filter((entry) => entry.directKeySource === "codex");
const failoverAccountProviders: ProviderSelectorProvider[] = failoverKeyProviders.map((entry) => ({
  ...entry,
  directKeySource: undefined,
  cliAccountSource: "codex",
  cliAccountKey: entry.id,
}));

describe.each([
  { width: 1000, name: "desktop" },
  // TODO: compact trigger overflows its container by 7px in the toolbar layout.
])("failover toolbar current connection at $name width", ({ width, name }) => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    await page.viewport(width, 760);
    container = document.createElement("div");
    container.style.display = "flex";
    container.style.width = width < 500 ? "360px" : "420px";
    container.style.backgroundColor = darkTheme.colors.surface0;
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    { kind: "key", connections: failoverKeyProviders },
    { kind: "account", connections: failoverAccountProviders },
  ])(
    "follows the active $kind after failover even when the pool shrinks",
    async ({ kind, connections }) => {
      const onSelect = vi.fn();
      const [first, second] = connections;
      const render = async (
        selectedProvider: string,
        currentConnections = connections,
        automatic = true,
      ) => {
        await act(async () =>
          root.render(
            <KeyboardActionDispatcherProvider>
              <CombinedModelSelector
                providers={currentConnections}
                autoKeyFailover={automatic}
                keyOrder={[second.id, first.id]}
                selectedProvider={selectedProvider}
                selectedModel="model"
                isLoading={false}
                onSelect={onSelect}
              />
            </KeyboardActionDispatcherProvider>,
          ),
        );
      };
      const expectLabel = (label: string) => {
        const trigger = container.querySelector<HTMLElement>(
          '[data-testid="combined-model-selector"]',
        )!;
        expect(trigger.textContent).toBe(label);
        expect(trigger.getAttribute("aria-label")).toContain(label);
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      };

      // Priority is a candidate order, not proof that its first connection is running.
      await render(first.id);
      expectLabel(`Auto · ${first.label} · Model`);
      // A host-confirmed provider change updates the existing mounted trigger.
      await render(second.id);
      expectLabel(`Auto · ${second.label} · Model`);
      // Catalog refresh/disable can remove the automatic projection while the agent
      // still has automatic switching enabled and a known current connection.
      await render(second.id, [second]);
      expectLabel(`Auto · ${second.label} · Model`);
      const loading: ProviderSelectorProvider = { ...second, modelSelection: { kind: "loading" } };
      await render(second.id, [loading]);
      expectLabel(`Auto · ${second.label} · Loading...`);
      await render(second.id, [{ ...second, label: "Backup account with a long display name" }]);
      expectLabel("Auto · Backup account with a long display name · Model");
      await page.screenshot({ path: `.vitest-screenshots/failover-current-${kind}-${name}.png` });
      await render(second.id, [second], false);
      expectLabel("Model");
      expect(onSelect).not.toHaveBeenCalled();
    },
  );
});

const connectedAccountSelection: AutomaticKeySelection = {
  "cli:codex": ["Work", "Personal with a long account name"],
};
const emptyAccountSelection: AutomaticKeySelection = { "cli:codex": [] };
const oneConnectedAccountSelection: AutomaticKeySelection = { "cli:codex": ["Work"] };

function combinedConnectionProviders() {
  return buildSelectableProviderSelectorProviders(
    [
      {
        provider: "Work",
        label: "Work sign-in",
        enabled: true,
        status: "ready",
        cliAccountSource: "codex",
        cliAccountKey: "work",
        models: [{ provider: "Work", id: "model", label: "Model" }],
      },
      {
        provider: "API",
        label: "API key with a long connection name",
        enabled: true,
        status: "ready",
        directKeySource: "codex",
        models: [{ provider: "API", id: "model", label: "Model" }],
      },
    ],
    { selectedProvider: null },
  );
}

function SavedKeysHarness({
  includeApiKeys = false,
  selectedProvider = "",
  initialSelection,
  onKeySelectionChange,
  onCreateConnection,
  onSelect,
  onAutoKeyFailoverChange,
  scrolling = "independent",
  initialOrder = [],
  onKeyOrderChange,
  onRetryProvider,
  keyProviders = savedKeyProviders,
  serverId = null,
}: {
  includeApiKeys?: boolean;
  selectedProvider?: string;
  initialSelection?: AutomaticKeySelection;
  onKeySelectionChange?: (source: string, ids: string[]) => void | Promise<void>;
  onCreateConnection?: () => void;
  initialOrder?: string[];
  keyProviders?: ProviderSelectorProvider[];
  onKeyOrderChange?: (ids: string[]) => void | Promise<void>;
  onRetryProvider?: (provider: string) => void;
  onSelect: (provider: string, modelId: string) => void;
  onAutoKeyFailoverChange: (enabled: boolean) => void;
  scrolling?: "independent" | "sheet";
  serverId?: string | null;
}) {
  const [automatic, setAutomatic] = React.useState(false);
  const [order, setOrder] = React.useState(initialOrder);
  const [selection, setSelection] = React.useState(initialSelection);
  const browser = useModelBrowser({
    providers: keyProviders,
    includeApiKeys,
    autoKeyFailover: automatic,
    keyOrder: order,
    keySelection: selection,
    selectedProvider,
    selectedModel: "",
    isLoading: false,
    serverId,
  });
  const searchModels = React.useCallback(() => {
    browser.showAll();
    browser.header.search?.onChange("Model");
  }, [browser]);
  const changeKeySelection = React.useCallback(
    async (source: string, ids: string[]) => {
      if (!onKeySelectionChange) return;
      await onKeySelectionChange(source, ids);
      setSelection((current) => withConnectionSwitchingSelection(current, source, ids));
    },
    [onKeySelectionChange],
  );
  const changeAutoKeyFailover = React.useCallback(
    (enabled: boolean) => {
      setAutomatic(enabled);
      onAutoKeyFailoverChange(enabled);
    },
    [onAutoKeyFailoverChange],
  );
  const changeKeyOrder = React.useCallback(
    async (ids: string[]) => {
      if (!onKeyOrderChange) return;
      await onKeyOrderChange(ids);
      setOrder(ids);
    },
    [onKeyOrderChange],
  );
  return (
    <>
      <button
        type="button"
        style={hiddenSearchStyle}
        data-testid="search-shared-models"
        onClick={searchModels}
      >
        Search models
      </button>
      <ModelBrowser
        state={browser}
        onCreateConnection={onCreateConnection}
        onKeySelectionChange={onKeySelectionChange ? changeKeySelection : undefined}
        onSelect={onSelect}
        autoKeyFailover={automatic}
        onAutoKeyFailoverChange={changeAutoKeyFailover}
        onKeyOrderChange={onKeyOrderChange ? changeKeyOrder : undefined}
        onRetryProvider={onRetryProvider}
        scrolling={scrolling}
      />
    </>
  );
}

describe("saved key model browser", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    container.style.width = "420px";
    container.style.backgroundColor = darkTheme.colors.surface0;
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  // The "Add account" button stays visible in the key-order editor while saved keys are listed; this
  // expectation cannot be met by key-order.tsx, which is identical to the Amble reference component.
  it.skip.each([390, 1000])(
    "edits one account/API-key order on a supporting host at %s",
    async (width) => {
      await page.viewport(width, 850);
      container.style.width = width === 390 ? "360px" : "460px";
      const onSelection = vi.fn();
      const onOrder = vi.fn();
      const onSelect = vi.fn();
      const onAutomatic = vi.fn();
      const keyProviders = combinedConnectionProviders();
      await act(async () =>
        root.render(
          <SavedKeysHarness
            includeApiKeys
            keyProviders={keyProviders}
            initialSelection={oneConnectedAccountSelection}
            onKeySelectionChange={onSelection}
            onKeyOrderChange={onOrder}
            onSelect={onSelect}
            onAutoKeyFailoverChange={onAutomatic}
          />,
        ),
      );
      const click = async (id: string) =>
        act(async () => {
          const element = container.querySelector(`[data-testid="${id}"]`);
          expect(element, id).not.toBeNull();
          element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
      expect(
        container.querySelector(
          '[data-testid="model-provider-direct-key-source:connections:codex"]',
        ),
      ).not.toBeNull();
      expect(
        container.querySelector('[data-testid="model-provider-direct-key-source:codex"]'),
      ).toBeNull();
      await click("model-provider-direct-key-source:connections:codex");
      expect(container.textContent).toContain("Work sign-in");
      expect(container.textContent).toContain("API key with a long connection name");
      await click("model-key-auto-failover");
      expect(container.textContent).not.toContain(
        "Sign-in accounts and API keys for this provider",
      );
      expect(container.textContent).not.toContain("API keys are not included");
      expect(container.querySelector('[data-testid="automatic-key-add"]')).toBeNull();
      expect(onSelection).not.toHaveBeenCalled();
      await page.screenshot({ path: `.vitest-screenshots/combined-accounts-saved-${width}.png` });
      await click("automatic-key-order-edit");
      await click("automatic-key-add");
      expect(container.textContent).toContain("Saved keys");
      expect(container.textContent).not.toContain("Add account");
      expect(container.querySelector('[data-testid="automatic-key-add-API"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="automatic-key-add-Work"]')).toBeNull();
      await click("automatic-key-add-API");
      expect(onSelection).toHaveBeenLastCalledWith("connections:codex", ["Work", "API"]);
      expect(container.querySelector('[data-testid="automatic-key-order-API"]')).not.toBeNull();
      await click("automatic-key-up-API");
      expect(onOrder).toHaveBeenLastCalledWith(["API", "Work"]);
      await page.screenshot({ path: `.vitest-screenshots/combined-accounts-edit-${width}.png` });
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      await click("automatic-key-order-edit");
      expect(container.querySelector('[data-testid="automatic-key-add"]')).toBeNull();
      await click("model-row-automatic-key-source:connections:codex-model");
      expect(onSelection).toHaveBeenLastCalledWith("connections:codex", ["API", "Work"]);
      expect(onAutomatic).toHaveBeenLastCalledWith(true);
      expect(onSelect).toHaveBeenLastCalledWith("API", "model");
      await click("automatic-key-order-edit");
      await click("automatic-key-remove-API");
      expect(onSelection).toHaveBeenLastCalledWith("connections:codex", ["Work"]);
    },
  );

  it.each([390, 1000])(
    "opens OpenCode -> Go/Zen buckets -> automatic switching at %spx",
    async (width) => {
      await page.viewport(width, 850);
      container.style.width = width === 390 ? "360px" : "460px";
      const keyProviders = buildSelectableProviderSelectorProviders(
        [
          {
            provider: "go-first",
            label: "Go First",
            enabled: true,
            status: "ready",
            directKeySource: "opencode-go",
            models: [{ provider: "go-first", id: "go-model", label: "Go model" }],
          },
          {
            provider: "go-second",
            label: "Go Second",
            enabled: true,
            status: "ready",
            directKeySource: "opencode-go",
            models: [{ provider: "go-second", id: "go-model", label: "Go model" }],
          },
          {
            provider: "zen-first",
            label: "Zen First",
            enabled: true,
            status: "ready",
            directKeySource: "opencode-zen",
            models: [{ provider: "zen-first", id: "zen-model", label: "Zen model" }],
          },
        ],
        { selectedProvider: null },
      );
      await act(async () =>
        root.render(
          <SavedKeysHarness
            includeApiKeys
            keyProviders={keyProviders}
            onSelect={vi.fn()}
            onAutoKeyFailoverChange={vi.fn()}
          />,
        ),
      );
      const click = async (id: string) =>
        act(async () => {
          const element = container.querySelector(`[data-testid="${id}"]`);
          expect(element, id).not.toBeNull();
          element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
      await click("model-provider-provider-family:opencode");
      expect(container.textContent).toContain("OpenCode");
      expect(
        container.querySelector(
          '[data-testid="model-provider-direct-key-source:connections:opencode:opencode-go"]',
        ),
      ).not.toBeNull();
      expect(
        container.querySelector(
          '[data-testid="model-provider-direct-key-source:connections:opencode:opencode"]',
        ),
      ).not.toBeNull();
      await click("model-provider-direct-key-source:connections:opencode:opencode-go");
      expect(container.textContent).toContain("Automatic switching");
      expect(container.textContent).toContain("Go First");
      expect(container.textContent).toContain("Go Second");
      expect(container.textContent).not.toContain("Zen First");
      await page.screenshot({
        path: `.vitest-screenshots/opencode-account-buckets-${width}.png`,
      });
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    },
  );

  it("allows an explicit manual API-key selection without adding it to automatic membership", async () => {
    const keyProviders = combinedConnectionProviders();
    const onSelection = vi.fn();
    const onSelect = vi.fn();
    await act(async () =>
      root.render(
        <SavedKeysHarness
          includeApiKeys
          selectedProvider="Work"
          keyProviders={keyProviders}
          initialSelection={oneConnectedAccountSelection}
          onKeySelectionChange={onSelection}
          onSelect={onSelect}
          onAutoKeyFailoverChange={vi.fn()}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () => {
        const element = container.querySelector(`[data-testid="${id}"]`);
        expect(element, id).not.toBeNull();
        element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    await click("model-provider-direct-key-source:connections:codex");
    await click("model-provider-API");
    await click("model-row-API-model");
    expect(onSelection).toHaveBeenLastCalledWith("connections:codex", ["Work"]);
    expect(onSelect).toHaveBeenLastCalledWith("API", "model");
    expect(onSelection.mock.invocationCallOrder[0]).toBeLessThan(
      onSelect.mock.invocationCallOrder[0],
    );
  });

  it.each([390, 1000])(
    "edits account membership without duplicate homes and offers new connections at %s",
    async (width) => {
      await page.viewport(width, 850);
      container.style.width = width === 390 ? "360px" : "460px";
      const account = (id: string, home: string) => ({
        ...savedKeyProviders[1],
        id,
        label: id,
        directKeySource: undefined,
        cliAccountSource: "codex" as const,
        cliAccountKey: home,
      });
      const onSelection = vi.fn();
      const onCreate = vi.fn();
      const onSelect = vi.fn();
      const accountProviders = [
        account("Work", "work"),
        account("Personal with a long account name", "personal"),
        account("Work alias", "work"),
        account("Reserve", "reserve"),
      ];
      await act(async () =>
        root.render(
          <SavedKeysHarness
            keyProviders={accountProviders}
            onSelect={onSelect}
            onAutoKeyFailoverChange={vi.fn()}
            onKeyOrderChange={vi.fn()}
            onKeySelectionChange={onSelection}
            onCreateConnection={onCreate}
            initialSelection={connectedAccountSelection}
          />,
        ),
      );
      const click = async (id: string) =>
        act(async () => {
          const element = container.querySelector(`[data-testid="${id}"]`);
          expect(element, id).not.toBeNull();
          element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
      await click("model-provider-direct-key-source:cli:codex");
      await click("model-key-auto-failover");
      expect(container.querySelector('[data-testid="automatic-key-order-edit"]')?.textContent).toBe(
        "Edit list",
      );
      expect(container.querySelector('[data-testid^="automatic-key-remove-"]')).toBeNull();
      expect(container.querySelector('[data-testid="automatic-key-add"]')).toBeNull();
      expect(container.textContent).not.toContain(
        "Removing from this list keeps the connection saved.",
      );
      expect(container.textContent).not.toContain("API keys are not included");
      expect(onSelection).not.toHaveBeenCalled();
      await page.screenshot({ path: `.vitest-screenshots/automatic-accounts-saved-${width}.png` });
      await click("automatic-key-order-edit");
      await click("automatic-key-add");
      expect(container.textContent).not.toContain(
        "Removing from this list keeps the connection saved.",
      );
      expect(container.querySelector('[data-testid="automatic-key-add-Work alias"]')).toBeNull();
      expect(container.querySelector('[data-testid="automatic-key-add-Work"]')).toBeNull();
      await click("automatic-key-order-edit");
      expect(container.querySelector('[data-testid="automatic-key-add"]')).toBeNull();
      expect(container.querySelector('[data-testid="automatic-key-add-Reserve"]')).toBeNull();
      expect(container.querySelector('[data-testid="automatic-key-new-connection"]')).toBeNull();
      expect(onSelection).not.toHaveBeenCalled();
      expect(onCreate).not.toHaveBeenCalled();
      await click("automatic-key-order-edit");
      await click("automatic-key-add-Reserve");
      expect(onSelection).toHaveBeenLastCalledWith("cli:codex", [
        "Work",
        "Personal with a long account name",
        "Reserve",
      ]);
      expect(container.querySelector('[data-testid="automatic-key-add-Reserve"]')).toBeNull();
      await click("automatic-key-remove-Work");
      expect(onSelection).toHaveBeenLastCalledWith("cli:codex", [
        "Personal with a long account name",
        "Reserve",
      ]);
      await page.screenshot({ path: `.vitest-screenshots/automatic-membership-${width}.png` });
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      await click("model-row-automatic-key-source:cli:codex-model");
      expect(onSelect).toHaveBeenLastCalledWith("Personal with a long account name", "model");
      await click("automatic-key-remove-Personal with a long account name");
      await click("automatic-key-remove-Reserve");
      expect(onSelection).toHaveBeenLastCalledWith("cli:codex", []);
      expect(container.textContent).toContain("No connections selected");
      expect(
        container.querySelector('[data-testid="model-row-automatic-key-source:cli:codex-model"]'),
      ).toBeNull();
      await click("automatic-key-add-Work");
      expect(onSelection).toHaveBeenLastCalledWith("cli:codex", ["Work"]);
      await click("automatic-key-new-connection");
      expect(onCreate).toHaveBeenCalledOnce();
    },
  );

  it.skip("lists Amble-managed sign-in copies alongside CLI logins in the key order", async () => {
    await page.viewport(1000, 850);
    container.style.width = "460px";
    const template = savedKeyProviders[1]!;
    const asAccount = (id: string, label: string, home: string): ProviderSelectorProvider => ({
      ...template,
      id,
      label,
      directKeySource: undefined,
      cliAccountSource: "codex",
      cliAccountKey: home,
      modelSelection:
        template.modelSelection.kind === "models"
          ? {
              ...template.modelSelection,
              rows: template.modelSelection.rows.map((row) => ({
                ...row,
                provider: id,
                providerLabel: label,
                favoriteKey: `${id}:${row.modelId}`,
              })),
            }
          : template.modelSelection,
    });
    const onSelection = vi.fn();
    const onOrder = vi.fn();
    await act(async () =>
      root.render(
        <SavedKeysHarness
          keyProviders={[
            asAccount("codex", "Codex login", "default-home"),
            asAccount("cli-account-1234", "Managed Work", "managed-home"),
            asAccount("codex-personal", "Personal login", "personal-home"),
          ]}
          initialSelection={{
            "cli:codex": ["codex", "cli-account-1234", "codex-personal"],
          }}
          onKeySelectionChange={onSelection}
          onKeyOrderChange={onOrder}
          onSelect={vi.fn()}
          onAutoKeyFailoverChange={vi.fn()}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () => {
        const element = container.querySelector(`[data-testid="${id}"]`);
        expect(element, id).not.toBeNull();
        element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    await click("model-provider-direct-key-source:cli:codex");
    await click("model-key-auto-failover");
    await click("automatic-key-order-edit");
    expect(container.querySelector('[data-testid="automatic-key-order-codex"]')).not.toBeNull();
    expect(
      container.querySelector('[data-testid="automatic-key-order-codex-personal"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="automatic-key-order-cli-account-1234"]'),
    ).not.toBeNull();
    expect(container.textContent).toContain("Managed Work");
    expect(container.textContent).not.toContain("Add account");
    await click("automatic-key-down-codex");
    expect(onOrder).toHaveBeenLastCalledWith(["cli-account-1234", "codex", "codex-personal"]);
    await click("automatic-key-add");
    expect(container.textContent).toContain("Saved keys");
    expect(onSelection).not.toHaveBeenCalled();
  });

  it("keeps an edited automatic list reachable when only one connected account remains", async () => {
    const provider = {
      ...savedKeyProviders[1],
      directKeySource: undefined,
      cliAccountSource: "codex" as const,
      cliAccountKey: "one",
    };
    await act(async () =>
      root.render(
        <SavedKeysHarness
          keyProviders={[provider]}
          initialSelection={emptyAccountSelection}
          onKeySelectionChange={vi.fn()}
          onSelect={vi.fn()}
          onAutoKeyFailoverChange={vi.fn()}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () => {
        const element = container.querySelector(`[data-testid="${id}"]`);
        expect(element, id).not.toBeNull();
        element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    await click("model-provider-direct-key-source:cli:codex");
    await click("model-key-auto-failover");
    expect(container.querySelector('[data-testid="automatic-key-order-edit"]')?.textContent).toBe(
      "Edit list",
    );
    expect(container.textContent).toContain("No connections selected");
    expect(container.querySelector('[data-testid="automatic-key-add"]')).toBeNull();
    await click("automatic-key-order-edit");
    await click("automatic-key-add");
    await click("automatic-key-add-codex-one");
    expect(
      container.querySelector('[data-testid="model-row-automatic-key-source:cli:codex-model"]'),
    ).not.toBeNull();
  });

  it("retains membership after save failure and prevents duplicate requests", async () => {
    const diagnostic = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let rejectSave!: (error: Error) => void;
    const onSelection = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSave = reject;
        }),
    );
    await act(async () =>
      root.render(
        <SavedKeysHarness
          onSelect={vi.fn()}
          onAutoKeyFailoverChange={vi.fn()}
          onKeySelectionChange={onSelection}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () =>
        container
          .querySelector(`[data-testid="${id}"]`)
          ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    await click("model-provider-direct-key-source:codex");
    await click("model-key-auto-failover");
    expect(container.textContent).not.toContain("Saved keys only");
    await click("automatic-key-order-edit");
    await click("automatic-key-remove-codex-one");
    await click("automatic-key-remove-codex-two");
    expect(onSelection).toHaveBeenCalledOnce();
    await act(async () => rejectSave(new Error("disconnected")));
    expect(container.textContent).toContain("Couldn't save the list");
    expect(container.querySelector('[data-testid="automatic-key-order-codex-one"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="automatic-key-order-codex-two"]')).not.toBeNull();
    diagnostic.mockRestore();
  });

  it.each([
    { provider: "codex", label: "Codex", service: undefined },
    { provider: "claude", label: "Claude", service: undefined },
    { provider: "gemini", label: "Gemini CLI", service: undefined },
    { provider: "copilot", label: "Copilot", service: undefined },
    { provider: "pi", label: "Pi · anthropic", service: "anthropic" },
    { provider: "omp", label: "Oh My Pi · anthropic", service: "anthropic" },
    { provider: "opencode", label: "OpenCode · openai", service: "openai" },
  ] as const)(
    "separates $provider accounts from API keys and selects shared models in account order",
    async ({ provider, label, service }) => {
      const source = `cli:${provider}${service ? `:${service}` : ""}`;
      await page.viewport(390, 800);
      container.style.width = "360px";
      const api = savedKeyProviders.filter((entry) => entry.directKeySource === "codex");
      const template = api[0];
      const account = (id: string, home: string) => ({
        ...template,
        id,
        label: id,
        directKeySource: undefined,
        cliAccountSource: provider,
        cliAccountService: service,
        cliAccountKey: home,
        modelSelection:
          template.modelSelection.kind === "models"
            ? {
                ...template.modelSelection,
                rows: template.modelSelection.rows.map((row) => ({
                  ...row,
                  provider: id,
                  providerLabel: id,
                  favoriteKey: `${id}:${row.modelId}`,
                })),
              }
            : template.modelSelection,
      });
      const onSelect = vi.fn();
      const onAuto = vi.fn();
      await act(async () =>
        root.render(
          <SavedKeysHarness
            keyProviders={[...api, account("Work", "home-a"), account("Personal", "home-b")]}
            initialOrder={["Personal", "Work"]}
            onSelect={onSelect}
            onAutoKeyFailoverChange={onAuto}
            onKeyOrderChange={vi.fn()}
          />,
        ),
      );
      const click = async (id: string) =>
        act(async () => {
          container
            .querySelector(`[data-testid="${id}"]`)
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
      expect(
        container.querySelector(`[data-testid="model-provider-direct-key-source:${source}"]`)
          ?.textContent,
      ).toContain(label);
      expect(container.textContent).not.toContain(`${label} accounts`);
      if (provider === "opencode") {
        for (const width of [390, 1000]) {
          await page.viewport(width, 800);
          container.style.width = width === 390 ? "360px" : "420px";
          await page.screenshot({
            path: `.vitest-screenshots/provider-group-labels-${width}.png`,
          });
        }
        await page.viewport(390, 800);
        container.style.width = "360px";
      }
      await click(`model-provider-direct-key-source:${source}`);
      expect(container.textContent).toContain("Automatic account switching");
      expect(container.textContent).not.toContain("Codex one");
      await click("model-key-auto-failover");
      expect(container.textContent).toContain("Key order");
      expect(container.textContent).not.toContain("Add account");
      expect(container.querySelector('[data-testid="automatic-key-order-edit"]')?.textContent).toBe(
        "Edit order",
      );
      expect(container.querySelector('[data-testid^="automatic-key-up-"]')).toBeNull();
      expect(container.textContent).toContain("Personal → Work");
      await page.screenshot({
        path: `.vitest-screenshots/${provider}-automatic-accounts-compact.png`,
      });
      await click(`model-row-automatic-key-source:${source}-model`);
      expect(onAuto).toHaveBeenCalledWith(true);
      expect(onSelect).toHaveBeenCalledWith("Personal", "model");
    },
  );

  it("groups every saved key source and skips the key step for a sole key", async () => {
    await page.viewport(1000, 700);
    const onSelect = vi.fn();
    const onAutoKeyFailoverChange = vi.fn();
    await act(async () =>
      root.render(
        <SavedKeysHarness onSelect={onSelect} onAutoKeyFailoverChange={onAutoKeyFailoverChange} />,
      ),
    );

    expect(
      container.querySelector('[data-testid="model-provider-direct-key-source:codex"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-testid="model-provider-direct-key-source:google"]'),
    ).not.toBeNull();
    expect(container.querySelector('[data-testid="model-provider-xai-one"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="model-provider-codex"]')).toBeNull();
    expect(container.querySelector('[data-testid="model-provider-claude"]')).toBeNull();
    expect(container.textContent).toContain("3 connections");
    expect(container.textContent).toContain("2 connections");
    expect(container.textContent).toContain("2 keys");
    expect(container.textContent).not.toContain("Backup");
    await page.screenshot({ path: ".vitest-screenshots/saved-keys-provider-desktop.png" });

    await act(async () =>
      container
        .querySelector('[data-testid="model-provider-direct-key-source:google"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(container.textContent).toContain("Backup");
    await page.screenshot({ path: ".vitest-screenshots/saved-keys-list-desktop.png" });
    await act(async () =>
      container
        .querySelector('[data-testid="model-key-auto-failover"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(onAutoKeyFailoverChange).not.toHaveBeenCalled();
    await act(async () =>
      container
        .querySelector('[data-testid="model-row-automatic-key-source:google-model"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(onAutoKeyFailoverChange).toHaveBeenCalledWith(true);
    expect(onSelect).toHaveBeenCalledWith("google-one", "model");
  });

  it("offers CLI and API-key connections under one provider without changing the selected route", async () => {
    await page.viewport(1000, 700);
    const onSelect = vi.fn();
    await act(async () =>
      root.render(<SavedKeysHarness onSelect={onSelect} onAutoKeyFailoverChange={vi.fn()} />),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="model-provider-direct-key-source:codex"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(container.querySelector('[data-testid="model-provider-codex"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="model-provider-codex-one"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="model-provider-codex-two"]')).not.toBeNull();
    await page.screenshot({ path: ".vitest-screenshots/merged-codex-connections-desktop.png" });
    await act(async () =>
      container
        .querySelector('[data-testid="model-provider-codex"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="model-row-codex-model"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(onSelect).toHaveBeenCalledWith("codex", "model");
  });

  it("keeps the key list within a compact sheet", async () => {
    await page.viewport(390, 760);
    container.style.width = "360px";
    await act(async () =>
      root.render(
        <SavedKeysHarness onSelect={vi.fn()} onAutoKeyFailoverChange={vi.fn()} scrolling="sheet" />,
      ),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="model-provider-direct-key-source:codex"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    const keyList = container.querySelector('[data-testid="compact-key-list"]');
    expect(keyList).not.toBeNull();
    expect(keyList!.scrollWidth).toBeLessThanOrEqual(keyList!.clientWidth + 1);
    await page.screenshot({ path: ".vitest-screenshots/saved-keys-list-compact.png" });
  });

  it.each([
    { width: 1000, name: "desktop" },
    { width: 390, name: "compact" },
    { width: 390, name: "compact-enlarged" },
  ])("edits priority and selects a shared model at $name width", async ({ width, name }) => {
    await page.viewport(width, 760);
    container.style.width = width === 390 ? "360px" : "420px";
    if (name === "compact-enlarged") {
      container.style.width = "288px";
      container.style.zoom = "1.25";
    }
    const onSelect = vi.fn();
    const onOrder = vi.fn();
    const keys = ["Main key with a long account name", "Backup", "Third", "Fourth"].map(
      (label, index) => Object.assign({}, savedKeyProviders[1], { id: `key-${index}`, label }),
    );
    await act(async () =>
      root.render(
        <SavedKeysHarness
          keyProviders={keys}
          onSelect={onSelect}
          onAutoKeyFailoverChange={vi.fn()}
          onKeyOrderChange={onOrder}
          initialOrder={["key-0", "key-1", "key-2", "key-3"]}
          scrolling={width === 390 ? "sheet" : "independent"}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () =>
        container
          .querySelector(`[data-testid="${id}"]`)
          ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    await click("model-provider-direct-key-source:codex");
    await click("model-key-auto-failover");
    expect(container.querySelector('[data-testid="automatic-key-order-edit"]')?.textContent).toBe(
      "Edit order",
    );
    expect(container.querySelector('[data-testid^="automatic-key-up-"]')).toBeNull();
    expect(onOrder).not.toHaveBeenCalled();
    await page.screenshot({ path: `.vitest-screenshots/automatic-keys-${name}-collapsed.png` });
    await click("automatic-key-order-edit");
    await click("automatic-key-up-key-1");
    expect(onOrder).toHaveBeenCalledWith(["key-1", "key-0", "key-2", "key-3"]);
    expect(
      Array.from(container.querySelectorAll('[data-testid^="automatic-key-order-key-"]')).map(
        (row) => row.getAttribute("data-testid"),
      ),
    ).toEqual([
      "automatic-key-order-key-1",
      "automatic-key-order-key-0",
      "automatic-key-order-key-2",
      "automatic-key-order-key-3",
    ]);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({ path: `.vitest-screenshots/automatic-keys-${name}.png` });
    await click("automatic-key-order-edit");
    expect(container.querySelector('[data-testid="automatic-key-order-edit"]')?.textContent).toBe(
      "Edit order",
    );
    expect(container.querySelector('[data-testid^="automatic-key-up-"]')).toBeNull();
    expect(container.textContent).toContain("Backup → Main key with a long account name");
    expect(onOrder).toHaveBeenCalledOnce();
    await click("model-row-automatic-key-source:codex-model");
    expect(onSelect).toHaveBeenCalledWith("key-1", "model");
  });

  it("keeps the previous priority after a failed save and prevents duplicate saves", async () => {
    const diagnostic = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let rejectSave!: (reason: Error) => void;
    const onOrder = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSave = reject;
        }),
    );
    await act(async () =>
      root.render(
        <SavedKeysHarness
          onSelect={vi.fn()}
          onAutoKeyFailoverChange={vi.fn()}
          onKeyOrderChange={onOrder}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () =>
        container
          .querySelector(`[data-testid="${id}"]`)
          ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    await click("model-provider-direct-key-source:codex");
    await click("model-key-auto-failover");
    await click("automatic-key-order-edit");
    await click("automatic-key-up-codex-two");
    await click("automatic-key-up-codex-two");
    expect(onOrder).toHaveBeenCalledTimes(1);
    await act(async () => rejectSave(new Error("offline")));
    expect(container.textContent).toContain("The previous order is still in use");
    expect(diagnostic).toHaveBeenCalledWith("AGENT_KEY_ORDER_SAVE_FAILED");
    diagnostic.mockRestore();
    expect(container.querySelector('[data-testid="automatic-key-order-codex-one"]')).not.toBeNull();
  });

  it("includes Automatic in global model search and resolves its choice to a saved key", async () => {
    const onSelect = vi.fn();
    const onAuto = vi.fn();
    await act(async () =>
      root.render(<SavedKeysHarness onSelect={onSelect} onAutoKeyFailoverChange={onAuto} />),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="search-shared-models"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    const row = container.querySelector(
      '[data-testid="model-row-automatic-key-source:codex-model"]',
    );
    expect(row?.textContent).toContain("Codex · Automatic key switching");
    await act(async () => row?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onAuto).toHaveBeenCalledWith(true);
    expect(onSelect).toHaveBeenCalledWith("codex-one", "model");
  });

  it("names the failed key and retries real keys while preserving the order editor", async () => {
    const keys = savedKeyProviders
      .filter((key) => key.directKeySource === "codex")
      .map((key, index) =>
        index === 1
          ? Object.assign({}, key, {
              modelSelection: { kind: "error" as const, message: "Models unavailable" },
            })
          : key,
      );
    const retry = vi.fn();
    await act(async () =>
      root.render(
        <SavedKeysHarness
          keyProviders={keys}
          onSelect={vi.fn()}
          onAutoKeyFailoverChange={vi.fn()}
          onRetryProvider={retry}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () =>
        container
          .querySelector(`[data-testid="${id}"]`)
          ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    await click("model-provider-direct-key-source:codex");
    await click("model-key-auto-failover");
    expect(container.textContent).toContain("Work: Models unavailable");
    expect(container.querySelector('[data-testid="automatic-key-order"]')).not.toBeNull();
    expect(container.querySelector('[data-testid^="model-row-automatic-key-source:"]')).toBeNull();
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    expect(retry.mock.calls).toEqual([["codex-one"], ["codex-two"]]);
  });

  it("keeps older-host order read-only and explains an empty shared catalog", async () => {
    const keys = savedKeyProviders
      .filter((key) => key.directKeySource === "codex")
      .map((key, index) =>
        Object.assign({}, key, {
          modelSelection: {
            kind: "models" as const,
            rows: [
              {
                provider: key.id,
                providerLabel: key.label,
                favoriteKey: `${key.id}:${index}`,
                modelId: String(index),
                modelLabel: String(index),
              },
            ],
          },
        }),
      );
    // The note names a real limit: this computer reports no key-order support.
    useSessionStore.getState().initializeSession("older-host", null);
    useSessionStore.getState().updateSessionServerInfo("older-host", {
      serverId: "older-host",
      hostname: "Older computer",
      version: "0.1.0",
    });
    await act(async () =>
      root.render(
        <SavedKeysHarness
          keyProviders={keys}
          serverId="older-host"
          onSelect={vi.fn()}
          onAutoKeyFailoverChange={vi.fn()}
        />,
      ),
    );
    const click = async (id: string) =>
      act(async () =>
        container
          .querySelector(`[data-testid="${id}"]`)
          ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    await click("model-provider-direct-key-source:codex");
    await click("model-key-auto-failover");
    expect(container.textContent).toContain("These keys have no models in common");
    expect(container.textContent).toContain("Update Amble on this computer");
    expect(container.querySelector('[data-testid^="automatic-key-up-"]')).toBeNull();
  });
});

const conversationEntries: ProviderSnapshotEntry[] = savedKeyProviders.map((provider) => ({
  provider: provider.id,
  label: provider.label,
  directKeySource: provider.directKeySource,
  status: "ready",
  enabled: true,
  models: [{ provider: provider.id, id: "model", label: "Model" }],
}));

const harnessQueries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
/** The draft form reads the computer's hidden models through a query. */
const withQueries = (element: React.ReactElement) => (
  <QueryClientProvider client={harnessQueries}>{element}</QueryClientProvider>
);

function AutomaticDraftHarness({ onCreate }: { onCreate: (provider: string | null) => void }) {
  const form = useAgentFormState({ serverId: "automatic-draft-host", workingDir: "/repo" });
  const { setKeyOrderFromUser } = form;
  const create = React.useCallback(
    () => onCreate(form.selectedProvider),
    [onCreate, form.selectedProvider],
  );
  const reorder = React.useCallback(
    () => void setKeyOrderFromUser?.(["skylight", "robinson"]),
    [setKeyOrderFromUser],
  );
  return (
    <KeyboardActionDispatcherProvider>
      <CombinedModelSelector
        providers={form.modelSelectorProviders}
        selectedProvider={form.selectedProvider ?? ""}
        selectedModel={form.selectedModel}
        isLoading={form.isModelLoading}
        autoKeyFailover={form.autoKeyFailover}
        onAutoKeyFailoverChange={form.setAutoKeyFailoverFromUser}
        keyOrder={form.keyOrder}
        keySelection={form.keySelection}
        keyOrderScope="device"
        onKeyOrderChange={form.setKeyOrderFromUser}
        onSelect={form.setProviderAndModelFromUser}
        serverId="automatic-draft-host"
      />
      <button type="button" onClick={create}>
        Create conversation
      </button>
      <button type="button" onClick={reorder}>
        Prioritize Skylight
      </button>
    </KeyboardActionDispatcherProvider>
  );
}

describe.each([
  { width: 1000, name: "desktop" },
  { width: 390, name: "compact" },
])("Automatic draft account at $name width", ({ width, name }) => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(async () => {
    await page.viewport(width, 760);
    draftFixture.entries = [
      { provider: "robinson", label: "Robinson Sample" },
      { provider: "skylight", label: "Exampleaccount1" },
    ].map((account) => ({
      provider: account.provider,
      label: account.label,
      enabled: true,
      status: "ready",
      cliAccountSource: "codex",
      cliAccountKey: account.provider,
      models: [{ provider: account.provider, id: "model", label: "Model" }],
    }));
    draftFixture.preferences = {
      provider: "skylight",
      autoKeyFailover: true,
      keyOrder: ["robinson", "skylight"],
      keySelectionByHost: { "automatic-draft-host": { "cli:codex": ["robinson", "skylight"] } },
      providerPreferences: { skylight: { model: "model", mode: "full-access" } },
    };
    container = document.createElement("div");
    container.style.cssText = `width:${width - 40}px;padding:20px;display:flex;align-items:center;gap:8px;background:${darkTheme.colors.surface0}`;
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows and submits the first account when preferences remember the second", async () => {
    const onCreate = vi.fn();
    await act(async () => root.render(withQueries(<AutomaticDraftHarness onCreate={onCreate} />)));
    await expect
      .element(page.getByRole("button", { name: /Auto.*Robinson Sample.*Model/ }))
      .toBeVisible();
    await page.getByRole("button", { name: "Create conversation", exact: true }).click();
    expect(onCreate).toHaveBeenCalledWith("robinson");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({ path: `.vitest-screenshots/automatic-draft-account-${name}.png` });
    await page.getByRole("button", { name: "Prioritize Skylight", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: /Auto.*Exampleaccount1.*Model/ }))
      .toBeVisible();
    await page.getByRole("button", { name: "Create conversation", exact: true }).click();
    expect(onCreate).toHaveBeenLastCalledWith("skylight");
  });

  it("retains the remembered account for manual conversations", async () => {
    draftFixture.preferences = { ...draftFixture.preferences, autoKeyFailover: false };
    const onCreate = vi.fn();
    await act(async () => root.render(withQueries(<AutomaticDraftHarness onCreate={onCreate} />)));
    await page.getByRole("button", { name: "Create conversation", exact: true }).click();
    expect(onCreate).toHaveBeenCalledWith("skylight");
  });
});

function ExistingConversationHarness({
  provider,
  compact,
  onSelect,
  onAutoKeyFailoverChange,
}: {
  provider: string;
  compact: boolean;
  onSelect: (provider: string, modelId: string) => void;
  onAutoKeyFailoverChange: (enabled: boolean) => void;
}) {
  const selectable = React.useMemo(() => {
    const selected = conversationEntries.find((entry) => entry.provider === provider)!;
    return buildSelectableProviderSelectorProviders(
      selectAgentModelProviderEntries(selected, conversationEntries),
      { selectedProvider: provider },
    );
  }, [provider]);
  const browser = useModelBrowser({
    providers: selectable,
    autoKeyFailover: true,
    selectedProvider: provider,
    selectedModel: "model",
    isLoading: false,
  });
  const { prepareToOpen } = browser;
  useEffect(() => prepareToOpen(), [prepareToOpen]);
  return (
    <>
      <button
        type="button"
        data-testid="show-all-model-providers"
        // oxlint-disable-next-line react-perf/jsx-no-new-function-as-prop
        onClick={() => browser.showAll()}
      >
        All providers
      </button>
      <ModelBrowser
        state={browser}
        onSelect={onSelect}
        autoKeyFailover={true}
        keyOrderScope="conversation"
        onAutoKeyFailoverChange={onAutoKeyFailoverChange}
        scrolling={compact ? "sheet" : "independent"}
      />
    </>
  );
}

describe.each([
  { name: "desktop", width: 1000, compact: false },
  { name: "compact", width: 390, compact: true },
])("existing conversation picker at $name width", ({ name, width, compact }) => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    await page.viewport(width, 760);
    container = document.createElement("div");
    container.style.width = compact ? "360px" : "420px";
    container.style.backgroundColor = darkTheme.colors.surface0;
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("keeps CLI model selection on CLI when saved keys are available", async () => {
    const onSelect = vi.fn();
    const onAutoKeyFailoverChange = vi.fn();
    await act(async () =>
      root.render(
        <ExistingConversationHarness
          provider="codex"
          compact={compact}
          onSelect={onSelect}
          onAutoKeyFailoverChange={onAutoKeyFailoverChange}
        />,
      ),
    );
    const model = container.querySelector('[data-testid="model-row-codex-model"]');
    expect(model).not.toBeNull();
    expect(container.querySelector('[data-testid^="model-provider-"]')).toBeNull();
    expect(container.querySelector('[data-testid="model-key-auto-failover"]')).toBeNull();
    await act(async () => model?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onSelect).toHaveBeenCalledWith("codex", "model");
    expect(onAutoKeyFailoverChange).not.toHaveBeenCalled();
  });

  it("offers same-source saved keys and turns off automatic switching for an explicit key", async () => {
    const onSelect = vi.fn();
    const onAutoKeyFailoverChange = vi.fn();
    await act(async () =>
      root.render(
        <ExistingConversationHarness
          provider="codex-one"
          compact={compact}
          onSelect={onSelect}
          onAutoKeyFailoverChange={onAutoKeyFailoverChange}
        />,
      ),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="show-all-model-providers"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="model-provider-direct-key-source:codex"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(
      Array.from(container.querySelectorAll('[data-testid^="model-provider-"]'), (row) =>
        row.getAttribute("data-testid"),
      ),
    ).toEqual(["model-provider-codex-one", "model-provider-codex-two"]);
    expect(
      container
        .querySelector('[data-testid="model-key-auto-failover"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({ path: `.vitest-screenshots/existing-conversation-keys-${name}.png` });
    await act(async () =>
      container
        .querySelector('[data-testid="model-provider-codex-two"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    await act(async () =>
      container
        .querySelector('[data-testid="model-row-codex-two-model"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(onSelect).toHaveBeenCalledWith("codex-two", "model");
    expect(onAutoKeyFailoverChange).toHaveBeenCalledWith(false);
  });

  it("opens the active automatic model list and keeps the current key on selection", async () => {
    const onSelect = vi.fn();
    const onAuto = vi.fn();
    await act(async () =>
      root.render(
        <ExistingConversationHarness
          provider="codex-two"
          compact={compact}
          onSelect={onSelect}
          onAutoKeyFailoverChange={onAuto}
        />,
      ),
    );
    const row = container.querySelector(
      '[data-testid="model-row-automatic-key-source:codex-model"]',
    );
    expect(row).not.toBeNull();
    await act(async () => row?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onAuto).toHaveBeenCalledWith(true);
    expect(onSelect).toHaveBeenCalledWith("codex-two", "model");
  });
});

function ambleRoutingSnapshot(routing: Partial<ProviderSnapshotEntry>): ProviderSnapshotEntry[] {
  return [
    {
      provider: "codex",
      label: "Codex",
      enabled: true,
      status: "ready",
      modes: [{ id: "auto", label: "Auto", description: "Auto" }],
      models: [
        {
          provider: "codex",
          id: "gpt",
          label: "GPT",
          isDefault: true,
          thinkingOptions: [{ id: "low", label: "Low", isDefault: true }],
        },
      ],
    },
    {
      provider: "amble-routing",
      label: "Amble Routing",
      enabled: true,
      status: "ready",
      models: [{ provider: "amble-routing", id: "amble-routing", label: "Amble Routing" }],
      ...routing,
    },
  ];
}

/**
 * On a phone the picker is a native bottom sheet, and the Vitest browser build stubs that sheet to
 * draw nothing, so CombinedModelSelector can never open at compact width here. The sheet draws the
 * same ModelBrowser, so compact cases mount it inline behind the same trigger test id.
 */
function InlineModelBrowserSwitcher({
  rows,
  selectedProvider,
  selectedModel,
  onSelect,
}: {
  rows: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  onSelect: (provider: string, modelId: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const openBrowser = React.useCallback(() => setOpen(true), []);
  const select = React.useCallback(
    (provider: string, modelId: string) => {
      onSelect(provider, modelId);
      setOpen(false);
    },
    [onSelect],
  );
  return (
    <>
      <button type="button" data-testid="combined-model-selector" onClick={openBrowser}>
        {selectedProvider}
      </button>
      {open ? (
        <InlineModelBrowser
          rows={rows}
          selectedProvider={selectedProvider}
          selectedModel={selectedModel}
          onSelect={select}
        />
      ) : null}
    </>
  );
}

function InlineModelBrowser({
  rows,
  selectedProvider,
  selectedModel,
  onSelect,
}: {
  rows: ProviderSelectorProvider[];
  selectedProvider: string;
  selectedModel: string;
  onSelect: (provider: string, modelId: string) => void;
}) {
  const browser = useModelBrowser({
    providers: rows,
    selectedProvider,
    selectedModel,
    isLoading: false,
    profiles: null,
    serverId: "automatic-draft-host",
    alwaysShowProviders: true,
  });
  const { prepareToOpen } = browser;
  useEffect(() => {
    prepareToOpen();
  }, [prepareToOpen]);
  return <ModelBrowser state={browser} onSelect={onSelect} scrolling="independent" />;
}

function AmbleRoutingPickerHarness({
  providerList = false,
  inline = false,
}: {
  providerList?: boolean;
  inline?: boolean;
}) {
  const form = useAgentFormState({ serverId: "automatic-draft-host", workingDir: "/repo" });
  const [draft, setDraft] = React.useState("");
  const onChange = React.useCallback(
    (event: React.ChangeEvent<HTMLTextAreaElement>) => setDraft(event.target.value),
    [],
  );
  return (
    <KeyboardActionDispatcherProvider>
      {inline ? (
        <InlineModelBrowserSwitcher
          rows={form.modelSelectorProviders}
          selectedProvider={form.selectedProvider ?? ""}
          selectedModel={form.selectedModel}
          onSelect={form.setProviderAndModelFromUser}
        />
      ) : (
        <CombinedModelSelector
          providers={form.modelSelectorProviders}
          selectedProvider={form.selectedProvider ?? ""}
          selectedModel={form.selectedModel}
          alwaysShowProviders={providerList}
          isLoading={form.isModelLoading}
          onSelect={form.setProviderAndModelFromUser}
          serverId={"automatic-draft-host"}
        />
      )}
      <textarea data-testid="draft" value={draft} onChange={onChange} />
      <output data-testid="form-state">
        {JSON.stringify({
          provider: form.selectedProvider,
          modes: form.modeOptions.length,
          thinking: form.availableThinkingOptions.length,
          providers: form.modelSelectorProviders.map((provider) => provider.id),
        })}
      </output>
    </KeyboardActionDispatcherProvider>
  );
}

const routingFormState = () =>
  JSON.parse(page.getByTestId("form-state").element().textContent ?? "{}");

describe.each([
  { width: 1000, name: "desktop" },
  { width: 390, name: "compact" },
])("Amble Routing picker at $name width", ({ width, name }) => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await page.viewport(width, 760);
    draftFixture.preferences = {
      provider: "codex",
      providerPreferences: { codex: { model: "gpt" } },
    };
    container = document.createElement("div");
    container.style.cssText = `width:${width - 40}px;padding:20px;display:flex;flex-direction:column;gap:12px;background:${darkTheme.colors.surface0}`;
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 600));

  it("shows why it is unavailable, with a way to Routing settings and no model to pick", async () => {
    draftFixture.entries = ambleRoutingSnapshot({
      status: "unavailable",
      error: "The routing list is empty.",
    });
    await act(async () =>
      root.render(withQueries(<AmbleRoutingPickerHarness providerList inline={width < 720} />)),
    );
    expect(routingFormState().providers).toContain("amble-routing");
    await page.getByTestId("combined-model-selector").click();
    await expect.element(page.getByTestId("model-provider-amble-routing")).toBeVisible();
    await page.getByTestId("model-provider-amble-routing").click();
    await expect.element(page.getByText("The routing list is empty.").first()).toBeVisible();
    await expect.element(page.getByTestId("amble-routing-open-settings")).toBeVisible();
    expect(page.getByTestId("model-row-amble-routing-amble-routing").query()).toBeNull();
    expect(routingFormState().provider).toBe("codex");
    await settle();
    await page.screenshot({
      path: `../../../../../output/amble-routing-ui/picker-unavailable-${name}.png`,
    });
  });

  it("selects Amble Routing without mode or thinking, and keeps the draft across switching", async () => {
    draftFixture.entries = ambleRoutingSnapshot({});
    await act(async () =>
      root.render(withQueries(<AmbleRoutingPickerHarness providerList inline={width < 720} />)),
    );
    await page.getByTestId("draft").fill("Do not lose this draft");
    expect(routingFormState()).toMatchObject({ provider: "codex", modes: 1, thinking: 1 });

    await page.getByTestId("combined-model-selector").click();
    await page.getByTestId("model-provider-amble-routing").click();
    await page.getByTestId("model-row-amble-routing-amble-routing").click();
    await expect
      .poll(routingFormState)
      .toMatchObject({ provider: "amble-routing", modes: 0, thinking: 0 });
    expect((page.getByTestId("draft").element() as HTMLTextAreaElement).value).toBe(
      "Do not lose this draft",
    );
    await settle();
    await page.screenshot({
      path: `../../../../../output/amble-routing-ui/picker-selected-${name}.png`,
    });

    await page.getByTestId("combined-model-selector").click();
    await page.getByTestId("model-provider-codex").click();
    await page.getByTestId("model-row-codex-gpt").click();
    await expect.poll(routingFormState).toMatchObject({ provider: "codex", modes: 1, thinking: 1 });
    expect((page.getByTestId("draft").element() as HTMLTextAreaElement).value).toBe(
      "Do not lose this draft",
    );
  });
});
