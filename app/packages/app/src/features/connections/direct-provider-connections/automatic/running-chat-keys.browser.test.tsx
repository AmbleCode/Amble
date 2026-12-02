// A running chat's model picker edits that chat's key order and switching membership. Before this
// was wired, the picker told people to update Amble even when the computer was current.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { AUTOMATIC_KEY_ORDER_LABEL } from "@getpaseo/protocol/agent-labels";
import { AUTOMATIC_KEY_SELECTION_LABEL } from "@getpaseo/protocol/automatic-key-selection";
import { CommandCenterProvider } from "@/command-center/provider";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { lightTheme } from "@/styles/theme";

// Hooks return the same objects on every render, as the real ones do: the controls register
// their actions in effects keyed on these values.
const fixture = vi.hoisted(() => ({
  snapshot: {
    entries: [] as ProviderSnapshotEntry[],
    isLoading: false,
    isRefreshing: false,
    error: null,
    refresh: async () => undefined,
    refetchIfStale: () => undefined,
  },
}));

vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: () => fixture.snapshot,
  fetchProvidersSnapshot: async () => fixture.snapshot,
}));
vi.mock("@/hooks/use-form-preferences", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-form-preferences")>();
  const value = { preferences: {}, isLoading: false, updatePreferences: async () => ({}) };
  return { ...actual, useFormPreferences: () => value };
});
// Every name the controls' import graph loads. No connection is opened.
vi.mock("@/runtime/host-runtime", () => {
  const store = new Proxy({}, { get: () => () => null });
  const hosts = [{ serverId: "host", platform: "windows" }];
  const statuses = new Map<string, string>();
  const mutations = {};
  return {
    getHostRuntimeStore: () => store,
    isHostRuntimeConnected: () => false,
    isHostRuntimeDirectoryLoading: () => false,
    useHostMutations: () => mutations,
    useHostRegistryLoaded: () => true,
    useHostRuntimeAgentDirectoryStatus: () => "ready",
    useHostRuntimeClient: () => null,
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeConnectionStatuses: () => statuses,
    useHostRuntimeIsConnected: () => false,
    useHostRuntimeLastError: () => null,
    useHostRuntimeSnapshot: () => null,
    useHosts: () => hosts,
  };
});
vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  const labels: Record<string, string> = Object.fromEntries(
    Object.entries(en.modelSelector).map(([key, value]) => [`modelSelector.${key}`, value]),
  );
  const t = (key: string, options?: Record<string, string | number>) =>
    (labels[key] ?? key).replace(/{{(\w+)}}/g, (_match, name: string) =>
      String(options?.[name] ?? ""),
    );
  const translation = { t, i18n: { language: "en" } };
  return { ...actual, useTranslation: () => translation };
});
vi.mock("expo-router", () => {
  const router = {
    back: vi.fn(),
    canGoBack: vi.fn(() => false),
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    setParams: vi.fn(),
  };
  const params = {};
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => params,
    usePathname: () => "/",
    useFocusEffect: () => undefined,
    useNavigation: () => router,
    Redirect: () => null,
  };
});

import { AgentControls } from "@/composer/agent-controls";

const toasts = { show: () => () => undefined, error: () => undefined, copied: () => undefined };
const HOST = "host";
const CHAT = "chat";
const keys = [
  ["codex-one", "Personal"],
  ["codex-two", "Work"],
  ["codex-three", "Reserve"],
] as const;

function chat(labels: Record<string, string>): Agent {
  return {
    serverId: HOST,
    id: CHAT,
    provider: "codex-one",
    status: "idle",
    turn: { phase: "idle", cancellationRequestId: null },
    createdAt: new Date(0),
    updatedAt: new Date(0),
    lastUserMessageAt: null,
    lastActivityAt: new Date(0),
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: false,
    },
    currentModeId: null,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    title: "Running chat",
    cwd: "/project",
    workspaceId: "workspace",
    model: "model",
    parentAgentId: null,
    labels,
  } as Agent;
}

/** Stands in for the host: a label update lands on the chat and streams back. */
function createClient() {
  return {
    updateAgent: vi.fn(async (agentId: string, updates: { labels?: Record<string, string> }) => {
      useSessionStore.getState().setAgents(HOST, (agents) => {
        const next = new Map(agents);
        const current = next.get(agentId)!;
        next.set(agentId, { ...current, labels: { ...current.labels, ...updates.labels } });
        return next;
      });
    }),
    applyAgentConfig: vi.fn(async () => ({ notice: null })),
    setAgentModel: vi.fn(async () => undefined),
  };
}

function seed(client: ReturnType<typeof createClient>, features: Record<string, boolean>) {
  const store = useSessionStore.getState();
  store.initializeSession(HOST, client as never);
  store.updateSessionServerInfo(HOST, {
    serverId: HOST,
    hostname: "This computer",
    version: "test",
    permissions: ["workspace.read", "workspace.write"],
    features,
  } as never);
  store.setAgents(
    HOST,
    new Map([
      [
        CHAT,
        chat({
          "lyre.keys.autoFailover": "true",
          [AUTOMATIC_KEY_ORDER_LABEL]: JSON.stringify(["codex-one", "codex-two"]),
          [AUTOMATIC_KEY_SELECTION_LABEL]: JSON.stringify({ codex: ["codex-one", "codex-two"] }),
        }),
      ],
    ]),
  );
}

const CURRENT_HOST = {
  providerContinuation: true,
  providerKeyOrder: true,
  providerKeySelection: true,
};

describe("running chat key order", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    fixture.snapshot.entries = keys.map(([provider, label]) => ({
      provider,
      label,
      directKeySource: "codex",
      status: "ready",
      enabled: true,
      models: [{ provider, id: "model", label: "Model" }],
    }));
    await page.viewport(1000, 850);
    container = document.createElement("div");
    container.style.width = "460px";
    container.style.backgroundColor = lightTheme.colors.surface0;
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const find = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const click = async (id: string) =>
    act(async () => {
      const element = find(id);
      expect(element, id).not.toBeNull();
      element!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  const savedLabels = (client: ReturnType<typeof createClient>) =>
    client.updateAgent.mock.calls.map(([agentId, updates]) => [agentId, updates.labels]);

  async function openKeyOrder() {
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () =>
      root.render(
        <QueryClientProvider client={queries}>
          <ToastApiProvider api={toasts}>
            <CommandCenterProvider>
              <KeyboardActionDispatcherProvider>
                <AgentControls showToolbar agentId={CHAT} serverId={HOST} />
              </KeyboardActionDispatcherProvider>
            </CommandCenterProvider>
          </ToastApiProvider>
        </QueryClientProvider>,
      ),
    );
    await click("combined-model-selector");
    // With automatic switching on, the picker opens on that chat's switching view.
    await vi.waitFor(() => {
      const shown = [...document.querySelectorAll("[data-testid]")].map((element) =>
        element.getAttribute("data-testid"),
      );
      expect(shown).toContain("automatic-key-order");
    });
  }

  it("reorders, adds and removes connections on a current computer", async () => {
    const client = createClient();
    seed(client, CURRENT_HOST);
    await openKeyOrder();
    expect(document.body.textContent).not.toContain("Update Amble on this computer");

    await click("automatic-key-order-edit");
    await click("automatic-key-down-codex-one");
    await click("automatic-key-add");
    await click("automatic-key-add-codex-three");
    await click("automatic-key-remove-codex-two");

    expect(savedLabels(client)).toEqual([
      [CHAT, { [AUTOMATIC_KEY_ORDER_LABEL]: JSON.stringify(["codex-two", "codex-one"]) }],
      [
        CHAT,
        {
          [AUTOMATIC_KEY_SELECTION_LABEL]: JSON.stringify({
            codex: ["codex-two", "codex-one", "codex-three"],
          }),
        },
      ],
      [
        CHAT,
        {
          [AUTOMATIC_KEY_SELECTION_LABEL]: JSON.stringify({ codex: ["codex-one", "codex-three"] }),
        },
      ],
    ]);
    expect(find("automatic-key-order-codex-two")).toBeNull();
    expect(find("automatic-key-order-codex-three")).not.toBeNull();
    expect(document.body.textContent).not.toContain("Couldn't save");
  });

  it("asks for an update only when the computer cannot save the order", async () => {
    const client = createClient();
    seed(client, { providerContinuation: true });
    await openKeyOrder();
    expect(document.body.textContent).toContain(
      "Update Amble on this computer to change the key order",
    );
    expect(document.body.textContent).toContain(
      "Update Amble on this computer to add or remove connections from automatic switching",
    );
    await click("automatic-key-order-edit");
    expect(find("automatic-key-down-codex-one")).toBeNull();
    expect(find("automatic-key-remove-codex-two")).toBeNull();
    expect(client.updateAgent).not.toHaveBeenCalled();
  });
});
