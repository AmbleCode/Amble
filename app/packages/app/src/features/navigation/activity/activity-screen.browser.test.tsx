import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import type { HostProfile } from "@/types/host-connection";
import { ActivityScreen } from "./activity-screen";
import { WorkspaceAttentionScreen, WorkspaceAttentionExplorer } from "./workspace-attention-screen";
import { RetainedPanel } from "@/components/retained-panel";
import { resolveSidebarNavItems } from "@/sidebar-nav/model";
import { activityProjectKey, type ActivityItem } from "./model";
import { EMPTY_ACTIVITY_VIEW_FILTER } from "./view-filter";
import { useActivityViewFilter } from "./view-filter-store";
import { useSessionStore, type Agent, type WorkspaceDescriptor } from "@/stores/session-store";
import { page, userEvent } from "vitest/browser";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastApiProvider } from "@/contexts/toast-api-context";

const agentActions = vi.hoisted(() => ({
  copy: vi.fn().mockResolvedValue(undefined),
  refresh: vi.fn().mockResolvedValue(undefined),
  update: vi.fn().mockResolvedValue(undefined),
  archive: vi.fn().mockResolvedValue({ archivedAt: "2026-10-17T18:00:00Z" }),
  timeline: vi.fn().mockResolvedValue(undefined),
  confirm: vi.fn().mockResolvedValue(true),
  feedback: { show: vi.fn(), copied: vi.fn(), error: vi.fn() },
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: agentActions.copy }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: agentActions.confirm }));

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  replace: vi.fn(),
  canGoBack: true,
  params: {} as { serverId?: string; projectId?: string; workspaceId?: string; filter?: string },
}));
const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark", scale: 1 }));
const hiddenActivity = vi.hoisted(() => ({
  settings: { sidebarNavItems: [{ key: "activity", visible: false }] },
  update: vi.fn(),
}));
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAppSettings: () => ({
    settings: hiddenActivity.settings,
    updateSettings: hiddenActivity.update,
  }),
}));

vi.mock("lucide-react-native", async (importOriginal) => {
  const actual = await importOriginal<typeof import("lucide-react-native")>();
  const monitor = await vi.importActual<{ default: typeof actual.Monitor }>(
    "lucide-react-native/icons/monitor",
  );
  const folderTree = await vi.importActual<{ default: typeof actual.FolderTree }>(
    "lucide-react-native/icons/folder-tree",
  );
  const chevronDown = await vi.importActual<{ default: typeof actual.ChevronDown }>(
    "lucide-react-native/icons/chevron-down",
  );
  const arrowLeft = await vi.importActual<{ default: typeof actual.ArrowLeft }>(
    "lucide-react-native/icons/arrow-left",
  );
  const circleAlert = await vi.importActual<{ default: typeof actual.CircleAlert }>(
    "lucide-react-native/icons/circle-alert",
  );
  const circleX = await vi.importActual<{ default: typeof actual.CircleX }>(
    "lucide-react-native/icons/circle-x",
  );
  const circleDashed = await vi.importActual<{ default: typeof actual.CircleDashed }>(
    "lucide-react-native/icons/circle-dashed",
  );
  const fileText = await vi.importActual<{ default: typeof actual.FileText }>(
    "lucide-react-native/icons/file-text",
  );
  const chevronRight = await vi.importActual<{ default: typeof actual.ChevronRight }>(
    "lucide-react-native/icons/chevron-right",
  );
  const copy = await vi.importActual<{ default: typeof actual.Copy }>(
    "lucide-react-native/icons/copy",
  );
  const pencil = await vi.importActual<{ default: typeof actual.Pencil }>(
    "lucide-react-native/icons/pencil",
  );
  const rotateCw = await vi.importActual<{ default: typeof actual.RotateCw }>(
    "lucide-react-native/icons/rotate-cw",
  );
  const archive = await vi.importActual<{ default: typeof actual.Archive }>(
    "lucide-react-native/icons/archive",
  );
  return {
    ...actual,
    Monitor: monitor.default,
    FolderTree: folderTree.default,
    ChevronDown: chevronDown.default,
    ArrowLeft: arrowLeft.default,
    CircleAlert: circleAlert.default,
    CircleX: circleX.default,
    CircleDashed: circleDashed.default,
    FileText: fileText.default,
    ChevronRight: chevronRight.default,
    Copy: copy.default,
    Pencil: pencil.default,
    RotateCw: rotateCw.default,
    Archive: archive.default,
  };
});

// The shared browser adapter has no responsive runtime. Use the actual theme tokens and
// viewport breakpoint here so compact evidence exercises the real compact composition.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme } = await import("@/styles/theme");
  const currentTheme = () => {
    const theme = appearance.mode === "dark" ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * appearance.scale]),
      ),
    };
  };
  return {
    StyleSheet: {
      create: (factory: unknown) => {
        return new Proxy(
          {},
          {
            get: (_target, key) => {
              const target = typeof factory === "function" ? factory(currentTheme()) : factory;
              if (!target || typeof target !== "object") return undefined;
              const style = Reflect.get(target, key);
              if (!style || typeof style !== "object") return style;
              return Object.fromEntries(
                Object.entries(style).map(([property, value]) => {
                  if (value && typeof value === "object" && "xs" in value && "md" in value) {
                    return [property, window.innerWidth < 720 ? value.xs : value.md];
                  }
                  return [property, value];
                }),
              );
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType) => (props: Record<string, unknown>) => {
      const { uniProps, ...rest } = props;
      return React.createElement(Component, {
        ...(typeof uniProps === "function" ? uniProps(currentTheme()) : {}),
        ...rest,
      });
    },
    useUnistyles: () => ({
      theme: currentTheme(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { setTheme: () => {}, themeName: "light" },
  };
});

vi.mock("expo-router", () => {
  const router = {
    back: navigation.back,
    replace: navigation.replace,
    canGoBack: () => navigation.canGoBack,
    navigate: vi.fn(),
    push: navigation.push,
  };
  return {
    router,
    useRouter: () => router,
    usePathname: () => "/activity",
    useLocalSearchParams: () => navigation.params,
    useIsFocused: () => true,
  };
});

vi.mock("expo-router/react-navigation", () => ({
  useIsFocused: () => true,
}));

/**
 * The real `HostPicker` reaches the host runtime and a react-query client this browser runtime
 * does not provide. The picker's own route test covers the real control; here the Activity filter
 * trigger and the store it drives are what matter, matching the Library browser test.
 */
vi.mock("@/components/hosts/host-picker", () => ({
  ALL_HOSTS_OPTION_ID: "__all_hosts__",
  getHostPickerLabel: (
    hosts: { label: string; serverId: string }[],
    value: string,
    config?: { allHostLabel?: string },
  ) =>
    value === "__all_hosts__"
      ? (config?.allHostLabel ?? "All hosts")
      : (hosts.find((host) => host.serverId === value)?.label ?? "Host"),
  HostPicker: ({ children }: { children?: React.ReactNode }) => children ?? null,
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

const runtime = vi.hoisted(() => ({
  hosts: [] as { serverId: string; label: string; hostname: string }[],
  items: [] as ActivityItem[],
  connectionStatus: "online",
  hasEverLoadedAgentDirectory: true,
  missingSnapshot: false,
  version: 0,
  listeners: new Set<() => void>(),
}));

vi.mock("@/runtime/host-runtime", async () => {
  const { useMemo } = await import("react");
  const store = {
    fetchAgentTimeline: agentActions.timeline,
    archiveAgentSnapshot: vi.fn(),
    restoreAgentSnapshot: vi.fn(),
    subscribeAll: (listener: () => void) => {
      runtime.listeners.add(listener);
      return () => {
        runtime.listeners.delete(listener);
      };
    },
    getVersion: () => runtime.version,
    getSnapshot: (serverId: string) =>
      runtime.missingSnapshot
        ? undefined
        : {
            connectionStatus: runtime.connectionStatus,
            hasEverLoadedAgentDirectory: runtime.hasEverLoadedAgentDirectory,
            client: useSessionStore.getState().sessions[serverId]?.client ?? null,
          },
  };
  return {
    isHostRuntimeConnected: () => false,
    getHostRuntimeStore: () => store,
    useHosts: () => runtime.hosts as unknown as HostProfile[],
    useHostRuntimeConnectionStatuses: (serverIds: readonly string[]) => {
      const connectionStatus = runtime.missingSnapshot ? "connecting" : runtime.connectionStatus;
      return useMemo(
        () => new Map(serverIds.map((serverId) => [serverId, connectionStatus] as const)),
        [serverIds, connectionStatus],
      );
    },
    useHostRuntimeConnectionStatus: () => "online",
    useHostRuntimeSnapshot: () => null,
    useHostRuntimeIsConnected: () => true,
    useHostRuntimeClient: (serverId: string) =>
      useSessionStore.getState().sessions[serverId]?.client ?? null,
  };
});

const attention = vi.hoisted(() => ({ clear: vi.fn() }));
vi.mock("@/workspace/clear-agent-attention", () => ({
  clearAgentAttentionOnSelect: attention.clear,
}));

vi.mock("@/components/headers/menu-header", () => ({ MenuHeader: () => null }));
vi.mock("./upcoming", () => ({ ActivityUpcoming: () => null }));
// The answer control has its own test; here only the rows that offer it matter.
vi.mock("@/features/navigation/pending-input", () => ({
  PendingInputAnswerInPlace: ({ agentId }: { agentId: string }) => (
    <div data-testid={`answer-offered-${agentId}`} />
  ),
}));

vi.mock("./hooks", () => ({
  useActivityItems: () => runtime.items,
}));

type ItemSeed = Pick<
  ActivityItem,
  "serverId" | "agentId" | "state" | "projectId" | "projectName" | "title" | "workspaceId"
> &
  Partial<ActivityItem>;

function item(seed: ItemSeed): ActivityItem {
  return {
    key: `${seed.serverId}\u0000${seed.agentId}`,
    workspaceName: `${seed.projectName} main`,
    pendingPermissionCount: 0,
    lastError: null,
    attentionTimestamp: null,
    taskProgress: null,
    ...seed,
  };
}

const SINGLE_HOST_ITEMS: ActivityItem[] = [
  item({
    serverId: "srv",
    agentId: "perm",
    workspaceId: "ws-1",
    projectId: "project-a",
    projectName: "Harbor",
    title: "Permission task",
    state: "needs_input",
    pendingPermissionCount: 2,
  }),
  item({
    serverId: "srv",
    agentId: "fail",
    workspaceId: "ws-1",
    projectId: "project-a",
    projectName: "Harbor",
    title: "Failed task",
    state: "failed",
    lastError: "boom",
  }),
  item({
    serverId: "srv",
    agentId: "review",
    workspaceId: "ws-1",
    projectId: "project-a",
    projectName: "Harbor",
    title: "Review task",
    state: "ready",
  }),
  item({
    serverId: "srv",
    agentId: "work",
    workspaceId: "ws-1",
    projectId: "project-a",
    projectName: "Harbor",
    title: "Working task",
    state: "running",
  }),
];

const MULTI_HOST_ITEMS: ActivityItem[] = [
  item({
    serverId: "host-a",
    agentId: "a-input",
    workspaceId: "ws-a1",
    projectId: "project-a",
    projectName: "Harbor",
    title: "A input",
    state: "needs_input",
  }),
  item({
    serverId: "host-a",
    agentId: "a-work",
    workspaceId: "ws-a2",
    projectId: "project-b",
    projectName: "Field Notes",
    title: "A work",
    state: "running",
  }),
  item({
    serverId: "host-b",
    agentId: "b-review",
    workspaceId: "ws-b1",
    projectId: "project-c",
    projectName: "Atlas",
    title: "B review",
    state: "ready",
  }),
];

let container: HTMLDivElement | null = null;
let queryClient: QueryClient;
const mounted: { root: Root; container: HTMLDivElement }[] = [];
const WAIT_OPTIONS = { timeout: 5_000 } as const;

beforeAll(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await i18n.changeLanguage("en");
});

beforeEach(async () => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  vi.clearAllMocks();
  agentActions.copy.mockResolvedValue(undefined);
  agentActions.refresh.mockResolvedValue(undefined);
  agentActions.update.mockResolvedValue(undefined);
  agentActions.archive.mockResolvedValue({ archivedAt: "2026-10-17T18:00:00Z" });
  agentActions.timeline.mockResolvedValue(undefined);
  agentActions.confirm.mockResolvedValue(true);
  appearance.mode = "light";
  appearance.scale = 1;
  runtime.connectionStatus = "online";
  runtime.missingSnapshot = false;
  runtime.hasEverLoadedAgentDirectory = true;
  runtime.version = 0;
  runtime.listeners.clear();
  useSessionStore.setState({ sessions: {} });
  runtime.hosts = [{ serverId: "srv", label: "Studio Mac", hostname: "Studio Mac" }];
  runtime.items = SINGLE_HOST_ITEMS;
  attention.clear.mockClear();
  navigation.push.mockClear();
  navigation.back.mockClear();
  navigation.replace.mockClear();
  navigation.canGoBack = true;
  hiddenActivity.update.mockClear();
  navigation.params = {};
  await act(async () => {
    useActivityViewFilter.setState({ ...EMPTY_ACTIVITY_VIEW_FILTER });
  });
});

test.each([960, 390])(
  "Live Wire retains scope and acknowledges only opening a conversation at %ipx",
  async (width) => {
    useMultiHost();
    for (const serverId of ["host-a", "host-b"]) {
      useSessionStore.getState().initializeSession(serverId, null);
      const state = useSessionStore.getState().sessions[serverId]!;
      const agents = new Map<string, Agent>();
      for (const [id, parentAgentId] of [
        ["parent", null],
        ["worker", "parent"],
      ]) {
        agents.set(id!, {
          id,
          title: `${serverId} ${id}`,
          parentAgentId,
          workspaceId: "ws",
          status: "idle",
          turn: { phase: "idle" },
        } as Agent);
      }
      useSessionStore.setState((current) => ({
        sessions: {
          ...current.sessions,
          [serverId]: {
            ...state,
            agents,
            workspaces: new Map([
              [
                "ws",
                {
                  id: "ws",
                  projectId: "project",
                  projectDisplayName: "A very long project name for coordination work",
                } as WorkspaceDescriptor,
              ],
            ]),
            agentTasks: new Map([
              [
                "worker",
                [
                  {
                    text: "Check authorization and preserve the shared working tree",
                    completed: false,
                    status: "in_progress",
                  },
                ],
              ],
            ]),
          },
        },
      }));
    }
    await mount(width);
    await waitForScreen();
    await act(async () => {
      container?.querySelector<HTMLElement>('[data-testid="activity-live-wire-tab"]')?.click();
    });
    await waitForAssertion(() =>
      expect(container?.querySelectorAll('[data-testid="live-wire-row"]')).toHaveLength(4),
    );
    expect(attention.clear).not.toHaveBeenCalled();
    await setFilter("host-b", "host-b\u0000project");
    await waitForAssertion(() => {
      expect(container?.querySelectorAll('[data-testid="live-wire-row"]')).toHaveLength(2);
      expect(
        container?.querySelector('[data-testid="live-wire-panel"]')?.textContent,
      ).not.toContain("host-a worker");
    });
    const panel = container?.querySelector<HTMLElement>('[data-testid="live-wire-panel"]');
    expect(panel!.getBoundingClientRect().width).toBeGreaterThan(width / 2);
    expect(panel!.scrollWidth).toBeLessThanOrEqual(panel!.clientWidth);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/live-wire-${width}.png`,
      element: container!,
    });
    expect(attention.clear).not.toHaveBeenCalled();
    await act(async () => {
      container?.querySelector<HTMLElement>('[data-testid="live-wire-row"]')?.click();
    });
    expect(attention.clear).toHaveBeenCalledExactlyOnceWith("host-b", "worker");
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
      buildHostAgentDetailRoute("host-b", "worker", "ws"),
    );
    await act(async () => {
      container?.querySelector<HTMLElement>('[data-testid="activity-tab"]')?.click();
    });
    expect(useActivityViewFilter.getState()).toMatchObject({
      serverId: "host-b",
      projectKey: "host-b\u0000project",
    });
  },
);

test("Live Wire shows an honest empty cache without acknowledging Activity", async () => {
  await mount();
  await waitForScreen();
  await act(async () => {
    container?.querySelector<HTMLElement>('[data-testid="activity-live-wire-tab"]')?.click();
  });
  await waitForAssertion(() =>
    expect(container?.querySelector('[data-testid="live-wire-empty"]')).not.toBeNull(),
  );
  expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
  expect(attention.clear).not.toHaveBeenCalled();
});

test.each(["offline", "error"])(
  "Live Wire does not claim empty while a computer is %s",
  async (status) => {
    runtime.connectionStatus = status;
    await mount(390);
    await waitForScreen();
    await act(async () => {
      container?.querySelector<HTMLElement>('[data-testid="activity-live-wire-tab"]')?.click();
    });
    await waitForAssertion(() =>
      expect(container?.querySelector('[data-testid="live-wire-availability"]')).not.toBeNull(),
    );
    expect(container?.querySelector('[data-testid="live-wire-empty"]')).toBeNull();
    expect(attention.clear).not.toHaveBeenCalled();
  },
);

afterEach(async () => {
  await unmountAll();
});

async function mount(width = 960, content: React.ReactNode = <ActivityScreen />): Promise<void> {
  await act(async () => {
    await page.viewport(width, 844);
  });
  const next = document.createElement("div");
  next.style.width = `${width}px`;
  next.style.height = "100vh";
  document.body.append(next);
  const root = createRoot(next);
  await act(async () => {
    root.render(withProviders(content));
  });
  mounted.push({ root, container: next });
  container = next;
}

function withProviders(content: React.ReactNode) {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastApiProvider api={agentActions.feedback}>{content}</ToastApiProvider>
    </QueryClientProvider>
  );
}

async function unmountAll(): Promise<void> {
  for (const entry of mounted.splice(0)) {
    await act(async () => {
      entry.root.unmount();
    });
    entry.container.remove();
  }
  container = null;
}

function useMultiHost(): void {
  runtime.hosts = [
    { serverId: "host-a", label: "Studio Mac", hostname: "Studio Mac" },
    { serverId: "host-b", label: "MacBook Air", hostname: "MacBook Air" },
  ];
  runtime.items = MULTI_HOST_ITEMS;
}

function waitForAssertion(assertion: () => void): Promise<void> {
  return vi.waitFor(assertion, WAIT_OPTIONS);
}

async function waitForScreen(): Promise<void> {
  await waitForAssertion(() => {
    expect(container?.querySelector('[data-testid="activity-screen"]')).not.toBeNull();
  });
}

async function waitForRows(check: (rows: string[]) => void): Promise<void> {
  await waitForAssertion(() => check(rowTexts()));
}

function sectionIds(): string[] {
  return [...(container?.querySelectorAll<HTMLElement>('[data-testid^="activity-section-"]') ?? [])]
    .map((element) => element.dataset.testid ?? "")
    .filter(Boolean);
}

function rowTexts(): string[] {
  return [...(container?.querySelectorAll<HTMLElement>('[data-testid="activity-row"]') ?? [])].map(
    (element) => element.textContent ?? "",
  );
}

function sectionText(sectionId: string): string {
  return container?.querySelector(`[data-testid="${sectionId}"]`)?.textContent ?? "";
}

function setComputer(serverId: string | null): Promise<void> {
  return act(async () => {
    useActivityViewFilter.getState().selectComputer(serverId);
  });
}

/** One update for a computer + project pair, so React commits them together. */
function setFilter(serverId: string | null, selectedProjectKey: string | null): Promise<void> {
  return act(async () => {
    useActivityViewFilter.getState().applyScope({ serverId, projectKey: selectedProjectKey });
  });
}

function projectKey(serverId: string, projectId: string): string {
  return activityProjectKey(serverId, projectId);
}

test("Activity orders Needs your input, Ready to review, then Working", async () => {
  await mount();
  await waitForScreen();
  await waitForAssertion(() => {
    expect(sectionIds()).toEqual([
      "activity-section-needs_input",
      "activity-section-review",
      "activity-section-working",
    ]);
  });
  // A failed agent still needs a person, so it is grouped with the input section.
  await waitForAssertion(() => {
    expect(sectionText("activity-section-needs_input")).toContain("Permission task");
    expect(sectionText("activity-section-needs_input")).toContain("Failed task");
    expect(sectionText("activity-section-review")).toContain("Review task");
    expect(sectionText("activity-section-working")).toContain("Working task");
  });
  expect(container!.querySelectorAll('[data-testid="activity-project-heading"]')).toHaveLength(3);
});

test.each([
  [960, "light"],
  [390, "light"],
  [320, "light"],
  [390, "dark"],
] as const)(
  "computer and project filters have matching heights at %ipx in %s theme",
  async (width, mode) => {
    appearance.mode = mode;
    useMultiHost();
    await mount(width);
    await waitForScreen();
    const computer = container!.querySelector<HTMLElement>(
      '[data-testid="activity-computer-filter"]',
    )!;
    const project = container!.querySelector<HTMLElement>(
      '[data-testid="activity-project-filter"]',
    )!;
    const assertMatchingHeight = () => {
      expect(computer.getBoundingClientRect().height).toBe(project.getBoundingClientRect().height);
      expect(computer.getBoundingClientRect().height).toBeGreaterThanOrEqual(width < 720 ? 44 : 32);
    };
    assertMatchingHeight();
    await page.screenshot({
      path: `../../../../../../../output/activity-filter-sizing-20261010/activity-${width}-${mode}.png`,
      element: container!,
    });
    await setFilter("host-a", projectKey("host-a", "project-b"));
    assertMatchingHeight();
    await act(async () => project.click());
    const allProjects = document.querySelector<HTMLElement>(
      '[data-testid="activity-project-filter-all"]',
    );
    expect(allProjects).not.toBeNull();
    await act(async () => allProjects!.click());
    expect(useActivityViewFilter.getState().projectKey).toBeNull();
    expect(attention.clear).not.toHaveBeenCalled();
  },
);

test.each([960, 480, 320])(
  "long activity titles use available space without covering Review at %ipx",
  async (width) => {
    runtime.items = [
      item({
        serverId: "srv",
        agentId: "review",
        workspaceId: "ws-1",
        projectId: "project-a",
        projectName: "Harbor",
        title:
          "While the other agents are running, I want you to try and make the entire activity title readable",
        state: "ready",
      }),
    ];
    await mount(width);
    await waitForScreen();

    const row = container?.querySelector<HTMLElement>('[data-testid="activity-row"]');
    const title = row?.querySelector<HTMLElement>('[data-testid="activity-row-title"]');
    const review = [...(row?.querySelectorAll<HTMLElement>("*") ?? [])].find(
      (element) => element.textContent === "Review" && element.children.length === 0,
    );
    expect(title).toBeTruthy();
    expect(review).toBeTruthy();
    if (!title || !review || !row) return;

    const titleBounds = title.getBoundingClientRect();
    const reviewBounds = review.getBoundingClientRect();
    expect(titleBounds.width).toBeGreaterThan(0);
    expect(titleBounds.right).toBeLessThanOrEqual(reviewBounds.left);
    expect(reviewBounds.left - titleBounds.right).toBeLessThan(48);
    expect(reviewBounds.bottom).toBeLessThanOrEqual(row.getBoundingClientRect().bottom);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  },
);

test.each([
  [793, "dark", 1],
  [390, "light", 1],
  [320, "dark", 1.3],
  [320, "light", 1.3],
] as const)(
  "grouped Explorer rows keep actions aligned and keyboard access at %ipx in %s at %sx text",
  async (width, mode, scale) => {
    appearance.mode = mode;
    appearance.scale = scale;
    const titles = [
      "Amble has a couple of plugins, can we check the licences for these plugins to see if we can offer them in our plugin list or copy their code and make them work with Amble?",
      "Set up the web analytics",
      "Your job is to make Linux and Windows builds and to use Cross-host to drive the Mac to make builds. Keep all existing worktrees and branches.",
      "Research an open source project that can recognize what type of ads we should create and test different templates or styles",
      "Integrate the latest upstream work and include it in the finished build",
      "Take over for: 8d6b2a12-40a7-464d-8b01-7913ec322d9d",
      "Do I need to resubmit to request an expedited review?",
    ];
    runtime.items = [
      item({
        serverId: "srv",
        workspaceId: "ws-1",
        agentId: "limit",
        projectId: "lyre",
        projectName: "AmbleCode",
        title: "Sonnet 5.5 — resolve recurring release issues",
        state: "failed",
        lastError: "Session limit reached · Resets 5:50 AM (America/Chicago)",
      }),
      ...titles.map((title, index) =>
        item({
          serverId: "srv",
          workspaceId: "ws-1",
          agentId: `review-${index}`,
          projectId: "lyre",
          projectName: "AmbleCode",
          title,
          state: "ready",
        }),
      ),
    ];
    await mount(
      width,
      <RetainedPanel active>
        <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />
      </RetainedPanel>,
    );
    await waitForRows((rows) => expect(rows).toHaveLength(8));
    expect(container!.querySelectorAll('[data-testid="activity-project-heading"]')).toHaveLength(0);
    await expect.element(page.getByRole("heading", { name: "Ready to review · 7" })).toBeVisible();
    const reviewSection = container!.querySelector<HTMLElement>(
      '[data-testid="activity-section-review"]',
    )!;
    const reviewRows = [
      ...reviewSection.querySelectorAll<HTMLElement>('[data-testid="activity-row"]'),
    ];
    const actions = reviewRows.map(
      (row) => row.querySelector<HTMLElement>('[data-testid="activity-row-action"]')!,
    );
    for (const row of container!.querySelectorAll<HTMLElement>('[data-testid="activity-row"]')) {
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
      expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      const title = row.querySelector<HTMLElement>('[data-testid="activity-row-title"]')!;
      const action = row.querySelector<HTMLElement>('[data-testid="activity-row-action"]')!;
      expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(
        action.getBoundingClientRect().left,
      );
      expect(action.getBoundingClientRect().right).toBeLessThanOrEqual(
        row.getBoundingClientRect().right,
      );
    }
    expect(new Set(actions.map((action) => action.getBoundingClientRect().right)).size).toBe(1);
    expect(
      reviewRows[6]!.getBoundingClientRect().bottom - reviewRows[0]!.getBoundingClientRect().top,
    ).toBeLessThan(650 * scale);
    expect(reviewRows[0]!.getAttribute("aria-label")).toContain(titles[0]);
    expect(attention.clear).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/activity-panel-20261016/explorer-${width}-${mode}-${scale}.png`,
      element: container!,
    });
    reviewRows[1]!.focus();
    expect(document.activeElement).toBe(reviewRows[1]);
    await userEvent.keyboard("{Enter}");
    expect(attention.clear).toHaveBeenCalledExactlyOnceWith("srv", "review-1");
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
      buildHostAgentDetailRoute("srv", "review-1", "ws-1"),
    );
  },
);

test("only a row with a pending request offers an answer in place", async () => {
  await mount();
  await waitForScreen();
  await waitForAssertion(() => {
    const offered = [...container!.querySelectorAll("[data-testid^='answer-offered-']")];
    expect(offered.map((element) => element.getAttribute("data-testid"))).toEqual([
      "answer-offered-perm",
    ]);
  });
  expect(attention.clear).not.toHaveBeenCalled();
});

test("selecting a computer scopes every section and never acknowledges work", async () => {
  useMultiHost();
  await mount();
  await waitForScreen();
  expect(rowTexts()).toHaveLength(3);

  await setComputer("host-a");
  expect(useActivityViewFilter.getState().serverId).toBe("host-a");

  await waitForRows((rows) => {
    const text = rows.join(" | ");
    expect(text).toContain("A input");
    expect(text).toContain("A work");
    expect(text).not.toContain("B review");
  });
  await waitForAssertion(() => {
    expect(sectionIds()).toEqual(["activity-section-needs_input", "activity-section-working"]);
  });
  // Browsing a filtered list is not acknowledgement; only opening a row clears attention.
  expect(attention.clear).not.toHaveBeenCalled();
});

test.each([
  [1200, "light"],
  [390, "light"],
  [1200, "dark"],
  [320, "dark"],
] as const)(
  "workspace attention deep link groups actionable agents at %ipx in %s theme",
  async (width, mode) => {
    appearance.mode = mode;
    runtime.hosts.push({
      serverId: "other-host",
      label: "Other computer",
      hostname: "Other computer",
    });
    runtime.items = [
      ...SINGLE_HOST_ITEMS,
      item({
        serverId: "srv",
        agentId: "sibling",
        workspaceId: "ws-2",
        projectId: "project-a",
        projectName: "Harbor",
        title: "Sibling attention",
        state: "needs_input",
      }),
      item({
        serverId: "other-host",
        agentId: "other",
        workspaceId: "ws-1",
        projectId: "project-a",
        projectName: "Harbor",
        title: "Other host attention",
        state: "needs_input",
      }),
    ];
    navigation.params = { serverId: "srv", workspaceId: "ws-1", filter: "needs_attention" };
    await mount(width);
    await waitForRows((rows) => expect(rows).toHaveLength(3));
    expect(rowTexts().join(" ")).toContain("Failed task");
    expect(rowTexts().join(" ")).toContain("Review task");
    expect(rowTexts().join(" ")).not.toMatch(/Working task|Sibling attention|Other host attention/);
    expect(sectionIds()).toEqual(["activity-section-needs_input", "activity-section-review"]);
    await expect.element(page.getByTestId("activity-workspace-scope")).toBeVisible();
    expect(container?.textContent).toContain("Workspace: Harbor main");
    expect(attention.clear).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/ui-audit-layout-nav/activity/activity-${width}-${mode}.png`,
    });
    await page.getByTestId("activity-live-wire-tab").click();
    expect(useActivityViewFilter.getState().workspaceId).toBe("ws-1");
    await page.getByTestId("activity-tab").click();
    await waitForRows((rows) => expect(rows).toHaveLength(3));
    await page.getByRole("button", { name: "All workspaces", exact: true }).click();
    await waitForRows((rows) => expect(rows).toHaveLength(4));
    expect(rowTexts().join(" ")).toContain("Sibling attention");
    expect(rowTexts().join(" ")).not.toContain("Other host attention");
    expect(container?.querySelector('[data-testid="activity-workspace-scope"]')).toBeNull();
    expect(attention.clear).not.toHaveBeenCalled();
  },
);

test("a long workspace scope wraps on a narrow phone without losing its recovery action", async () => {
  const name = "Harbor deployment approvals and release coordination workspace";
  runtime.items = SINGLE_HOST_ITEMS.map((entry) =>
    Object.assign({}, entry, { workspaceName: name }),
  );
  navigation.params = { serverId: "srv", workspaceId: "ws-1", filter: "needs_attention" };
  await mount(320);
  await waitForRows((rows) => expect(rows).toHaveLength(3));
  const scope = page.getByTestId("activity-workspace-scope").element() as HTMLElement;
  expect(scope.textContent).toContain(name);
  expect(scope.scrollWidth).toBeLessThanOrEqual(scope.clientWidth);
  await expect
    .element(page.getByRole("button", { name: "All workspaces", exact: true }))
    .toBeVisible();
  await page.screenshot({
    path: "../../../../../../../output/ui-audit-layout-nav/activity/activity-long-320.png",
  });
});

test.each(["online", "offline"])(
  "an empty workspace keeps truthful %s recovery",
  async (status) => {
    runtime.connectionStatus = status;
    navigation.params = {
      serverId: "srv",
      workspaceId: "empty-workspace",
      filter: "needs_attention",
    };
    await mount(390);
    await waitForScreen();
    await expect.element(page.getByTestId("activity-workspace-scope")).toBeVisible();
    expect(rowTexts()).toHaveLength(0);
    expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
    await expect
      .element(page.getByTestId(status === "online" ? "activity-no-match" : "activity-offline"))
      .toBeVisible();
    if (status === "online") {
      await expect
        .element(page.getByTestId("activity-no-match"))
        .toHaveTextContent("No activity on Studio Mac in Selected workspace");
      expect(page.getByTestId("activity-no-match").element().textContent).not.toContain(
        "All projects",
      );
    }
    expect(attention.clear).not.toHaveBeenCalled();
  },
);

test("a project scope narrows the list to that project on its computer", async () => {
  useMultiHost();
  await mount();
  await waitForScreen();

  await setFilter("host-a", projectKey("host-a", "project-b"));

  await waitForRows((rows) => {
    const text = rows.join(" | ");
    expect(text).toContain("A work");
    expect(text).not.toContain("A input");
    expect(text).not.toContain("B review");
  });
  await waitForAssertion(() => {
    expect(
      container?.querySelector('[data-testid="activity-project-filter"]')?.textContent,
    ).toContain("Field Notes");
  });
});

test("changing the computer clears the project, so a stale project never narrows the new computer", async () => {
  useMultiHost();
  await mount();
  await waitForScreen();

  await setFilter("host-a", projectKey("host-a", "project-b"));
  expect(useActivityViewFilter.getState().projectKey).toBe(projectKey("host-a", "project-b"));

  await setComputer("host-b");

  expect(useActivityViewFilter.getState()).toMatchObject({ serverId: "host-b", projectKey: null });
  await waitForRows((rows) => {
    const text = rows.join(" | ");
    expect(text).toContain("B review");
    expect(text).not.toContain("A work");
  });
});

test("shows a truthful no-match state for a scoped view with nothing in it", async () => {
  useMultiHost();
  await mount();
  await waitForScreen();

  await setFilter("host-b", projectKey("host-b", "/Users/robinson/AmbleCode"));

  await waitForAssertion(() => {
    expect(container?.querySelector('[data-testid="activity-no-match"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
    expect(rowTexts()).toHaveLength(0);
  });

  const clearButton = container?.querySelector<HTMLElement>(
    '[data-testid="activity-no-match"] [data-testid="activity-show-all-computers"]',
  );
  expect(clearButton).not.toBeNull();
  expect(container?.querySelectorAll('[data-testid="activity-clear-scope"]')).toHaveLength(1);
  expect(container?.querySelector('[data-testid="activity-no-match"]')?.textContent).toContain(
    "MacBook Air",
  );
  expect(container?.querySelector('[data-testid="activity-no-match"]')?.textContent).toContain(
    "AmbleCode",
  );
  await act(async () => {
    clearButton?.click();
  });

  await waitForAssertion(() => {
    expect(container?.querySelector('[data-testid="activity-no-match"]')).toBeNull();
    expect(rowTexts()).toHaveLength(3);
  });
});

test("keeps the selected computer and project after the screen unmounts and mounts again", async () => {
  useMultiHost();
  await mount();
  await waitForScreen();

  await setFilter("host-a", projectKey("host-a", "project-a"));
  const storeBefore = useActivityViewFilter.getState();

  await unmountAll();
  await mount();
  await waitForScreen();

  expect(useActivityViewFilter.getState()).toBe(storeBefore);
  await waitForRows((rows) => {
    const text = rows.join(" | ");
    expect(text).toContain("A input");
    expect(text).not.toContain("A work");
    expect(text).not.toContain("B review");
  });
});

test("a hydration-only runtime event settles an exact empty project scope", async () => {
  runtime.items = [];
  runtime.hasEverLoadedAgentDirectory = false;
  await mount();
  await setFilter("srv", activityProjectKey("srv", "missing-project"));
  await waitForAssertion(() => {
    expect(container?.querySelector('[data-testid="activity-loading"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="activity-no-match"]')).toBeNull();
  });
  const selectedHosts = runtime.hosts;
  const selectedItems = runtime.items;
  await act(async () => {
    runtime.hasEverLoadedAgentDirectory = true;
    runtime.version += 1;
    for (const listener of runtime.listeners) listener();
  });
  await waitForAssertion(() => {
    expect(container?.querySelector('[data-testid="activity-loading"]')).toBeNull();
    expect(container?.querySelector('[data-testid="activity-no-match"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
    expect(rowTexts()).toHaveLength(0);
  });
  expect(runtime.hosts).toBe(selectedHosts);
  expect(runtime.items).toBe(selectedItems);
  expect(useActivityViewFilter.getState().serverId).toBe("srv");
  expect(useActivityViewFilter.getState().projectKey).toBe(
    activityProjectKey("srv", "missing-project"),
  );
  expect(attention.clear).not.toHaveBeenCalled();
  for (const status of ["offline", "error"]) {
    await act(async () => {
      runtime.connectionStatus = status;
      runtime.version += 1;
      for (const listener of runtime.listeners) listener();
    });
    await waitForAssertion(() => {
      expect(container?.querySelector('[data-testid="activity-no-match"]')).toBeNull();
      expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
      expect(container?.querySelector('[data-testid="activity-offline"]')).not.toBeNull();
    });
  }
});

test.each([960, 390])(
  "a configured host with no runtime snapshot stays loading at %ipx",
  async (width) => {
    runtime.items = [];
    runtime.missingSnapshot = true;
    await mount(width);
    await setFilter("srv", activityProjectKey("srv", "missing-project"));
    await waitForAssertion(() => {
      expect(container?.querySelector('[data-testid="activity-loading"]')).not.toBeNull();
      expect(container?.querySelector('[data-testid="activity-offline"]')).toBeNull();
      expect(container?.querySelector('[data-testid="activity-no-match"]')).toBeNull();
      expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
      expect(rowTexts()).toHaveLength(0);
    });
    expect(useActivityViewFilter.getState().serverId).toBe("srv");
    expect(useActivityViewFilter.getState().projectKey).toBe(
      activityProjectKey("srv", "missing-project"),
    );
    expect(attention.clear).not.toHaveBeenCalled();
  },
);

test.each([
  [1200, "light"],
  [390, "light"],
  [1200, "dark"],
  [320, "dark"],
] as const)("focused attention works with Activity hidden at %ipx in %s", async (width, mode) => {
  appearance.mode = mode;
  const sidebarItems = resolveSidebarNavItems({
    section: "header",
    pluginGroups: [],
    preferences: hiddenActivity.settings.sidebarNavItems,
  });
  expect(sidebarItems.find((entry) => entry.key === "activity")?.visible).toBe(false);
  useActivityViewFilter.setState({
    serverId: "other",
    projectKey: "other\u0000project",
    workspaceId: "saved",
  });
  const storedFilter = useActivityViewFilter.getState();
  runtime.items = [
    ...SINGLE_HOST_ITEMS,
    item({
      serverId: "srv",
      workspaceId: "sibling",
      agentId: "sibling",
      projectId: "project-a",
      projectName: "Harbor",
      title: "Sibling workspace",
      state: "needs_input",
    }),
    item({
      serverId: "other",
      workspaceId: "ws-1",
      agentId: "other",
      projectId: "project-a",
      projectName: "Harbor",
      title: "Other computer",
      state: "ready",
    }),
  ];
  runtime.items[0] = {
    ...runtime.items[0]!,
    workspaceName: "A workspace with a long name for authorization and reconnect fixes",
    title: "Review the workspace permission request and preserve changes",
  };
  await mount(width, <WorkspaceAttentionScreen serverId="srv" workspaceId="ws-1" />);
  await waitForRows((rows) => {
    expect(rows).toHaveLength(3);
    expect(rows.join(" ")).not.toMatch(/Sibling workspace|Other computer|Working task/);
  });
  expect(sectionIds()).toEqual(["activity-section-needs_input", "activity-section-review"]);
  expect(sectionText("activity-section-needs_input")).toContain("Failed task");
  expect(sectionText("activity-section-review")).toContain("Review task");
  expect(container?.querySelector('[data-testid="activity-tab"]')).toBeNull();
  expect(container?.querySelector('[data-testid="activity-computer-filter"]')).toBeNull();
  await expect.element(page.getByText("Agents needing attention", { exact: true })).toBeVisible();
  const content = container!.querySelector<HTMLElement>(
    '[data-testid="workspace-attention-screen"]',
  )!;
  expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
  await page.screenshot({
    path: `../../../../../../../output/ui-audit-layout-nav/activity/attention-${width}-${mode}.png`,
    element: container!,
  });
  expect(attention.clear).not.toHaveBeenCalled();
  await act(async () => {
    container!.querySelector<HTMLElement>('[data-testid="activity-row"]')!.click();
  });
  expect(attention.clear).toHaveBeenCalledExactlyOnceWith("srv", "perm");
  expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
    buildHostAgentDetailRoute("srv", "perm", "ws-1"),
  );
  await page.getByRole("button", { name: "Back", exact: true }).click();
  expect(navigation.back).toHaveBeenCalledOnce();
  expect(useActivityViewFilter.getState()).toBe(storedFilter);
  expect(hiddenActivity.update).not.toHaveBeenCalled();
  expect(hiddenActivity.settings.sidebarNavItems[0]?.visible).toBe(false);
});

test.each(["online", "offline", "connecting"])(
  "focused attention gives truthful empty availability when %s",
  async (status) => {
    runtime.items = [];
    runtime.connectionStatus = status;
    runtime.hasEverLoadedAgentDirectory = status !== "connecting";
    navigation.canGoBack = false;
    await mount(390, <WorkspaceAttentionScreen serverId="srv" workspaceId="missing" />);
    await waitForAssertion(() => {
      const expected: Record<string, string> = {
        online: "activity-no-match",
        offline: "activity-offline",
        connecting: "activity-loading",
      };
      expect(container?.querySelector(`[data-testid="${expected[status]}"]`)).not.toBeNull();
    });
    expect(container?.querySelector('[data-testid="activity-show-all-computers"]')).toBeNull();
    expect(container?.querySelector('[data-testid="activity-empty"]')).toBeNull();
    expect(attention.clear).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith("/h/srv/workspace/missing");
    expect(hiddenActivity.update).not.toHaveBeenCalled();
  },
);

test.each([
  [320, "light"],
  [390, "dark"],
] as const)(
  "Explorer attention fits %s pixels in %s and pauses while hidden",
  async (width, mode) => {
    appearance.mode = mode;
    runtime.items = [
      ...SINGLE_HOST_ITEMS,
      item({
        serverId: "other",
        workspaceId: "ws-1",
        agentId: "other",
        projectId: "project-a",
        projectName: "Other computer",
        title: "Foreign attention",
        state: "needs_input",
      }),
    ];
    runtime.items[0] = {
      ...runtime.items[0]!,
      title: "Review the long workspace permission request without losing current changes",
    };
    await mount(
      width,
      <RetainedPanel active>
        <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />
      </RetainedPanel>,
    );
    await waitForRows((rows) => {
      expect(rows).toHaveLength(3);
      expect(rows.join(" ")).not.toMatch(/Foreign attention|Working task/);
    });
    expect(container?.querySelector('[data-testid="workspace-attention-screen"]')).toBeNull();
    expect(container?.querySelector('[data-testid="activity-computer-filter"]')).toBeNull();
    expect(container?.querySelector('[aria-label="Back"]')).toBeNull();
    const panel = container!.querySelector<HTMLElement>(
      '[data-testid="workspace-attention-explorer"]',
    )!;
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    for (const row of panel.querySelectorAll<HTMLElement>('[data-testid="activity-row"]')) {
      expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(
        panel.getBoundingClientRect().right,
      );
    }
    expect(attention.clear).not.toHaveBeenCalled();
    await page.screenshot({
      path: `../../../../../../../output/explorer-attention-20261013/panel-${width}-${mode}.png`,
      element: container!,
    });
    await act(async () => {
      container!.querySelector<HTMLElement>('[data-testid="activity-row"]')!.click();
    });
    expect(attention.clear).toHaveBeenCalledExactlyOnceWith("srv", "perm");
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
      buildHostAgentDetailRoute("srv", "perm", "ws-1"),
    );
    await act(async () => {
      mounted[0]!.root.render(
        withProviders(
          <RetainedPanel active={false}>
            <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />
          </RetainedPanel>,
        ),
      );
    });
    expect(container?.querySelector('[data-testid="activity-row"]')).toBeNull();
    await act(async () => {
      mounted[0]!.root.render(
        withProviders(
          <RetainedPanel active>
            <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />
          </RetainedPanel>,
        ),
      );
    });
    await waitForRows((rows) => expect(rows).toHaveLength(3));
  },
);

test.each(["online", "offline", "connecting"])(
  "Explorer attention reports %s availability",
  async (status) => {
    runtime.items = [];
    runtime.connectionStatus = status;
    runtime.hasEverLoadedAgentDirectory = status !== "connecting";
    await mount(320, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
    const expected = {
      online: "activity-no-match",
      offline: "activity-offline",
      connecting: "activity-loading",
    }[status];
    await waitForAssertion(() => {
      expect(container?.querySelector(`[data-testid="${expected}"]`)).not.toBeNull();
    });
    expect(attention.clear).not.toHaveBeenCalled();
  },
);

test("focused attention replaces its scope immediately and retains stale work honestly", async () => {
  runtime.connectionStatus = "offline";
  runtime.items = [
    ...SINGLE_HOST_ITEMS,
    item({
      serverId: "srv",
      workspaceId: "next",
      agentId: "next",
      projectId: "project-a",
      projectName: "Harbor",
      title: "Next workspace",
      state: "ready",
    }),
  ];
  await mount(390, <WorkspaceAttentionScreen serverId="srv" workspaceId="ws-1" />);
  await waitForRows((rows) => expect(rows).toHaveLength(3));
  expect(container?.querySelector('[data-testid="activity-stale"]')).not.toBeNull();
  await act(async () => {
    mounted[0]!.root.render(
      withProviders(<WorkspaceAttentionScreen serverId="srv" workspaceId="next" />),
    );
  });
  await waitForRows((rows) => {
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("Next workspace");
  });
  expect(attention.clear).not.toHaveBeenCalled();
});

function seedActionAgent(serverId = "srv", agentId = "fail", provider = "codex") {
  const client = {
    refreshAgent: agentActions.refresh,
    updateAgent: agentActions.update,
    archiveAgent: agentActions.archive,
  } as unknown as Parameters<ReturnType<typeof useSessionStore.getState>["initializeSession"]>[1];
  useSessionStore.getState().initializeSession(serverId, client);
  const session = useSessionStore.getState().sessions[serverId]!;
  useSessionStore.setState((current) => ({
    sessions: {
      ...current.sessions,
      [serverId]: {
        ...session,
        agents: new Map([
          [
            agentId,
            {
              id: agentId,
              title: "Failed task",
              provider,
              status: "running",
              pendingPermissions: [],
              turn: { phase: "open" },
              runtimeInfo: { sessionId: "native-session" },
              archivedAt: null,
            } as unknown as Agent,
          ],
        ]),
        agentTimelineCursor: new Map([[agentId, { epoch: "old-epoch", endSeq: 42 } as never]]),
      },
    },
  }));
}

async function openAgentMenu(index = 1, keyboard = false) {
  const row = page.getByTestId("activity-row").nth(index);
  if (keyboard) {
    row.element().focus();
    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
  } else {
    await row.click({ button: "right" });
  }
  await expect.element(page.getByText("Copy resume command", { exact: true })).toBeVisible();
}

async function chooseAgentAction(label: string) {
  await page.getByText(label, { exact: true }).click();
}

test.each([
  [1120, "light"],
  [1120, "dark"],
  [390, "light"],
  [390, "dark"],
] as const)(
  "agent actions at %ipx in %s retain unread state and exclude tab controls",
  async (width, mode) => {
    appearance.mode = mode;
    await mount(width);
    await openAgentMenu();
    for (const label of ["Copy agent id", "Rename", "Reload agent", "Archive agent"]) {
      await expect.element(page.getByText(label, { exact: true })).toBeVisible();
    }
    expect(document.querySelector('[data-testid="activity-agent-menu"]')?.textContent).not.toMatch(
      /Close|Move to new window/,
    );
    expect(attention.clear).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
    // Placement replaces the measuring surface before its entering animation begins.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await waitForAssertion(() => {
      let element = document.querySelector<HTMLElement>('[data-testid="activity-agent-menu"]');
      expect(element).not.toBeNull();
      expect(element!.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
      for (const child of element!.querySelectorAll("*")) {
        expect(Number(getComputedStyle(child).opacity)).toBe(1);
      }
      while (element) {
        expect(Number(getComputedStyle(element).opacity)).toBe(1);
        element = element.parentElement;
      }
    });
    await page.screenshot({
      path: `../../../../../../../output/activity-agent-actions-20261017/menu-${width}-${mode}.png`,
    });
    await userEvent.keyboard("{Escape}");
    await page.getByTestId("activity-row").nth(1).click();
    expect(attention.clear).toHaveBeenCalledExactlyOnceWith("srv", "fail");
  },
);

test("keyboard menu copies the selected native resume command and Amble agent ID", async () => {
  seedActionAgent();
  await mount();
  await openAgentMenu(1, true);
  await chooseAgentAction("Copy resume command");
  await waitForAssertion(() =>
    expect(agentActions.copy).toHaveBeenCalledExactlyOnceWith("codex resume native-session"),
  );
  await openAgentMenu();
  await chooseAgentAction("Copy agent id");
  await waitForAssertion(() => expect(agentActions.copy).toHaveBeenLastCalledWith("fail"));
  expect(attention.clear).not.toHaveBeenCalled();
});

test("unsupported resume and clipboard errors show existing recovery feedback", async () => {
  seedActionAgent("srv", "fail", "unsupported-provider");
  await mount();
  await openAgentMenu();
  await chooseAgentAction("Copy resume command");
  expect(agentActions.copy).not.toHaveBeenCalled();
  expect(agentActions.feedback.error).toHaveBeenCalledWith("Resume command not available");
  agentActions.copy.mockRejectedValueOnce(new Error("denied"));
  await openAgentMenu();
  await chooseAgentAction("Copy agent id");
  await waitForAssertion(() =>
    expect(agentActions.feedback.error).toHaveBeenCalledWith("Copy failed"),
  );
});

test("reload refreshes the exact host agent and fetches history with its current epoch", async () => {
  seedActionAgent();
  await mount();
  await openAgentMenu();
  await chooseAgentAction("Reload agent");
  await waitForAssertion(() =>
    expect(agentActions.timeline).toHaveBeenCalledExactlyOnceWith("srv", "fail", {
      direction: "tail",
      projection: "projected",
      cursor: { epoch: "old-epoch", seq: 42 },
    }),
  );
  expect(agentActions.refresh).toHaveBeenCalledExactlyOnceWith("fail");
  expect(attention.clear).not.toHaveBeenCalled();
});

test("offline reload never dispatches, and denied reload preserves the row", async () => {
  seedActionAgent();
  runtime.connectionStatus = "offline";
  await mount();
  await openAgentMenu();
  await chooseAgentAction("Reload agent");
  expect(agentActions.refresh).not.toHaveBeenCalled();
  expect(agentActions.feedback.error).toHaveBeenCalledWith("Failed to reload agent");
  runtime.connectionStatus = "online";
  agentActions.refresh.mockRejectedValueOnce(new Error("PROJECT_ACCESS_DENIED"));
  await openAgentMenu();
  await chooseAgentAction("Reload agent");
  await waitForAssertion(() => expect(agentActions.refresh).toHaveBeenCalledOnce());
  expect(agentActions.timeline).not.toHaveBeenCalled();
  expect(rowTexts()).toHaveLength(4);
});

test("rename retains the draft after denial, retries, and stays bound to the selected computer", async () => {
  useMultiHost();
  seedActionAgent("host-a", "b-review");
  const otherUpdate = vi.fn();
  useSessionStore.getState().sessions["host-a"]!.client!.updateAgent = otherUpdate;
  seedActionAgent("host-b", "b-review");
  await mount();
  // Section ordering places the only review agent after the input agent.
  await openAgentMenu(1);
  await chooseAgentAction("Rename");
  const input = page.getByTestId("activity-agent-rename-input");
  await expect.element(input).toBeVisible();
  await input.fill("  Better title  ");
  agentActions.update.mockRejectedValueOnce(new Error("PROJECT_ACCESS_DENIED"));
  await page.getByTestId("activity-agent-rename-submit").click();
  await expect
    .element(page.getByTestId("activity-agent-rename-error"))
    .toHaveTextContent("PROJECT_ACCESS_DENIED");
  await expect.element(input).toHaveValue("  Better title  ");
  expect(agentActions.update).toHaveBeenCalledExactlyOnceWith("b-review", { name: "Better title" });
  expect(otherUpdate).not.toHaveBeenCalled();
  await page.getByTestId("activity-agent-rename-submit").click();
  await waitForAssertion(() => expect(agentActions.update).toHaveBeenCalledTimes(2));
  await expect.element(input).not.toBeInTheDocument();
  expect(attention.clear).not.toHaveBeenCalled();
});

test("Explorer agent archive uses the existing confirmation and respects cancellation", async () => {
  seedActionAgent();
  await mount(390, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
  agentActions.confirm.mockResolvedValueOnce(false);
  await openAgentMenu();
  await chooseAgentAction("Archive agent");
  await waitForAssertion(() => expect(agentActions.confirm).toHaveBeenCalledOnce());
  expect(agentActions.confirm).toHaveBeenLastCalledWith(
    expect.objectContaining({ destructive: true }),
  );
  expect(agentActions.archive).not.toHaveBeenCalled();
  await openAgentMenu();
  await chooseAgentAction("Archive agent");
  await waitForAssertion(() =>
    expect(agentActions.archive).toHaveBeenCalledExactlyOnceWith("fail"),
  );
  expect(attention.clear).not.toHaveBeenCalled();
  expect(navigation.push).not.toHaveBeenCalled();
});

test("a reload already in progress cannot be dispatched twice", async () => {
  seedActionAgent();
  let finish!: () => void;
  agentActions.refresh.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  await mount();
  await openAgentMenu();
  await chooseAgentAction("Reload agent");
  await openAgentMenu();
  await chooseAgentAction("Reload agent");
  expect(agentActions.refresh).toHaveBeenCalledExactlyOnceWith("fail");
  await act(async () => finish());
  await waitForAssertion(() => expect(agentActions.timeline).toHaveBeenCalledOnce());
});

test("missing resume identity and a disconnected rename preserve recovery", async () => {
  await mount();
  await openAgentMenu();
  await chooseAgentAction("Copy resume command");
  expect(agentActions.feedback.error).toHaveBeenCalledWith("Resume ID not available");
  expect(agentActions.copy).not.toHaveBeenCalled();
  await openAgentMenu();
  await chooseAgentAction("Rename");
  const input = page.getByTestId("activity-agent-rename-input");
  await input.fill("Keep this draft");
  await page.getByTestId("activity-agent-rename-submit").click();
  await expect.element(page.getByTestId("activity-agent-rename-error")).toBeVisible();
  await expect.element(input).toHaveValue("Keep this draft");
  expect(agentActions.update).not.toHaveBeenCalled();
});

function seedClearNotificationsClient(serverId = "srv") {
  const clearWorkspaceAttention = vi
    .fn<(...args: [string]) => Promise<void>>()
    .mockResolvedValue(undefined);
  const client = { clearWorkspaceAttention } as unknown as Parameters<
    ReturnType<typeof useSessionStore.getState>["initializeSession"]
  >[1];
  useSessionStore.getState().initializeSession(serverId, client);
  return clearWorkspaceAttention;
}

test.each([960, 390])("clear notifications acknowledges this workspace at %ipx", async (width) => {
  const clear = seedClearNotificationsClient();
  const other = seedClearNotificationsClient("other");
  const foreign = item({
    serverId: "other",
    workspaceId: "ws-1",
    agentId: "foreign",
    projectId: "foreign",
    projectName: "Other project",
    title: "Foreign notification",
    state: "ready",
  });
  const sibling = item({ ...foreign, serverId: "srv", workspaceId: "ws-2", agentId: "sibling" });
  runtime.items = [...SINGLE_HOST_ITEMS, foreign, sibling];
  let finish!: () => void;
  clear.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  await mount(width, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
  await waitForRows((rows) => expect(rows).toHaveLength(3));
  const button = page.getByRole("button", { name: "Clear notifications", exact: true });
  await expect.element(button).toBeEnabled();
  const panel = page.getByTestId("workspace-attention-explorer").element() as HTMLElement;
  expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
  expect(button.element().getBoundingClientRect().right).toBeLessThanOrEqual(
    panel.getBoundingClientRect().right,
  );
  await page.screenshot({
    path: `../../../../../../../output/workspace-attention-clear-20261024/clear-${width}.png`,
    element: container!,
  });
  await act(async () => {
    (button.element() as HTMLElement).click();
    (button.element() as HTMLElement).click();
  });
  expect(clear).toHaveBeenCalledExactlyOnceWith("ws-1");
  await expect.element(button).toBeDisabled();
  expect(other).not.toHaveBeenCalled();
  expect(attention.clear).not.toHaveBeenCalled();
  expect(navigation.push).not.toHaveBeenCalled();
  await act(async () => finish());
  // Only the authoritative host update removes review indicators. Permission requests remain.
  expect(rowTexts()).toHaveLength(3);
  runtime.items = runtime.items.filter(
    (entry) =>
      entry.serverId !== "srv" ||
      entry.workspaceId !== "ws-1" ||
      (entry.state !== "ready" && entry.state !== "failed"),
  );
  await act(async () =>
    mounted[0]!.root.render(
      withProviders(<WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />),
    ),
  );
  await waitForRows((rows) => {
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("Permission task");
  });
  await expect.element(button).toBeDisabled();
  expect(runtime.items).toContain(foreign);
  expect(runtime.items).toContain(sibling);
});

test("clear notifications retains failed rows and permits an explicit retry", async () => {
  const clear = seedClearNotificationsClient();
  clear.mockRejectedValueOnce(new Error("PROJECT_ACCESS_DENIED"));
  await mount(390, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
  const button = page.getByRole("button", { name: "Clear notifications", exact: true });
  await button.click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Could not clear notifications. Try again.");
  expect(rowTexts()).toHaveLength(3);
  await expect.element(button).toBeEnabled();
  await button.click();
  await waitForAssertion(() => expect(clear).toHaveBeenCalledTimes(2));
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  expect(navigation.push).not.toHaveBeenCalled();
});

test("clear notifications keeps a late rejection bound to its original workspace", async () => {
  const clear = seedClearNotificationsClient();
  let reject!: (error: Error) => void;
  clear.mockReturnValueOnce(
    new Promise<void>((_resolve, fail) => {
      reject = fail;
    }),
  );
  runtime.items = [
    ...SINGLE_HOST_ITEMS,
    item({
      serverId: "srv",
      workspaceId: "ws-2",
      agentId: "next",
      projectId: "next",
      projectName: "Next",
      title: "Next notification",
      state: "ready",
    }),
  ];
  await mount(390, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
  await page.getByRole("button", { name: "Clear notifications", exact: true }).click();
  await act(async () =>
    mounted[0]!.root.render(
      withProviders(<WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-2" />),
    ),
  );
  await act(async () => reject(new Error("old request failed")));
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
  expect(clear).toHaveBeenCalledExactlyOnceWith("ws-1");
  expect(rowTexts()).toHaveLength(1);
  await expect
    .element(page.getByRole("button", { name: "Clear notifications", exact: true }))
    .toBeEnabled();
});

test.each(["offline", "permissions", "empty"])(
  "clear notifications is unavailable for %s",
  async (state) => {
    const clear = seedClearNotificationsClient();
    if (state === "offline") runtime.connectionStatus = "offline";
    else runtime.items = state === "empty" ? [] : [SINGLE_HOST_ITEMS[0]!];
    await mount(390, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
    const button = page.getByRole("button", { name: "Clear notifications", exact: true });
    await expect.element(button).toBeDisabled();
    await act(async () => (button.element() as HTMLElement).click());
    expect(clear).not.toHaveBeenCalled();
  },
);

test("clear notifications rechecks connection at the action boundary", async () => {
  const clear = seedClearNotificationsClient();
  await mount(390, <WorkspaceAttentionExplorer serverId="srv" workspaceId="ws-1" />);
  runtime.connectionStatus = "offline";
  await page.getByRole("button", { name: "Clear notifications", exact: true }).click();
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Could not clear notifications. Try again.");
  expect(clear).not.toHaveBeenCalled();
  expect(rowTexts()).toHaveLength(3);
});

test("archive denial retains the conversation and existing failure feedback", async () => {
  seedActionAgent();
  agentActions.archive.mockRejectedValueOnce(new Error("PROJECT_ACCESS_DENIED"));
  await mount();
  await openAgentMenu();
  await chooseAgentAction("Archive agent");
  await waitForAssertion(() =>
    expect(agentActions.feedback.error).toHaveBeenCalledWith(
      i18n.t("agentList.archiveSheet.failed"),
    ),
  );
  expect(rowTexts()).toHaveLength(4);
  expect(attention.clear).not.toHaveBeenCalled();
});

function headerText(): string {
  return (
    container?.querySelector('[data-testid="activity-title"]')?.parentElement?.textContent ?? ""
  );
}

test("the headline counts what needs the person, then what is ready and working", async () => {
  await mount();
  await waitForScreen();
  await waitForAssertion(() => {
    // Needs your input holds the approval and the failure; the others follow in reading order.
    expect(headerText()).toBe(
      "2 need you1 ready to review · 1 working · across your selected computers",
    );
  });
  // The headline counts the whole scope, whichever list filter is showing.
  await act(async () => {
    container?.querySelector<HTMLElement>('[data-testid="activity-filter-working"]')?.click();
  });
  expect(headerText()).toContain("2 need you");
});

test("the headline says nothing needs the person only once the computer has loaded", async () => {
  runtime.hasEverLoadedAgentDirectory = false;
  runtime.items = [];
  await mount();
  await waitForScreen();
  // Still loading: the page names itself and claims nothing.
  await waitForAssertion(() => expect(headerText()).toContain("Across your selected computers"));
  expect(headerText()).not.toContain("Nothing needs you");
  await act(async () => {
    runtime.hasEverLoadedAgentDirectory = true;
    runtime.version += 1;
    for (const listener of runtime.listeners) listener();
  });
  await waitForAssertion(() => expect(headerText()).toContain("Nothing needs you right now"));
});

test("an offline computer with last-known work keeps the plain title", async () => {
  runtime.connectionStatus = "offline";
  await mount();
  await waitForScreen();
  await waitForAssertion(() =>
    expect(container?.querySelector('[data-testid="activity-stale"]')).not.toBeNull(),
  );
  expect(headerText()).not.toMatch(/need you|Nothing needs/);
});

test.each([960, 390])(
  "rows state their status in words and a project header names the computer once at %ipx",
  async (width) => {
    useMultiHost();
    await mount(width);
    await waitForScreen();
    await waitForAssertion(() => expect(rowTexts()).toHaveLength(3));
    const statuses = [
      ...(container?.querySelectorAll<HTMLElement>('[data-testid="activity-row-status"]') ?? []),
    ].map((node) => node.textContent);
    expect(statuses).toEqual(["Needs your input", "Ready", "Working"]);
    const hosts = [
      ...(container?.querySelectorAll<HTMLElement>('[data-testid="activity-group-host"]') ?? []),
    ].map((node) => node.textContent);
    expect(hosts.sort()).toEqual(["MacBook Air", "Studio Mac", "Studio Mac"]);
    // The header already names the project and computer, so the row does not repeat them.
    for (const row of rowTexts()) {
      expect(row).not.toMatch(/Studio Mac|MacBook Air|Harbor|Field Notes|Atlas/);
    }
    expect(container!.scrollWidth).toBeLessThanOrEqual(container!.clientWidth);
  },
);
