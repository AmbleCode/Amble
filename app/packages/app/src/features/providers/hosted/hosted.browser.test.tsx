// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import React, { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { ExternalBotsRequest } from "@getpaseo/protocol/external-bots";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { ActionRegistryProvider, createActionRegistry, createActionScopeStore } from "@/actions";
import { HostedChatScreen, HostedNeedsYou } from "./chat";
import { useHostedProviderSettings } from "./settings";
import { hostedProviderHint, type HostedChat, type HostedStatus } from "./state";

const fixture = vi.hoisted(() => ({
  requestExternalBots: vi.fn(),
  listTunnelProviders: vi.fn(),
  router: {
    canGoBack: () => true,
    back: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  },
}));
vi.mock("expo-router", () => ({ useRouter: () => fixture.router }));
vi.mock("@/runtime/host-features", () => ({
  hostSupportsFeature: () => true,
  selectHostFeature: () => true,
  useHostFeature: () => true,
  useHostFeatureAvailability: () => "supported",
  useHostFeatureMap: () => ({}),
  useHostFeatureAvailabilityMap: () => ({}),
  onOnlineHostFeaturesChange: () => () => undefined,
}));
vi.mock("@/runtime/host-runtime", () => ({
  shouldShowHostRuntimeConnectionWarning: () => false,
  isHostRuntimeConnected: () => true,
  isHostRuntimeDirectoryLoading: () => false,
  buildRoutedProbeClientConfig: async () => ({}),
  HostRuntimeController: class MockHostRuntimeController {
    readonly mock = true;
  },
  readInitialDaemonConnectionHint: () => null,
  hasConfiguredLocalDaemonOverride: () => false,
  HostRuntimeStore: class MockHostRuntimeStore {
    readonly mock = true;
  },
  installHostRuntimeStore: () => undefined,
  getHostRuntimeStore: () => ({}),
  getHostRuntimeConnectionStatusSince: () => null,
  HostRuntimeStoreProvider: ({ children }: { children: ReactNode }) => children,
  useHostRuntimeStore: (select?: (state: unknown) => unknown) => (select ? select({}) : {}),
  useHostRuntimeSnapshot: () => null,
  useHostRuntimeClient: () => fixture,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "connected",
  useHostRuntimeConnectionStatuses: () => ({}),
  useHostsOnFirstConnection: () => new Set(),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeHelloRejection: () => null,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHosts: () => [],
  useHostRegistryStatus: () => "ready",
  useHostRegistryLoaded: () => true,
  useHostConfirmation: () => ({ confirm: async () => false }),
  useHostMutations: () => ({}),
}));
vi.mock("@/stores/session-store", () => ({
  resolveWorkspaceBranch: () => null,
  normalizeWorkspaceDescriptor: (value: unknown) => value,
  normalizeProjectDescriptor: (value: unknown) => value,
  getSessionAgentBase: () => null,
  toDaemonServerInfo: (value: unknown) => value,
  hasRestoredCachedTimeline: () => false,
  selectAgentLoadingWait: () => null,
  selectAgentTimelineState: () => null,
  selectAgentSentMessages: () => [],
  selectAgentTurnPresentation: () => null,
  selectAgentTimelineTurnPresentation: () => null,
  selectAgentUnsettledTurn: () => null,
  useSessionStore: Object.assign(
    (select: (state: unknown) => unknown) =>
      select({
        sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } },
      }),
    {
      getState: () => ({
        sessions: { host: { serverInfo: { permissions: ["daemon.manage"] } } },
      }),
      subscribe: () => () => undefined,
    },
  ),
  useWorkspaceRestoreStatus: () => "idle",
}));
vi.mock("@/components/headers/menu-header", () => ({
  MenuHeader: ({ rightContent }: { rightContent: ReactNode }) => <div>{rightContent}</div>,
}));

const botId = "test-provider";
const chatId = "66ace648-f8fe-42e9-bba7-581401d9a7ba";
const status: HostedStatus = {
  hostedChats: true,
  enabled: true,
  publicBaseUrl: "https://connector.example",
  connectorUrl: "https://connector.example/api/external-bots/connector",
  bots: [
    {
      id: botId,
      name: "Research desk",
      vendor: "muse",
      enabled: true,
      paused: false,
      wakeMethod: "check-in",
      lastSeenAt: "2026-12-28T16:00:00Z",
      nextCheckInAt: null,
      lastError: null,
      wake: null,
    },
  ],
};
const chat: HostedChat = {
  canSend: true,
  providerName: "Research desk",
  vendor: "muse",
  wakeMethod: "check-in",
  tasks: [
    {
      id: "first",
      title: "Hosted chat message",
      instructions: "Compare the three onboarding options.",
      status: "in_progress",
      progress: [
        {
          at: "2026-12-28T16:01:00Z",
          text: "I compared setup time and the number of required steps.",
          untrusted: true,
        },
      ],
      result: null,
    },
    {
      id: "second",
      title: "Hosted chat follow-up",
      instructions: "Add a short summary for the team.",
      status: "queued",
      progress: [],
      result: null,
    },
  ],
  questions: [
    {
      id: "question",
      botName: "Research desk",
      taskId: "first",
      question: "Should I include the self-hosted option?",
      context: null,
      choices: ["Include it", "Leave it out"],
      status: "open",
      answer: null,
      createdAt: "2026-12-28T16:02:00Z",
      answeredAt: null,
    },
  ],
};

function SettingsFixture() {
  const hosted = useHostedProviderSettings("host");
  return (
    <main style={{ width: 680, maxWidth: "100%", padding: 28, margin: "0 auto" }}>
      <h1>Providers</h1>
      {hosted.providers.map((item) => (
        <p key={item.id}>{hostedProviderHint(item, hosted.connectorEnabled)}</p>
      ))}
      {hosted.sheet}
    </main>
  );
}

async function capture(name: string) {
  // Kept local so the default test run never writes screenshots.
  const snapshots =
    (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_HOSTED_SCREENSHOTS ===
    "1";
  if (snapshots) await page.screenshot({ path: "output/hosted-provider-" + name + ".png" });
}

test("hosted providers appear in settings and hosted questions appear in chat and Needs you", async () => {
  void i18n;
  vi.stubGlobal("React", React);
  let answered = false;
  fixture.requestExternalBots.mockImplementation(async (request: ExternalBotsRequest) => {
    switch (request.action) {
      case "status":
        return { result: status };
      case "read_hosted_chat":
        return {
          result: answered
            ? {
                ...chat,
                questions: [
                  {
                    ...chat.questions[0],
                    status: "answered",
                    answer: "Include it",
                  },
                ],
              }
            : chat,
        };
      case "needs_you":
        return { result: answered ? [] : chat.questions };
      case "answer_question":
        answered = true;
        return { result: {} };
      default:
        throw new Error("Unexpected action " + request.action);
    }
  });
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const node = document.createElement("div");
  node.style.height = "100vh";
  node.style.display = "flex";
  node.style.flexDirection = "column";
  document.body.append(node);
  const root = createRoot(node);
  const render = (children: ReactNode) =>
    act(() =>
      root.render(
        <QueryClientProvider client={queries}>
          <SafeAreaProvider
            initialMetrics={{
              insets: { top: 0, right: 0, bottom: 0, left: 0 },
              frame: { x: 0, y: 0, width: 1200, height: 840 },
            }}
          >
            <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
          </SafeAreaProvider>
        </QueryClientProvider>,
      ),
    );
  try {
    render(<SettingsFixture />);
    await expect.element(page.getByText("Check-in only")).toBeVisible();
    await capture("settings");
    render(<HostedChatScreen serverId="host" botId={botId} chatId={chatId} />);
    await expect.element(page.getByText("Waiting for next check-in")).toBeVisible();
    await expect.element(page.getByText("Should I include the self-hosted option?")).toBeVisible();
    await capture("chat");
    render(<HostedNeedsYou serverId="host" />);
    await expect.element(page.getByText("Research desk asks")).toBeVisible();
    await capture("needs-you");
    await page.getByRole("textbox", { name: "Answer hosted provider" }).fill("Include it");
    await page.getByRole("button", { name: "Send answer" }).click();
    await expect.element(page.getByText("Research desk asks")).not.toBeInTheDocument();
    expect(fixture.requestExternalBots).toHaveBeenCalledWith({
      action: "answer_question",
      questionId: "question",
      answer: "Include it",
    });
  } finally {
    act(() => root.unmount());
    queries.clear();
    node.remove();
    vi.unstubAllGlobals();
  }
});

test("a built-in tunnel starts only when turned on, and says what it does", async () => {
  vi.stubGlobal("React", React);
  fixture.requestExternalBots.mockReset();
  fixture.requestExternalBots.mockImplementation(async (request: ExternalBotsRequest) => {
    if (request.action !== "status") return { result: {} };
    return {
      result: {
        ...status,
        enabled: false,
        publicBaseUrl: null,
        connectorUrl: null,
        tunnelChoices: true,
        tunnelProviderId: null,
        tunnel: null,
      } satisfies HostedStatus,
    };
  });
  fixture.listTunnelProviders.mockResolvedValue({
    providers: [
      {
        id: "tailscale-funnel",
        pluginId: "tailscale-funnel",
        label: "Tailscale Funnel",
        availability: { status: "unavailable", reason: "Tailscale is not connected." },
      },
    ],
  });
  function OpenFixture() {
    const hosted = useHostedProviderSettings("host");
    return (
      <>
        <button type="button" onClick={() => hosted.openProvider(botId)}>
          Open
        </button>
        {hosted.sheet}
      </>
    );
  }
  const node = document.createElement("div");
  document.body.replaceChildren(node);
  const scopes = createActionScopeStore();
  const actions = createActionRegistry({ scopes });
  const root = createRoot(node);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    act(() =>
      root.render(
        <QueryClientProvider client={queries}>
          <SafeAreaProvider
            initialMetrics={{
              insets: { top: 0, right: 0, bottom: 0, left: 0 },
              frame: { x: 0, y: 0, width: 1200, height: 840 },
            }}
          >
            <ActionRegistryProvider actions={actions} scopes={scopes}>
              <BottomSheetModalProvider>
                <OpenFixture />
              </BottomSheetModalProvider>
            </ActionRegistryProvider>
          </SafeAreaProvider>
        </QueryClientProvider>,
      ),
    );
    await page.getByRole("button", { name: "Open" }).click();
    await page.getByText("Tailscale", { exact: true }).click();
    await expect.element(page.getByText(/puts the Connector on the internet/)).toBeVisible();
    await expect.element(page.getByText("Not ready: Tailscale is not connected.")).toBeVisible();
    await expect.element(page.getByText("Cloudflare is not available yet.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Cloudflare" })).toBeDisabled();
    expect(fixture.requestExternalBots).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "configure" }),
    );
    await page.getByRole("button", { name: "Turn on connector" }).click();
    await vi.waitFor(() =>
      expect(fixture.requestExternalBots).toHaveBeenCalledWith({
        action: "configure",
        enabled: true,
        tunnelProviderId: "tailscale-funnel",
      }),
    );
    await capture("tunnel-choice");
  } finally {
    act(() => root.unmount());
    node.remove();
    queries.clear();
  }
});

test("a connected device sees why it cannot turn a tunnel on", async () => {
  vi.stubGlobal("React", React);
  fixture.requestExternalBots.mockReset();
  fixture.requestExternalBots.mockImplementation(async (request: ExternalBotsRequest) => {
    if (request.action !== "status") return { result: {} };
    return {
      result: {
        ...status,
        enabled: false,
        publicBaseUrl: null,
        connectorUrl: null,
        tunnelChoices: true,
        tunnelProviderId: null,
        tunnel: null,
        tunnelLocalOnly: true,
      } satisfies HostedStatus,
    };
  });
  fixture.listTunnelProviders.mockResolvedValue({
    providers: [
      {
        id: "tailscale-funnel",
        pluginId: "tailscale-funnel",
        label: "Tailscale Funnel",
        availability: { status: "unavailable", reason: "Tailscale is not connected." },
      },
    ],
  });
  function OpenFixture() {
    const hosted = useHostedProviderSettings("host");
    return (
      <>
        <button type="button" onClick={() => hosted.openProvider(botId)}>
          Open
        </button>
        {hosted.sheet}
      </>
    );
  }
  const node = document.createElement("div");
  document.body.replaceChildren(node);
  const scopes = createActionScopeStore();
  const actions = createActionRegistry({ scopes });
  const root = createRoot(node);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    act(() =>
      root.render(
        <QueryClientProvider client={queries}>
          <SafeAreaProvider
            initialMetrics={{
              insets: { top: 0, right: 0, bottom: 0, left: 0 },
              frame: { x: 0, y: 0, width: 1200, height: 840 },
            }}
          >
            <ActionRegistryProvider actions={actions} scopes={scopes}>
              <BottomSheetModalProvider>
                <OpenFixture />
              </BottomSheetModalProvider>
            </ActionRegistryProvider>
          </SafeAreaProvider>
        </QueryClientProvider>,
      ),
    );
    await page.getByRole("button", { name: "Open" }).click();
    await page.getByText("Tailscale", { exact: true }).click();
    await expect.element(page.getByText(/from the computer that runs Amble/)).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Turn on connector" }))
      .toBeDisabled();
    await capture("tunnel-local-only");
  } finally {
    act(() => root.unmount());
    node.remove();
    queries.clear();
  }
});
