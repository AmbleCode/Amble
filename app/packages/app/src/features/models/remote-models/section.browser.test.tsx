import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { page } from "vitest/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn() },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
}));
import { RemoteModelsSection } from "./section";
import { useRemoteModelFailures } from "./failure-state";

const fixture = vi.hoisted(() => {
  const state = {
    executionSelections: [] as unknown[],
    sourceFailure: false,
    snapshotError: false,
    offline: new Set<string>(),
    unsupported: new Set<string>(),
    sourceLabel: "Source host",
    admitLocal: false,
    admitOwnerAccounts: false,
    savedSourceLabel: "Saved source host",
    pairedSource: true,
    owner: false,
    sourceDeveloper: false,
    lendingSupport: false,
    terminalToolsSupport: false,
    noGrants: false,
  };
  const sourceEntries: Array<{
    provider: string;
    label: string;
    localEndpointKey?: string;
    enabled: boolean;
    status: string;
    models: { id: string; label: string }[];
  }> = [
    {
      provider: "openai",
      label: "OpenAI",
      enabled: true,
      status: "ready",
      models: [{ id: "gpt-5", label: "GPT-5" }],
    },
    {
      provider: "inference-only",
      label: "Inference only",
      enabled: true,
      status: "ready",
      models: [{ id: "hidden", label: "Hidden" }],
    },
    {
      provider: "codex",
      label: "Codex",
      enabled: true,
      status: "ready",
      models: [{ id: "gpt-codex", label: "Codex model" }],
    },
    {
      provider: "pi",
      label: "Pi",
      enabled: false,
      status: "ready",
      models: [{ id: "pi-model", label: "Pi model" }],
    },
  ];
  const refresh = vi.fn(async () => undefined);
  const setSelections = vi.fn(async ({ selections }: { selections: unknown[] }) => ({
    selections,
  }));
  const legacyLendingGet = vi.fn(async () => {
    throw new Error("New borrower called lending RPC on an older host");
  });
  const clients = new Map([
    [
      "execution",
      {
        remoteModels: {
          getSelections: async () => ({ selections: state.executionSelections }),
          setSelections,
          lending: { get: legacyLendingGet },
        },
      },
    ],
    [
      "source",
      {
        remoteModels: {
          getSelections: async () => {
            if (state.sourceFailure) throw new Error("denied");
            let sourceProviders = ["openai"];
            if (state.noGrants) sourceProviders = [];
            else if (state.admitLocal) sourceProviders = ["openai", "local-one", "local-two"];
            else if (state.admitOwnerAccounts) sourceProviders = ["openai", "codex", "claude"];
            return {
              selections: [],
              sourceProviders,
            };
          },
          setSelections: vi.fn(),
        },
      },
    ],
  ]);
  return { clients, legacyLendingGet, refresh, setSelections, sourceEntries, state };
});

vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: Object.assign(
    (selector: (value: unknown) => unknown) =>
      selector({
        sessions: {
          execution: { serverInfo: { permissions: fixture.state.owner ? ["daemon.manage"] : [] } },
          source: {
            serverInfo: {
              permissions: fixture.state.sourceDeveloper ? ["workspace.write"] : ["daemon.manage"],
            },
          },
        },
      }),
    // The draft store's background cleanup reads the store directly.
    { getState: () => ({ sessions: {} }), subscribe: () => () => undefined },
  ),
}));

vi.mock("@/features/models/local-models", async () => ({
  groupLocalModelProviders: (await import("@/features/models/local-models/provider-groups"))
    .groupLocalModelProviders,
  LocalModelsSheet: ({
    onSelect,
    onClose,
  }: {
    onSelect: (provider: string) => void;
    onClose: () => void;
  }) => {
    const selectLocalModel = React.useCallback(() => onSelect("opencode"), [onSelect]);
    return (
      <div data-testid="local-models-sheet">
        <button type="button" onClick={selectLocalModel}>
          Select local model
        </button>
        <button type="button" onClick={onClose}>
          Close local models
        </button>
      </div>
    );
  },
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => null,
    subscribeAll: () => () => {},
    getSnapshot: () => null,
  }),
  useHostRuntimeSnapshot: (serverId: string) => ({
    connectionStatus: fixture.state.offline.has(serverId) ? "offline" : "online",
    client: fixture.clients.get(serverId) ?? null,
  }),
  useHostRuntimeConnectionStatus: (serverId: string) =>
    fixture.state.offline.has(serverId) ? "offline" : "online",
  useHosts: () => [
    { serverId: "execution", label: "Execution host" },
    ...(fixture.state.pairedSource
      ? [{ serverId: "source", label: fixture.state.sourceLabel }]
      : []),
  ],
  useHostRuntimeClient: (serverId: string) => fixture.clients.get(serverId) ?? null,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatuses: (serverIds: readonly string[]) =>
    new Map(
      serverIds.map((serverId) => [
        serverId,
        fixture.state.offline.has(serverId) ? "offline" : "online",
      ]),
    ),
}));

vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({
    config: {
      providers: {
        savedSource: {
          extends: "remote",
          label: fixture.state.savedSourceLabel,
          remoteModels: [{ sourceServerId: "source", provider: "openai", model: "gpt-5" }],
        },
      },
    },
    isLoading: false,
    patchConfig: vi.fn(),
  }),
}));

vi.mock("@/runtime/host-features", () => ({
  hostSupportsFeature: () => true,
  useHostFeature: (_id: string, feature: string) => {
    if (feature === "modelLending") return fixture.state.lendingSupport;
    if (feature === "remoteModelTerminalTools") return fixture.state.terminalToolsSupport;
    return true;
  },
  useHostFeatureMap: (serverIds: readonly string[]) =>
    new Map(serverIds.map((serverId) => [serverId, !fixture.state.unsupported.has(serverId)])),
}));
vi.mock("@/features/remote-routes/host-remote-access-policy", () => ({
  HostRemoteAccessPolicy: ({ variant }: { variant?: string }) => (
    <div data-testid="host-remote-access-policy" data-variant={variant} />
  ),
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => ({ entries: [] }),
  useProvidersSnapshot: (serverId: string) => ({
    entries: serverId === "source" ? fixture.sourceEntries : [],
    isLoading: false,
    isFetching: false,
    supportsSnapshot: true,
    error: serverId === "source" && fixture.state.snapshotError ? "snapshot unavailable" : null,
    refresh: fixture.refresh,
  }),
}));

vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsBlock: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  SettingsSection: ({
    title,
    testID,
    children,
  }: {
    title: string;
    testID?: string;
    children?: React.ReactNode;
  }) => (
    <section data-testid={testID} aria-label={title}>
      {children}
    </section>
  ),
}));

vi.mock("@/components/settings/headings/settings-group", () => ({
  SettingsGroup: ({ title, children }: { title: string; children?: React.ReactNode }) => (
    <div data-testid={`settings-group-${title}`}>
      <h3>{title}</h3>
      {children}
    </div>
  ),
}));

vi.mock("@/components/ui/status-badge", () => ({
  StatusBadge: ({ label, variant }: { label: string; variant?: string }) => (
    <span data-testid="status-badge" data-status={label} data-variant={variant}>
      {label}
    </span>
  ),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return {
    ...actual,
    useTranslation: () => ({ t: (key: string) => key }),
  };
});

vi.mock("@/components/provider-icons", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/provider-icons")>()),
  getProviderIcon: () => () => null,
  useProviderIcon: () => () => null,
}));

vi.mock("lucide-react-native", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    Monitor: ({ size, color }: { size: number; color: string }) => (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}>
        <rect x="3" y="4" width="18" height="14" rx="2" />
        <path d="M8 22h8m-4-4v4" />
      </svg>
    ),
  };
});

vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ show: vi.fn(), error: vi.fn(), copied: vi.fn() }),
}));

vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({ children, open }: { children?: React.ReactNode; open?: boolean }) =>
    open ? <div>{children}</div> : null,
  ComboboxItem: () => null,
}));

vi.mock("@/components/ui/combobox-trigger", () => ({
  ComboboxTrigger: ({
    children,
    onPress,
    testID,
    disabled,
    accessibilityLabel,
    accessibilityState,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    disabled?: boolean;
    accessibilityLabel?: string;
    accessibilityState?: { expanded?: boolean };
  }) => (
    <button
      type="button"
      data-testid={testID}
      data-expanded={accessibilityState?.expanded ? "true" : "false"}
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    disabled,
    accessibilityLabel,
    accessibilityState,
    leftIcon: LeftIcon,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    disabled?: boolean;
    accessibilityLabel?: string;
    accessibilityState?: { expanded?: boolean };
    leftIcon?: React.ComponentType<{ size?: number; color?: string }>;
  }) => (
    <button
      type="button"
      data-testid={testID}
      data-expanded={accessibilityState?.expanded ? "true" : "false"}
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onPress}
    >
      {LeftIcon ? <LeftIcon size={14} /> : null}
      {children}
    </button>
  ),
}));

const switchCallbacks = new Map<string, (value: boolean) => void>();
function handleSwitchClick(event: React.MouseEvent<HTMLButtonElement>) {
  const button = event.currentTarget;
  const label = button.getAttribute("aria-label");
  const callback = label ? switchCallbacks.get(label) : undefined;
  callback?.(button.getAttribute("aria-checked") !== "true");
}

vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    accessibilityLabel,
  }: {
    value: boolean;
    onValueChange: (value: boolean) => void;
    accessibilityLabel: string;
  }) => {
    switchCallbacks.set(accessibilityLabel, onValueChange);
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={accessibilityLabel}
        onClick={handleSwitchClick}
      />
    );
  },
}));

vi.mock("@/styles/settings", () => ({
  settingsStyles: {
    section: {},
    card: {},
    row: {},
    rowBorder: {},
    rowContent: {},
    rowTitle: {},
    rowHint: {},
    rowError: {},
  },
}));

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

function buttonByLabel(container: HTMLElement, label: string) {
  return [...container.querySelectorAll("button")].find(
    (button) => button.getAttribute("aria-label") === label,
  );
}

function buttonByText(container: HTMLElement, text: string) {
  return [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes(text),
  );
}

describe("RemoteModelsSection", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    fixture.setSelections.mockClear();
    fixture.refresh.mockClear();
    fixture.state.executionSelections = [];
    fixture.state.sourceFailure = false;
    fixture.state.snapshotError = false;
    fixture.state.offline.clear();
    fixture.state.unsupported.clear();
    fixture.state.sourceLabel = "Source host";
    fixture.state.savedSourceLabel = "Saved source host";
    fixture.state.pairedSource = true;
    fixture.state.owner = false;
    fixture.state.sourceDeveloper = false;
    fixture.state.lendingSupport = false;
    fixture.state.terminalToolsSupport = false;
    fixture.state.noGrants = false;
    fixture.state.admitOwnerAccounts = false;
    useRemoteModelFailures.setState({ bySource: {} });
  });

  it("explains both directions and keeps chosen models under their computer", async () => {
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);

    const section = container.querySelector('[data-testid="remote-models-section"]');
    expect(section?.getAttribute("aria-label")).toBe("Models across computers");
    expect(
      section?.querySelector('[data-testid="remote-models-restrictions-warning"]'),
    ).not.toBeNull();
    expect(section?.textContent).toContain(
      "Use models running on your other computers or share this computer's models",
    );
    expect(section?.textContent).toContain(
      "instructions and any file contents the model reads go to the computer running the model",
    );
    const sourceCard = container.querySelector('[data-testid="remote-model-source-source"]');
    expect(sourceCard?.textContent).toContain(
      "These agents can read, edit and create files in this project. Terminal commands aren't available.",
    );
    expect(sourceCard?.textContent).toContain(
      "Keep this app connected to both computers while an agent runs.",
    );
    expect(container.querySelector('[data-testid="remote-models-how-it-works"]')).toBeNull();

    // The saved model is listed with the computer it comes from and stays removable.
    expect(container.textContent).toContain("In use on this computer (1)");
    expect(sourceCard?.textContent).toContain("Chosen models (1)");
    expect(sourceCard?.textContent).toContain("GPT-5");
    expect(
      container.querySelector(
        '[data-testid="remote-model-source-source"] [data-testid^="remote-model-in-use-"]',
      ),
    ).not.toBeNull();
    // A working model is a quiet check, not a status pill.
    expect(container.querySelector('[data-status="Ready"]')).toBeNull();
    expect(container.querySelector('[aria-label="Ready"]')).not.toBeNull();
  });

  it("tags a chosen model whose provider restricts sharing and links its terms", async () => {
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "codex", model: "gpt-codex" },
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.querySelector('[data-testid="codex-restricted-tag"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="codex-sharing-terms-link"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="openai-restricted-tag"]')).toBeNull();
  });

  it("describes terminal control only when the execution host advertises it", async () => {
    fixture.state.terminalToolsSupport = true;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    const sourceCard = container.querySelector('[data-testid="remote-model-source-source"]');
    expect(sourceCard?.textContent).toContain(
      "control their own terminal sessions in this project",
    );
    expect(sourceCard?.textContent).not.toContain("Terminal commands aren't available");
  });

  it("shows an empty in-use list before anything is chosen", async () => {
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.querySelector('[data-testid="remote-model-in-use"]')?.textContent).toContain(
      "No models chosen yet.",
    );
  });

  it("names an offline paired computer and keeps two chosen models inside it", async () => {
    fixture.state.offline.add("source");
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
      { sourceServerId: "source", provider: "openai", model: "gpt-4.1" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    const card = container.querySelector('[data-testid="remote-model-source-source"]');
    expect(card?.textContent).toContain("Source host");
    expect(card?.textContent).toContain("Offline");
    expect(card?.textContent).toContain("Chosen models (2)");
    expect(card?.textContent).toContain("gpt-5");
    expect(card?.textContent).toContain("gpt-4.1");
    expect(container.textContent).not.toContain("No other computers paired");
    expect(container.textContent).toContain("In use on this computer (2)");
  });

  it("names the state when no other computer is paired", async () => {
    fixture.state.pairedSource = false;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.textContent).toContain("No other computers paired");
    expect(container.querySelector('[data-testid="remote-model-source-source"]')).toBeNull();
  });

  it("uses the saved remote provider label after a pairing is removed", async () => {
    fixture.state.pairedSource = false;
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    const orphan = container.querySelector('[data-testid="remote-model-source-source"]');
    expect(orphan?.textContent).toContain("Saved source host");
    expect(orphan?.textContent).toContain("Not paired");
    expect(orphan?.textContent).not.toContain("source ·");
  });

  it("shows the internal selection cap only when four places remain", async () => {
    fixture.state.executionSelections = Array.from({ length: 28 }, (_, index) => ({
      sourceServerId: "source",
      provider: "openai",
      model: `model-${index}`,
    }));
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.textContent).toContain("In use on this computer (28 of 32)");
  });

  it("selects signed-in Codex and Claude models admitted by the Owner source", async () => {
    fixture.state.admitOwnerAccounts = true;
    fixture.state.owner = true;
    const originalLength = fixture.sourceEntries.length;
    fixture.sourceEntries.push({
      provider: "claude",
      label: "Claude",
      enabled: true,
      status: "ready",
      models: [{ id: "claude-model", label: "Claude model" }],
    });
    try {
      await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
      await act(flush);
      expect(
        container.querySelector('[data-testid="remote-model-source-source"]')?.textContent,
      ).toContain("3 providers ready · 3 models");
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>('[data-testid="remote-models-selector-source"]')
          ?.click(),
      );
      for (const [provider, model] of [
        ["codex", "gpt-codex"],
        ["claude", "claude-model"],
      ]) {
        await act(async () =>
          container
            .querySelector<HTMLElement>(`[data-testid="model-provider-source::${provider}"]`)
            ?.click(),
        );
        const row = container.querySelector<HTMLElement>(
          `[data-testid="model-row-source::${provider}-${model}"]`,
        );
        expect(row).not.toBeNull();
        await act(async () => row?.click());
        await act(flush);
        expect(fixture.setSelections).toHaveBeenLastCalledWith(
          expect.objectContaining({
            selections: expect.arrayContaining([{ sourceServerId: "source", provider, model }]),
          }),
        );
        // Reopen the provider list without losing the first account model selection.
        if (provider === "codex") {
          const trigger = container.querySelector<HTMLButtonElement>(
            '[data-testid="remote-models-selector-source"]',
          );
          await act(async () => trigger?.click());
          await act(async () => trigger?.click());
        }
      }
      await page.screenshot({
        path: "../../../../.vitest-screenshots/owner-account-remote-models.png",
      });
    } finally {
      fixture.sourceEntries.splice(originalLength);
    }
  });

  it("offers only source providers admitted by the source host and saves an exact tuple", async () => {
    container.style.width = "320px";
    await act(async () => {
      root.render(<RemoteModelsSection serverId="execution" />);
    });
    await act(flush);

    const card = container.querySelector<HTMLElement>('[data-testid="remote-model-source-source"]');
    expect(card?.textContent).toContain("1 provider ready · 1 model");
    expect(card?.textContent).not.toContain("Source host (computer)");
    expect(
      container
        .querySelector('[data-testid="remote-model-source-icon-source"]')
        ?.getBoundingClientRect().width,
    ).toBe(20);
    expect(
      container.querySelector('[data-testid="remote-model-source-icon-source"] svg'),
    ).not.toBeNull();
    await page.screenshot({
      path: "../../../../.vitest-screenshots/remote-model-source-320.png",
      element: card as HTMLElement,
    });
    // Model names stay in the browser, not in the card.
    expect(container.textContent).not.toContain("GPT-5");

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="remote-models-selector-source"]',
    );
    expect(trigger).not.toBeNull();
    expect(trigger?.textContent).toBe("Choose models");
    expect(trigger?.getAttribute("aria-label")).toBe("Choose models from Source host");
    await act(async () => trigger?.click());
    const provider = container.querySelector<HTMLElement>(
      '[data-testid="model-provider-source::openai"]',
    );
    expect(provider?.textContent).toContain("OpenAI");
    expect(container.textContent).not.toContain("GPT-5");
    await act(async () => provider?.click());
    expect(container.textContent).toContain("GPT-5");
    expect(container.textContent).not.toContain("Hidden");
    expect(container.textContent).not.toContain("Codex model");

    const row = container.querySelector<HTMLElement>(
      '[data-testid="model-row-source::openai-gpt-5"]',
    );
    expect(row).not.toBeNull();
    await act(async () => row?.click());
    await act(flush);

    expect(fixture.setSelections).toHaveBeenCalledWith({
      selections: [{ sourceServerId: "source", provider: "openai", model: "gpt-5" }],
      sourceLabels: { execution: "Execution host", source: "Source host" },
    });
    // A bounded selection keeps the browser open on the same model, checked off,
    // and the choice is listed as in use rather than silently accepted.
    expect(
      container
        .querySelector('[data-testid="model-row-source::openai-gpt-5"]')
        ?.getAttribute("aria-selected"),
    ).toBe("true");
    expect(container.textContent).toContain("In use on this computer (1)");
  });

  it("shows one local endpoint in a source card and selects the second model's original tuple", async () => {
    fixture.state.admitLocal = true;
    fixture.sourceEntries.push(
      {
        provider: "local-one",
        label: "Local · Ollama",
        localEndpointKey: "endpoint",
        enabled: true,
        status: "ready",
        models: [{ id: "local/one", label: "One" }],
      },
      {
        provider: "local-two",
        label: "Local · Ollama",
        localEndpointKey: "endpoint",
        enabled: true,
        status: "ready",
        models: [{ id: "local/two", label: "Two" }],
      },
    );
    try {
      await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
      await act(flush);
      const card = container.querySelector<HTMLElement>(
        '[data-testid="remote-model-source-source"]',
      );
      expect(card?.textContent).toContain("2 providers ready · 3 models");
      await act(async () =>
        container
          .querySelector<HTMLElement>('[data-testid="remote-model-details-source-toggle"]')
          ?.click(),
      );
      expect(
        container.querySelector('[data-testid="remote-model-detail-ready-source"]')?.textContent,
      ).toContain("Local · Ollama · 2 models");
      await act(async () =>
        container
          .querySelector<HTMLElement>('[data-testid="remote-models-selector-source"]')
          ?.click(),
      );
      expect(
        container.querySelectorAll('[data-testid^="model-provider-source::local-"]'),
      ).toHaveLength(1);
      await act(async () =>
        container
          .querySelector<HTMLElement>('[data-testid="model-provider-source::local-one"]')
          ?.click(),
      );
      const second = container.querySelector<HTMLElement>(
        '[data-testid="model-row-source::local-two-local/two"]',
      );
      expect(second).not.toBeNull();
      await act(async () => second?.click());
      await act(flush);
      expect(fixture.setSelections).toHaveBeenCalledWith({
        selections: [{ sourceServerId: "source", provider: "local-two", model: "local/two" }],
        sourceLabels: { execution: "Execution host", source: "Source host" },
      });
    } finally {
      fixture.sourceEntries.splice(-2);
      fixture.state.admitLocal = false;
    }
  });

  it("shows one local endpoint in a source card and selects the second model's original tuple", async () => {
    fixture.state.admitLocal = true;
    fixture.sourceEntries.push(
      {
        provider: "local-one",
        label: "Local · Ollama",
        localEndpointKey: "endpoint",
        enabled: true,
        status: "ready",
        models: [{ id: "local/one", label: "One" }],
      },
      {
        provider: "local-two",
        label: "Local · Ollama",
        localEndpointKey: "endpoint",
        enabled: true,
        status: "ready",
        models: [{ id: "local/two", label: "Two" }],
      },
    );
    try {
      await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
      await act(flush);
      const card = container.querySelector<HTMLElement>(
        '[data-testid="remote-model-source-source"]',
      );
      expect(card?.textContent).toContain("2 providers ready · 3 models");
      await act(async () =>
        container
          .querySelector<HTMLElement>('[data-testid="remote-model-details-source-toggle"]')
          ?.click(),
      );
      expect(
        container.querySelector('[data-testid="remote-model-detail-ready-source"]')?.textContent,
      ).toContain("Local · Ollama · 2 models");
      await act(async () =>
        container
          .querySelector<HTMLElement>('[data-testid="remote-models-selector-source"]')
          ?.click(),
      );
      expect(
        container.querySelectorAll('[data-testid^="model-provider-source::local-"]'),
      ).toHaveLength(1);
      await act(async () =>
        container
          .querySelector<HTMLElement>('[data-testid="model-provider-source::local-one"]')
          ?.click(),
      );
      const second = container.querySelector<HTMLElement>(
        '[data-testid="model-row-source::local-two-local/two"]',
      );
      expect(second).not.toBeNull();
      await act(async () => second?.click());
      await act(flush);
      expect(fixture.setSelections).toHaveBeenCalledWith({
        selections: [{ sourceServerId: "source", provider: "local-two", model: "local/two" }],
        sourceLabels: { execution: "Execution host", source: "Source host" },
      });
    } finally {
      fixture.sourceEntries.splice(-2);
      fixture.state.admitLocal = false;
    }
  });

  it("groups the discovered providers behind a collapsed per-computer disclosure", async () => {
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);

    const toggle = container.querySelector<HTMLElement>(
      '[data-testid="remote-model-details-source-toggle"]',
    );
    expect(toggle?.getAttribute("data-expanded")).toBe("false");
    expect(container.querySelector('[data-testid="remote-model-detail-ready-source"]')).toBeNull();
    await act(async () => toggle?.click());

    const ready = container.querySelector('[data-testid="remote-model-detail-ready-source"]');
    expect(ready?.textContent).toContain("Ready to share");
    expect(ready?.textContent).toContain("OpenAI · 1 model");
    const blocked = container.querySelector('[data-testid="remote-model-detail-blocked-source"]');
    expect(blocked?.textContent).toContain("Not shareable yet");
    expect(blocked?.textContent).toContain("Codex — use a local account in Connections");
    expect(blocked?.textContent).toContain("Inference only — not supported for sharing yet");
    const off = container.querySelector('[data-testid="remote-model-detail-off-source"]');
    expect(off?.textContent).toContain("Turned off on Source host");
    expect(off?.textContent).toContain("Pi");
  });

  it("opens the source host's local-model setup without changing the execution selection", async () => {
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    await act(async () =>
      container
        .querySelector<HTMLElement>('[data-testid="remote-model-details-source-toggle"]')
        ?.click(),
    );
    const find = buttonByLabel(container, "Find local models on Source host");
    expect(find).toBeDefined();
    expect(find?.textContent).toBe("Find local models on Source host");
    await act(async () => find?.click());
    expect(container.querySelector('[data-testid="local-models-sheet"]')).not.toBeNull();
    await act(async () => buttonByText(container, "Select local model")?.click());
    expect(fixture.refresh).toHaveBeenCalledWith(["opencode"]);
    expect(fixture.setSelections).not.toHaveBeenCalled();
  });

  it("keeps each unreachable computer on its own status and one hint line", async () => {
    fixture.state.offline.add("source");
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    const card = container.querySelector<HTMLElement>('[data-testid="remote-model-source-source"]');
    expect(card?.querySelector('[data-testid="status-badge"]')?.textContent).toBe("Offline");
    expect(card?.textContent).toContain("Reconnect this computer to see its models");
    expect(container.querySelector('[data-testid="remote-models-selector-source"]')).toBeNull();
    expect(container.querySelector('[data-testid="remote-model-details-source"]')).toBeNull();
    fixture.state.offline.clear();

    fixture.state.unsupported.add("source");
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(
      container.querySelector(
        '[data-testid="remote-model-source-source"] [data-testid="status-badge"]',
      )?.textContent,
    ).toBe("Update needed");
    expect(container.textContent).toContain("update it to share models");
  });

  it("distinguishes unavailable source discovery from an empty eligible catalog", async () => {
    fixture.state.sourceFailure = true;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.textContent).toContain("Access unavailable");
    expect(container.textContent).not.toContain("No remote models are available");
    expect(container.textContent).not.toContain("Nothing to share");
  });

  it("keeps cached provider names visible but does not select models after snapshot failure", async () => {
    fixture.state.snapshotError = true;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.textContent).toContain("Access unavailable");
    await act(async () =>
      container
        .querySelector<HTMLElement>('[data-testid="remote-model-details-source-toggle"]')
        ?.click(),
    );
    expect(container.textContent).toContain("OpenAI");
    expect(container.querySelector('[data-testid="remote-models-selector-source"]')).toBeNull();
    expect(container.textContent).not.toContain("No remote models are available");
  });

  it("removes an in-use model that its computer can no longer offer", async () => {
    fixture.state.executionSelections = [
      { sourceServerId: "old-host", provider: "openai", model: "gone" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);

    expect(container.textContent).toContain("gone");
    // A removed pairing keeps its saved model and its removal action together.
    const orphan = container.querySelector('[data-testid="remote-model-source-old-host"]');
    expect(orphan?.textContent).toContain("Not paired");
    expect(orphan?.textContent).toContain("gone");
    expect(orphan?.textContent).toContain("Offline");
    expect(container.textContent).not.toContain("Source computer offline");
    const remove = buttonByLabel(container, "Stop using gone from old-host");
    expect(remove).not.toBeUndefined();
    await act(async () => remove?.click());
    expect(fixture.setSelections).toHaveBeenCalledWith({
      selections: [],
      sourceLabels: { execution: "Execution host", source: "Source host" },
    });
  });

  it("reports an offline computer as the reason an in-use model cannot run", async () => {
    fixture.state.offline.add("source");
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(
      container.querySelector('[data-testid="remote-model-source-source"]')?.textContent,
    ).toContain("Chosen models (1)");
    expect(
      container.querySelector('[data-testid="remote-model-source-source"]')?.textContent,
    ).toContain("Offline");
    expect(container.textContent).not.toContain("Source computer offline");
  });

  it("keeps the reason an in-use model cannot run when the word does not say it", async () => {
    fixture.state.unsupported.add("source");
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    // The word says only "Unavailable", so the line keeps saying why.
    expect(
      container.querySelector('[data-testid="remote-model-source-source"]')?.textContent,
    ).toContain("Unavailable");
    expect(container.textContent).toContain("Source computer needs an update");
  });

  it("ignores a save response after switching execution hosts", async () => {
    fixture.state.executionSelections = [
      { sourceServerId: "source", provider: "openai", model: "gpt-5" },
    ];
    let resolveSave!: (result: { selections: unknown[] }) => void;
    fixture.setSelections.mockImplementationOnce(
      ({ selections }: { selections: unknown[] }) =>
        new Promise((resolve) => {
          resolveSave = () => resolve({ selections });
        }),
    );
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    await act(async () => buttonByLabel(container, "Stop using GPT-5 from Source host")?.click());
    await act(async () => root.render(<RemoteModelsSection serverId="source" />));
    await act(async () =>
      resolveSave({
        selections: [{ sourceServerId: "source", provider: "openai", model: "gpt-5" }],
      }),
    );
    expect(container.textContent).not.toContain("GPT-5");
  });

  it("truncates a long computer or model name but keeps the full name reachable", async () => {
    fixture.state.sourceLabel = "Robinson's PCIe workstation in the garage loft above the shed";
    fixture.state.executionSelections = [
      {
        sourceServerId: "source",
        provider: "openai",
        model: "an-extremely-long-remote-model-identifier-that-cannot-fit",
      },
    ];
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);

    const card = container.querySelector<HTMLElement>('[data-testid="remote-model-source-source"]');
    const computer = [...(card?.querySelectorAll("[aria-label]") ?? [])].find((element) =>
      element.getAttribute("aria-label")?.startsWith("Robinson"),
    );
    expect(computer?.getAttribute("aria-label")).toBe(
      "Robinson's PCIe workstation in the garage loft above the shed",
    );
    expect(computer?.textContent).toContain("Robinson's PCIe workstation in the garage");
    const model = [...container.querySelectorAll("[aria-label]")].find((element) =>
      element.getAttribute("aria-label")?.startsWith("an-extremely-long"),
    );
    expect(model?.getAttribute("aria-label")).toBe(
      "an-extremely-long-remote-model-identifier-that-cannot-fit from Robinson's PCIe workstation in the garage loft above the shed",
    );
  });

  it("shows the sharing switch under its heading, then the way to the other permissions", async () => {
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    const heading = container.querySelector('[data-testid="remote-models-sharing-heading"]');
    const policy = container.querySelector('[data-testid="host-remote-access-policy"]');
    const link = container.querySelector('[data-testid="host-permissions-open"]');
    expect(heading?.textContent).toBe("Share this computer's models");
    // The heading names the policy, so it renders as one card with no second section heading.
    expect(policy?.getAttribute("data-variant")).toBe("models-sharing");
    expect(heading!.compareDocumentPosition(policy!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(policy!.compareDocumentPosition(link!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(link!.closest('[data-testid="remote-models-section"]')).not.toBeNull();
  });

  it("keeps the old lender card and hides owner controls from non-owners", async () => {
    fixture.state.owner = true;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.querySelector('[data-testid="host-permissions-open"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="model-lending-section"]')).toBeNull();
    expect(fixture.legacyLendingGet).not.toHaveBeenCalled();
    fixture.state.lendingSupport = true;
    fixture.state.owner = false;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    expect(container.querySelector('[data-testid="model-lending-section"]')).toBeNull();
    expect(fixture.legacyLendingGet).not.toHaveBeenCalled();
  });

  it("names a Developer source with no grant", async () => {
    fixture.state.sourceDeveloper = true;
    fixture.state.noGrants = true;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    expect(container.textContent).toContain("Source host hasn't shared any models with you yet.");
    expect(container.textContent).not.toContain("No other computers paired");
    expect(container.querySelector('[data-testid="remote-model-source-source"]')).not.toBeNull();
  });

  it("maps failures on a borrowed model to plain source states", async () => {
    fixture.state.sourceDeveloper = true;
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    for (const [code, label] of [
      ["REMOTE_MODEL_LIMIT_REACHED", "Daily limit reached on Source host"],
      ["REMOTE_MODEL_BUSY", "Source host is busy with other requests"],
      ["REMOTE_MODEL_DENIED", "Source host no longer shares this model"],
    ] as const) {
      await act(async () => useRemoteModelFailures.getState().report("source", code));
      expect(container.textContent).toContain(label);
    }
  });

  it("shows the original shared provider error and clears it after success", async () => {
    await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
    await act(flush);
    const message = "You've hit your limit · resets 4am (America/Chicago).";
    await act(async () =>
      useRemoteModelFailures.getState().report("source", "REMOTE_MODEL_FAILED", { message }),
    );
    expect(container.textContent).toContain(message);
    expect(container.textContent).not.toContain("REMOTE_MODEL_FAILED");
    await act(async () => useRemoteModelFailures.getState().report("source", null));
    expect(container.textContent).not.toContain(message);
  });

  it("keeps the section and its cards inside the width at desktop and compact sizes", async () => {
    for (const width of [1280, 390]) {
      await page.viewport(width, 844);
      await act(async () => root.render(<RemoteModelsSection serverId="execution" />));
      await act(flush);
      const section = container.querySelector<HTMLElement>('[data-testid="remote-models-section"]');
      expect(section).not.toBeNull();
      const bounds = section!.getBoundingClientRect();
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(width);
      const trigger = container.querySelector<HTMLElement>(
        '[data-testid="remote-models-selector-source"]',
      );
      expect(trigger!.getBoundingClientRect().right).toBeLessThanOrEqual(width);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1);
      await page.screenshot({ path: `../../../../.vitest-screenshots/remote-models-${width}.png` });
    }
  });
});
