import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CrossHostTaskSheet, type CrossHostTaskSheetProps } from "./cross-host-task-sheet";
import { useCrossHostOrchestrationStore } from "./store";

// Keep the real sheet, selection store, planner, preflight, and dispatch hook. The
// host boundary is deterministic so a delayed provider/peer response is reproducible.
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
        getLastServerInfoMessage: vi.fn(() => ({ features: { hostRemoteAccessPolicy: true } })),
        createAgent: vi.fn(async (options: Record<string, unknown>) => ({
          id: `${serverId}-${String(options.model ?? "default")}-agent`,
        })),
        waitForFinish: vi.fn(async () => ({
          status: "idle",
          lastMessage: JSON.stringify({
            assignments: [{ serverId: "worker", prompt: "Inspect Windows behavior" }],
          }),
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
  const config = {
    orchestration: { enabled: true, orchestrator: { provider: "claude", model: "opus" } },
    features: { peerCoordination: true },
  };
  return {
    hosts,
    clients,
    config,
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

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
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

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.config.features.peerCoordination = true;
  for (const host of fixture.hosts) fixture.sessions[host.serverId].serverInfo = null;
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
  await act(async () =>
    root.render(
      <CrossHostTaskSheet primaryServerId="primary" agentId="primary-agent" onClose={onClose} />,
    ),
  );
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});

async function chooseWorkspace(serverId: string, name = "first") {
  await page.getByTestId(`cross-host-workspace-trigger-${serverId}`).click();
  await page.getByRole("menuitem", { name: `${serverId} ${name}`, exact: true }).click();
}

async function prepareTask(orchestrate = true) {
  await page.getByTestId("cross-host-task-input").fill("Validate the Windows app");
  await chooseWorkspace("worker");
  if (orchestrate) {
    await page.getByTestId("cross-host-split-orchestrate").click();
    await chooseWorkspace("primary");
  }
}

async function planTask() {
  await prepareTask();
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-plan-review"))
    .toHaveTextContent("Inspect Windows behavior");
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

async function openSeededTaskSheet(props: Partial<CrossHostTaskSheetProps> = {}) {
  await act(async () => root.render(null));
  await act(async () =>
    root.render(
      <CrossHostTaskSheet
        primaryServerId="primary"
        agentId="primary-agent"
        onClose={onClose}
        initialTask="Validate the Windows app from this conversation"
        initialPlanningMode="orchestrate"
        initialWorkspaceId="primary-second"
        {...props}
      />,
    ),
  );
}

test("composer seed opens in planning mode without starting an agent and retains plan review", async () => {
  await openSeededTaskSheet();
  await expect
    .element(page.getByTestId("cross-host-task-input"))
    .toHaveValue("Validate the Windows app from this conversation");
  await expect
    .element(page.getByTestId("cross-host-split-orchestrate"))
    .toHaveAttribute("aria-selected", "true");
  await expect
    .element(page.getByTestId("cross-host-workspace-trigger-primary"))
    .toHaveTextContent("primary second");
  await expect.element(page.getByTestId("cross-host-run")).toHaveTextContent("crossHostTask.plan");
  for (const client of Object.values(fixture.clients)) {
    expect(client.createAgent).not.toHaveBeenCalled();
  }
  await chooseWorkspace("worker");
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-plan-review")).toBeVisible();
  expect(fixture.clients.primary.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      workspaceId: "primary-second",
      initialPrompt: expect.stringContaining("Validate the Windows app from this conversation"),
      internal: true,
    }),
  );
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-results")).toBeVisible();
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ workspaceId: "worker-first", confirmRemoteAgent: true }),
  );
});

test("changing composer seed props cannot overwrite the task, workspace, or planning draft", async () => {
  await openSeededTaskSheet();
  await page.getByTestId("cross-host-task-input").fill("Review my edited task");
  await chooseWorkspace("primary");
  await chooseWorkspace("worker");
  await act(async () =>
    root.render(
      <CrossHostTaskSheet
        primaryServerId="primary"
        agentId="primary-agent"
        onClose={onClose}
        initialTask="A later composer draft"
        initialPlanningMode="broadcast"
        initialWorkspaceId="primary-second"
      />,
    ),
  );
  await expect
    .element(page.getByTestId("cross-host-task-input"))
    .toHaveValue("Review my edited task");
  await expect
    .element(page.getByTestId("cross-host-split-orchestrate"))
    .toHaveAttribute("aria-selected", "true");
  await expect
    .element(page.getByTestId("cross-host-workspace-trigger-primary"))
    .toHaveTextContent("primary first");
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-plan-review")).toBeVisible();
  expect(fixture.clients.primary.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      workspaceId: "primary-first",
      initialPrompt: expect.stringContaining("Review my edited task"),
    }),
  );
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("the composer workspace seed does not replace a saved orchestrator or select its workspace", async () => {
  useCrossHostOrchestrationStore.setState({
    orchestratorHostByPrimaryHost: { primary: "planner" },
  });
  await openSeededTaskSheet();
  await expect
    .element(page.getByTestId("cross-host-planner-host-trigger"))
    .toHaveTextContent("Planning computer");
  await chooseWorkspace("worker");
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-orchestrator-error"))
    .toHaveTextContent("crossHostTask.orchestratorWorkspaceRequired");
  for (const client of Object.values(fixture.clients)) {
    expect(client.createAgent).not.toHaveBeenCalled();
  }
  await chooseWorkspace("planner");
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-plan-review")).toBeVisible();
  expect(fixture.clients.planner.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ workspaceId: "planner-first", internal: true }),
  );
  expect(fixture.clients.primary.createAgent).not.toHaveBeenCalled();
  expect(useCrossHostOrchestrationStore.getState().orchestratorHostByPrimaryHost.primary).toBe(
    "planner",
  );
});

test("an unavailable composer workspace seed cannot silently run in another workspace", async () => {
  await openSeededTaskSheet({ initialWorkspaceId: "workspace-no-longer-available" });
  await chooseWorkspace("worker");
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-orchestrator-error"))
    .toHaveTextContent("crossHostTask.orchestratorWorkspaceRequired");
  for (const client of Object.values(fixture.clients)) {
    expect(client.createAgent).not.toHaveBeenCalled();
  }
});

test("planning presents a review and dispatches only after Run plan", async () => {
  await planTask();
  expect(fixture.clients.primary.createAgent).toHaveBeenCalledTimes(1);
  expect(fixture.clients.primary.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({ provider: "codex", model: "planner-model", internal: true }),
  );
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  await expect
    .element(page.getByTestId("cross-host-run"))
    .toHaveTextContent("crossHostTask.runPlan");
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-results")).toBeVisible();
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      provider: "codex",
      model: "worker-model",
      workspaceId: "worker-first",
      initialPrompt: expect.stringContaining("Inspect Windows behavior"),
      confirmRemoteAgent: true,
    }),
  );
  expect(fixture.clients.worker.listPeerConnections).toHaveBeenCalledWith({
    peerServerId: "primary",
  });
});

test("shows distinct subagents and a partial failure on one device", async () => {
  useCrossHostOrchestrationStore.setState({
    byPrimaryHost: {
      primary: [
        {
          serverId: "worker",
          models: [
            { provider: "codex", model: "worker-model" },
            { provider: "claude", model: "opus" },
          ],
        },
      ],
    },
  });
  fixture.clients.worker.createAgent.mockImplementationOnce(async () => ({
    id: "worker-first-agent",
  }));
  fixture.clients.worker.createAgent.mockImplementationOnce(async () => {
    throw new Error("provider unavailable");
  });
  await prepareTask(false);
  await expect.element(page.getByTestId("cross-host-worker-count")).toBeVisible();
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-result-worker-0"))
    .toHaveTextContent("codex/worker-model");
  await expect
    .element(page.getByTestId("cross-host-result-worker-1"))
    .toHaveTextContent("claude/opus");
  await expect
    .element(page.getByTestId("cross-host-result-worker-1"))
    .toHaveTextContent("crossHostTask.failed");
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledTimes(2);
  const firstKeys = fixture.clients.worker.createAgent.mock.calls.map(([options]) =>
    String(options.idempotencyKey),
  );
  await expect
    .element(page.getByTestId("cross-host-run"))
    .toHaveTextContent("crossHostTask.retryFailed");
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-result-worker-1"))
    .not.toHaveTextContent("crossHostTask.failed");
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledTimes(3);
  expect(fixture.clients.worker.createAgent.mock.calls[2][0].idempotencyKey).toBe(firstKeys[1]);
  expect(fixture.clients.worker.createAgent.mock.calls[2][0].idempotencyKey).not.toBe(firstKeys[0]);
  await expect.element(page.getByTestId("cross-host-run")).toBeDisabled();
  await expect.element(page.getByTestId("cross-host-new-run")).toBeVisible();
});

test("a lost create reply retries the same host-owned creation key without replanning", async () => {
  const created = new Map<string, string>();
  let creations = 0;
  let loseReply = true;
  fixture.clients.worker.createAgent.mockImplementation(
    async (options: Record<string, unknown>) => {
      const key = String(options.idempotencyKey);
      if (!created.has(key)) {
        creations += 1;
        created.set(key, `worker-${creations}-agent`);
      }
      if (loseReply) {
        loseReply = false;
        throw new Error("reply lost after creation");
      }
      return { id: created.get(key)! };
    },
  );
  await planTask();
  expect(fixture.clients.primary.createAgent).toHaveBeenCalledTimes(1);
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-run"))
    .toHaveTextContent("crossHostTask.retryFailed");
  const firstKey = fixture.clients.worker.createAgent.mock.calls[0][0].idempotencyKey;
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-result-worker-0"))
    .not.toHaveTextContent("crossHostTask.failed");
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledTimes(2);
  expect(fixture.clients.worker.createAgent.mock.calls[1][0].idempotencyKey).toBe(firstKey);
  expect(creations).toBe(1);
  expect(fixture.clients.primary.createAgent).toHaveBeenCalledTimes(1);
  await act(async () => (page.getByTestId("cross-host-new-run").element() as HTMLElement).click());
  await expect.element(page.getByTestId("cross-host-plan-review")).not.toBeInTheDocument();
  await expect.element(page.getByTestId("cross-host-run")).toHaveTextContent("crossHostTask.plan");
});

test("uses the selected main model on the chosen orchestrator host", async () => {
  await prepareTask();
  await page.getByTestId("cross-host-planner-host-trigger").click();
  await page.getByRole("menuitem", { name: "Planning computer", exact: true }).click();
  await chooseWorkspace("planner");
  await page.getByTestId("select-main-model-planner").click();
  await expect.element(page.getByTestId("cross-host-main-model")).toHaveTextContent("claude/opus");
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-plan-review")).toBeVisible();
  expect(fixture.clients.planner.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      provider: "claude",
      model: "opus",
      workspaceId: "planner-first",
      internal: true,
    }),
  );
  expect(fixture.clients.primary.createAgent).not.toHaveBeenCalled();
});

test("a v0.1.3 host with peer coordination off preserves work and explains enablement", async () => {
  fixture.config.features.peerCoordination = false;
  await act(async () => root.render(null));
  await act(async () =>
    root.render(
      <CrossHostTaskSheet primaryServerId="primary" agentId="primary-agent" onClose={onClose} />,
    ),
  );
  await expect
    .element(page.getByTestId("cross-host-approval-unavailable"))
    .toHaveTextContent("For older hosts, enable Connected computers");
  await expect.element(page.getByTestId("cross-host-run")).toBeDisabled();
  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost.primary).toHaveLength(1);
});

test.each(["task", "workspace", "model", "main model", "planner"])(
  "changing %s invalidates the reviewed plan",
  async (change) => {
    await planTask();
    if (change === "task")
      await page.getByTestId("cross-host-task-input").fill("Check a different feature");
    if (change === "workspace") await chooseWorkspace("worker", "second");
    if (change === "model")
      await page.getByTestId("cross-host-remove-model-worker-codex-worker-model").click();
    if (change === "main model") await page.getByTestId("select-main-model-primary").click();
    if (change === "planner") {
      await page.getByTestId("cross-host-planner-host-trigger").click();
      await page.getByRole("menuitem", { name: "Planning computer", exact: true }).click();
    }
    await expect.element(page.getByTestId("cross-host-plan-review")).not.toBeInTheDocument();
    await expect
      .element(page.getByTestId("cross-host-run"))
      .toHaveTextContent("crossHostTask.plan");
    expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  },
);

test("a plan returned after editing the task cannot become a runnable stale plan", async () => {
  const finish = deferred<{ status: string; lastMessage: string; error: null }>();
  fixture.clients.primary.waitForFinish.mockImplementationOnce(() => finish.promise);
  await prepareTask();
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-run"))
    .toHaveTextContent("crossHostTask.planning");
  await page.getByTestId("cross-host-task-input").fill("A new task while planning");
  await act(async () =>
    finish.resolve({
      status: "idle",
      lastMessage: JSON.stringify({ assignments: [{ serverId: "worker", prompt: "Stale task" }] }),
      error: null,
    }),
  );
  await expect.element(page.getByTestId("cross-host-plan-review")).not.toBeInTheDocument();
  await expect.element(page.getByTestId("cross-host-run")).toHaveTextContent("crossHostTask.plan");
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("a former orchestrator host cannot publish a plan after switching hosts", async () => {
  const finish = deferred<{ status: string; lastMessage: string; error: null }>();
  fixture.clients.primary.waitForFinish.mockImplementationOnce(() => finish.promise);
  await prepareTask();
  await page.getByTestId("cross-host-run").click();
  await expect
    .element(page.getByTestId("cross-host-run"))
    .toHaveTextContent("crossHostTask.planning");
  await page.getByTestId("cross-host-planner-host-trigger").click();
  await page.getByRole("menuitem", { name: "Planning computer", exact: true }).click();
  await act(async () =>
    finish.resolve({
      status: "idle",
      lastMessage: JSON.stringify({ assignments: [{ serverId: "worker", prompt: "Stale work" }] }),
      error: null,
    }),
  );
  await expect.element(page.getByTestId("cross-host-plan-review")).not.toBeInTheDocument();
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("rapid Run presses during conflict preflight create only one worker", async () => {
  const check = deferred<{ conflicts: [] }>();
  fixture.clients.worker.checkPeerClaimConflicts.mockImplementationOnce(() => check.promise);
  await prepareTask(false);
  const button = page.getByTestId("cross-host-run").element() as HTMLElement;
  // A single event batch catches the gap before React commits disabled state.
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

test("editing the task during conflict preflight prevents dispatch of the old task", async () => {
  const check = deferred<{ conflicts: [] }>();
  fixture.clients.worker.checkPeerClaimConflicts.mockImplementationOnce(() => check.promise);
  await prepareTask(false);
  await page.getByTestId("cross-host-run").click();
  await page.getByTestId("cross-host-task-input").fill("A different task after Run");
  await act(async () => check.resolve({ conflicts: [] }));
  await expect.element(page.getByTestId("cross-host-run")).toBeEnabled();
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-results")).toBeVisible();
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      initialPrompt: expect.stringContaining("A different task after Run"),
    }),
  );
});

test("approved connections define task targets without erasing saved selections", async () => {
  await act(async () =>
    root.render(
      <CrossHostTaskSheet
        primaryServerId="primary"
        agentId="primary-agent"
        eligibleServerIds={["worker"]}
        onClose={onClose}
      />,
    ),
  );
  await expect.element(page.getByTestId("cross-host-target-worker")).toBeVisible();
  await expect.element(page.getByTestId("cross-host-target-planner")).not.toBeInTheDocument();
  await prepareTask(false);
  await act(async () =>
    root.render(
      <CrossHostTaskSheet
        primaryServerId="primary"
        agentId="primary-agent"
        eligibleServerIds={[]}
        onClose={onClose}
      />,
    ),
  );
  await expect.element(page.getByTestId("cross-host-target-worker")).toBeVisible();
  await expect.element(page.getByTestId("cross-host-run")).toBeDisabled();
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
  expect(useCrossHostOrchestrationStore.getState().byPrimaryHost.primary).toHaveLength(1);
});

test("rechecks consent before dispatch and blocks a revoked worker", async () => {
  await prepareTask(false);
  fixture.clients.primary.listPeerConnections.mockResolvedValue({ connections: [] });
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-run")).toBeDisabled();
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("preserves a pending legacy peer draft but blocks dispatch", async () => {
  fixture.clients.worker.listPeerConnections.mockResolvedValue({
    connections: [{ peerServerId: "primary", state: "pending", requestedAt: 1 }],
  });
  await act(async () => root.render(null));
  await act(async () =>
    root.render(
      <CrossHostTaskSheet primaryServerId="primary" agentId="primary-agent" onClose={onClose} />,
    ),
  );
  await expect
    .element(page.getByTestId("cross-host-target-worker"))
    .toHaveTextContent("crossHost.approvalRequired");
  await expect.element(page.getByTestId("cross-host-run")).toBeDisabled();
  expect(fixture.clients.worker.createAgent).not.toHaveBeenCalled();
});

test("modern target policy allows same-account owner dispatch without reciprocal peer state", async () => {
  fixture.sessions.worker.serverInfo = { features: { hostRemoteAccessPolicy: true } };
  fixture.clients.worker.listPeerConnections.mockResolvedValue({ connections: [] });
  await act(async () => root.render(null));
  await act(async () =>
    root.render(
      <CrossHostTaskSheet primaryServerId="primary" agentId="primary-agent" onClose={onClose} />,
    ),
  );
  await prepareTask(false);
  await expect.element(page.getByTestId("cross-host-run")).toBeEnabled();
  await page.getByTestId("cross-host-run").click();
  await expect.element(page.getByTestId("cross-host-results")).toBeVisible();
  expect(fixture.clients.worker.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({ crossHostOrchestration: true, workspaceId: "worker-first" }),
  );
});

test("saving target edits preserves a temporarily ineligible saved planner", async () => {
  useCrossHostOrchestrationStore.setState({
    orchestratorHostByPrimaryHost: { primary: "planner" },
  });
  await act(async () =>
    root.render(
      <CrossHostTaskSheet
        primaryServerId="primary"
        agentId="primary-agent"
        eligibleServerIds={["worker"]}
        onClose={onClose}
      />,
    ),
  );
  await page.getByTestId("cross-host-toggle-worker").click();
  await act(async () => {
    (page.getByTestId("cross-host-save-settings").element() as HTMLElement).click();
  });
  expect(useCrossHostOrchestrationStore.getState().orchestratorHostByPrimaryHost.primary).toBe(
    "planner",
  );
});
