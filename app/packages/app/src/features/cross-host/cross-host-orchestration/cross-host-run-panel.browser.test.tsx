import React, { act, useState } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { OrchestrateFooter } from "@/features/cross-host/orchestrate/types";
import { CrossHostRunPanel } from "./cross-host-run-panel";
import { useCrossHostOrchestrationStore } from "./store";

// Mount the panel the way the Orchestrate sheet does: no sheet chrome, a shell
// that owns the task, and a footer slot. The host boundary stays deterministic so
// a delayed provider/peer response is reproducible.
const fixture = vi.hoisted(() => {
  const hosts = [
    { serverId: "primary", label: "Main computer", platform: "darwin" },
    { serverId: "worker", label: "Worker computer", platform: "win32" },
    { serverId: "planner", label: "Planning computer", platform: "linux" },
  ];
  const workspaces = (serverId: string) =>
    new Map(
      ["first", "second"].map((name) => [
        `${serverId}-${name}`,
        {
          id: `${serverId}-${name}`,
          name: `${serverId} ${name}`,
          workspaceDirectory: `/work/${serverId}/${name}`,
          gitRuntime: { currentBranch: "main", remoteUrl: "https://github.com/test/project.git" },
        },
      ]),
    );
  const clients = Object.fromEntries(
    hosts.map(({ serverId }) => [
      serverId,
      {
        getLastServerInfoMessage: vi.fn(() => ({
          features: { hostRemoteAccessPolicy: true, crossHostToolAccess: true },
        })),
        checkCrossHostToolAccess: vi.fn(async () => {}),
        createAgent: vi.fn(async (options: Record<string, unknown>) => ({
          id: `${serverId}-${String(options.model ?? "default")}-agent`,
        })),
        waitForFinish: vi.fn(async () => ({
          status: "idle",
          lastMessage: JSON.stringify({ assignments: [{ serverId: "worker", prompt: "Stale" }] }),
          error: null as string | null,
        })),
        checkPeerClaimConflicts: vi.fn(async () => ({ conflicts: [] })),
        listPeerConnections: vi.fn(async () => ({
          connections:
            serverId === "primary"
              ? [
                  { peerServerId: "worker", state: "connected", requestedAt: 1 },
                  { peerServerId: "planner", state: "connected", requestedAt: 1 },
                ]
              : [{ peerServerId: "primary", state: "connected", requestedAt: 1 }],
        })),
      },
    ]),
  );
  return {
    hosts,
    clients,
    config: {
      orchestration: { enabled: true, orchestrator: { provider: "claude", model: "opus" } },
      features: { peerCoordination: true },
    },
    providerSnapshots: Object.fromEntries(
      hosts.map(({ serverId }) => [
        serverId,
        [
          {
            provider: "codex",
            status: "ready",
            enabled: true,
            models: [
              { provider: "codex", id: "planner-model", label: "Planner" },
              { provider: "codex", id: "worker-model", label: "Worker" },
            ],
          },
          {
            provider: "claude",
            status: "ready",
            enabled: true,
            models: [{ provider: "claude", id: "opus", label: "Opus" }],
          },
        ],
      ]),
    ),
    statuses: new Map(hosts.map(({ serverId }) => [serverId, "online"])),
    sessions: Object.fromEntries(
      hosts.map(({ serverId }) => [
        serverId,
        {
          workspaces: workspaces(serverId),
          serverInfo: null as { features: { hostRemoteAccessPolicy?: boolean } } | null,
          agents: new Map(
            serverId === "primary"
              ? [["primary-agent", { provider: "codex", model: "planner-model" }]]
              : [],
          ),
        },
      ]),
    ),
    toast: { error: vi.fn() },
  };
});

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeConnectionStatuses: () => fixture.statuses,
  getHostRuntimeStore: () => ({
    getClient: (serverId: string) => fixture.clients[serverId] ?? null,
  }),
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: fixture.config }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: { sessions: typeof fixture.sessions }) => unknown) =>
    selector({ sessions: fixture.sessions }),
}));
vi.mock("@/contexts/toast-api-context", () => ({ useToast: () => fixture.toast }));
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: vi.fn() }));
vi.mock("@/hooks/use-providers-snapshot", () => ({
  useProvidersSnapshot: (serverId: string) => ({
    entries: fixture.providerSnapshots[serverId],
    isLoading: false,
    isFetching: false,
  }),
}));
vi.mock("@/components/combined-model-selector", () => ({
  CombinedModelSelector: ({
    onSelect,
    serverId,
  }: {
    onSelect: (provider: string, model: string) => void;
    serverId: string;
  }) =>
    React.createElement(
      "button",
      {
        type: "button",
        "data-testid": `select-main-model-${serverId}`,
        onClick: () => onSelect("claude", "opus"),
      },
      "Choose model",
    ),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => {} },
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  return {
    useUnistyles: () => ({ theme: darkTheme, rt: {} }),
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((theme: typeof darkTheme) => object)) =>
        typeof styles === "function" ? styles(darkTheme) : styles,
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: typeof darkTheme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: typeof darkTheme) => object }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(darkTheme),
          ...uniProps?.(darkTheme),
        });
      },
  };
});
vi.mock("react-native-reanimated", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-reanimated")>();
  const { View } = await import("react-native");
  return {
    ...actual,
    default: { ...actual.default, View },
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (value: () => unknown) => ({ value: value() }),
    withTiming: (value: unknown) => value,
  };
});

let container: HTMLDivElement;
let root: Root;
const onClose = () => {};

/** The shell's half of the contract: it owns the task and renders the footer. */
function PanelHarness({
  task: initialTask,
  eligibleServerIds,
  initialPlanningMode = "orchestrate",
  attachmentsUnsupportedReason,
}: {
  task: string;
  eligibleServerIds?: readonly string[];
  initialPlanningMode?: "broadcast" | "orchestrate";
  attachmentsUnsupportedReason: string | null;
}) {
  const [task, setTask] = useState(initialTask);
  return (
    <CrossHostRunPanel
      primaryServerId="primary"
      agentId="primary-agent"
      workspaceId="primary-first"
      task={task}
      onTaskChange={setTask}
      attachmentsUnsupportedReason={attachmentsUnsupportedReason}
      onClose={onClose}
      renderFooter={renderFooter}
      eligibleServerIds={eligibleServerIds}
      initialPlanningMode={initialPlanningMode}
    />
  );
}

function renderFooter(footer: OrchestrateFooter) {
  return (
    <div>
      {footer.disabledReason ? (
        <div data-testid="panel-disabled-reason">{footer.disabledReason}</div>
      ) : null}
      <div data-testid="panel-busy">{String(footer.busy)}</div>
      {footer.secondary ? (
        <button
          type="button"
          data-testid="panel-secondary"
          disabled={footer.busy}
          onClick={footer.secondary.onPress}
        >
          {footer.secondary.label}
        </button>
      ) : null}
      {footer.extra}
      <button
        type="button"
        data-testid="panel-primary"
        disabled={footer.primaryDisabled}
        onClick={footer.onPrimary}
      >
        {footer.primaryLabel}
      </button>
    </div>
  );
}

async function mountPanel(
  props: {
    task?: string;
    mountKey?: string;
    eligibleServerIds?: readonly string[];
    initialPlanningMode?: "broadcast" | "orchestrate";
    attachmentsUnsupportedReason?: string | null;
  } = {},
) {
  await act(async () =>
    root.render(
      <PanelHarness
        key={props.mountKey ?? "default"}
        task={props.task ?? ""}
        eligibleServerIds={props.eligibleServerIds}
        initialPlanningMode={props.initialPlanningMode}
        attachmentsUnsupportedReason={props.attachmentsUnsupportedReason ?? null}
      />,
    ),
  );
}

async function chooseWorkspace(serverId: string, name = "first") {
  await page.getByTestId(`cross-host-workspace-trigger-${serverId}`).click();
  await page.getByRole("menuitem", { name: `${serverId} ${name}`, exact: true }).click();
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  // A fresh status map per test: the panel and the editor memo on its identity.
  fixture.statuses = new Map(fixture.hosts.map(({ serverId }) => [serverId, "online"]));
  for (const host of fixture.hosts) {
    fixture.sessions[host.serverId].serverInfo = null;
  }
  fixture.clients.primary.listPeerConnections.mockResolvedValue({
    connections: [
      { peerServerId: "worker", state: "connected", requestedAt: 1 },
      { peerServerId: "planner", state: "connected", requestedAt: 1 },
    ],
  });
  for (const id of ["worker", "planner"] as const) {
    fixture.clients[id].listPeerConnections.mockResolvedValue({
      connections: [{ peerServerId: "primary", state: "connected", requestedAt: 1 }],
    });
  }
  await page.viewport(1024, 1000);
  await vi.waitFor(() => expect(useCrossHostOrchestrationStore.persist.hasHydrated()).toBe(true));
  useCrossHostOrchestrationStore.setState({
    byPrimaryHost: {
      primary: [{ serverId: "worker", models: [{ provider: "codex", model: "worker-model" }] }],
    },
    orchestratorHostByPrimaryHost: {},
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRegistriesRoot(container);
  await mountPanel();
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

test("the primary action is named for its outcome and a disabled primary states why", async () => {
  await expect.element(page.getByTestId("panel-primary")).toHaveTextContent("crossHostTask.plan");
  await expect.element(page.getByTestId("panel-primary")).toBeDisabled();
  await expect
    .element(page.getByTestId("panel-disabled-reason"))
    .toHaveTextContent("crossHostTask.taskRequired");
  expect(fixture.clients.primary.createAgent).not.toHaveBeenCalled();
});

test("an empty selection says which computers to turn on and keeps the run disabled", async () => {
  useCrossHostOrchestrationStore.setState({ byPrimaryHost: { primary: [] } });
  await mountPanel();
  await expect
    .element(page.getByTestId("cross-host-no-targets"))
    .toHaveTextContent("crossHostTask.noTargets");
  await expect
    .element(page.getByTestId("panel-disabled-reason"))
    .toHaveTextContent("crossHostTask.noTargets");
  await expect.element(page.getByTestId("panel-primary")).toBeDisabled();
  await expect
    .element(page.getByTestId("cross-host-worker-count"))
    .toHaveTextContent("crossHostTask.workerCount");
});

test("a computer that needs access blocks the run with the reason beside the action", async () => {
  fixture.statuses = new Map(
    fixture.hosts.map(({ serverId }) => [serverId, serverId === "worker" ? "offline" : "online"]),
  );
  await mountPanel({ task: "Validate the Windows app", mountKey: "offline-worker" });
  await expect.element(page.getByTestId("cross-host-target-worker")).toHaveTextContent("Offline");
  await expect.element(page.getByTestId("panel-primary")).toBeDisabled();
  await expect
    .element(page.getByTestId("panel-disabled-reason"))
    .toHaveTextContent("crossHostTask.targetsUnavailable");
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("a chat holding attachments blocks the run instead of dispatching without them", async () => {
  await mountPanel({
    task: "Validate the Windows app",
    mountKey: "attachments",
    attachmentsUnsupportedReason: "orchestrate.attachmentsUnsupported",
  });
  await expect.element(page.getByTestId("panel-primary")).toBeDisabled();
  await expect
    .element(page.getByTestId("panel-disabled-reason"))
    .toHaveTextContent("orchestrate.attachmentsUnsupported");
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("Same task everywhere hides the coordinator rows, keeps its draft, and starts the run", async () => {
  await mountPanel({ mountKey: "seeded" });
  await page.getByTestId("cross-host-planner-host-trigger").click();
  await page.getByRole("menuitem", { name: "Planning computer", exact: true }).click();
  await chooseWorkspace("planner");
  await page.getByTestId("select-main-model-planner").click();
  await page.getByTestId("cross-host-task-input").fill("Review the release notes");
  await chooseWorkspace("worker");

  await page.getByTestId("cross-host-split-broadcast").click();
  await expect.element(page.getByTestId("cross-host-planner-host-trigger")).not.toBeInTheDocument();
  await expect
    .element(page.getByTestId("panel-primary"))
    .toHaveTextContent("crossHostTask.startOnComputers");
  await expect
    .element(page.getByTestId("cross-host-task-input"))
    .toHaveValue("Review the release notes");
  await expect.element(page.getByTestId("panel-primary")).toBeEnabled();

  await page.getByTestId("panel-primary").click();
  await expect.element(page.getByTestId("cross-host-results")).toBeVisible();
  expect(fixture.clients.planner.createAgent).not.toHaveBeenCalled();
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      workspaceId: "worker-first",
      initialPrompt: expect.stringContaining("Review the release notes"),
    }),
  );
});

test("switching back to a coordinator plan keeps the coordinator draft", async () => {
  await page.getByTestId("cross-host-planner-host-trigger").click();
  await page.getByRole("menuitem", { name: "Planning computer", exact: true }).click();
  await chooseWorkspace("planner");
  await page.getByTestId("select-main-model-planner").click();
  await page.getByTestId("cross-host-split-broadcast").click();
  await expect.element(page.getByTestId("cross-host-planner-host-trigger")).not.toBeInTheDocument();

  await page.getByTestId("cross-host-split-orchestrate").click();
  await expect
    .element(page.getByTestId("cross-host-planner-host-trigger"))
    .toHaveTextContent("Planning computer");
  await expect.element(page.getByTestId("cross-host-main-model")).toHaveTextContent("claude/opus");
  await expect
    .element(page.getByTestId("cross-host-workspace-trigger-planner"))
    .toHaveTextContent("planner first");
});

test("a computer that both plans and works keeps one workspace picker and says so", async () => {
  useCrossHostOrchestrationStore.setState({
    byPrimaryHost: {
      primary: [{ serverId: "planner", models: [{ provider: "codex", model: "worker-model" }] }],
    },
    orchestratorHostByPrimaryHost: { primary: "planner" },
  });
  await mountPanel();
  await expect
    .element(page.getByTestId("cross-host-target-planner"))
    .toHaveTextContent("crossHost.coordinatorBadge");
  await page.getByTestId("cross-host-workspace-trigger-planner").click();
  await page.getByRole("menuitem", { name: "planner second", exact: true }).click();
  await expect
    .element(page.getByTestId("cross-host-workspace-trigger-planner"))
    .toHaveTextContent("planner second");
});

test("a target edit is a draft until it is saved as the default", async () => {
  await expect.element(page.getByTestId("panel-secondary")).not.toBeInTheDocument();
  await page.getByTestId("cross-host-toggle-worker").click();
  await expect
    .element(page.getByTestId("panel-secondary"))
    .toHaveTextContent("crossHostTask.saveToSettings");
  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost.primary).toHaveLength(1);
  await page.getByTestId("panel-secondary").click();
  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost.primary).toHaveLength(0);
  await expect.element(page.getByTestId("panel-secondary")).not.toBeInTheDocument();
});

test("two presses during the preflight create one worker", async () => {
  await mountPanel({ task: "Validate the Windows app", mountKey: "preflight" });
  await chooseWorkspace("worker");
  await page.getByTestId("cross-host-split-broadcast").click();
  const check = deferred<{ conflicts: [] }>();
  fixture.clients.worker.checkPeerClaimConflicts.mockImplementationOnce(() => check.promise);
  const button = page.getByTestId("panel-primary").element() as HTMLElement;
  await act(async () => {
    button.click();
    button.click();
    button.click();
  });
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  await act(async () => check.resolve({ conflicts: [] }));
  await expect.element(page.getByTestId("cross-host-results")).toBeVisible();
  expect(fixture.clients.worker.checkPeerClaimConflicts).toHaveBeenCalledTimes(1);
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledTimes(1);
});

test("an unpaid initiating computer cannot dispatch, while Free workers need no plan check", async () => {
  fixture.clients.primary.checkCrossHostToolAccess.mockRejectedValueOnce(
    new Error("CROSS_HOST_PAID_REQUIRED"),
  );
  await mountPanel({ task: "Validate Windows", mountKey: "paid-denial" });
  await chooseWorkspace("worker");
  await page.getByTestId("cross-host-split-broadcast").click();
  await page.getByTestId("panel-primary").click();
  await expect.poll(() => fixture.toast.error.mock.calls.length).toBeGreaterThan(0);
  expect(fixture.toast.error).toHaveBeenCalledWith(
    expect.stringContaining("CROSS_HOST_PAID_REQUIRED"),
  );
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  expect(fixture.clients.worker.checkCrossHostToolAccess).not.toHaveBeenCalled();
  await page.getByTestId("panel-primary").click();
  await expect.poll(() => fixture.clients.worker.createAgent.mock.calls.length).toBeGreaterThan(0);
  expect(fixture.clients.worker.checkCrossHostToolAccess).not.toHaveBeenCalled();
});

test("checks the initiating computer before invoking a different planner", async () => {
  fixture.clients.primary.checkCrossHostToolAccess.mockRejectedValueOnce(
    new Error("CROSS_HOST_PAID_REQUIRED"),
  );
  await mountPanel({
    task: "Plan Windows changes",
    initialPlanningMode: "orchestrate",
    mountKey: "paid-plan-denial",
  });
  await page.getByTestId("cross-host-planner-host-trigger").click();
  await page.getByRole("menuitem", { name: "Planning computer", exact: true }).click();
  await chooseWorkspace("planner");
  await page.getByTestId("panel-primary").click();
  await expect.element(page.getByTestId("panel-busy")).toHaveTextContent("false");
  await expect
    .poll(() => fixture.clients.primary.checkCrossHostToolAccess.mock.calls.length)
    .toBeGreaterThan(0);
  expect(fixture.clients.planner.createAgent).not.toHaveBeenCalled();
  expect(fixture.clients.planner.checkCrossHostToolAccess).not.toHaveBeenCalled();
  expect(fixture.clients.primary.createAgent).not.toHaveBeenCalled();
  fixture.clients.planner.checkCrossHostToolAccess.mockRejectedValueOnce(
    new Error("CROSS_HOST_PAID_REQUIRED"),
  );
  await expect
    .element(page.getByTestId("cross-host-orchestrator-error"))
    .toHaveTextContent("CROSS_HOST_PAID_REQUIRED");
  await page.getByTestId("panel-primary").click();
  await expect.poll(() => fixture.clients.planner.createAgent.mock.calls.length).toBeGreaterThan(0);
  expect(fixture.clients.primary.checkCrossHostToolAccess).toHaveBeenCalledTimes(2);
  expect(fixture.clients.planner.checkCrossHostToolAccess).not.toHaveBeenCalled();
  fixture.clients.planner.checkCrossHostToolAccess.mockReset().mockResolvedValue(undefined);
});
