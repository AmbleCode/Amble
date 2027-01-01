// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * @vitest-environment jsdom
 */
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import {
  getAcpProviderCatalog,
  type AcpProviderCatalogItem,
} from "@/hooks/use-acp-provider-catalog";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import {
  AgentSoftwareSection,
  ProviderConnectionsSection,
  ProvidersSection,
} from "./providers-section";
import { confirmDialog } from "@/utils/confirm-dialog";

// Hosted provider settings are exercised through their own browser fixture.
vi.mock("@/features/providers/hosted/settings", () => ({
  useHostedProviderSettings: () => ({
    ...hostedState,
    connectorEnabled: true,
    pending: false,
    openAdd: vi.fn(),
    openProvider: vi.fn(),
    setEnabled: vi.fn(),
    error: null,
    sheet: null,
  }),
}));

const hostedState = vi.hoisted(() => ({
  supported: false,
  providers: [] as import("@/features/providers/hosted/state").HostedProvider[],
}));
const routerMock = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("expo-router", () => ({ useRouter: () => routerMock }));

vi.mock("@/features/host-presence/host-distribution", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/host-presence/host-distribution")>()),
  isMacAppStoreDesktop: () => true,
}));

// The consent switches have their own suite; this suite checks their destination.
vi.mock("@/features/safety/third-party-ai-consent", () => ({
  ThirdPartyAiConsentSection: () => <div data-testid="consent-owner" />,
  THIRD_PARTY_AI_INTRO: "",
  requiresThirdPartyAiConsent: true,
}));

vi.mock("@/features/connections/direct-provider-connections", async () => {
  const { usePanelVisible } = await vi.importActual<
    typeof import("@/components/settings/panel-visibility")
  >("@/components/settings/panel-visibility");
  return {
    DirectProviderConnections: () => (
      <div data-testid="direct-provider-connections" data-visible={String(usePanelVisible())} />
    ),
  };
});

vi.mock("@/components/settings/settings-disclosure", () => ({
  SettingsDisclosureRow: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <div data-testid="gateway-accounts-disclosure">
      <span>{title}</span>
      {children}
    </div>
  ),
}));
import { ToastApiProvider } from "@/contexts/toast-api-context";

vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        "server-1": { serverInfo: { permissions: ["daemon.manage"] } },
      },
    }),
}));

// Only the row summary is used here; the rest of the module is the provider settings screens.
// The modal's own steps and tabs have their own suite; here it shows the registry step's content.
vi.mock("@/provider-settings", async () => {
  const { AdaptiveModalSheet } = await import("@/components/adaptive-modal-sheet");
  return {
    ...(await vi.importActual<object>("@/provider-settings/internal/row-summary")),
    readRemovalCopy: (
      await vi.importActual<typeof import("@/provider-settings/internal/instance")>(
        "@/provider-settings/internal/instance",
      )
    ).readRemovalCopy,
    ProviderCopiesSection: () => null,
    AddProviderModal: ({
      registry,
      onClose,
    }: {
      registry: React.ReactNode;
      onClose: () => void;
    }) => (
      <AdaptiveModalSheet
        visible
        header={{ title: "Add provider" }}
        onClose={onClose}
        testID="host-page-add-provider-card"
      >
        {registry}
      </AdaptiveModalSheet>
    ),
  };
});

vi.mock("@/features/providers/ag-ui-settings", () => ({
  useRemoteAgentsClient: () => null,
  RemoteAgents: () => null,
}));

vi.mock("@/features/models/remote-models", () => ({
  RemoteModelsSection: () => <div data-testid="remote-models" />,
}));

vi.mock("@/features/providers/provider-setup", () => ({
  useLocalModels: () => ({ open: () => {}, sheets: null }),
  ProviderSetupSheet: ({ provider }: { provider: string }) => (
    <div data-testid="setup-provider">{provider}</div>
  ),
}));

const {
  theme,
  snapshotState,
  configState,
  patchConfigMock,
  alertMock,
  refreshMock,
  openProviderSettingsMock,
  modeState,
  catalogState,
  hostRuntimeState,
} = vi.hoisted(() => ({
  theme: {
    spacing: { 1: 4, "1.5": 6, 2: 8, 3: 12, 4: 16, 6: 24 },
    iconSize: { sm: 14, md: 20 },
    fontSize: { xs: 11, sm: 13, base: 15 },
    fontFamily: { ui: "sans-serif", mono: "monospace" },
    fontWeight: { normal: "400" },
    borderRadius: { lg: 8 },
    borderWidth: { 1: 1 },
    opacity: { 50: 0.5 },
    colors: {
      surface1: "#111",
      surface2: "#222",
      surface3: "#333",
      foreground: "#fff",
      foregroundMuted: "#aaa",
      border: "#555",
      accent: "#0a84ff",
      statusSuccess: "#00ff00",
      statusWarning: "#ff9500",
      statusDanger: "#ff0000",
      palette: { red: { 300: "#ff6b6b" }, white: "#fff" },
    },
  },
  snapshotState: {
    entries: undefined as ProviderSnapshotEntry[] | undefined,
    isLoading: false,
    isRefreshing: false,
  },
  configState: {
    config: null as MutableDaemonConfig | null,
  },
  patchConfigMock: vi.fn(async () => undefined),
  alertMock: vi.fn(),
  refreshMock: vi.fn(async (_providers?: string[]): Promise<void> => undefined),
  openProviderSettingsMock: vi.fn(),
  modeState: { guided: false },
  catalogState: { fail: false },
  hostRuntimeState: { connected: true, removal: false },
}));

// The section takes one pure rule from the credential pool; its entry would also load the account UI.
vi.mock(
  "@/features/providers/credential-pool",
  () => import("@/features/providers/credential-pool/missing-agent"),
);

vi.mock("react-native", () => ({
  Alert: { alert: alertMock },
  Platform: {
    OS: "web",
    select: (values: Record<string, unknown>) => values.web ?? values.default,
  },
  useWindowDimensions: () => ({
    width: 800,
    height: 600,
    scale: 1,
    fontScale: 1,
  }),
  Dimensions: {
    get: () => ({ width: 800, height: 600, scale: 1, fontScale: 1 }),
    addEventListener: () => ({ remove: () => undefined }),
  },
  View: ({
    children,
    testID,
    style,
  }: {
    children?: React.ReactNode;
    testID?: string;
    style?: React.CSSProperties;
  }) => React.createElement("div", { "data-testid": testID, style }, children),
  Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
    React.createElement("span", { "data-testid": testID }, children),
  Pressable: ({
    children,
    onPress,
    onHoverIn,
    onHoverOut,
    accessibilityRole,
    accessibilityLabel,
    disabled,
    testID,
  }: {
    children?:
      | React.ReactNode
      | ((state: { pressed: boolean; hovered: boolean }) => React.ReactNode);
    onPress?: (event: React.MouseEvent) => void;
    onHoverIn?: () => void;
    onHoverOut?: () => void;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    disabled?: boolean;
    testID?: string;
  }) =>
    React.createElement(
      "div",
      {
        role: accessibilityRole,
        "aria-label": accessibilityLabel,
        "aria-disabled": disabled ? "true" : undefined,
        "data-testid": testID,
        onClick: disabled ? undefined : onPress,
        onMouseEnter: onHoverIn,
        onMouseLeave: onHoverOut,
      },
      typeof children === "function" ? children({ pressed: false, hovered: false }) : children,
    ),
  ActivityIndicator: () => React.createElement("span", { "data-testid": "activity-indicator" }),
  Animated: {
    View: ({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) =>
      React.createElement("div", { style }, children),
    Text: ({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) =>
      React.createElement("span", { style }, children),
    Value: class AnimatedValue {
      constructor(public value: number) {}
      setValue(value: number) {
        this.value = value;
      }
      interpolate() {
        return this;
      }
      addListener() {
        return "animated-value";
      }
      removeListener() {}
      stopAnimation() {}
    },
    timing: () => ({
      start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }),
      stop() {},
      reset() {},
    }),
    loop: () => ({
      start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }),
      stop() {},
    }),
    sequence: () => ({
      start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }),
      stop() {},
    }),
    parallel: () => ({
      start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }),
      stop() {},
    }),
  },
  // Reanimated registers FlatList when it loads; the stub below keeps it out of this suite.
  FlatList: () => null,
}));

vi.mock("react-native-reanimated", () => ({ default: {} }));

vi.mock("react-native-unistyles", () => ({
  StyleSheet: {
    create: (factory: unknown) =>
      typeof factory === "function" ? (factory as (t: typeof theme) => unknown)(theme) : factory,
  },
  useUnistyles: () => ({ theme, rt: { breakpoint: "md" } }),
}));

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      (
        ({
          "settings.providers.providerDetails": "{{name}} provider details",
          "settings.providers.enableProvider": "Enable {{name}}",
          "settings.providers.statuses.disabled": "Disabled",
          "settings.providers.statuses.available": "Available",
          "settings.providers.statuses.activated": "Activated",
          "settings.providers.statuses.loading": "Loading",
          "settings.providers.statuses.error": "Error",
          "settings.providers.statuses.notInstalled": "Not installed",
          "settings.providers.statuses.notCheckedWhileDisabled": "Not checked while disabled",
          "settings.providers.statuses.unavailable": "Unavailable",
          "common.actions.details": "Details",
          "settings.providers.models.one": "1 model",
          "settings.providers.models.many": "{{count}} models",
          "settings.providers.addErrorTitle": "Unable to add provider",
          "settings.providers.updateErrorTitle": "Unable to update provider",
          "settings.providers.actions.menu": "{{name}} actions",
          "settings.providers.actions.setUp": "Set up",
          "settings.providers.actions.setUpNamed": "Set up {{name}}",
          "settings.providers.actions.remove": "Remove provider",
          "settings.providers.actions.removing": "Removing...",
          "settings.providers.remove.confirmTitle": "Remove {{name}}?",
          "settings.providers.remove.confirmMessage":
            "This deletes the provider entry from config.json. It cannot be undone.",
          "settings.providers.remove.confirm": "Remove",
          "settings.providers.remove.errorTitle": "Unable to remove provider",
        })[key] ?? key
      )
        .replaceAll("{{name}}", String(values?.name ?? ""))
        .replaceAll("{{count}}", String(values?.count ?? "")),
  }),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) =>
    React.createElement(
      "button",
      { type: "button", "data-testid": testID, onClick: onPress },
      children,
    ),
}));

vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    disabled,
    accessibilityLabel,
    testID,
  }: {
    value: boolean;
    onValueChange?: (next: boolean) => void;
    disabled?: boolean;
    accessibilityLabel?: string;
    testID?: string;
  }) =>
    React.createElement("div", {
      role: "switch",
      "aria-checked": value ? "true" : "false",
      "aria-disabled": disabled ? "true" : undefined,
      "aria-label": accessibilityLabel,
      "data-testid": testID ?? "provider-switch",
      onClick: (event: React.MouseEvent) => {
        event.stopPropagation();
        if (disabled) return;
        onValueChange?.(!value);
      },
    }),
}));

// The skeleton pulse needs the native Animated driver; the loading state has its own coverage.
vi.mock("@/components/ui/skeleton", () => ({
  SkeletonPulse: () => <span data-testid="skeleton-pulse" />,
  useSkeletonPulse: () => 0,
}));

vi.mock("@/components/ui/loading-spinner", () => ({
  LoadingSpinner: () => React.createElement("span", { "data-testid": "loading-spinner" }),
}));

// The real heading pulls in tooltip and link components that need the native runtime.
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({
    title,
    trailing,
    children,
    testID,
  }: {
    title: string;
    trailing?: React.ReactNode;
    children?: React.ReactNode;
    testID?: string;
  }) => (
    <section data-testid={testID}>
      <h3>{title}</h3>
      {trailing}
      {children}
    </section>
  ),
}));

vi.mock("@/components/settings/headings/settings-info-tip", () => ({
  SettingsInfoTip: () => null,
}));

vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuTrigger: ({
    children,
    onPressIn,
    accessibilityRole,
    accessibilityLabel,
    testID,
  }: {
    children?:
      | React.ReactNode
      | ((state: { pressed: boolean; hovered: boolean; open: boolean }) => React.ReactNode);
    onPressIn?: (event: { stopPropagation: () => void }) => void;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    testID?: string;
  }) =>
    React.createElement(
      "button",
      {
        type: "button",
        role: accessibilityRole,
        "aria-label": accessibilityLabel,
        "data-testid": testID,
        onMouseDown: (event: React.MouseEvent) => onPressIn?.(event),
        onClick: (event: React.MouseEvent) => event.stopPropagation(),
      },
      typeof children === "function"
        ? children({ pressed: false, hovered: false, open: false })
        : children,
    ),
  DropdownMenuContent: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuItem: ({
    children,
    onSelect,
    status,
    pendingLabel,
    testID,
  }: {
    children?: React.ReactNode;
    onSelect?: () => void;
    status?: "idle" | "pending" | "success";
    pendingLabel?: string;
    testID?: string;
  }) =>
    React.createElement(
      "button",
      {
        type: "button",
        "data-testid": testID,
        disabled: status === "pending" || status === "success",
        onClick: (event: React.MouseEvent) => {
          event.stopPropagation();
          onSelect?.();
        },
      },
      status === "pending" ? pendingLabel : children,
    ),
}));

vi.mock("@/components/provider-installation", () => ({
  useProviderInstallation: () => ({
    state: { status: "loading" },
    updates: { status: "loading" },
    action: null,
  }),
}));

vi.mock("@/components/provider-icons", () => ({
  getProviderIcon: (provider: string, _serverId?: string | null) => () =>
    React.createElement("span", { "data-icon": `provider-${provider}` }),
  useProviderIcon: (provider: string) => () =>
    React.createElement("span", { "data-icon": `provider-${provider}` }),
}));

vi.mock("@/stores/provider-settings-store", () => ({
  useProviderSettingsStore: (selector: (state: unknown) => unknown) =>
    selector({ open: openProviderSettingsMock }),
}));

vi.mock("@/components/provider-catalog-list", () => ({
  ProviderCatalogList: ({
    search,
    onSearchChange,
    onInstall,
    installingProviderId,
    onAddHosted,
  }: {
    onAddHosted?: (vendor: string) => void;
    search: string;
    onSearchChange: (value: string) => void;
    onInstall: (entry: AcpProviderCatalogItem) => Promise<void>;
    installingProviderId: string | null;
  }) => {
    if (catalogState.fail) throw new Error("fixture catalog render failure");
    const handleSearchChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => onSearchChange(event.target.value),
      [onSearchChange],
    );
    const handleInstall = React.useCallback(
      () => void onInstall(getAcpProviderCatalog().find((entry) => entry.id === "amp-acp")!),
      [onInstall],
    );
    return (
      <>
        {onAddHosted ? <span data-testid="hosted-catalog-cards" /> : null}
        <input data-testid="provider-catalog-search" value={search} onChange={handleSearchChange} />
        <button
          type="button"
          disabled={installingProviderId !== null}
          data-testid="install-amp"
          onClick={handleInstall}
        >
          Add Amp
        </button>
        <output data-testid="installing-provider">{installingProviderId ?? "idle"}</output>
      </>
    );
  },
}));

vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    children,
    header,
    onClose,
    testID,
  }: {
    children: React.ReactNode;
    header: { title: string };
    onClose: () => void;
    testID: string;
  }) => (
    <div role="dialog" aria-label={header.title} data-testid={testID}>
      <button type="button" onClick={onClose}>
        Close catalog
      </button>
      {children}
    </div>
  ),
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => ({
    entries: snapshotState.entries,
    isLoading: snapshotState.isLoading,
    isFetching: false,
    isRefreshing: snapshotState.isRefreshing,
    error: null,
    supportsSnapshot: true,
    refresh: refreshMock,
    refetchIfStale: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: configState.config,
    isLoading: false,
    patchConfig: patchConfigMock,
  }),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => hostRuntimeState.connected,
}));

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) =>
    feature === "providerRemoval" && hostRuntimeState.removal,
}));

vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: vi.fn(async () => true),
}));

function unexpectedToast(): never {
  throw new Error("Provider row interactions should not display a toast");
}

const toastApi = {
  show: unexpectedToast,
  copied: unexpectedToast,
  error: vi.fn<(message: string) => void>(unexpectedToast),
};

const claudeEntry: ProviderSnapshotEntry = {
  provider: "claude",
  status: "ready",
  enabled: true,
  label: "Claude",
  description: "Claude Code",
  defaultModeId: null,
  modes: [],
  models: [
    { provider: "claude", id: "claude-opus-4-7", label: "Claude Opus 4.7" },
    { provider: "claude", id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
    { provider: "claude", id: "claude-haiku-4-5", label: "Claude Haiku 4.5" },
  ],
};

const disabledCodexEntry: ProviderSnapshotEntry = {
  provider: "codex",
  status: "unavailable",
  enabled: false,
  label: "Codex",
  description: "OpenAI Codex",
  defaultModeId: null,
  modes: [],
};

function makeConfig(providers: MutableDaemonConfig["providers"] = {}): MutableDaemonConfig {
  return {
    relay: { enabled: false },
    mcp: { injectIntoAgents: false },
    browserTools: { enabled: false },
    providers,
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
  };
}

function descendants(el: HTMLElement): HTMLElement[] {
  const content = el;
  return Array.from(content.querySelectorAll<HTMLElement>("*"));
}

function indexOfMatches(nodes: HTMLElement[], selector: string): number {
  return nodes.findIndex((node) => node.matches(selector));
}

function indexOfText(nodes: HTMLElement[], text: string): number {
  return nodes.findIndex((node) => node.textContent?.trim() === text);
}

describe("ProvidersSection", () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    snapshotState.entries = undefined;
    snapshotState.isLoading = false;
    snapshotState.isRefreshing = false;
    configState.config = null;
    patchConfigMock.mockReset();
    alertMock.mockReset();
    patchConfigMock.mockResolvedValue(undefined);
    refreshMock.mockReset();
    refreshMock.mockResolvedValue(undefined);
    openProviderSettingsMock.mockReset();
    routerMock.push.mockReset();
    modeState.guided = false;
    catalogState.fail = false;
    hostRuntimeState.connected = true;
    hostRuntimeState.removal = false;
    hostedState.supported = false;
    hostedState.providers = [];
    toastApi.error.mockReset();
    toastApi.error.mockImplementation(unexpectedToast);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    root = null;
    container?.remove();
    container = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function render(): void {
    act(() => {
      root?.render(
        <ToastApiProvider api={toastApi}>
          <ProvidersSection serverId="server-1" />
        </ToastApiProvider>,
      );
    });
  }

  function findRow(accessibilityLabel: string): HTMLElement {
    const row = container?.querySelector<HTMLElement>(
      `[role="button"][aria-label="${accessibilityLabel}"]`,
    );
    if (!row) throw new Error(`Expected row with aria-label "${accessibilityLabel}"`);
    return row;
  }

  // The trailing controls (switch, menu) sit beside the row's Pressable, inside the row view.
  function findRowView(accessibilityLabel: string): HTMLElement {
    const view = findRow(accessibilityLabel).parentElement;
    if (!view) throw new Error(`Expected row view for "${accessibilityLabel}"`);
    return view;
  }

  async function addAmp() {
    act(() =>
      container!.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]')!.click(),
    );
    await act(async () =>
      container!.querySelector<HTMLElement>('[data-testid="install-amp"]')!.click(),
    );
  }

  it.each(["save", "refresh"] as const)(
    "bounds a stalled provider %s, shows recovery and ignores its late result",
    async (phase) => {
      vi.useFakeTimers();
      toastApi.error.mockImplementation(() => {});
      let complete!: () => void;
      const pending = new Promise<undefined>((resolve) => {
        complete = () => resolve(undefined);
      });
      if (phase === "save") patchConfigMock.mockImplementationOnce(() => pending);
      else refreshMock.mockImplementationOnce(() => pending);
      render();
      await addAmp();
      expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
        "amp-acp",
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      const error = phase === "save" ? "PROVIDER_ADD_TIMEOUT" : "PROVIDER_ADD_REFRESH_TIMEOUT";
      expect(container!.querySelector('[data-testid="provider-add-error"]')!.textContent).toContain(
        error,
      );
      expect(toastApi.error).toHaveBeenCalledWith(expect.stringContaining(error));
      expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
        "idle",
      );
      expect(
        container!.querySelector<HTMLButtonElement>('[data-testid="install-amp"]')!.disabled,
      ).toBe(false);
      await act(async () => complete());
      expect(container!.querySelector('[data-testid="setup-provider"]')).toBeNull();
      if (phase === "save") expect(refreshMock).not.toHaveBeenCalled();
      await act(async () =>
        container!.querySelector<HTMLElement>('[data-testid="install-amp"]')!.click(),
      );
      expect(container!.querySelector('[data-testid="provider-add-error"]')).toBeNull();
      expect(container!.querySelector('[data-testid="setup-provider"]')!.textContent).toBe(
        "amp-acp",
      );
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("closing the catalog retires a pending add without reopening setup or losing search", async () => {
    vi.useFakeTimers();
    let complete!: () => void;
    patchConfigMock.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          complete = () => resolve(undefined);
        }),
    );
    render();
    await addAmp();
    fireEvent.change(container!.querySelector('[data-testid="provider-catalog-search"]')!, {
      target: { value: "Amp" },
    });
    act(() => container!.querySelector<HTMLElement>('[role="dialog"] button')!.click());
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => complete());
    expect(refreshMock).not.toHaveBeenCalled();
    expect(container!.querySelector('[data-testid="setup-provider"]')).toBeNull();
    act(() =>
      container!.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]')!.click(),
    );
    expect(
      container!.querySelector<HTMLInputElement>('[data-testid="provider-catalog-search"]')!.value,
    ).toBe("Amp");
    expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
      "idle",
    );
    expect(toastApi.error).not.toHaveBeenCalled();
  });

  it("contains a catalog render failure and permits retry and dismissal", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    catalogState.fail = true;
    render();
    act(() =>
      container!.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]')!.click(),
    );
    expect(container!.querySelector('[data-testid="provider-catalog-error"]')).not.toBeNull();
    expect(container!.querySelector('[data-testid="host-page-providers-card"]')).not.toBeNull();
    expect(logged).toHaveBeenCalledWith("[ProviderCatalog] PROVIDER_CATALOG_RENDER_FAILED");
    catalogState.fail = false;
    act(() =>
      container!.querySelector<HTMLElement>('[data-testid="provider-catalog-retry"]')!.click(),
    );
    expect(container!.querySelector('[data-testid="provider-catalog-error"]')).toBeNull();
    expect(container!.querySelector('[data-testid="install-amp"]')).not.toBeNull();
    act(() => container!.querySelector<HTMLElement>('[role="dialog"] button')!.click());
    expect(container!.querySelector('[role="dialog"]')).toBeNull();
  });

  it("retires an add when the selected computer disconnects", async () => {
    vi.useFakeTimers();
    let complete!: () => void;
    refreshMock.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          complete = resolve;
        }),
    );
    render();
    await addAmp();
    hostRuntimeState.connected = false;
    render();
    expect(vi.getTimerCount()).toBe(0);
    expect(container!.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => complete());
    hostRuntimeState.connected = true;
    render();
    expect(container!.querySelector('[data-testid="setup-provider"]')).toBeNull();
    expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
      "idle",
    );
    expect(toastApi.error).not.toHaveBeenCalled();
  });

  it("opening another provider retires the catalog add instead of replacing that setup", async () => {
    vi.useFakeTimers();
    snapshotState.entries = [{ ...claudeEntry, status: "unavailable", notInstalled: true }];
    let complete!: () => void;
    patchConfigMock.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          complete = () => resolve(undefined);
        }),
    );
    render();
    await addAmp();
    act(() =>
      container!.querySelector<HTMLElement>('[data-testid="provider-setup-claude"]')!.click(),
    );
    expect(container!.querySelector('[role="dialog"]')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => complete());
    expect(refreshMock).not.toHaveBeenCalled();
    expect(container!.querySelector('[data-testid="setup-provider"]')!.textContent).toBe("claude");
    expect(toastApi.error).not.toHaveBeenCalled();
  });

  it.each([{ selection: ["server-2"] }, { selection: ["server-2", "server-1"] }])(
    "fences delayed provider discovery across computer selections $selection",
    async ({ selection }) => {
      const deferred = () => {
        let resolve!: () => void;
        const promise = new Promise<void>((done) => {
          resolve = done;
        });
        return { promise, resolve };
      };
      const first = deferred();
      const second = deferred();
      refreshMock.mockImplementationOnce(() => first.promise);
      refreshMock.mockImplementationOnce(() => second.promise);
      const renderSoftware = (serverId: string) => {
        act(() =>
          root?.render(
            <ToastApiProvider api={toastApi}>
              <AgentSoftwareSection serverId={serverId} />
            </ToastApiProvider>,
          ),
        );
      };
      const install = async () => {
        act(() =>
          container!.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]')!.click(),
        );
        await act(async () =>
          container!.querySelector<HTMLElement>('[data-testid="install-amp"]')!.click(),
        );
      };

      renderSoftware("server-1");
      await install();
      expect(refreshMock).toHaveBeenCalledTimes(1);
      for (const serverId of selection) renderSoftware(serverId);
      expect(container!.querySelector('[data-testid="setup-provider"]')).toBeNull();
      await install();
      expect(refreshMock).toHaveBeenCalledTimes(2);
      expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
        "amp-acp",
      );

      await act(async () => first.resolve());
      expect(container!.querySelector('[data-testid="setup-provider"]')).toBeNull();
      expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
        "amp-acp",
      );

      await act(async () => second.resolve());
      expect(container!.querySelector('[data-testid="setup-provider"]')!.textContent).toBe(
        "amp-acp",
      );
      expect(container!.querySelector('[data-testid="installing-provider"]')!.textContent).toBe(
        "idle",
      );
      expect(patchConfigMock).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps Connections focused on model accounts", () => {
    act(() =>
      root?.render(
        <ToastApiProvider api={toastApi}>
          <AgentSoftwareSection serverId="server-1" />
        </ToastApiProvider>,
      ),
    );
    act(() => root?.render(<ProviderConnectionsSection serverId="server-1" />));
    expect(container?.querySelector('[data-testid="direct-provider-connections"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="remote-models"]')).toBeNull();
    // The Routing gateway accounts left with the removed provider; managed-AI screening consent is retired.
    expect(container?.querySelector('[data-testid="gateway-accounts-owner"]')).toBeNull();
    expect(container?.textContent).not.toContain("Routing provider keys & accounts");
    expect(container?.querySelector('[data-testid="gateway-accounts-disclosure"]')).toBeNull();
    expect(container?.textContent).not.toContain("Manage gateway sign-ins, keys, endpoints");
    expect(container?.querySelector('[data-testid="routing-model-providers"]')).toBeNull();
  });

  it("pauses direct provider connections when its parent Connections tab is hidden", () => {
    act(() =>
      root?.render(
        <PanelVisibilityProvider visible={false}>
          <ProviderConnectionsSection serverId="server-1" />
        </PanelVisibilityProvider>,
      ),
    );
    expect(
      container
        ?.querySelector('[data-testid="direct-provider-connections"]')
        ?.getAttribute("data-visible"),
    ).toBe("false");
  });

  it("keeps provider setup and consent reachable across mode changes", () => {
    modeState.guided = true;
    snapshotState.entries = [{ ...claudeEntry, status: "unavailable", enabled: true }];
    configState.config = makeConfig();
    render();

    expect(container?.querySelector('[data-testid="direct-provider-connections"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="consent-owner"]')).not.toBeNull();
    const setup = container?.querySelector<HTMLElement>('[data-testid="provider-setup-claude"]');
    expect(setup).not.toBeNull();
    expect(findRow("Claude provider details")?.textContent).toContain("Unavailable");
    expect(findRow("Claude provider details")?.textContent).not.toContain("Not installed");
    act(() => setup?.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
    expect(container?.querySelector('[data-testid="setup-provider"]')?.textContent).toBe("claude");
    expect(openProviderSettingsMock).not.toHaveBeenCalled();

    modeState.guided = false;
    render();
    const connections = container?.querySelector<HTMLElement>(
      '[data-testid="direct-provider-connections"]',
    );
    expect(connections?.getAttribute("data-visible")).toBe("true");
    modeState.guided = true;
    render();
    expect(container?.querySelector('[data-testid="direct-provider-connections"]')).toBe(
      connections,
    );
    expect(container?.querySelector('[data-testid="consent-owner"]')).not.toBeNull();
  });

  it("renders the disabled provider with its server-provided label in snapshot order", () => {
    snapshotState.entries = [claudeEntry, disabledCodexEntry];
    configState.config = makeConfig({ codex: { enabled: false } });

    render();

    const rows = Array.from(
      container?.querySelectorAll<HTMLElement>('[role="button"][aria-label$="provider details"]') ??
        [],
    );
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      "Claude provider details",
      "Codex provider details",
    ]);

    const codexRow = findRow("Codex provider details");
    const codexNodes = descendants(codexRow);
    expect(indexOfText(codexNodes, "Codex")).toBeGreaterThanOrEqual(0);
    expect(indexOfText(codexNodes, "codex")).toBe(-1);
    expect(indexOfText(codexNodes, "Disabled")).toBeGreaterThanOrEqual(0);
  });

  it("uses Codex identity only for saved Codex keys", () => {
    const keyEntry = (provider: string, label: string): ProviderSnapshotEntry => ({
      ...disabledCodexEntry,
      provider,
      label,
      source: "custom",
      enabled: true,
      status: "ready",
      models: Array.from({ length: 7 }, (_, index) => ({
        provider,
        id: `model-${index}`,
        label: `Model ${index}`,
      })),
    });
    snapshotState.entries = [
      { ...disabledCodexEntry, enabled: true, status: "ready" },
      keyEntry("direct-key-one", "Key 1"),
      keyEntry("direct-key-two", "Exampleaccount1"),
      keyEntry("direct-key-legacy", "Older Key"),
      keyEntry("direct-key-null-source", "Null Source"),
      keyEntry("custom-codex", "Custom Codex"),
      keyEntry("direct-key-mismatch", "Other Source"),
      keyEntry("direct-key-claude", "Claude Key"),
    ];
    configState.config = makeConfig({
      "direct-key-one": {
        extends: "codex",
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "codex" },
      },
      "direct-key-two": {
        extends: "codex",
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "codex" },
      },
      "direct-key-legacy": {
        extends: "codex",
        params: { ambleDirectKey: true },
      },
      "direct-key-null-source": {
        extends: "codex",
        params: { ambleDirectKey: true, ambleDirectKeyProvider: null },
      },
      "custom-codex": { extends: "codex" },
      "direct-key-mismatch": {
        extends: "codex",
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "claude" },
      },
      "direct-key-claude": {
        extends: "claude",
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "claude" },
      },
    });

    render();

    expect(
      findRow("Codex provider details")?.querySelector('[data-icon="provider-codex"]'),
    ).not.toBeNull();
    for (const name of ["Key 1", "Exampleaccount1", "Older Key", "Null Source"]) {
      const row = findRow(`Codex - Key: ${name} provider details`);
      expect(row?.textContent).toContain("7 models");
      expect(row?.querySelector('[data-icon="provider-codex"]')).not.toBeNull();
      expect(
        findRowView(`Codex - Key: ${name} provider details`)
          .querySelector('[role="switch"]')
          ?.getAttribute("aria-checked"),
      ).toBe("true");
    }
    expect(
      findRow("Custom Codex provider details")?.querySelector(
        '[data-icon="provider-custom-codex"]',
      ),
    ).not.toBeNull();
    expect(
      findRow("Other Source provider details")?.querySelector(
        '[data-icon="provider-direct-key-mismatch"]',
      ),
    ).not.toBeNull();
    expect(
      findRow("Claude Key provider details")?.querySelector(
        '[data-icon="provider-direct-key-claude"]',
      ),
    ).not.toBeNull();

    act(() => findRow("Codex - Key: Key 1 provider details").click());
    expect(openProviderSettingsMock).toHaveBeenCalledWith({
      serverId: "server-1",
      provider: "direct-key-one",
    });
  });

  it("warns from the row menu that removing a copy deletes its conversations", async () => {
    hostRuntimeState.removal = true;
    snapshotState.entries = [{ ...claudeEntry, provider: "work", label: "Work", source: "custom" }];
    configState.config = makeConfig({ work: { extends: "claude", instanceDir: true } });
    render();

    const remove = [...container!.querySelectorAll("button")].find(
      (button) => button.textContent === "Remove provider",
    );
    await act(async () => remove!.click());

    expect(confirmDialog).toHaveBeenCalledWith(
      expect.objectContaining({ message: "settings.providers.instance.removeMessage" }),
    );
  });

  it("composes the row as chevron, icon, label, status, model count, then switch", () => {
    snapshotState.entries = [claudeEntry];
    configState.config = makeConfig();

    render();

    const row = findRowView("Claude provider details");
    const nodes = descendants(row);
    const chevron = indexOfMatches(nodes, '[data-icon="ChevronRight"]');
    const icon = indexOfMatches(nodes, '[data-icon="provider-claude"]');
    const label = indexOfText(nodes, "Claude");
    const status = indexOfText(nodes, "Available");
    const modelCount = indexOfText(nodes, "3 models");
    const switchEl = indexOfMatches(nodes, '[role="switch"]');

    expect(chevron).toBeGreaterThanOrEqual(0);
    expect(icon).toBeGreaterThan(chevron);
    expect(label).toBeGreaterThan(icon);
    expect(status).toBeGreaterThan(label);
    expect(modelCount).toBeGreaterThan(status);
    expect(switchEl).toBeGreaterThan(modelCount);
  });

  it("keeps readiness readable when a provider is disabled, separate from enablement", () => {
    snapshotState.entries = [{ ...claudeEntry, enabled: false }];
    configState.config = makeConfig({ claude: { enabled: false } });

    render();

    const nodes = descendants(findRow("Claude provider details"));
    expect(indexOfText(nodes, "Available")).toBeGreaterThanOrEqual(0);
    expect(indexOfText(nodes, "3 models")).toBeGreaterThanOrEqual(0);
    expect(indexOfText(nodes, "Disabled")).toBeGreaterThanOrEqual(0);
  });

  it.each([true, false])(
    "hides missing CLI software when enabled=%s while retaining installed failures",
    (enabled) => {
      snapshotState.entries = [
        { ...claudeEntry, status: "error", error: "Sign in again" },
        ...["antigravity", "muse", "codex"].map((provider) => ({
          provider,
          label: provider,
          enabled,
          status: "unavailable" as const,
          notInstalled: true,
        })),
      ];
      configState.config = makeConfig();
      render();
      expect(findRow("Claude provider details")?.textContent).toContain("Sign in again");
      for (const provider of ["antigravity", "muse", "codex"])
        expect(container?.querySelector(`[data-testid="provider-row-${provider}"]`)).toBeNull();
      expect(container?.querySelector('[data-testid="browse-agent-catalog"]')).not.toBeNull();
      expect(patchConfigMock).not.toHaveBeenCalled();
      act(() =>
        container?.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]')?.click(),
      );
      expect(findRow("antigravity provider details")?.textContent).toContain("Not installed");
      act(() => findRow("antigravity provider details").click());
      expect(openProviderSettingsMock).toHaveBeenCalledWith({
        serverId: "server-1",
        provider: "antigravity",
      });
    },
  );

  it("treats an unavailable disabled provider as unchecked, not missing installation", () => {
    // The host seeds disabled providers as status "unavailable" and skips discovery, so this is
    // unknown readiness and must not claim a missing installation or offer Set up.
    snapshotState.entries = [disabledCodexEntry];
    configState.config = makeConfig({ codex: { enabled: false } });

    render();

    const row = findRow("Codex provider details");
    const nodes = descendants(row);
    expect(indexOfText(nodes, "Not checked while disabled")).toBeGreaterThanOrEqual(0);
    expect(indexOfText(nodes, "Not installed")).toBe(-1);
    expect(indexOfText(nodes, "Disabled")).toBeGreaterThanOrEqual(0);
    expect(row?.querySelector('[data-testid="provider-setup-codex"]')).toBeNull();
  });

  it("offers a Set up action that opens the existing provider setup owner", () => {
    snapshotState.entries = [{ ...claudeEntry, status: "unavailable", enabled: true }];
    configState.config = makeConfig();

    render();

    const setup = container?.querySelector<HTMLElement>('[data-testid="provider-setup-claude"]');
    expect(setup).not.toBeNull();
    act(() => {
      setup?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });

    expect(container?.querySelector('[data-testid="setup-provider"]')?.textContent).toBe("claude");
    expect(openProviderSettingsMock).not.toHaveBeenCalled();
  });

  it("routes failing OpenCode Set up directly to setup while row details retain diagnostics", () => {
    snapshotState.entries = [
      {
        ...claudeEntry,
        provider: "opencode",
        label: "OpenCode",
        status: "error",
        enabled: true,
        models: [],
        error: "OpenCode server exited with code 1",
      },
    ];
    configState.config = makeConfig();
    render();
    const setup = container?.querySelector<HTMLElement>('[data-testid="provider-setup-opencode"]');
    expect(setup).not.toBeNull();
    act(() => setup?.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
    expect(container?.querySelector('[data-testid="setup-provider"]')?.textContent).toBe(
      "opencode",
    );
    expect(openProviderSettingsMock).not.toHaveBeenCalled();
    expect(patchConfigMock).not.toHaveBeenCalled();
    act(() =>
      findRow("OpenCode provider details").dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      ),
    );
    expect(openProviderSettingsMock).toHaveBeenCalledWith({
      serverId: "server-1",
      provider: "opencode",
    });
  });

  it("routes the Amble Routing switch to the Routing page instead of provider setup", () => {
    snapshotState.entries = [
      {
        provider: "amble-routing",
        status: "unavailable",
        enabled: true,
        label: "Amble Routing",
        defaultModeId: null,
        modes: [],
        models: [],
        error: "No routing entry can run.",
      },
    ];
    configState.config = makeConfig();

    render();

    // Routing has no Set up button; its switch is the way into the Routing page.
    expect(container?.querySelector('[data-testid="provider-setup-amble-routing"]')).toBeNull();
    const routingSwitch = findRowView("Amble Routing provider details").querySelector<HTMLElement>(
      '[role="switch"]',
    );
    expect(routingSwitch).not.toBeNull();
    act(() => routingSwitch?.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));

    expect(container?.querySelector('[data-testid="setup-provider"]')).toBeNull();
    expect(openProviderSettingsMock).not.toHaveBeenCalled();
    expect(routerMock.push).toHaveBeenCalledOnce();
    const route = JSON.stringify(routerMock.push.mock.calls[0]?.[0]);
    expect(route).toContain("server-1");
    expect(route).toContain("omniroute");

    // Flipping it never writes an enabled flag: Routing has no enabled state of its own.
    expect(patchConfigMock).not.toHaveBeenCalled();
  });

  it("opens the diagnostic sheet when the outer row is pressed for a disabled provider", () => {
    snapshotState.entries = [disabledCodexEntry];
    configState.config = makeConfig({ codex: { enabled: false } });

    render();

    expect(openProviderSettingsMock).not.toHaveBeenCalled();

    const row = findRow("Codex provider details");
    act(() => {
      row.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });

    expect(openProviderSettingsMock).toHaveBeenCalledTimes(1);
    expect(openProviderSettingsMock).toHaveBeenCalledWith({
      serverId: "server-1",
      provider: "codex",
    });
  });

  it("toggles the provider enabled flag through patchConfig when the switch is pressed", async () => {
    snapshotState.entries = [claudeEntry];
    configState.config = makeConfig();

    render();

    const row = findRowView("Claude provider details");
    const switchEl = row?.querySelector<HTMLElement>('[role="switch"]');
    expect(switchEl).not.toBeNull();
    expect(switchEl?.getAttribute("aria-checked")).toBe("true");

    await act(async () => {
      switchEl?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });

    expect(patchConfigMock).toHaveBeenCalledTimes(1);
    expect(patchConfigMock).toHaveBeenCalledWith({
      providers: { claude: { enabled: false } },
    });
  });
  describe("provider toggle hardening", () => {
    function switchFor(label: string): HTMLElement {
      const el = findRowView(label)?.querySelector<HTMLElement>('[role="switch"]');
      if (!el) throw new Error(`Expected switch for ${label}`);
      return el;
    }
    async function press(...labels: string[]) {
      await act(async () => {
        for (const label of labels) switchFor(label).click();
      });
    }
    async function settle(action: () => void) {
      await act(async () => action());
    }
    function deferredSave() {
      let resolve: () => void = () => undefined;
      const promise = new Promise<undefined>((done) => {
        resolve = () => done(undefined);
      });
      return { promise, resolve };
    }
    async function settleAll(saves: Array<{ resolve: () => void }>) {
      await act(async () => {
        for (const save of saves) save.resolve();
      });
    }
    const isDisabled = (el: HTMLElement) =>
      el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true";

    it("flips the switch immediately and disables only that row while saving", async () => {
      snapshotState.entries = [claudeEntry, { ...disabledCodexEntry, enabled: true }];
      configState.config = makeConfig();
      const save = deferredSave();
      patchConfigMock.mockReturnValueOnce(save.promise);
      render();
      await press("Claude provider details");
      expect(switchFor("Claude provider details").getAttribute("aria-checked")).toBe("false");
      expect(isDisabled(switchFor("Claude provider details"))).toBe(true);
      expect(isDisabled(switchFor("Codex provider details"))).toBe(false);
      await press("Claude provider details");
      expect(patchConfigMock).toHaveBeenCalledTimes(1);
      await settle(save.resolve);
      expect(isDisabled(switchFor("Claude provider details"))).toBe(false);
    });

    it("rolls the switch back and reports the error when the host rejects", async () => {
      snapshotState.entries = [claudeEntry];
      configState.config = makeConfig();
      patchConfigMock.mockRejectedValueOnce(new Error("host said no"));
      render();
      await press("Claude provider details");
      expect(switchFor("Claude provider details").getAttribute("aria-checked")).toBe("true");
      expect(alertMock).toHaveBeenCalledWith(expect.any(String), "host said no");
    });

    it("keeps rapid toggles on different rows independent and ends in the last request", async () => {
      snapshotState.entries = [claudeEntry, { ...disabledCodexEntry, enabled: true }];
      configState.config = makeConfig();
      const saves = [deferredSave(), deferredSave()];
      patchConfigMock.mockReturnValueOnce(saves[0]!.promise).mockReturnValueOnce(saves[1]!.promise);
      render();
      await press("Claude provider details", "Codex provider details");
      expect(patchConfigMock).toHaveBeenCalledTimes(2);
      expect(switchFor("Claude provider details").getAttribute("aria-checked")).toBe("false");
      expect(switchFor("Codex provider details").getAttribute("aria-checked")).toBe("false");
      await settleAll(saves);
      await press("Claude provider details");
      expect(patchConfigMock).toHaveBeenLastCalledWith({
        providers: { claude: { enabled: true } },
      });
      expect(switchFor("Claude provider details").getAttribute("aria-checked")).toBe("true");
    });
  });

  it("turning a provider on opens its setup flow after saving", async () => {
    snapshotState.entries = [{ ...claudeEntry, enabled: false }];
    configState.config = makeConfig();
    render();
    const row = findRowView("Claude provider details");
    await act(async () => {
      row?.querySelector<HTMLElement>('[role="switch"]')?.click();
    });
    expect(patchConfigMock).toHaveBeenCalledWith({
      providers: { claude: { enabled: true } },
    });
    expect(document.querySelector('[data-testid="setup-provider"]')?.textContent).toBe("claude");
  });

  it("lists hosted agents as ordinary provider rows and catalog cards", () => {
    snapshotState.entries = [];
    hostedState.supported = true;
    hostedState.providers = [
      {
        id: "desk",
        name: "Research desk",
        vendor: "muse",
        enabled: true,
        paused: false,
        wakeMethod: "check-in",
        lastSeenAt: null,
        nextCheckInAt: null,
        lastError: null,
        wake: null,
      },
    ];
    render();

    expect(findRowView("Research desk provider details").textContent).toContain("Meta Muse");
    act(() =>
      container!.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]')!.click(),
    );
    expect(container!.querySelector('[data-testid="hosted-catalog-cards"]')).not.toBeNull();
  });

  it("keeps the browse catalog out of the default agent list and opens it on demand", () => {
    snapshotState.entries = [claudeEntry];
    configState.config = makeConfig();

    render();

    // The enormous install catalog is not part of the default Agent software page.
    expect(container?.querySelector('[data-testid="host-page-add-provider-card"]')).toBeNull();

    const browse = container?.querySelector<HTMLElement>('[data-testid="browse-agent-catalog"]');
    expect(browse).not.toBeNull();
    act(() => {
      browse?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });

    expect(container?.querySelector('[data-testid="host-page-add-provider-card"]')).not.toBeNull();
    expect(container?.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBeTruthy();
    const search = container?.querySelector<HTMLInputElement>(
      '[data-testid="provider-catalog-search"]',
    );
    if (search) fireEvent.change(search, { target: { value: "codex" } });
    act(() => {
      container?.querySelector<HTMLElement>('[role="dialog"] button')?.click();
    });
    expect(container?.querySelector('[role="dialog"]')).toBeNull();
    act(() => browse?.click());
    expect(
      container?.querySelector<HTMLInputElement>('[data-testid="provider-catalog-search"]')?.value,
    ).toBe("codex");
  });
});
