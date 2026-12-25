import React, {
  act,
  createElement,
  useSyncExternalStore,
  useMemo,
  type ElementType,
  type ReactNode,
} from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Text, View } from "react-native";
import { AgentConversationPanel } from "@/panels/agent-panel";
import { PaneProvider, PaneFocusProvider, type PaneContextValue } from "@/panels/pane-context";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { useDraftStore } from "@/stores/draft-store";
import { buildDraftStoreKey } from "@/stores/draft-keys";
import { AGENT_GOAL_METADATA_KEY } from "@getpaseo/protocol/agent-goal";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import type { ComposerTextSource } from "@/composer/text-source";
import { EditingTextInput } from "@/components/ui/text-input";
import { lightTheme, darkTheme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/contexts/toast-context";
import { CommandCenterProvider } from "@/command-center/provider";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { DiffDocumentWorkspaceCacheProvider } from "@/git/diff-document/workspace-cache";
import { SheetPaneHostProvider, type SheetPaneHost } from "@/screens/workspace/sheet-pane";
import { WorkspaceProvider, WorkspaceScreenModelProvider } from "@/workspace/context";
import { workspaceRef } from "@/workspace/ref";
import { createWorkspaceHostPort, createWorkspaceScreenModel } from "@/workspace/screen-model";

const frameStyle = { padding: 16 };
const streamStyle = { flex: 1, padding: 16 };
const paneFocusContext = {
  isWorkspaceFocused: true,
  isPaneFocused: true,
  isInteractive: true,
  focusPane: vi.fn(),
};

type PaneFocusValue = typeof paneFocusContext;

function GoalPanelFrame({
  queryClient,
  children,
}: {
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MobilePanelsProvider>
          <CommandCenterProvider>{children}</CommandCenterProvider>
        </MobilePanelsProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

function GoalPanelProviders({
  context,
  focusContext,
  children,
}: {
  context: PaneContextValue;
  focusContext: PaneFocusValue;
  children: ReactNode;
}) {
  return (
    <WorkspaceProvider workspace={WORKSPACE_REF}>
      <WorkspaceScreenModelProvider model={WORKSPACE_MODEL}>
        <PaneProvider value={context}>
          <PaneFocusProvider value={focusContext}>
            <SheetPaneHostProvider value={SHEET_PANE_HOST}>
              <DiffDocumentWorkspaceCacheProvider>{children}</DiffDocumentWorkspaceCacheProvider>
            </SheetPaneHostProvider>
          </PaneFocusProvider>
        </PaneProvider>
      </WorkspaceScreenModelProvider>
    </WorkspaceProvider>
  );
}

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  send: vi.fn(async (): Promise<void> => undefined),
  pendingArchives: new Set<string>(),
  hosts: [
    { serverId: "host", label: "This computer", appearance: { color: "none", badgeDisplay: null } },
  ],
}));
vi.mock("@/runtime/host-runtime", async () => {
  // One store: a store that changes identity on each read never settles.
  const snapshot = {
    connectionStatus: "online",
    client: { sendAgentMessage: fixture.send, getLastServerInfoMessage: () => null },
  };
  const store = {
    subscribe: () => () => undefined,
    subscribeAll: () => () => undefined,
    getVersion: () => 0,
    getPendingArchiveAgentKeys: () => fixture.pendingArchives,
    subscribeAgentArchive: () => () => undefined,
    getSnapshot: () => snapshot,
  };
  return {
    ...(await import("../../../../test-stubs/host-runtime")),
    useHostRuntimeClient: () => ({ sendAgentMessage: fixture.send }),
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeLastError: () => null,
    useHostRuntimeSnapshot: () => null,
    useHosts: () => fixture.hosts,
    getHostRuntimeStore: () => store,
  };
});
vi.mock("@/hooks/use-agent-commands-query", () => ({
  useAgentCommandsQuery: () => ({
    commands: [{ name: "goal", kind: "command", description: "", argumentHint: "" }],
  }),
}));
vi.mock("@/constants/layout", async () => ({
  ...(await vi.importActual("@/constants/layout")),
  useIsCompactFormFactor: () => fixture.width < 720,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme: nativeLightTheme, darkTheme: nativeDarkTheme } =
    await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => (fixture.theme === "dark" ? nativeDarkTheme : nativeLightTheme);
  return {
    StyleSheet: {
      ...NativeStyleSheet,
      create: (
        styles:
          | Record<string, unknown>
          | ((theme: ReturnType<typeof current>) => Record<string, unknown>),
      ) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.width < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
  };
});
// Mount the real conversation owner, dock, goal panel, draft hook/store and editing primitive.
// The stream and composer leaves below replace provider-dependent rendering; no provider runs.
vi.mock("@/composer", () => ({
  Composer: function DraftEditor({
    agentId,
    textSource,
    onChangeText,
  }: {
    agentId: string;
    textSource: ComposerTextSource;
    onChangeText: (text: string) => void;
  }) {
    const text = useSyncExternalStore(textSource.subscribe, textSource.getSnapshot);
    const foreground = (fixture.theme === "dark" ? darkTheme : lightTheme).colors.foreground;
    const textStyle = useMemo(
      () => ({
        color: foreground,
        fontSize: lightTheme.fontSize.base,
      }),
      [foreground],
    );
    return (
      <View style={frameStyle}>
        <EditingTextInput
          key={agentId}
          initialValue={text}
          onChangeText={onChangeText}
          accessibilityLabel="Message draft"
          style={textStyle}
          multiline
        />
      </View>
    );
  },
}));
vi.mock("@/agent-stream/view", () => ({
  AgentStreamView: function ConversationStream({ context }: { context: { id: string } }) {
    const foreground = (fixture.theme === "dark" ? darkTheme : lightTheme).colors.foreground;
    const textStyle = useMemo(() => ({ color: foreground }), [foreground]);
    return (
      <View testID="integrated-conversation-stream" style={streamStyle}>
        <Text style={textStyle}>Conversation: {context.id}</Text>
      </View>
    );
  },
}));
vi.mock("@/composer/draft/workspace-tab", () => ({
  WorkspaceDraftAgentTab: () => null,
  WorkspaceDraftComposer: () => null,
}));
vi.mock("@/panels/register-panels", () => ({ ensurePanelsRegistered: vi.fn() }));
vi.mock("@/panels/draft-panel-descriptor", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDraftPanelDescriptor: () => null,
}));
vi.mock("@/composer/workspace-diff-stat", () => ({ useWorkspaceHasDiffStat: () => false }));
vi.mock("@/composer/diff-stat-pill", () => ({ WorkspaceDiffStatPill: () => null }));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  useSentUploadViewer: () => ({ open: () => {}, sheet: null }),
  useAgentArtifactsAvailable: () => false,
  AgentArtifactsPill: () => null,
  AgentArtifactPreview: () => null,
}));
vi.mock("@/plugins", () => ({
  PluginComposerPillItems: () => null,
  useHasPluginComposerPills: () => false,
  PluginComposerPills: () => null,
}));
vi.mock("@/hooks/use-agent-attention-clear", () => ({
  useAgentAttentionClear: () => ({
    clearOnInputFocus: () => undefined,
    clearOnPromptSend: () => undefined,
    clearOnAgentBlur: () => undefined,
  }),
}));
vi.mock("@/features/agent-session/agent-archive", () => ({
  useConfirmedAgentArchive: () => vi.fn(),
}));
vi.mock("@/features/navigation/product-navigation/insets", () => ({
  useComposerBottomInset: () => 0,
}));
vi.mock("@/components/file-drop/file-drop-zone", () => ({
  FileDropZone: ({ children, style }: { children: ReactNode; style: object }) => (
    <View style={style}>{children}</View>
  ),
}));
vi.mock("expo-router", () => ({
  router: { navigate: vi.fn(), push: vi.fn(), replace: vi.fn() },
  usePathname: () => "/",
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  useRouter: () => ({ navigate: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSegments: () => [],
  useNavigation: () => ({}),
  useFocusEffect: () => undefined,
}));

function makeAgent(id: string, objective: string, parentAgentId: string | null = null): Agent {
  return {
    serverId: "host",
    id,
    provider: "codex",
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
    title: id,
    cwd: "/project",
    workspaceId: "workspace",
    model: null,
    // Hosts record a child's parent in its labels, which is what the subagent list reads.
    labels: parentAgentId ? { [PARENT_AGENT_ID_LABEL]: parentAgentId } : {},
    parentAgentId,
    runtimeInfo: {
      provider: "codex",
      sessionId: id,
      extra: {
        [AGENT_GOAL_METADATA_KEY]: {
          version: 1,
          threadId: id,
          availability: "ready",
          goal: { objective, status: "active", taskMode: "multitask" },
        },
      },
    },
  };
}

const WORKSPACE_REF = workspaceRef("host", "workspace");
const WORKSPACE_MODEL = createWorkspaceScreenModel(
  WORKSPACE_REF,
  createWorkspaceHostPort({ onUserAction: () => {} }),
);

const SHEET_PANE_HOST: SheetPaneHost = {
  isWorkspaceFocused: true,
  buildContent: () => {
    throw new Error("The goal panel builds no sheet pane content");
  },
};

function createPaneContext(id: string): PaneContextValue {
  return {
    workspace: WORKSPACE_REF,
    host: "main",
    tabId: "chat",
    target: { kind: "agent", agentId: id },
    openTab: vi.fn(),
    openPreferredTarget: vi.fn(),
    closeCurrentTab: vi.fn(),
    retargetCurrentTab: vi.fn(),
    setCurrentTabState: vi.fn(),
    openFileInWorkspace: vi.fn(),
    openImportSheet: vi.fn(),
  };
}

test("mounted conversation owner keeps goal above stream and preserves draft through expansion and agent switches", async () => {
  await i18n.changeLanguage("en");
  const store = useSessionStore.getState();
  store.initializeSession("host", null);
  store.updateSessionServerInfo("host", {
    serverId: "host",
    hostname: "This computer",
    version: "test",
    permissions: ["workspace.read", "workspace.write"],
  });
  store.setAgents(
    "host",
    new Map([
      [
        "coordinator",
        makeAgent(
          "coordinator",
          "Build and verify the goal UI in Amble, preserving drafts and native goal authority",
        ),
      ],
      ["other", makeAgent("other", "Check another app")],
      ["worker", makeAgent("worker", "Review the goal panel", "coordinator")],
    ]),
  );
  store.setAgentAuthoritativeHistoryApplied("host", "coordinator", true);
  store.setAgentAuthoritativeHistoryApplied("host", "other", true);
  useSessionStore.setState((state) => ({
    sessions: {
      ...state.sessions,
      host: {
        ...state.sessions.host,
        agentTasks: new Map([
          [
            "coordinator",
            [
              { text: "Implement the conversation goal summary", completed: true },
              { text: "Verify the goal controls", completed: false, status: "in_progress" },
            ],
          ],
        ]),
        agentHistorySyncGeneration: new Map([
          ["coordinator", 0],
          ["other", 0],
        ]),
      },
    },
  }));
  const draftKey = buildDraftStoreKey({ serverId: "host", agentId: "coordinator" });
  useDraftStore.getState().editDraftText({ draftKey, text: "Keep this draft" });
  const container = document.createElement("div");
  container.dataset.testid = "integrated-goal-panel";
  Object.assign(container.style, { width: "720px", height: "640px", display: "flex" });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const paneContexts = new Map(["coordinator", "other"].map((id) => [id, createPaneContext(id)]));
  const render = async (id = "coordinator") => {
    const context = paneContexts.get(id);
    if (!context) throw new Error("Unknown fixture agent");
    await act(async () =>
      root.render(
        <GoalPanelFrame queryClient={queryClient}>
          <GoalPanelProviders context={context} focusContext={paneFocusContext}>
            <AgentConversationPanel />
          </GoalPanelProviders>
        </GoalPanelFrame>,
      ),
    );
  };
  try {
    await page.viewport(1280, 900);
    await render();
    expect(container.textContent).toContain("Build and verify the goal UI in Amble");
    const goal = container.querySelector('[data-testid="agent-goal-summary"]')!;
    const stream = container.querySelector('[data-testid="integrated-conversation-stream"]')!;
    expect(goal.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      stream.getBoundingClientRect().top,
    );
    expect(goal.textContent).not.toContain("Conversation work");
    expect(goal.textContent).not.toContain("Implement the conversation goal summary");
    await expect
      .element(page.getByRole("button", { name: "Pause goal", exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("agent-task-list-header")).toBeVisible();
    await expect.element(page.getByTestId("subagents-track-header")).toBeVisible();
    await page.getByTestId("agent-task-list-header").click();
    await expect
      .element(page.getByText("Implement the conversation goal summary", { exact: true }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await page.getByRole("button", { name: "Show goal details" }).click();
    expect(page.getByRole("textbox", { name: "Message draft" }).element()).toHaveProperty(
      "value",
      "Keep this draft",
    );
    await page
      .getByRole("textbox", { name: "Message draft" })
      .fill("Draft survives goal expansion");
    await page.getByRole("button", { name: "Hide goal details" }).click();
    await render("other");
    expect(container.textContent).toContain("Check another app");
    await render("coordinator");
    expect(page.getByRole("textbox", { name: "Message draft" }).element()).toHaveProperty(
      "value",
      "Draft survives goal expansion",
    );
    await page.getByRole("button", { name: "Show goal details" }).click();
    await page.getByTestId("integrated-goal-panel").screenshot({
      path: "../../../../../../../output/goal-clear-icon-20261013/visibility/integrated-light-desktop.png",
    });
    // Native theme registration is injected in this browser fixture. Remount
    // themed memoized leaves so each capture uses its own settled palette.
    await act(async () => root.render(null));
    fixture.theme = "dark";
    fixture.width = 390;
    container.style.width = "390px";
    container.style.background = darkTheme.colors.surface1;
    await page.viewport(390, 900);
    await render();
    await page.getByRole("button", { name: "Show goal details" }).click();
    await page.getByTestId("integrated-goal-panel").screenshot({
      path: "../../../../../../../output/goal-clear-icon-20261013/visibility/integrated-dark-compact.png",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
    queryClient.clear();
    store.clearSession("host");
  }
});
