import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Closes the sheet, toolbar and menu import loop, which importOriginal never finishes loading.
vi.mock("@/components/ui/menu/menu-surface", () => ({
  MenuSurface: () => null,
  useMenuSurface: () => null,
  isSubPageOpen: () => false,
}));
vi.mock("@/components/ui/menu/menu-item", () => ({
  MenuCheckboxItem: () => null,
  MenuHint: () => null,
  MenuItem: () => null,
  MenuLabel: () => null,
  MenuPage: () => null,
  MenuSeparator: () => null,
  MenuTextField: () => null,
  menuRowContentInset: () => 0,
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    back: () => undefined,
    navigate: () => undefined,
    setParams: () => undefined,
    canGoBack: () => false,
  }),
  router: { push: vi.fn(), replace: vi.fn() },
}));
import type { OrchestrateFooter, OrchestratePanelProps } from "@/features/cross-host/orchestrate";
import { RemoteAgentPanel } from "./remote-agent-panel";

const fixture = vi.hoisted(() => {
  const EXECUTION = "execution";
  const STUDIO = "studio-mac";
  const REMOTE_STUDIO = "remote-111111111111111111111111";
  const state = {
    sourceOffline: false,
    sourceUnsupported: false,
    sourceDenied: false,
    sourceNoRoute: false,
    saved: [] as unknown[],
    createDelay: false,
  };
  const createAgent = vi.fn(async () => ({ id: "agent-1" }));
  const setSelections = vi.fn(async ({ selections }: { selections: unknown[] }) => ({
    selections,
  }));
  const clients = new Map<string, unknown>([
    [
      EXECUTION,
      {
        createAgent,
        remoteModels: {
          getSelections: async () => ({ selections: state.saved }),
          setSelections,
        },
      },
    ],
    [
      STUDIO,
      {
        remoteModels: {
          getSelections: async () => {
            if (state.sourceDenied) throw new Error("denied");
            return { selections: [], sourceProviders: ["opencode"] };
          },
          setSelections: vi.fn(),
        },
      },
    ],
  ]);
  const SOURCE_REF = { sourceServerId: STUDIO, provider: "opencode", model: "deepseek-v4" };
  return {
    EXECUTION,
    REMOTE_STUDIO,
    SOURCE_REF,
    STUDIO,
    clients,
    createAgent,
    setSelections,
    state,
  };
});

const { EXECUTION, REMOTE_STUDIO, SOURCE_REF, STUDIO } = fixture;

const executionSnapshot = {
  entries: [
    {
      provider: "opencode",
      status: "ready",
      enabled: true,
      label: "OpenCode",
      models: [{ id: "gpt-5", label: "GPT-5" }],
    },
    {
      provider: REMOTE_STUDIO,
      status: "ready",
      enabled: true,
      label: "Studio Mac",
      models: [{ provider: REMOTE_STUDIO, id: "deepseek-v4", label: "deepseek-v4" }],
    },
  ],
  isLoading: false,
  isFetching: false,
  isRefreshing: false,
  supportsSnapshot: true,
  error: null,
  refresh: vi.fn(async () => undefined),
  refetchIfStale: vi.fn(),
};

const sourceSnapshot = {
  entries: [
    {
      provider: "opencode",
      status: "ready",
      enabled: true,
      label: "OpenCode",
      models: [
        { id: "deepseek-v4", label: "DeepSeek V4" },
        { id: "qwen3-coder", label: "Qwen3 Coder" },
      ],
    },
  ],
  isLoading: false,
  isFetching: false,
  isRefreshing: false,
  supportsSnapshot: true,
  error: null,
  refresh: vi.fn(async () => undefined),
  refetchIfStale: vi.fn(),
};

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: (serverId: string) => ({
    connectionStatus:
      serverId === "studio-mac" && fixture.state.sourceOffline ? "offline" : "online",
    client: fixture.clients.get(serverId) ?? null,
  }),
  useHosts: () => [
    { serverId: "execution", label: "Studio PC" },
    { serverId: "studio-mac", label: "Studio Mac" },
  ],
  useHostRuntimeClient: (serverId: string) => fixture.clients.get(serverId) ?? null,
  useHostRuntimeIsConnected: (serverId: string) => serverId === "execution",
  useHostRuntimeConnectionStatuses: (serverIds: readonly string[]) =>
    new Map(
      serverIds.map((serverId) => [
        serverId,
        serverId === "studio-mac" && fixture.state.sourceOffline ? "offline" : "online",
      ]),
    ),
}));

vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/host-features")>()),
  useHostFeature: () => true,
  useHostFeatureMap: (serverIds: readonly string[]) =>
    new Map(
      serverIds.map((serverId) => [
        serverId,
        !(serverId === "studio-mac" && fixture.state.sourceUnsupported),
      ]),
    ),
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  fetchProvidersSnapshot: async () => undefined,
  useProvidersSnapshot: (serverId: string) =>
    serverId === "execution"
      ? {
          ...executionSnapshot,
          // A source that is reachable but publishes no route on this computer:
          // its models cannot start an agent here until they are saved.
          entries: fixture.state.sourceNoRoute
            ? executionSnapshot.entries.filter((entry) => entry.provider !== REMOTE_STUDIO)
            : executionSnapshot.entries,
        }
      : sourceSnapshot,
}));

vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: (selector: (value: unknown) => unknown) =>
    selector({
      sessions: {
        execution: {
          workspaces: new Map([
            [
              "workspace-1",
              {
                id: "workspace-1",
                projectId: "amble-project",
                projectDisplayName: "amble",
                projectCustomName: "Amble",
                name: "main",
                title: "Match section padding and model options",
                workspaceDirectory: "/repos/amble",
              },
            ],
            [
              "workspace-2",
              {
                id: "workspace-2",
                projectId: "website-project",
                projectDisplayName: "Website",
                name: "main",
                title: "Refresh the homepage",
                workspaceDirectory: "/repos/website",
              },
            ],
          ]),
        },
      },
    }),
}));

vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: vi.fn() }));

vi.mock("@/components/provider-icons", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/provider-icons")>()),
  getProviderIcon: () => () => null,
  useProviderIcon: () => () => null,
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string, values?: Record<string, string>) =>
        values ? `${key}:${Object.values(values).join(",")}` : key,
    }),
  };
});

vi.mock("@/components/ui/dropdown-menu", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/dropdown-menu")>()),
  DropdownMenu: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    description,
    disabled,
    onSelect,
    selected,
    testID,
  }: {
    children?: React.ReactNode;
    description?: string;
    disabled?: boolean;
    onSelect?: () => void;
    selected?: boolean;
    testID?: string;
  }) => (
    <button
      type="button"
      data-testid={testID}
      disabled={disabled}
      aria-checked={selected ? "true" : "false"}
      onClick={onSelect}
    >
      <span data-testid={`${testID}-label`}>{children}</span>
      {description ? <span data-testid={`${testID}-description`}>{description}</span> : null}
    </button>
  ),
}));

vi.mock("@/components/ui/dropdown-trigger", () => ({
  DropdownTrigger: ({
    accessibilityLabel,
    children,
    disabled,
    testID,
  }: {
    accessibilityLabel?: string;
    children?: React.ReactNode;
    disabled?: boolean;
    testID?: string;
  }) => (
    <button type="button" data-testid={testID} aria-label={accessibilityLabel} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/combobox", () => ({
  Combobox: ({
    children,
    open,
    options = [],
    onSelect,
  }: {
    children?: React.ReactNode;
    open?: boolean;
    options?: { id: string; label: string }[];
    onSelect?: (id: string) => void;
  }) => {
    const handleSelect = React.useCallback(
      (event: React.MouseEvent<HTMLButtonElement>) => {
        const id = event.currentTarget.dataset.optionId;
        if (id) onSelect?.(id);
      },
      [onSelect],
    );
    return open ? (
      <div>
        {children}
        {options.map((option) => (
          <button
            type="button"
            key={option.id}
            data-option-id={option.id}
            data-testid={`project-option-${option.id}`}
            onClick={handleSelect}
          >
            {option.label}
          </button>
        ))}
      </div>
    ) : null;
  },
  ComboboxItem: () => null,
}));

vi.mock("@/components/ui/combobox-trigger", () => ({
  ComboboxTrigger: ({
    children,
    onPress,
    testID,
    disabled,
  }: {
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
    disabled?: boolean;
  }) => (
    <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));

const noop = () => {};

function footer(footerProps: OrchestrateFooter) {
  return (
    <div data-testid="orchestrate-footer">
      {footerProps.disabledReason ? (
        <p data-testid="orchestrate-disabled-reason">{footerProps.disabledReason}</p>
      ) : null}
      <button
        type="button"
        data-testid="orchestrate-primary"
        disabled={footerProps.primaryDisabled}
        onClick={footerProps.onPrimary}
      >
        {footerProps.primaryLabel}
      </button>
    </div>
  );
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function click(node: Element | null | undefined) {
  return act(async () => {
    (node as HTMLElement | null)?.click();
    await flush();
  });
}

describe("RemoteAgentPanel", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onTaskChange = vi.fn();

  function render(props: Partial<OrchestratePanelProps> = {}) {
    return act(async () => {
      root.render(
        <RemoteAgentPanel
          primaryServerId={EXECUTION}
          agentId="chat-agent"
          workspaceId="workspace-1"
          task="Summarise the release notes"
          onTaskChange={onTaskChange}
          onClose={noop}
          renderFooter={footer}
          {...props}
        />,
      );
      await flush();
    });
  }

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    fixture.createAgent.mockClear();
    fixture.setSelections.mockClear();
    onTaskChange.mockClear();
    fixture.state.sourceOffline = false;
    fixture.state.sourceUnsupported = false;
    fixture.state.sourceDenied = false;
    fixture.state.sourceNoRoute = false;
    fixture.state.saved = [];
  });

  it("starts an agent on this computer with the host's own remote provider", async () => {
    fixture.state.saved = [SOURCE_REF];
    await render();

    expect(container.querySelector('[data-testid="remote-agent-runs-on"]')).toBeNull();
    expect(container.querySelector('[data-testid="remote-agent-workspace-trigger"]')).toBeNull();
    await click(container.querySelector('[data-testid="remote-agent-computer-studio-mac"]'));

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="remote-models-selector"]',
    );
    expect(trigger?.textContent).toBe("remoteAgent.chooseModelHint");
    await click(trigger);
    const provider = container.querySelector<HTMLElement>(
      '[data-testid="model-provider-studio-mac::opencode"]',
    );
    expect(provider?.textContent).toContain("OpenCode");
    await click(provider);
    const row = container.querySelector<HTMLElement>(
      '[data-testid="model-row-studio-mac::opencode-deepseek-v4"]',
    );
    expect(row).not.toBeNull();
    await click(row);
    await flush();

    expect(fixture.setSelections).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="orchestrate-disabled-reason"]')).toBeNull();

    await click(container.querySelector('[data-testid="orchestrate-primary"]'));
    expect(fixture.createAgent).toHaveBeenCalledWith({
      config: {
        provider: REMOTE_STUDIO,
        cwd: "/repos/amble",
        model: "deepseek-v4",
        modeId: "build",
      },
      workspaceId: "workspace-1",
      initialPrompt: "Summarise the release notes",
      confirmRemoteAgent: true,
    });
  });

  it("runs in the chat's own workspace without asking for a project", async () => {
    fixture.state.saved = [SOURCE_REF];
    await render({ workspaceId: "workspace-2" });
    expect(container.querySelector('[data-testid="remote-agent-workspace-trigger"]')).toBeNull();
    await click(container.querySelector('[data-testid="remote-agent-computer-studio-mac"]'));
    await click(container.querySelector('[data-testid="remote-models-selector"]'));
    await click(container.querySelector('[data-testid="model-provider-studio-mac::opencode"]'));
    await click(
      container.querySelector('[data-testid="model-row-studio-mac::opencode-deepseek-v4"]'),
    );
    await click(container.querySelector('[data-testid="orchestrate-primary"]'));
    expect(fixture.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: "workspace-2",
        config: expect.objectContaining({ cwd: "/repos/website" }),
      }),
    );
  });

  it("cannot start without a chat workspace and says so", async () => {
    fixture.state.saved = [SOURCE_REF];
    await render({ workspaceId: null });
    await click(container.querySelector('[data-testid="remote-agent-computer-studio-mac"]'));
    await click(container.querySelector('[data-testid="remote-models-selector"]'));
    await click(container.querySelector('[data-testid="model-provider-studio-mac::opencode"]'));
    await click(
      container.querySelector('[data-testid="model-row-studio-mac::opencode-deepseek-v4"]'),
    );
    expect(
      container.querySelector('[data-testid="orchestrate-disabled-reason"]')?.textContent,
    ).toBe("remoteAgent.noProject");
    expect(fixture.createAgent).not.toHaveBeenCalled();
  });

  it("saves an unsaved model through the selection path before it can start an agent", async () => {
    await render();
    await click(container.querySelector('[data-testid="remote-agent-computer-studio-mac"]'));
    await click(container.querySelector('[data-testid="remote-models-selector"]'));
    const provider = container.querySelector<HTMLElement>(
      '[data-testid="model-provider-studio-mac::opencode"]',
    );
    await click(provider);
    await click(
      container.querySelector('[data-testid="model-row-studio-mac::opencode-qwen3-coder"]'),
    );
    await flush();

    expect(fixture.setSelections).toHaveBeenCalledWith({
      selections: [{ sourceServerId: STUDIO, provider: "opencode", model: "qwen3-coder" }],
      sourceLabels: { [EXECUTION]: "Studio PC", [STUDIO]: "Studio Mac" },
    });
    // The host still has no provider for it, so the run stays blocked with the
    // real reason instead of pretending it can start.
    expect(
      container.querySelector('[data-testid="orchestrate-disabled-reason"]')?.textContent,
    ).toBe("remoteAgent.blocked.modelNotSaved");
    expect(
      (container.querySelector('[data-testid="orchestrate-primary"]') as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("names the first unmet requirement instead of a disabled button", async () => {
    await render({ task: "   " });
    expect(
      container.querySelector('[data-testid="orchestrate-disabled-reason"]')?.textContent,
    ).toBe("remoteAgent.blocked.noTask");
    await render();
    expect(
      container.querySelector('[data-testid="orchestrate-disabled-reason"]')?.textContent,
    ).toBe("remoteAgent.blocked.chooseComputer");
  });

  it("refuses to start when the chat holds attachments it cannot carry", async () => {
    await render({ attachmentsUnsupportedReason: "orchestrate.attachmentsUnsupported" });
    expect(
      container.querySelector('[data-testid="orchestrate-disabled-reason"]')?.textContent,
    ).toBe("orchestrate.attachmentsUnsupported");
    const primary = container.querySelector<HTMLButtonElement>(
      '[data-testid="orchestrate-primary"]',
    );
    expect(primary?.disabled).toBe(true);
    // The disabled primary is the whole guard: a press that slipped past the
    // button still must not create an agent from a task with no attachments.
    await click(primary);
    expect(fixture.createAgent).not.toHaveBeenCalled();
  });

  it("distinguishes an offline source from an older host and from denied access", async () => {
    fixture.state.sourceOffline = true;
    await render();
    // Each state is named beside its computer in the picker, and the blocked
    // ones say why they cannot be chosen.
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-label"]')
        ?.textContent,
    ).toBe("Studio Mac · remoteAgent.stateSuffix.offline");
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-description"]')
        ?.textContent,
    ).toBe("remoteAgent.state.offline");
    expect(
      (
        container.querySelector(
          '[data-testid="remote-agent-computer-studio-mac"]',
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      container.querySelector('[data-testid="orchestrate-disabled-reason"]')?.textContent,
    ).toBe("remoteAgent.blocked.noSharing");
    // Nothing is usable, so the panel says so once, under the picker.
    expect(
      container.querySelector('[data-testid="remote-agent-no-usable-computer"]')?.textContent,
    ).toBe("remoteAgent.noUsableComputer");

    fixture.state.sourceOffline = false;
    fixture.state.sourceUnsupported = true;
    await render();
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-label"]')
        ?.textContent,
    ).toBe("Studio Mac · remoteAgent.stateSuffix.unsupported");
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-description"]')
        ?.textContent,
    ).toBe("remoteAgent.state.unsupported");

    fixture.state.sourceUnsupported = false;
    fixture.state.sourceDenied = true;
    await render();
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-label"]')
        ?.textContent,
    ).toBe("Studio Mac · remoteAgent.stateSuffix.denied");
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-description"]')
        ?.textContent,
    ).toBe("remoteAgent.state.denied");
  });

  it("names a usable computer's state without a disabled reason", async () => {
    fixture.state.saved = [SOURCE_REF];
    await render();
    const item = container.querySelector(
      '[data-testid="remote-agent-computer-studio-mac"]',
    ) as HTMLButtonElement;
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-label"]')
        ?.textContent,
    ).toBe("Studio Mac · remoteAgent.stateSuffix.ready");
    expect(item.disabled).toBe(false);
    // A working computer is not a problem, so the panel keeps quiet about it.
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-description"]'),
    ).toBeNull();
    expect(container.querySelector('[data-testid="remote-agent-no-usable-computer"]')).toBeNull();
  });

  it("explains a sharing computer whose models cannot run here yet", async () => {
    fixture.state.sourceNoRoute = true;
    await render();
    const item = container.querySelector(
      '[data-testid="remote-agent-computer-studio-mac"]',
    ) as HTMLButtonElement;
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-label"]')
        ?.textContent,
    ).toBe("Studio Mac · remoteAgent.stateSuffix.ready");
    expect(item.disabled).toBe(true);
    expect(
      container.querySelector('[data-testid="remote-agent-computer-studio-mac-description"]')
        ?.textContent,
    ).toBe("remoteAgent.state.noRunnableModel");
    expect(
      container.querySelector('[data-testid="remote-agent-no-usable-computer"]')?.textContent,
    ).toBe("remoteAgent.noUsableComputer");
  });

  it("ignores a second press while the first create is in flight", async () => {
    fixture.state.saved = [SOURCE_REF];
    let resolveCreate!: (agent: { id: string }) => void;
    fixture.createAgent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = () => resolve({ id: "agent-1" });
        }),
    );
    await render();
    await click(container.querySelector('[data-testid="remote-agent-computer-studio-mac"]'));
    await click(container.querySelector('[data-testid="remote-models-selector"]'));
    await click(container.querySelector('[data-testid="model-provider-studio-mac::opencode"]'));
    await click(
      container.querySelector('[data-testid="model-row-studio-mac::opencode-deepseek-v4"]'),
    );
    await flush();

    const primary = container.querySelector<HTMLButtonElement>(
      '[data-testid="orchestrate-primary"]',
    );
    await act(async () => {
      primary?.click();
      primary?.click();
      await flush();
    });
    expect(fixture.createAgent).toHaveBeenCalledTimes(1);
    expect(primary?.disabled).toBe(true);
    await act(async () => resolveCreate({ id: "agent-1" }));
  });

  it("keeps the shell's task and never rewrites it", async () => {
    fixture.state.saved = [SOURCE_REF];
    await render();
    await click(container.querySelector('[data-testid="remote-agent-computer-studio-mac"]'));
    await click(container.querySelector('[data-testid="remote-models-selector"]'));
    await click(container.querySelector('[data-testid="model-provider-studio-mac::opencode"]'));
    await click(
      container.querySelector('[data-testid="model-row-studio-mac::opencode-deepseek-v4"]'),
    );
    await flush();
    await click(container.querySelector('[data-testid="orchestrate-primary"]'));

    expect(onTaskChange).not.toHaveBeenCalled();
    expect(fixture.createAgent).toHaveBeenCalledWith(
      expect.objectContaining({ initialPrompt: "Summarise the release notes" }),
    );
  });

  it("always states what a remote model can do here", async () => {
    await render();
    expect(
      container.querySelector('[data-testid="remote-agent-capability-note"]')?.textContent,
    ).toBe("remoteAgent.capabilityNote");
  });
});
