import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { act, type ElementType } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toByteArray } from "base64-js";
import { utils, write } from "xlsx";
import { samplePdf } from "@/file-pane/pdf-preview/fixtures";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { ArtifactsLibrary } from "./library";
import { useArtifactPreferences } from "./preferences";
import { DEFAULT_ARTIFACT_FILTERS, type LibraryArtifact } from "./model";
import type { CatalogSnapshot } from "./catalog";
import { ArtifactsScreen } from "./screen";
import { historyPage, timelinePage } from "./fixtures";
import { ARTIFACT_CACHE_STORAGE_KEY } from "./persistent-cache";
import { publishedStore } from "./published-fixtures";
import type { ArtifactsRequestMessage } from "@getpaseo/protocol/messages";

const fixture = vi.hoisted(() => ({
  readFile: vi.fn(),
  requestDownloadToken: vi.fn(),
  requestUploadDownloadToken: vi.fn(),
  requestVideoThumbnail: vi.fn(),
  videoThumbnails: false,
  fetchAgentHistory: vi.fn(),
  fetchAgentTimeline: vi.fn(),
  focused: true,
  online: true,
  denied: false,
  registryLoaded: true,
  theme: "dark" as "dark" | "light",
  hosts: [{ serverId: "mac", label: "Studio Mac" }],
  /** Computers that advertise the published artifacts store. */
  publishedHosts: [] as string[],
  artifacts: vi.fn(),
  runtime: {} as object,
  getConnectionRoute: () => ({ type: "relay", endpoint: "relay.invalid" }),
  hostClient: () => ({
    isConnected: fixture.online,
    getConnectionRoute: fixture.getConnectionRoute,
    getConnectionState: () => ({ status: fixture.online ? "connected" : "disconnected" }),
    subscribeConnectionStatus: () => () => {},
  }),
}));
vi.mock("@/stores/session-store", async () => {
  const state = () => ({
    sessions: Object.fromEntries(
      ["mac", "pc"].map((id) => [
        id,
        {
          client: fixture,
          // Attachment garbage collection reads the session's stream maps.
          agentStreamTail: new Map(),
          agentStreamHead: new Map(),
          serverInfo: {
            features: {
              uploadDownload: true,
              videoThumbnails: fixture.videoThumbnails,
              artifacts: fixture.publishedHosts.includes(id),
            },
          },
        },
      ]),
    ),
  });
  return {
    ...(await vi.importActual("@/stores/session-store")),
    useSessionStore: Object.assign((select: (value: unknown) => unknown) => select(state()), {
      getState: state,
    }),
  };
});

vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const theme = () => (fixture.theme === "light" ? lightTheme : darkTheme);
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy({}, { get: (_target, key) => factory(theme())[key] })
          : factory,
    },
    withUnistyles:
      (Component: ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(theme())} {...uniProps?.(theme())} {...props} />
      ),
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: {
      get themeName() {
        return fixture.theme;
      },
      getTheme: theme,
    },
  };
});

test.each([1100, 390])(
  "a fresh renderer restores the durable list after authorization while checking history at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    const showScreen = () => renderScreen();
    await showScreen();
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
    await expect
      .poll(async () => {
        const raw = await AsyncStorage.getItem(ARTIFACT_CACHE_STORAGE_KEY);
        return raw ? JSON.parse(raw).entries.length : 0;
      })
      .toBe(1);
    await act(async () => root.render(null));
    fixture.runtime = { ...fixture.runtime };
    fixture.registryLoaded = false;
    await showScreen();
    expect(await AsyncStorage.getItem(ARTIFACT_CACHE_STORAGE_KEY)).not.toBeNull();
    fixture.registryLoaded = true;
    let authorize: (history: ReturnType<typeof historyPage>) => void = () => {};
    let reconcile: (timeline: ReturnType<typeof timelinePage>) => void = () => {};
    fixture.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          authorize = resolve;
        }),
    );
    fixture.fetchAgentTimeline.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          reconcile = resolve;
        }),
    );
    await showScreen();
    await expect.poll(() => fixture.fetchAgentHistory.mock.calls.length).toBe(2);
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }))
      .not.toBeInTheDocument();
    await act(async () => authorize(historyPage()));
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeDisabled();
    await page.getByTestId("artifacts-search").fill("report.pdf");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-persistent-${width}.png`,
    });
    await act(async () => reconcile({ ...timelinePage(), entries: [] }));
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByTestId("artifacts-search")).toHaveValue("report.pdf");
    await expect.poll(() => AsyncStorage.getItem(ARTIFACT_CACHE_STORAGE_KEY)).toBeNull();
  },
);

test("the production catalog shows one card for repeated Windows file aliases", async () => {
  const first = historyPage("first").entries[0];
  const second = historyPage("second").entries[0];
  first.agent.cwd = "C:\\Repo\\";
  second.agent.cwd = "c:/repo";
  fixture.fetchAgentHistory.mockResolvedValue({ ...historyPage(), entries: [first, second] });
  fixture.fetchAgentTimeline.mockImplementation(async (id: string) =>
    timelinePage(id === "first" ? 1 : 2, {
      type: "assistant_message",
      text: id === "first" ? "[Report](Reports/report.pdf)" : "[Report](reports/REPORT.pdf)",
    }),
  );
  await renderScreen();
  await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview REPORT.pdf", exact: true }))
    .toBeVisible();
  expect(container.querySelectorAll('[data-testid="artifact-library-row"]')).toHaveLength(1);
});

test("a sparse cold search offers Find more without claiming a connection failure", async () => {
  fixture.fetchAgentTimeline.mockImplementation(async () => {
    const count = fixture.fetchAgentTimeline.mock.calls.length;
    return timelinePage(
      100 - count,
      {
        type: "assistant_message",
        text: count > 25 ? "[Found](found.md)" : "No references yet",
      },
      { hasOlder: count <= 25 },
    );
  });
  await page.viewport(390, 900);
  await renderScreen();
  await expect
    .element(
      page.getByText("Find more to continue searching saved conversations.", { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(
      page.getByText("Some computers could not be searched. Reconnect and refresh to try again.", {
        exact: true,
      }),
    )
    .not.toBeInTheDocument();
  expect(fixture.fetchAgentTimeline).toHaveBeenCalledTimes(25);
  await page.getByRole("button", { name: "Find more", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Preview found.md", exact: true }))
    .toBeVisible();
  expect(fixture.fetchAgentTimeline).toHaveBeenCalledTimes(26);
});

test.each([
  { width: 1100, theme: "dark" },
  { width: 390, theme: "light" },
] as const)(
  "cold discovery pauses at 25 and one Find more finds the remainder as rows at $width px in $theme",
  async ({ width, theme }) => {
    fixture.theme = theme;
    await page.viewport(width, 900);
    const conversations = Array.from(
      { length: 55 },
      (_, index) => historyPage(`agent-${55 - index}`).entries[0],
    );
    fixture.fetchAgentHistory.mockImplementation(
      async ({ page: directory }: { page: { cursor?: string } }) => ({
        ...historyPage("unused", directory.cursor ? null : "older"),
        entries: directory.cursor ? conversations.slice(50) : conversations.slice(0, 50),
      }),
    );
    fixture.fetchAgentTimeline.mockImplementation(async (id: string) => {
      const timeline = timelinePage(Number(id.slice(6)), {
        type: "assistant_message",
        text: `[Report](report-${id.slice(6)}.md)`,
      });
      timeline.entries[0].timestamp = new Date(
        daysAgo(1) + Number(id.slice(6)) * 1000,
      ).toISOString();
      return timeline;
    });
    await renderScreen();
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
    await expect.poll(() => fixture.fetchAgentTimeline.mock.calls.length).toBe(25);
    await expect
      .element(page.getByRole("button", { name: "All artifacts (25)", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Preview report-55.md", exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("artifact-text-thumbnail").first()).toBeVisible();
    const firstReads = fixture.readFile.mock.calls.length;
    await page.screenshot({
      path: `../../../../../../../output/artifacts-batches-20261012/findall-initial-${theme}-${width}.png`,
    });
    // Neither filtering nor a resident transport update resumes paused history.
    await page.getByTestId("artifacts-search").fill("report-1.md");
    await expect
      .element(page.getByRole("button", { name: "Preview report-1.md", exact: true }))
      .not.toBeInTheDocument();
    await renderScreen();
    expect(fixture.fetchAgentTimeline).toHaveBeenCalledTimes(25);
    await page.getByRole("button", { name: "Find more", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
    await expect
      .element(page.getByRole("button", { name: "Preview report-1.md", exact: true }))
      .toBeVisible();
    expect(fixture.fetchAgentTimeline).toHaveBeenCalledTimes(55);
    expect(fixture.fetchAgentHistory).toHaveBeenCalledTimes(2);
    await expect
      .element(page.getByRole("button", { name: "Find more", exact: true }))
      .not.toBeInTheDocument();
    await expect.element(page.getByTestId("artifacts-search")).toHaveValue("report-1.md");
    expect(fixture.readFile.mock.calls.length).toBe(firstReads);
    await page.screenshot({
      path: `../../../../../../../output/artifacts-batches-20261012/findall-expanded-${theme}-${width}.png`,
    });
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Find more", exact: true }))
      .toBeEnabled();
    expect(fixture.fetchAgentTimeline).toHaveBeenCalledTimes(80);
    await expect
      .element(page.getByRole("button", { name: "Preview report-1.md", exact: true }))
      .not.toBeInTheDocument();
  },
);
vi.mock("react-native-svg", async () => ({
  // The shared stand-in supplies every element the app uses; the web elements replace what they have.
  // The global alias points react-native-svg at this stand-in, so a plain import inside this mock
  // resolves back to the mock and never settles. Read the real module instead.
  ...(await vi.importActual<Record<string, unknown>>(
    "../../../../test-stubs/react-native-svg-elements",
  )),
  ...(await vi.importActual<typeof import("react-native-svg")>(
    "react-native-svg/lib/module/elements.web.js",
  )),
  SvgXml: ({ xml, width, height }: { xml: string; width: number; height: number }) => {
    const markup = React.useMemo(
      () => ({ __html: xml.replace("<svg ", `<svg width="${width}" height="${height}" `) }),
      [xml, width, height],
    );
    return <span dangerouslySetInnerHTML={markup} />;
  },
}));
vi.mock("lucide-react-native", async () => import("lucide-react"));
vi.mock("@/features/agent-session/agent-artifacts/upload-audio-player", () => ({
  UploadAudioPlayer: () => null,
}));
vi.mock("@/features/agent-session/agent-artifacts/upload-video", () => ({
  UploadVideo: () => null,
}));
vi.mock("@/features/file-previews/local-video-preview", () => ({
  isAudioFilePath: () => false,
  isImageFilePath: () => false,
  isVideoFilePath: () => false,
  LocalVideoViewer: () => null,
  useLocalVideoSource: () => ({ status: "idle" }),
}));
vi.mock("expo-sharing", () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }));
vi.mock("expo-file-system", () => ({ File: vi.fn(), Directory: vi.fn(), Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeSnapshot: () => ({ client: fixture.hostClient() }),
  useHostRuntimeClient: () => fixture.hostClient(),
  useHostRegistryLoaded: () => fixture.registryLoaded,
  useHosts: () => fixture.hosts,
  useHostRuntimeIsConnected: () => fixture.online,
  useHostRuntimeConnectionStatus: () => (fixture.online ? "online" : "offline"),
  getHostRuntimeStore: () => fixture.runtime,
  isHostRuntimeConnected: (snapshot: { connectionStatus: string }) =>
    snapshot.connectionStatus === "online",
  useHostRuntimeConnectionStatuses: () => {
    const online = fixture.online;
    return React.useMemo(() => new Map([["mac", online ? "online" : "offline"]]), [online]);
  },
}));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: () => fixture.focused }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/headers/menu-header", () => ({ MenuHeader: () => null }));
vi.mock("@/workspace/clear-agent-attention", () => ({ clearAgentAttentionOnSelect: vi.fn() }));
// The idle boundary around an open item reads host settings through the app's query client.
vi.mock("@/hooks/use-daemon-config", () => ({ useDaemonConfig: () => ({ config: undefined }) }));
// The shared alias draws no native sheet; a compact published item opens in the installed web sheet.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useIsLocalDaemon: () => false,
  useLocalDaemonServerId: () => null,
}));
vi.mock("@/constants/layout", async (original) => {
  const { useWindowDimensions } = await import("react-native");
  return {
    ...(await original<object>()),
    useIsCompactFormFactor: () => useWindowDimensions().width < 720,
  };
});

// Fixture dates stay inside the default "Last 30 days" time frame.
function daysAgo(days: number) {
  return Date.now() - days * 86_400_000;
}

function entry(key: string, label: string, patch: Partial<LibraryArtifact> = {}): LibraryArtifact {
  return {
    key,
    serverId: "mac",
    serverName: "Studio Mac",
    agentId: "agent",
    agentTitle: "Prepare launch",
    projectId: "harbor",
    projectName: "Harbor",
    workspaceId: "review",
    workspaceName: "Review",
    cwd: "/repo",
    archived: false,
    mentionedAt: daysAgo(2),
    artifact: {
      id: key,
      kind: "generated",
      label,
      mimeType: "application/octet-stream",
      path: label,
      cwd: "/repo",
      tier: "deliverable",
    },
    ...patch,
  };
}

const entries = [
  entry("launch", "Launch checklist.pdf"),
  entry("budget", "Budget.xlsx", {
    workspaceId: "planning",
    workspaceName: "Planning",
    mentionedAt: daysAgo(3),
  }),
  entry("notes", "Research notes.md", {
    serverId: "pc",
    serverName: "Office PC",
    projectId: "atlas",
    projectName: "Atlas",
    workspaceName: "Research",
    archived: true,
  }),
];
function thumbnailBytes(path: string): { bytes: Uint8Array; mime: string } {
  if (path.endsWith(".pdf")) return { bytes: toByteArray(samplePdf), mime: "application/pdf" };
  if (path.endsWith(".xlsx")) {
    const workbook = utils.book_new();
    utils.book_append_sheet(
      workbook,
      utils.aoa_to_sheet([
        ["Launch budget", "Planned", "Actual"],
        ["Research", 2400, 2100],
        ["Design", 3600, 3300],
        ["Development", 8200, 7900],
        ["Total", 14200, 13300],
      ]),
      "October budget",
    );
    return {
      bytes: new Uint8Array(write(workbook, { type: "array", bookType: "xlsx" })),
      mime: "application/octet-stream",
    };
  }
  if (path.endsWith(".png")) {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 280;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#294a65";
    context.fillRect(0, 0, 480, 280);
    context.fillStyle = "#b9e2db";
    context.fillRect(28, 32, 160, 218);
    context.fillStyle = "#ffffff";
    context.font = "bold 32px sans-serif";
    context.fillText("Harbor", 216, 82);
    context.font = "18px sans-serif";
    context.fillText("Launch preview", 216, 120);
    context.fillStyle = "#e9b963";
    context.fillRect(216, 156, 210, 12);
    context.fillRect(216, 186, 160, 12);
    return { bytes: toByteArray(canvas.toDataURL("image/png").split(",")[1]), mime: "image/png" };
  }
  return {
    bytes: new TextEncoder().encode(
      "# Research notes\n\nLaunch preparation\n\n- Review accessibility findings\n- Confirm keyboard navigation\n- Share the final report\n\nAll interviews are complete.",
    ),
    mime: "text/markdown",
  };
}

const ready: CatalogSnapshot = {
  entries,
  hosts: [
    { serverId: "mac", serverName: "Studio Mac", status: "ready", conversations: 4 },
    { serverId: "pc", serverName: "Office PC", status: "ready", conversations: 2 },
  ],
};
let root: Root;
let container: HTMLDivElement;
const onOpen = vi.fn();
const onConversation = vi.fn();
const onRefresh = vi.fn();
const onConnect = vi.fn();

beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
  await useArtifactPreferences.persist.rehydrate();
  await AsyncStorage.removeItem(ARTIFACT_CACHE_STORAGE_KEY);
  // Existing scenarios exercise the complete-history behavior explicitly.
  useArtifactPreferences.setState({
    filters: { ...DEFAULT_ARTIFACT_FILTERS, timeFrame: "all" },
    favorites: [],
  });
  vi.clearAllMocks();
  fixture.focused = true;
  fixture.registryLoaded = true;
  fixture.online = true;
  fixture.denied = false;
  fixture.theme = "dark";
  fixture.videoThumbnails = false;
  fixture.hosts = [{ serverId: "mac", label: "Studio Mac" }];
  fixture.publishedHosts = [];
  fixture.runtime = {
    getClient: () => fixture,
    getSnapshot: (serverId: string) => ({
      connectionStatus: fixture.online ? "online" : "offline",
      authFailureReason: fixture.denied ? "denied" : null,
      client: {
        artifacts: (request: ArtifactsRequestMessage) => fixture.artifacts(serverId, request),
      },
    }),
  };
  fixture.fetchAgentHistory.mockResolvedValue(historyPage());
  fixture.fetchAgentTimeline.mockResolvedValue(timelinePage());
  fixture.requestDownloadToken.mockResolvedValue({ token: "authorized", error: null });
  fixture.requestUploadDownloadToken.mockResolvedValue({ token: "authorized", error: null });
  fixture.readFile.mockImplementation(async (_cwd: string, path: string) => {
    const file = thumbnailBytes(path);
    return { ...file, size: file.bytes.byteLength, path, revision: "fixture-1", kind: "binary" };
  });
  document.body.style.margin = "0";
  document.body.style.background = "#121214";
  container = document.createElement("div");
  container.style.cssText = "height:100vh;display:flex;flex-direction:column";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const sheetRootStyle = { flex: 1 };
// Compact layouts mount a Gorhom sheet for each combobox, and an open published item's markdown
// reads through the query client, so every render carries the app's providers.
function providers(children: React.ReactNode) {
  return (
    <GestureHandlerRootView style={sheetRootStyle}>
      <QueryClientProvider client={new QueryClient()}>
        <BottomSheetModalProvider>{children}</BottomSheetModalProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

async function renderScreen(children: React.ReactNode = <ArtifactsScreen />) {
  await act(async () => root.render(providers(children)));
}

/** StrictMode outside the providers so its mount/effect replay covers the whole tree. */
async function renderStrictScreen() {
  await act(async () =>
    root.render(<React.StrictMode>{providers(<ArtifactsScreen />)}</React.StrictMode>),
  );
}

async function render(snapshot = ready, width = 1100) {
  await page.viewport(width, 900);
  await act(async () =>
    root.render(
      providers(
        <ArtifactsLibrary
          snapshot={snapshot}
          onRefresh={onRefresh}
          onOpen={onOpen}
          onConversation={onConversation}
          onConnect={onConnect}
        />,
      ),
    ),
  );
}

test.each([1100, 390])(
  "cold history displays progressively before deferred replies at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    let finish: (timeline: ReturnType<typeof timelinePage>) => void = () => {};
    fixture.fetchAgentTimeline
      .mockResolvedValueOnce(
        timelinePage(
          10,
          { type: "assistant_message", text: "[First](first.md)" },
          { hasOlder: true },
        ),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const showScreen = () => renderScreen();
    fixture.online = false;
    await showScreen();
    expect(fixture.fetchAgentHistory).not.toHaveBeenCalled();
    fixture.online = true;
    await showScreen();
    await expect.poll(() => fixture.fetchAgentTimeline.mock.calls.length).toBe(2);
    await expect
      .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Preview first.md", exact: true }))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeDisabled();
    await page.getByTestId("artifacts-search").fill("first");
    await page.screenshot({
      path: `../../../../output/chat-artifacts-fixes-20261007/cold-loading-${width}.png`,
    });
    await act(async () =>
      finish(timelinePage(1, { type: "assistant_message", text: "[Older](older.md)" })),
    );
    await expect
      .element(page.getByRole("button", { name: "All artifacts (2)", exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("artifacts-search")).toHaveValue("first");
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
    expect(fixture.fetchAgentHistory).toHaveBeenCalledOnce();
  },
);

test.each([1100, 390])(
  "loading keeps the latest cards and scroll position stable at %ipx",
  async (width) => {
    const history = Array.from({ length: 25 }, (_, index) =>
      entry(`old-${index}`, `Existing ${index}.md`, { mentionedAt: index }),
    );
    const hosts: CatalogSnapshot["hosts"] = [
      { serverId: "mac", serverName: "Studio Mac", status: "loading", conversations: 1 },
    ];
    await render({ entries: history, hosts }, width);
    await expect
      .element(page.getByRole("button", { name: "Preview Existing 24.md", exact: true }))
      .toBeVisible();
    const first = page
      .getByRole("button", { name: "Preview Existing 24.md", exact: true })
      .element();
    const list = page.getByTestId("artifacts-list").element() as HTMLElement;
    await act(async () => {
      list.scrollTop = 200;
      list.dispatchEvent(new Event("scroll"));
    });
    const before = list.scrollTop;
    const incoming = entry("new", "Newest.md", { mentionedAt: 50 });
    await render({ entries: [...history, incoming], hosts }, width);
    expect(
      page.getByRole("button", { name: "Preview Existing 24.md", exact: true }).element(),
    ).toBe(first);
    expect(container.querySelector('[data-testid="artifact-library-row"]')?.textContent).toContain(
      "Existing 24.md",
    );
    expect(list.scrollTop).toBe(before);
    await expect
      .element(page.getByRole("button", { name: "All artifacts (26)", exact: true }))
      .toBeInTheDocument();
    await page.screenshot({
      path: `../../../../output/artifacts-running-20261007/stable-loading-${width}.png`,
    });
    await render(
      { entries: [...history, incoming], hosts: [{ ...hosts[0], status: "ready" }] },
      width,
    );
    expect(container.querySelector('[data-testid="artifact-library-row"]')?.textContent).toContain(
      "Newest.md",
    );
  },
);

test("the screen retains and opens discoveries when one older account is unavailable", async () => {
  fixture.fetchAgentHistory.mockResolvedValue({
    ...historyPage(),
    entries: [
      historyPage("first").entries[0],
      historyPage("removed").entries[0],
      historyPage("last").entries[0],
    ],
  });
  fixture.fetchAgentTimeline.mockImplementation(async (agentId: string) => {
    if (agentId === "removed")
      throw new Error("Agent removed references unavailable provider 'old-account'");
    return timelinePage(1, { type: "assistant_message", text: `[Result](${agentId}.md)` });
  });
  await renderScreen();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (2)", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview first.md", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview last.md", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Preview first.md", exact: true }).click();
  await expect
    .element(page.getByText("Review accessibility findings", { exact: false }).first())
    .toBeVisible();
});

test.each(["denial", "disposal"])(
  "cold discoveries cannot return after %s and a deferred reply",
  async (reason) => {
    let finish: (timeline: ReturnType<typeof timelinePage>) => void = () => {};
    fixture.fetchAgentTimeline
      .mockResolvedValueOnce(
        timelinePage(
          10,
          { type: "assistant_message", text: "[First](first.md)" },
          { hasOlder: true },
        ),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const showScreen = () => renderScreen();
    await showScreen();
    await expect
      .element(page.getByRole("button", { name: "Preview first.md", exact: true }))
      .toBeVisible();
    await expect.poll(() => fixture.fetchAgentTimeline.mock.calls.length).toBe(2);
    if (reason === "denial") {
      fixture.denied = true;
      fixture.online = false;
    } else {
      fixture.focused = false;
    }
    await showScreen();
    if (reason === "denial") {
      fixture.denied = false;
      fixture.online = true;
      await showScreen();
    }
    await act(async () =>
      finish(timelinePage(1, { type: "assistant_message", text: "[Late](late.md)" })),
    );
    expect(container.textContent).not.toContain("first.md");
    expect(container.textContent).not.toContain("late.md");
    if (reason === "disposal") {
      fixture.fetchAgentHistory.mockResolvedValueOnce({ ...historyPage(), entries: [] });
      fixture.focused = true;
      await showScreen();
      await expect
        .element(page.getByRole("button", { name: "All artifacts (0)", exact: true }))
        .toBeVisible();
    }
  },
);

test("the actual screen checks once per opening, retains results during reconnect, and refreshes explicitly", async () => {
  await page.viewport(1100, 900);
  const showScreen = () => renderScreen();
  fixture.online = false;
  await showScreen();
  expect(fixture.fetchAgentHistory).not.toHaveBeenCalled();
  fixture.online = true;
  await showScreen();
  expect(fixture.fetchAgentHistory).toHaveBeenCalledOnce();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  expect(fixture.fetchAgentHistory).toHaveBeenCalledOnce();
  fixture.online = false;
  await showScreen();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  expect(container.textContent).not.toContain("disconnected");
  fixture.online = true;
  await showScreen();
  fixture.focused = false;
  await showScreen();
  fixture.focused = true;
  await showScreen();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  expect(fixture.fetchAgentHistory).toHaveBeenCalledTimes(2);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.poll(() => fixture.fetchAgentHistory.mock.calls.length).toBe(3);
  await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
});

test.each([1100, 390])(
  "reopening shows cached searchable artifacts before reconciling additions and removals at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    const showScreen = () => renderScreen();
    await showScreen();
    await expect
      .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
      .toBeVisible();
    fixture.focused = false;
    await showScreen();
    let finish: (history: ReturnType<typeof historyPage>) => void = () => {};
    fixture.fetchAgentHistory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    fixture.fetchAgentTimeline.mockResolvedValueOnce(
      timelinePage(2, {
        type: "assistant_message",
        text: "[Updated](updated.pdf) [Second](second.md)",
      }),
    );
    fixture.focused = true;
    await showScreen();
    await expect
      .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
      .toBeVisible();
    await page.getByTestId("artifacts-search").fill("report.pdf");
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }))
      .toBeVisible();
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeDisabled();
    expect(container.textContent).not.toContain("Looking through saved conversations");
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-cache-checking-${width}.png`,
    });
    await act(async () => finish(historyPage()));
    await expect
      .element(page.getByRole("button", { name: "All artifacts (2)", exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("artifacts-search")).toHaveValue("report.pdf");
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByText("No artifacts match these filters", { exact: true }))
      .toBeVisible();
    await page.getByTestId("artifacts-search").fill("updated");
    await expect
      .element(page.getByRole("button", { name: "Preview updated.pdf", exact: true }))
      .toBeVisible();
    expect(fixture.fetchAgentHistory).toHaveBeenCalledTimes(2);
    await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-cache-updated-${width}.png`,
    });
  },
);

test("effect replay starts cold loading before a retired history reply completes", async () => {
  let finish: (history: ReturnType<typeof historyPage>) => void = () => {};
  fixture.fetchAgentHistory.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await renderStrictScreen();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  expect(fixture.fetchAgentHistory).toHaveBeenCalledTimes(2);
  await act(async () => finish(historyPage("retired")));
  expect(fixture.fetchAgentHistory).toHaveBeenCalledTimes(2);
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
});

test("the screen completes its initial scan through a development effect remount", async () => {
  await page.viewport(390, 900);
  await renderStrictScreen();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
});

test("search, favorites, clear filters and preview/conversation actions use the actual artifact", async () => {
  await render();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (3)", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Favorite Launch checklist.pdf", exact: true }).click();
  await page.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Preview Budget.xlsx", exact: true }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await page.getByTestId("artifacts-search").fill("harbor planning budget");
  await expect
    .element(page.getByRole("button", { name: "All artifacts (3)", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview Budget.xlsx", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview Launch checklist.pdf", exact: true }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Preview Budget.xlsx", exact: true }).click();
  expect(onOpen).toHaveBeenCalledWith(entries[1]);
  expect(onConversation).not.toHaveBeenCalled();
  await page
    .getByRole("button", { name: "Open conversation for Budget.xlsx", exact: true })
    .click();
  expect(onConversation).toHaveBeenCalledWith(entries[1]);
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect.element(page.getByTestId("artifacts-search")).toHaveValue("");
  expect(useArtifactPreferences.getState().favorites).toEqual(["launch"]);
});

test("scoped project/workspace selectors and name sorting compose without losing search", async () => {
  await render();
  await page.getByTestId("artifacts-filter-Project").click();
  await page.getByText("Harbor · Studio Mac", { exact: true }).click();
  await page.getByTestId("artifacts-filter-Workspace").click();
  await page.getByText("Planning · Harbor · Studio Mac", { exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Preview Budget.xlsx", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview Launch checklist.pdf", exact: true }))
    .not.toBeInTheDocument();
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await page.getByTestId("artifacts-filter-Order").click();
  await page.getByText("Name A–Z", { exact: true }).click();
  expect(container.querySelector('[data-testid="artifact-library-row"]')?.textContent).toContain(
    "Budget.xlsx",
  );
});

test.each([1100, 390, 320])(
  "the settled themed library remains usable with long names at %ipx",
  async (width) => {
    const long = entry(
      "long",
      "Customer-research-and-accessibility-review-for-the-October-release-final-v2.pdf",
      {
        projectName: "A project with a long descriptive name",
        workspaceName: "Review the launch preparation and supporting documents",
      },
    );
    await render(
      { ...ready, entries: [entry("image", "Launch preview.png"), long, ...entries] },
      width,
    );
    await expect
      .element(page.getByRole("button", { name: `Preview ${long.artifact.label}`, exact: true }))
      .toBeVisible();
    for (const row of container.querySelectorAll<HTMLElement>(
      '[data-testid="artifact-library-row"]',
    )) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(width);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await expect
      .poll(
        () => container.querySelector('[aria-label="Refresh"]')?.getBoundingClientRect().right ?? 0,
      )
      .toBeLessThanOrEqual(width);

    await expect.element(page.getByTestId("artifact-image-thumbnail")).toBeVisible();
    if (width > 700)
      await expect.element(page.getByTestId("artifact-spreadsheet-thumbnail")).toBeVisible();
    await expect
      .poll(
        () =>
          container.querySelector<HTMLImageElement>('[data-testid="artifact-image-thumbnail"] img')
            ?.naturalWidth,
      )
      .toBeGreaterThan(0);
    await expect
      .poll(
        () =>
          page
            .getByRole("button", { name: "Refresh", exact: true })
            .element()
            .getBoundingClientRect().right,
      )
      .toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-library-${width}.png`,
    });
  },
);

test("incomplete, disconnected, empty and filtered states tell the truth", async () => {
  await render({
    entries: [],
    hosts: [{ serverId: "mac", serverName: "Studio Mac", status: "loading", conversations: 4 }],
  });
  await expect
    .element(page.getByText("Looking through saved conversations…", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (0)", exact: true }))
    .toBeVisible();
  expect(container.textContent).not.toContain("conversations checked");
  expect(container.textContent).not.toContain("artifacts so far");
  await render({
    entries: [],
    hosts: [{ serverId: "mac", serverName: "Studio Mac", status: "error", conversations: 4 }],
  });
  await expect
    .element(
      page.getByText("Some computers could not be searched. Reconnect and refresh to try again.", {
        exact: true,
      }),
    )
    .toBeVisible();
  await page.screenshot({ path: "../../../../.vitest-screenshots/artifacts-library-error.png" });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  expect(onRefresh).toHaveBeenCalledOnce();
  await render({ entries: [], hosts: [] });
  await page.getByRole("button", { name: "Open Projects", exact: true }).click();
  expect(onConnect).toHaveBeenCalledOnce();
  await render({ ...ready, entries: [] });
  await expect
    .element(page.getByText("No artifacts in saved conversations yet", { exact: true }))
    .toBeVisible();
  await page.screenshot({ path: "../../../../.vitest-screenshots/artifacts-library-empty.png" });
});

test("visible cards load real document thumbnails; denied reads do not fetch bytes", async () => {
  await render();
  await expect
    .element(page.getByTestId("artifact-spreadsheet-thumbnail"))
    .toHaveTextContent("Research");
  await expect
    .element(page.getByTestId("artifact-text-thumbnail"))
    .toHaveTextContent("Review accessibility findings");
  expect(fixture.readFile).toHaveBeenCalledWith("/repo", "Budget.xlsx", undefined, 2 * 1024 * 1024);
  expect(fixture.requestUploadDownloadToken).not.toHaveBeenCalled();
  await render({ ...ready, entries: [] });
  fixture.readFile.mockClear();
  fixture.requestDownloadToken.mockResolvedValue({ error: "Permission denied" });
  await render();
  await expect
    .element(page.getByText("Thumbnail unavailable", { exact: true }).first())
    .toBeVisible();
  expect(fixture.readFile).not.toHaveBeenCalled();
});

test("compact filter disclosure preserves selected scope and search while showing the grid", async () => {
  // Select through the real desktop combobox; the repository harness stubs native sheets.
  await render(ready, 1100);
  await page.getByTestId("artifacts-search").fill("harbor");
  await page.getByTestId("artifacts-filter-Project").click();
  await page.getByText("Harbor \u00b7 Studio Mac", { exact: true }).click();
  await render(ready, 390);
  await expect.element(page.getByTestId("artifacts-filter-Project")).not.toBeVisible();
  await page.getByRole("button", { name: "Filters and order", exact: true }).click();
  await expect
    .element(page.getByTestId("artifacts-filter-Project"))
    .toHaveTextContent("Harbor \u00b7 Studio Mac");
  await page.getByRole("button", { name: "Filters and order", exact: true }).click();
  await expect.element(page.getByTestId("artifacts-search")).toHaveValue("harbor");
  await expect.element(page.getByTestId("artifacts-filter-Project")).not.toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview Launch checklist.pdf", exact: true }))
    .toBeVisible();
});

test.each(
  (["dark", "light"] as const).flatMap((theme) =>
    [1100, 390, 320].map((width) => ({ theme, width })),
  ),
)(
  "latest 25 keep thumbnails and all-result rows fit without horizontal scrolling at $width px in $theme",
  async ({ width, theme }) => {
    fixture.theme = theme;
    document.body.style.background = theme === "light" ? "#ffffff" : "#121214";
    const history = Array.from({ length: 60 }, (_, index) =>
      entry(`file-${index}`, `Artifact ${String(index).padStart(2, "0")}.md`, {
        mentionedAt: entries[0].mentionedAt + index * 1000,
        projectName: "ArcAgi_StarterCode_v1.4.0",
        workspaceName:
          "Keeping things as simple as possible, I need you to implement the complete app with readable controls and preserved work",
        serverName: "Laptop",
      }),
    );
    const snapshot = { ...ready, entries: history };
    await render(snapshot, width);
    await expect
      .element(page.getByRole("button", { name: "All artifacts (60)", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Preview Artifact 59.md", exact: true }))
      .toBeVisible();
    expect(
      container.querySelectorAll('[data-testid="artifact-library-row"]').length,
    ).toBeLessThanOrEqual(25);
    await expect.element(page.getByTestId("artifact-text-thumbnail").first()).toBeVisible();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-library-latest-${width}.png`,
    });
    const reads = fixture.readFile.mock.calls.length;
    // Unchanged metadata/progress does not reconstruct visible thumbnail readers.
    await render(
      {
        ...snapshot,
        hosts: snapshot.hosts.map((host) => Object.assign({}, host, { conversations: 10 })),
      },
      width,
    );
    expect(fixture.readFile.mock.calls.length).toBe(reads);
    await page.getByTestId("artifacts-search").fill("Artifact 00.md");
    await expect
      .element(page.getByRole("button", { name: "Preview Artifact 00.md", exact: true }))
      .not.toBeInTheDocument();
    await page.getByRole("button", { name: "Find more", exact: true }).click();
    await expect.element(page.getByTestId("artifacts-search")).toHaveValue("Artifact 00.md");
    await expect
      .element(page.getByRole("button", { name: "Preview Artifact 00.md", exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("artifact-library-type-icon")).toBeVisible();
    await expect
      .poll(
        () =>
          container
            .querySelector('[data-testid="artifact-library-type-icon"] svg')
            ?.getBoundingClientRect().width ?? 0,
      )
      .toBeGreaterThan(0);
    await expect.element(page.getByTestId("artifact-text-thumbnail")).not.toBeInTheDocument();
    expect(fixture.readFile.mock.calls.some((call) => call[1] === "Artifact 00.md")).toBe(false);
    const row = container.querySelector<HTMLElement>('[data-testid="artifact-library-row"]')!;
    expect(row.getBoundingClientRect().height).toBeLessThanOrEqual(width < 720 ? 144 : 64);
    for (const detail of [
      history[0].projectName,
      history[0].workspaceName,
      history[0].serverName,
      "Created by agent",
      String(new Date(history[0].mentionedAt).getFullYear()),
    ]) {
      expect(row.textContent).toContain(detail);
    }
    expect(row.textContent).not.toContain(history[0].agentTitle);
    // Only the workspace uses intentional ellipsis; the other metadata wraps.
    const details = page.getByTestId("artifact-library-row-details").element() as HTMLElement;
    expect(details.scrollWidth).toBeLessThanOrEqual(details.clientWidth + 1);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    const workspace = page.getByTestId("artifact-library-workspace").element() as HTMLElement;
    expect(workspace.scrollWidth).toBeGreaterThan(workspace.clientWidth);
    for (const field of details.children) {
      const element = field as HTMLElement;
      expect(element.getBoundingClientRect().width).toBeGreaterThan(0);
      expect(element.getBoundingClientRect().right).toBeLessThanOrEqual(
        details.getBoundingClientRect().right + 1,
      );
      if (element !== workspace)
        expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
    }
    await page.screenshot({
      path: `../../../../../../../output/artifact-row-layout-20261008/rows-${theme}-${width}.png`,
    });
    await page.getByRole("button", { name: "Preview Artifact 00.md", exact: true }).click();
    expect(onOpen).toHaveBeenCalledWith(history[0]);
    await page.getByRole("button", { name: "Favorite Artifact 00.md", exact: true }).click();
    expect(useArtifactPreferences.getState().favorites).toContain(history[0].key);
    await page
      .getByRole("button", { name: "Open conversation for Artifact 00.md", exact: true })
      .click();
    expect(onConversation).toHaveBeenCalledWith(history[0]);
    await page
      .getByTestId("artifacts-search")
      .fill(`Artifact 00.md ${history[0].workspaceName} ${history[0].agentTitle}`);
    await expect
      .element(page.getByRole("button", { name: "Preview Artifact 00.md", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    const list = page.getByTestId("artifacts-list").element() as HTMLElement;
    await expect.poll(() => list.scrollHeight).toBeGreaterThan(list.clientHeight);
    const initialScroll = list.scrollTop;
    list.scrollTop += list.clientHeight;
    list.dispatchEvent(new Event("scroll"));
    await expect.poll(() => list.scrollTop).toBeGreaterThan(initialScroll);
    await expect.element(page.getByTestId("artifact-text-thumbnail")).not.toBeInTheDocument();
  },
);

test.each(["dark", "light"] as const)(
  "time frame composes with search and favorites and remains visible on compact %s layouts",
  async (theme) => {
    fixture.theme = theme;
    document.body.style.background = theme === "light" ? "#ffffff" : "#121214";
    useArtifactPreferences.getState().clearFilters();
    const now = Date.now();
    const dated = [1, 45, 75, 120].map((days) =>
      entry(`dated-${days}`, `Report ${days}.md`, { mentionedAt: now - days * 86_400_000 }),
    );
    const snapshot = { ...ready, entries: dated };
    await render(snapshot);
    await expect
      .element(page.getByTestId("artifacts-filter-Time frame"))
      .toHaveTextContent("Last 30 days");
    await expect
      .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
      .toBeVisible();
    await page.getByTestId("artifacts-search").fill("report");
    await page.getByRole("button", { name: "Favorite Report 1.md", exact: true }).click();
    for (const [label, count] of [
      ["Last 60 days", 2],
      ["Last 90 days", 3],
      ["All time", 4],
    ] as const) {
      await page.getByTestId("artifacts-filter-Time frame").click();
      await page.getByText(label, { exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: `All artifacts (${count})`, exact: true }))
        .toBeVisible();
      await expect.element(page.getByTestId("artifacts-search")).toHaveValue("report");
      expect(useArtifactPreferences.getState().favorites).toEqual(["dated-1"]);
    }
    await page.getByRole("button", { name: "Favorites", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Preview Report 120.md", exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Preview Report 1.md", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "All artifacts (4)", exact: true }).click();
    await page.getByRole("button", { name: "Preview Report 120.md", exact: true }).click();
    expect(onOpen).toHaveBeenCalledWith(dated[3]);
    await expect.element(page.getByTestId("artifact-text-thumbnail").first()).toBeVisible();
    await page.screenshot({
      path: `../../../../output/artifacts-time-frame-20261008/time-frame-${theme}-1100.png`,
    });
    await render(snapshot, 390);
    await expect.element(page.getByTestId("artifacts-filter-Time frame")).toBeVisible();
    await expect
      .element(page.getByTestId("artifacts-filter-Time frame"))
      .toHaveTextContent("All time");
    await expect.element(page.getByTestId("artifacts-filter-Project")).not.toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({
      path: `../../../../output/artifacts-time-frame-20261008/time-frame-${theme}-390.png`,
    });
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await expect
      .element(page.getByTestId("artifacts-filter-Time frame"))
      .toHaveTextContent("Last 30 days");
    await expect
      .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
      .toBeVisible();
    await expect.element(page.getByTestId("artifacts-search")).toHaveValue("");
    expect(useArtifactPreferences.getState().favorites).toEqual(["dated-1"]);
    await page.getByTestId("artifacts-search").fill("missing");
    await expect
      .element(page.getByText("No artifacts match these filters", { exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await render({ ...snapshot, entries: [dated[3]] }, 390);
    await expect
      .element(page.getByText("No artifacts in this time frame", { exact: true }))
      .toBeVisible();
  },
);

test("the connected screen searches only the selected time frame and restores older references on All time", async () => {
  useArtifactPreferences.getState().clearFilters();
  const now = Date.now();
  const recent = historyPage("recent").entries[0];
  const old = historyPage("old").entries[0];
  recent.agent.updatedAt = new Date(now - 86_400_000).toISOString();
  old.agent.updatedAt = new Date(now - 120 * 86_400_000).toISOString();
  fixture.fetchAgentHistory.mockResolvedValue({ ...historyPage(), entries: [recent, old] });
  fixture.fetchAgentTimeline.mockImplementation(async (id: string) => {
    const days = id === "recent" ? 1 : 120;
    const result = timelinePage(1, { type: "assistant_message", text: `[Report](${id}.md)` });
    result.entries[0].timestamp = new Date(now - days * 86_400_000).toISOString();
    return result;
  });
  await page.viewport(1100, 900);
  await renderScreen();
  await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  expect(fixture.fetchAgentTimeline.mock.calls.map(([id]) => id)).toEqual(["recent"]);
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  await page.getByTestId("artifacts-search").fill("md");
  await page.getByTestId("artifacts-filter-Time frame").click();
  await page.getByText("All time", { exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (2)", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview old.md", exact: true }))
    .toBeVisible();
  await expect.element(page.getByTestId("artifacts-search")).toHaveValue("md");
  expect(fixture.fetchAgentTimeline.mock.calls.map(([id]) => id)).toEqual([
    "recent",
    "recent",
    "old",
  ]);
  await page.getByTestId("artifacts-filter-Time frame").click();
  await page.getByText("Last 30 days", { exact: true }).click();
  await expect.element(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Preview old.md", exact: true }))
    .not.toBeInTheDocument();
  expect(fixture.fetchAgentTimeline.mock.calls.map(([id]) => id)).toEqual([
    "recent",
    "recent",
    "old",
    "recent",
  ]);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.poll(() => fixture.fetchAgentTimeline.mock.calls.length).toBe(5);
  expect(fixture.fetchAgentTimeline.mock.calls.at(-1)?.[0]).toBe("recent");
});

test.each([
  { width: 1100, theme: "dark" as const },
  { width: 390, theme: "light" as const },
  { width: 320, theme: "dark" as const },
])(
  "video thumbnails render cached native posters on relay at $width in $theme",
  async ({ width, theme }) => {
    fixture.videoThumbnails = true;
    fixture.theme = theme;
    const poster = await fetch(
      new URL("../agent-artifacts/fixtures/video-poster.png", import.meta.url),
    );
    expect(poster.ok).toBe(true);
    const bytes = new Uint8Array(await poster.arrayBuffer());
    const uri =
      "data:image/png;base64," +
      btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    fixture.requestVideoThumbnail.mockResolvedValue({ thumbnail: uri, token: null, error: null });
    const video = entry("video-poster", "Amble-business-demonstration-with-a-long-video-name.mp4");
    video.artifact = {
      kind: "generated",
      id: "video",
      cwd: "/repo",
      path: "clip.mp4",
      label: video.artifact.label,
      mimeType: "video/mp4",
      tier: "deliverable",
    };
    await render({ ...ready, entries: [video] }, width);
    await expect.element(page.getByTestId("artifact-image-thumbnail")).toBeVisible();
    await expect
      .poll(
        () =>
          container.querySelector<HTMLImageElement>('[data-testid="artifact-image-thumbnail"] img')
            ?.naturalWidth,
      )
      .toBeGreaterThan(0);
    expect(fixture.requestVideoThumbnail).toHaveBeenCalledWith({ cwd: "/repo", path: "clip.mp4" });
    expect(fixture.readFile).not.toHaveBeenCalled();
    expect(fixture.requestDownloadToken).not.toHaveBeenCalled();
    expect(container.querySelector("video")).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../../../../output/video-thumbnails-20261008/library-${width}-${theme}.png`,
    });
    await page
      .getByRole("button", { name: `Preview ${video.artifact.label}`, exact: true })
      .click();
    expect(onOpen).toHaveBeenCalledWith(video);
  },
);

test("video thumbnail denial and older hosts retain fallback without a video read", async () => {
  const video = entry("video-fallback", "clip.mp4");
  video.artifact = {
    kind: "generated",
    id: "video",
    cwd: "/repo",
    path: "clip.mp4",
    label: "clip.mp4",
    mimeType: "video/mp4",
    tier: "deliverable",
  };
  await render({ ...ready, entries: [video] });
  await expect.element(page.getByText("Thumbnail unavailable", { exact: true })).toBeVisible();
  expect(fixture.requestVideoThumbnail).not.toHaveBeenCalled();
  fixture.videoThumbnails = true;
  fixture.requestVideoThumbnail.mockResolvedValue({ thumbnail: null, error: "DOWNLOAD_DENIED" });
  await render({ ...ready, entries: [video] });
  await expect.poll(() => fixture.requestVideoThumbnail.mock.calls.length).toBe(1);
  await expect.element(page.getByText("Thumbnail unavailable", { exact: true })).toBeVisible();
  expect(fixture.readFile).not.toHaveBeenCalled();
});

function servePublished(store = publishedStore()) {
  fixture.publishedHosts = ["mac"];
  fixture.artifacts.mockImplementation(
    async (_serverId: string, request: ArtifactsRequestMessage) => store.handle(request),
  );
  return store;
}
const publishedPreview = () =>
  page.getByRole("button", { name: "Preview published Q3 review", exact: true });

test.each([
  { width: 1100, theme: "dark" },
  { width: 390, theme: "light" },
] as const)(
  "one list shows published items from every capable computer at $width px in $theme",
  async ({ width, theme }) => {
    fixture.theme = theme;
    await page.viewport(width, 900);
    fixture.hosts = [
      { serverId: "mac", label: "Studio Mac" },
      { serverId: "pc", label: "Office PC" },
    ];
    fixture.publishedHosts = ["mac", "pc"];
    const store = publishedStore();
    let damaged = true;
    fixture.artifacts.mockImplementation(
      async (serverId: string, request: ArtifactsRequestMessage) => {
        if (serverId !== "pc") return store.handle(request);
        return damaged
          ? {
              kind: "error",
              code: "ARTIFACTS_UNAVAILABLE",
              message: "Artifact storage could not be read.",
            }
          : { kind: "list", artifacts: [] };
      },
    );
    await renderScreen();

    await expect.element(publishedPreview()).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }).first())
      .toBeVisible();
    await expect.element(page.getByTestId("artifact-published-label").first()).toBeVisible();
    expect(container.textContent).not.toContain("Discovered");
    expect(container.textContent).not.toContain("Retired plan");
    await expect
      .element(page.getByText("Published items on Office PC couldn't be loaded.", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Artifact storage could not be read.", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Open conversation for Q3 review", exact: true }))
      .not.toBeInTheDocument();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-one-list-${width}.png`,
    });

    await page.getByRole("button", { name: "Show archived published", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Preview published Retired plan", exact: true }))
      .toBeInTheDocument();

    await page.getByRole("button", { name: "Favorite Q3 review", exact: true }).click();
    await page.getByRole("button", { name: "Favorites", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Preview report.pdf", exact: true }).first())
      .not.toBeInTheDocument();
    await expect.element(publishedPreview()).toBeVisible();

    damaged = false;
    await page
      .getByRole("button", { name: "Retry published items on Office PC", exact: true })
      .click();
    await expect
      .element(page.getByText("couldn't be loaded", { exact: false }))
      .not.toBeInTheDocument();
  },
);

test.each([
  { width: 1100, theme: "dark" },
  { width: 390, theme: "light" },
] as const)(
  "a published item keeps versions, copy, archive, restore and delete at $width px",
  async ({ width, theme }) => {
    fixture.theme = theme;
    await page.viewport(width, 900);
    const store = servePublished();
    await renderScreen();
    await publishedPreview().click();
    await expect.element(page.getByText("final numbers", { exact: false })).toBeVisible();
    await page.screenshot({
      path: `../../../../.vitest-screenshots/artifacts-published-open-${width}.png`,
    });
    await page.getByRole("button", { name: "Show version 1", exact: true }).click();
    await expect.element(page.getByText("first draft", { exact: false })).toBeVisible();
    // Copying a published document is text selection.
    const body = page.getByText("first draft", { exact: false }).element();
    expect(getComputedStyle(body).userSelect).not.toBe("none");

    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Restore", exact: true })).toBeVisible();
    await expect.element(publishedPreview()).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Archive", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect
      .element(page.getByText("Delete this artifact and all its versions?", { exact: false }))
      .toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(store.operations).not.toContain("delete");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect.element(page.getByText("first draft", { exact: false })).not.toBeInTheDocument();
    await expect.element(publishedPreview()).not.toBeInTheDocument();
    expect(store.operations.filter((op) => op !== "list" && op !== "get")).toEqual([
      "archive",
      "archive",
      "delete",
    ]);
  },
);

test("a refused change keeps the published item open and shows the computer's reason", async () => {
  const store = publishedStore();
  fixture.publishedHosts = ["mac"];
  fixture.artifacts.mockImplementation(
    async (_serverId: string, request: ArtifactsRequestMessage) =>
      request.action.op === "archive"
        ? { kind: "error", code: "ARTIFACTS_DENIED", message: "This session does not have access." }
        : store.handle(request),
  );
  await page.viewport(1100, 900);
  await renderScreen();
  await publishedPreview().click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect
    .element(page.getByText("This session does not have access.", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Archive", exact: true })).toBeVisible();
});

test("a computer without the published store adds nothing and reports nothing", async () => {
  await page.viewport(1100, 900);
  await renderScreen();
  await expect
    .element(page.getByRole("button", { name: "All artifacts (1)", exact: true }))
    .toBeVisible();
  expect(fixture.artifacts).not.toHaveBeenCalled();
  expect(container.textContent).not.toContain("Published");
});

test("project and time filters say which published items they hide", async () => {
  servePublished();
  await page.viewport(390, 900);
  await renderScreen();
  await expect.element(publishedPreview()).toBeVisible();
  await act(async () =>
    useArtifactPreferences.getState().setFilters({ projectId: JSON.stringify(["mac", "harbor"]) }),
  );
  await expect.element(publishedPreview()).not.toBeInTheDocument();
  await expect
    .element(
      page.getByText(
        "Hidden published items: 2. Published items aren't linked to a project or workspace.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await page.screenshot({ path: "../../../../.vitest-screenshots/artifacts-published-note.png" });
  await act(async () =>
    useArtifactPreferences.getState().setFilters({ projectId: "", timeFrame: "last30" }),
  );
  await expect
    .element(
      page.getByText(
        "Older published items outside this time frame: 1. Choose All time to see them.",
        { exact: true },
      ),
    )
    .toBeVisible();
});
