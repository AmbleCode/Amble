import React, {
  act,
  createElement,
  useSyncExternalStore,
  useMemo,
  type ElementType,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import { CoreRegistriesProvider } from "@/core-actions/testing";
import { beforeAll, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { ComposerEditingSessionsProvider } from "@/composer/editing-session";
import type { ComposerTextSource } from "@/composer/text-source";
import { EditingTextInput } from "@/components/ui/text-input";
import { ToastProvider } from "@/contexts/toast-context";
import { CommandCenterProvider } from "@/command-center/provider";
import { SheetHostScope } from "@/components/ui/isolated-bottom-sheet-modal/host-scope";
import { MobilePanelsProvider } from "@/mobile-panels/provider";
import { DiffDocumentWorkspaceCacheProvider } from "@/git/diff-document/workspace-cache";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { useProviderSubagentStore } from "@/subagents/provider-store";
import { lightTheme, darkTheme } from "@/styles/theme";
import { i18n } from "@/i18n/i18next";
import { BotsConversationPanel, type BotsConversationSelection } from "../conversation-panel";

const frameStyle = { padding: 16 };
const streamStyle = { flex: 1, padding: 16 };

const SHOTS = ".vitest-screenshots";

const fixture = vi.hoisted(() => ({
  theme: "light",
  width: 1280,
  send: vi.fn(async (): Promise<void> => undefined),
  archive: vi.fn(async (): Promise<void> => undefined),
  pendingArchives: new Set<string>(),
  providerSubagents: [] as unknown[],
  hosts: [
    { serverId: "host", label: "This computer", appearance: { color: "none", badgeDisplay: null } },
  ],
}));
// The harness draws icons as empty spans; draw the header's own so the screenshots show them.
vi.mock("lucide-react-native/icons/archive", async () => ({
  default: (await import("lucide-react")).Archive,
}));
vi.mock("lucide-react-native/icons/unlink", async () => ({
  default: (await import("lucide-react")).Unlink,
}));
vi.mock("lucide-react-native/icons/x", async () => ({
  default: (await import("lucide-react")).X,
}));
vi.mock("@/runtime/host-runtime", async () => {
  const client = {
    sendAgentMessage: fixture.send,
    getLastServerInfoMessage: () => null,
    listProviderSubagents: async () => ({ subagents: fixture.providerSubagents }),
    fetchProviderSubagentTimeline: () => new Promise(() => undefined),
  };
  // One store: a store that changes identity on each read never settles.
  const snapshot = {
    connectionStatus: "online",
    client,
  };
  const store = {
    subscribe: () => () => undefined,
    subscribeAll: () => () => undefined,
    getVersion: () => 0,
    prepareAgentTimeline: async () => undefined,
    getPendingArchiveAgentKeys: () => fixture.pendingArchives,
    subscribeAgentArchive: () => () => undefined,
    getSnapshot: () => snapshot,
  };
  return {
    ...(await import("../../../../../test-stubs/host-runtime")),
    useHostRuntimeClient: () => client,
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
        <Text style={textStyle}>Conversation: {decodeURIComponent(context.id)}</Text>
      </View>
    );
  },
}));
vi.mock("@/composer/draft/workspace-tab", () => ({
  WorkspaceDraftAgentTab: () => null,
  WorkspaceDraftComposer: () => null,
}));
vi.mock("@/hooks/use-import-session", () => ({
  useImportSession: () => ({ open: () => undefined, sheet: null }),
}));
vi.mock("@/panels/register-panels", () => ({ ensurePanelsRegistered: vi.fn() }));
vi.mock("@/panels/draft-panel-descriptor", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDraftPanelDescriptor: () => null,
}));
vi.mock("@/composer/workspace-diff-stat", () => ({ useWorkspaceHasDiffStat: () => false }));
vi.mock("@/composer/diff-stat-pill", () => ({ WorkspaceDiffStatPill: () => null }));
vi.mock("@/features/agent-session/agent-artifacts", () => ({
  AGENT_ARTIFACT_KINDS: () => null,
  AGENT_ARTIFACT_KIND_LABELS: () => null,
  isWorkspaceArtifact: () => null,
  projectAgentArtifacts: () => null,
  AgentArtifactsPill: () => null,
  useAgentArtifactsAvailable: () => false,
  AgentArtifactsList: () => null,
  AgentArtifactsView: () => null,
  collectLinkedArtifacts: () => [],
  ArtifactRetentionSettings: () => null,
  AgentArtifactFilePane: () => null,
  AgentArtifactPreview: () => null,
  AgentArtifactThumbnail: () => null,
  ArtifactThumbnailFallback: () => null,
  SentFileAttachment: () => null,
  useSentUploadViewer: () => ({ open: () => {}, sheet: null }),
  AgentArtifactUploadSheet: () => null,
  classifyUploadPreview: () => null,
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

function makeAgent(id: string, title: string, parentAgentId: string | null): Agent {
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
    title,
    cwd: "/project",
    workspaceId: "workspace",
    model: null,
    labels: parentAgentId ? { [PARENT_AGENT_ID_LABEL]: parentAgentId } : {},
    parentAgentId,
    runtimeInfo: { provider: "codex", sessionId: id },
  };
}

const selection: BotsConversationSelection = {
  dotId: "dot",
  draftId: "draft",
  serverId: "host",
  workspaceId: "workspace",
  target: { kind: "agent", agentId: "bot" },
};
const openCompanion = vi.fn();
const destination = vi.fn();
const closeChat = vi.fn();

beforeAll(async () => {
  await i18n.changeLanguage("en");
  const store = useSessionStore.getState();
  store.initializeSession("host", null);
  store.updateSessionServerInfo("host", {
    serverId: "host",
    hostname: "This computer",
    version: "test",
    permissions: ["workspace.read", "workspace.write"],
    features: { agentDetach: true, projectedSubagentTimeline: true, providerSubagents: true },
  });
  store.setAgents(
    "host",
    new Map([
      ["bot", makeAgent("bot", "Release bot", null)],
      ["worker", makeAgent("worker", "Check the release notes", "bot")],
    ]),
  );
  store.setAgentAuthoritativeHistoryApplied("host", "bot", true);
  store.setAgentAuthoritativeHistoryApplied("host", "worker", true);
  fixture.providerSubagents = [
    {
      id: "explore",
      parentAgentId: "bot",
      provider: "codex",
      title: "Explore the repository",
      status: "completed",
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    },
  ];
  useProviderSubagentStore
    .getState()
    .replaceList("host", "bot", fixture.providerSubagents as never);
});

/** The providers the app has around a screen, and where it hosts compact sheets. */
function AppContainer({ children }: { children: ReactNode }) {
  return (
    <MobilePanelsProvider>
      <CommandCenterProvider>
        <DiffDocumentWorkspaceCacheProvider>
          <ComposerEditingSessionsProvider>
            <SheetHostScope enabled={fixture.width < 720}>{children}</SheetHostScope>
          </ComposerEditingSessionsProvider>
        </DiffDocumentWorkspaceCacheProvider>
      </CommandCenterProvider>
    </MobilePanelsProvider>
  );
}

function BotChatScreen() {
  return (
    <AppContainer>
      <BotsConversationPanel
        selection={selection}
        active
        isCurrent={isCurrent}
        onDestination={destination}
        onClose={closeChat}
        openCompanion={openCompanion}
      />
    </AppContainer>
  );
}

function Fixture() {
  const queryClient = useMemo(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    [],
  );
  return (
    // App-wide context wraps the portal host, as in the app, so portaled rows reach it.
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <CoreRegistriesProvider>
          <BotChatScreen />
        </CoreRegistriesProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

const isCurrent = () => true;

// The sheet slides or fades in; a shot taken at once shows it half way.
async function shoot(file: string) {
  await new Promise((resolve) => setTimeout(resolve, 800));
  await page.screenshot({ path: `${SHOTS}/${file}.png` });
}

// In memory and printed only on failure, so recording cannot change the timing.
const trail: string[] = [];
const at = () => Math.round(performance.now());
function rowTops() {
  return [...document.querySelectorAll('[data-testid^="subagents-track-row-"]')]
    .map((e) => `${e.getAttribute("data-testid")}@${Math.round(e.getBoundingClientRect().top)}`)
    .join(" ");
}
for (const type of ["pointerdown", "pointerup", "pointercancel", "click"]) {
  document.addEventListener(
    type,
    (event) => {
      const { clientX, clientY } = event as PointerEvent;
      const target = (event.target as Element).closest("[data-testid]")?.getAttribute("data-testid");
      trail.push(`${at()} ${type} ${target} ${Math.round(clientX)},${Math.round(clientY)} [${rowTops()}]`);
    },
    { capture: true },
  );
}

// A phone lists subagents in a sheet that slides in. A press aimed at a row that is still below the
// window lands outside the page and does nothing, so wait until the row is in view and at rest.
async function settled(row: ReturnType<typeof page.getByTestId>) {
  let previous = Number.NaN;
  await expect
    .poll(
      () => {
        const box = row.query()?.getBoundingClientRect();
        const rest = box !== undefined && box.bottom <= window.innerHeight && box.top === previous;
        previous = box?.top ?? Number.NaN;
        return rest;
      },
      { interval: 100, timeout: 10_000 },
    )
    .toBe(true);
}

async function openRow(id: string) {
  trail.length = 0;
  trail.push(`${at()} open ${id} [${rowTops()}]`);
  await page.getByTestId("subagents-track-header").first().click();
  trail.push(`${at()} header clicked [${rowTops()}]`);
  const row = page.getByTestId(`subagents-track-row-${id}`);
  await settled(row);
  await row.click();
  trail.push(`${at()} row click returned [${rowTops()}]`);
  try {
    await expect.element(page.getByTestId("bots-subagent-modal")).toBeVisible();
  } catch (error) {
    trail.push(`${at()} gave up [${rowTops()}]`);
    for (const line of trail) console.log("MODALDBG", line);
    throw error;
  }
}

test.each([
  ...Array.from({ length: 20 }, (_, copy) => [`phone`, 390, 800 + copy] as const),
])("a Bot chat's subagents open in a modal over Bots (%s)", async (name, width, height) => {
  fixture.width = width;
  await page.viewport(width, height);
  const container = document.createElement("div");
  Object.assign(container.style, {
    width: `${width}px`,
    height: `${height}px`,
    display: "flex",
    flexDirection: "column",
    background: lightTheme.colors.surface0,
  });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<Fixture />));

    // A managed subagent: the full chat, with its composer and the list's actions.
    await openRow("worker");
    await expect.element(page.getByText("Conversation: worker")).toBeVisible();
    await expect.element(page.getByTestId("bots-subagent-archive")).toBeVisible();
    await expect.element(page.getByTestId("bots-subagent-detach")).toBeVisible();
    await page.getByRole("textbox", { name: "Message draft" }).last().fill("Also check the links");
    await shoot(`${name}-subagent`);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByText("Conversation: worker")).not.toBeInTheDocument();
    await expect.element(page.getByText("Conversation: bot")).toBeVisible();

    // A provider's own subagent stays read-only: no second composer.
    await openRow("explore");
    await expect.element(page.getByTestId("provider-subagent-panel")).toBeVisible();
    expect(page.getByRole("textbox", { name: "Message draft" }).elements()).toHaveLength(1);
    await shoot(`${name}-read-only`);
    // "Open parent" goes back to the Bot's chat instead of navigating to it.
    await page.getByTestId("parent-agent-callout-open").click();
    await expect.element(page.getByTestId("provider-subagent-panel")).not.toBeInTheDocument();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(openCompanion).not.toHaveBeenCalled();
    expect(destination).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
