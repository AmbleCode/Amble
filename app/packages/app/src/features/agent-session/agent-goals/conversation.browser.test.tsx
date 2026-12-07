import React, { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { useSessionStore, type Agent } from "@/stores/session-store";
import { AGENT_GOAL_METADATA_KEY, type AgentGoalSnapshot } from "@getpaseo/protocol/agent-goal";
import { ConversationAgentGoal } from "./conversation";
import { darkTheme, lightTheme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({
  theme: "light",
  scale: 1,
  width: 1280,
  connection: "online" as "online" | "offline" | "connecting" | "error",
  supported: true,
  send: vi.fn(async (): Promise<void> => undefined),
  confirm: vi.fn(async () => true),
  navigate: vi.fn(),
  queryInputs: [] as boolean[],
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeConnectionStatus: () => fixture.connection,
  getHostRuntimeStore: () => ({
    getSnapshot: () => ({
      connectionStatus: fixture.connection,
      client: { sendAgentMessage: fixture.send },
    }),
  }),
}));
vi.mock("@/hooks/use-agent-commands-query", () => ({
  useAgentCommandsQuery: ({ enabled }: { enabled: boolean }) => {
    fixture.queryInputs.push(enabled);
    return {
      commands: fixture.supported
        ? [{ name: "goal", kind: "command", description: "", argumentHint: "" }]
        : [],
    };
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/utils/navigate-to-agent", () => ({ navigateToAgent: fixture.navigate }));
vi.mock("@/constants/layout", async () => ({
  ...(await vi.importActual("@/constants/layout")),
  useIsCompactFormFactor: () => fixture.width < 720,
}));
vi.mock("lucide-react-native", async () => {
  const original = await vi.importActual("lucide-react-native");
  const { ChevronDown, ChevronUp, Pause, Play, Trash2 } = await import("lucide-react");
  return { ...original, ChevronDown, ChevronUp, Pause, Play, Trash2 };
});
// Replace native registration only; render shipped controls with shipped palettes/tokens.
vi.mock("react-native-unistyles", async () => {
  const { lightTheme: nativeLightTheme, darkTheme: nativeDarkTheme } =
    await import("@/styles/theme");
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const current = () => {
    const theme = fixture.theme === "dark" ? nativeDarkTheme : nativeLightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ),
    } as typeof theme;
  };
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
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: fixture.width < 720 ? "xs" : "md" },
    }),
  };
});

const objective =
  "Make Amble's Multitask goal visible throughout the conversation, retain the user's drafts when switching agents, and verify accessible controls, truthful native status, and managed worker progress across desktop and narrow phones.";
const snapshot = (
  status: NonNullable<AgentGoalSnapshot["goal"]>["status"] = "active",
  availability: AgentGoalSnapshot["availability"] = "ready",
): AgentGoalSnapshot => ({
  version: 1,
  threadId: "thread",
  availability,
  goal: { objective, status, taskMode: "multitask", tokensUsed: 4200, tokenBudget: 12000 },
});
const agent = (id: string, patch: Partial<Agent> = {}): Agent => ({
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
  parentAgentId: null,
  labels: {},
  ...patch,
});
const mounts: { root: Root; container: HTMLDivElement }[] = [];

function seed(value: AgentGoalSnapshot = snapshot()) {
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
        agent("coordinator", {
          runtimeInfo: {
            provider: "codex",
            sessionId: "thread",
            extra: { [AGENT_GOAL_METADATA_KEY]: value },
          },
        }),
      ],
      [
        "worker-running",
        agent("worker-running", {
          title: "Implement the goal panel with accessible native controls",
          parentAgentId: "coordinator",
          status: "running",
          turn: { phase: "open", turnId: "run", startedAt: null, cancellationRequestId: null },
        }),
      ],
      [
        "worker-review",
        agent("worker-review", {
          title: "Review native goal observation",
          parentAgentId: "coordinator",
          requiresAttention: true,
          attentionReason: "finished",
        }),
      ],
      [
        "other-child",
        agent("other-child", {
          title: "Another conversation's private worker",
          parentAgentId: "other",
        }),
      ],
      [
        "other",
        agent("other", {
          runtimeInfo: {
            provider: "codex",
            sessionId: "thread",
            extra: {
              [AGENT_GOAL_METADATA_KEY]: {
                ...snapshot("paused"),
                goal: { objective: "Another goal", status: "paused" },
              },
            },
          },
        }),
      ],
    ]),
  );
}
function setGoal(value: AgentGoalSnapshot, sessionId = "thread") {
  useSessionStore.getState().setAgents("host", (agents) => {
    const next = new Map(agents);
    next.set("coordinator", {
      ...next.get("coordinator")!,
      runtimeInfo: { provider: "codex", sessionId, extra: { [AGENT_GOAL_METADATA_KEY]: value } },
    });
    return next;
  });
}
function mount() {
  const container = document.createElement("div");
  container.dataset.testid = "goal-evidence-surface";
  Object.assign(container.style, {
    width: `${Math.min(fixture.width, 720)}px`,
    background: (fixture.theme === "dark" ? darkTheme : lightTheme).colors.surface1,
  });
  document.body.append(container);
  const root = createRoot(container);
  mounts.push({ root, container });
  const render = async (agentId = "coordinator") => {
    await act(async () => {
      root.render(<ConversationAgentGoal serverId="host" agentId={agentId} />);
    });
  };
  return { container, render };
}
beforeEach(async () => {
  fixture.theme = "light";
  fixture.scale = 1;
  fixture.width = 1280;
  fixture.connection = "online";
  fixture.supported = true;
  fixture.send.mockReset().mockResolvedValue(undefined);
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.navigate.mockReset();
  fixture.queryInputs.length = 0;
  seed();
  await page.viewport(1280, 900);
});
afterEach(async () => {
  for (const { root, container } of mounts.splice(0)) {
    await act(async () => root.unmount());
    container.remove();
  }
  useSessionStore.getState().clearSession("host");
});

test("shows only the native goal and raw requests, preserving status until native confirmation", async () => {
  const { container, render } = mount();
  await render();
  expect(container.textContent).not.toContain("to-dos complete");
  expect(container.textContent).not.toContain("workers active");
  expect(container.textContent).not.toContain("tokens used");
  await expect.element(page.getByRole("button", { name: "Pause goal", exact: true })).toBeVisible();
  expect(container.textContent).not.toContain("Conversation work");
  expect(container.textContent).not.toContain(
    "Implement the goal panel with accessible native controls",
  );
  await page.getByRole("button", { name: "Pause goal", exact: true }).click();
  expect(fixture.send).toHaveBeenCalledWith("coordinator", "/goal pause", {
    taskMode: "multitask",
  });
  expect(container.textContent).toContain("Active");
  expect(container.textContent).toContain("Waiting for the computer");
  await act(async () => setGoal(snapshot("paused")));
  expect(container.textContent).toContain("Paused");
  expect(container.textContent).not.toContain("Waiting for the computer");
});

test("renders only an actual observed goal and reacts to set, update and clear", async () => {
  const { container, render } = mount();
  const empty = { ...snapshot(), goal: null };
  await act(async () => setGoal(empty));
  await render();
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
  await act(async () => setGoal({ ...empty, availability: "unavailable" }));
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
  await act(async () => {
    useSessionStore.getState().setAgents("host", (agents) => {
      const next = new Map(agents);
      next.set("coordinator", {
        ...next.get("coordinator")!,
        runtimeInfo: { provider: "codex", sessionId: "thread" },
      });
      return next;
    });
  });
  await render();
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
  await act(async () => setGoal(snapshot(), "foreign-thread"));
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
  await act(async () => setGoal(snapshot()));
  expect(container.textContent).toContain(objective);
  expect(container.textContent).toContain("Active");
  await act(async () => setGoal(snapshot("paused")));
  expect(container.textContent).toContain("Paused");
  await act(async () => setGoal(empty));
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
});
test("denies app-only read/write and does not fetch native commands", async () => {
  useSessionStore.getState().updateSessionServerInfo("host", {
    serverId: "host",
    hostname: null,
    version: null,
    permissions: ["workspace.read"],
  });
  const { container, render } = mount();
  await render();
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
  expect(fixture.queryInputs.every((enabled) => !enabled)).toBe(true);
  expect(fixture.send).not.toHaveBeenCalled();
});
test("matching ready native metadata allows raw Pause without a catalog; unavailable stays read only", async () => {
  fixture.supported = false;
  const { container, render } = mount();
  await render();
  await page.getByRole("button", { name: "Pause goal", exact: true }).click();
  expect(fixture.send).toHaveBeenCalledWith("coordinator", "/goal pause", {
    taskMode: "multitask",
  });
  await act(async () => setGoal(snapshot("active", "unavailable")));
  expect(container.textContent).toContain("Unavailable");
  expect(
    Array.from(container.querySelectorAll('[role="button"]')).some(
      (button) => button.getAttribute("aria-label") === "Pause goal",
    ),
  ).toBe(false);
  expect(fixture.queryInputs.every((enabled) => !enabled)).toBe(true);
});
test("retains offline goal, rejects a foreign native thread and leaves a new agent unaffected by late failure", async () => {
  const { container, render } = mount();
  fixture.connection = "offline";
  await render();
  await page.getByRole("button", { name: "Show goal details" }).click();
  expect(container.textContent).toContain("Offline · last known active");
  expect(container.textContent).toContain(objective);
  expect(
    page
      .getByRole("button", { name: "Pause goal", exact: true })
      .element()
      .getAttribute("aria-disabled"),
  ).toBe("true");
  fixture.connection = "online";
  await act(async () => setGoal(snapshot(), "another-thread"));
  await render();
  expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
  expect(container.textContent).not.toContain(objective);
  await act(async () => setGoal(snapshot()));
  await render();
  let fail!: (reason: Error) => void;
  fixture.send.mockImplementationOnce(
    () =>
      new Promise<void>((_resolve, reject) => {
        fail = reject;
      }),
  );
  await page.getByRole("button", { name: "Pause goal", exact: true }).click();
  await render("other");
  await act(async () => {
    fail(new Error("secret native path"));
  });
  expect(container.textContent).toContain("Another goal");
  expect(container.textContent).not.toContain("AGENT_GOAL_ACTION_FAILED");
  expect(container.textContent).not.toContain("secret native path");
});
test.each([1280, 390])(
  "clears directly at %ipx without a dialog, awaits native state and retains conversation and workers",
  async (width) => {
    fixture.width = width;
    await page.viewport(width, 900);
    const { container, render } = mount();
    await render();
    const agents = useSessionStore.getState().sessions.host.agents;
    expect(document.querySelector('[data-testid="agent-goal-menu"]')).toBeNull();
    await expect
      .element(page.getByRole("button", { name: "Clear goal", exact: true }))
      .toBeVisible();
    expect(container.querySelector('[aria-label="More goal actions"]')).toBeNull();
    await page.getByRole("button", { name: "Clear goal", exact: true }).click();
    expect(fixture.confirm).not.toHaveBeenCalled();
    expect(fixture.send).toHaveBeenCalledExactlyOnceWith("coordinator", "/goal clear", {
      taskMode: "multitask",
    });
    expect(container.textContent).toContain(objective);
    expect(container.textContent).toContain("Waiting for the computer");
    await page.getByTestId("goal-evidence-surface").screenshot({
      path: `../../../../../../../output/goal-clear-icon-20261013/visibility/clear-pending-${width}.png`,
    });
    await act(async () => setGoal({ ...snapshot(), goal: null }));
    expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
    const retained = useSessionStore.getState().sessions.host.agents;
    expect([...retained.keys()]).toEqual([...agents.keys()]);
    for (const id of ["worker-running", "worker-review", "other-child", "other"])
      expect(retained.get(id)).toBe(agents.get(id));
  },
);

test("keeps safe action failure recovery for direct clear", async () => {
  const { container, render } = mount();
  await render();
  fixture.send.mockRejectedValueOnce(new Error("credentials private error"));
  await page.getByRole("button", { name: "Clear goal", exact: true }).click();
  expect(fixture.confirm).not.toHaveBeenCalled();
  expect(container.textContent).toContain("AGENT_GOAL_ACTION_FAILED");
  expect(container.textContent).not.toContain("credentials");
  expect(container.textContent).toContain(objective);
});

test("keeps collapsed Resume accessible while Plan and required user turns retain their gate", async () => {
  const { container, render } = mount();
  await act(async () => setGoal(snapshot("paused")));
  await render();
  await expect
    .element(page.getByRole("button", { name: "Resume goal", exact: true }))
    .toBeVisible();
  expect(container.textContent).not.toContain("tokens used");
  await act(async () => setGoal({ ...snapshot("paused"), workflowMode: "plan" }));
  // Task-mode labels were retired with task modes; Plan shows only as the withheld Resume.
  await expect.element(page.getByText("Plan", { exact: true })).not.toBeInTheDocument();
  await expect.element(page.getByText("Multitask", { exact: true })).not.toBeInTheDocument();
  expect(container.querySelector('[aria-label="Resume goal"]')).toBeNull();
  await act(async () =>
    setGoal({ ...snapshot("paused"), workflowMode: "agent", workflowNeedsUserTurn: true }),
  );
  expect(container.querySelector('[aria-label="Resume goal"]')).toBeNull();
  await expect.element(page.getByRole("button", { name: "Clear goal", exact: true })).toBeVisible();
  expect(fixture.send).not.toHaveBeenCalled();
});

test("keeps direct Clear bound to the current native goal and keyboard accessible", async () => {
  const { container, render } = mount();
  await act(async () => setGoal({ ...snapshot(), workflowGoalId: "first" }));
  await render();
  await expect.element(page.getByRole("button", { name: "Clear goal", exact: true })).toBeVisible();
  await act(async () =>
    setGoal({
      ...snapshot(),
      workflowGoalId: "replacement",
      workflowMode: "agent",
      goal: { objective: "Replacement goal", status: "paused", taskMode: "multitask" },
    }),
  );
  expect(container.textContent).toContain("Replacement goal");
  expect(container.textContent).not.toContain(objective);
  expect(fixture.send).not.toHaveBeenCalled();
  page.getByRole("button", { name: "Clear goal", exact: true }).element().focus();
  await userEvent.keyboard("{Enter}");
  expect(fixture.send).toHaveBeenCalledExactlyOnceWith("coordinator", "/goal clear", {
    taskMode: "agent",
  });
  expect(fixture.confirm).not.toHaveBeenCalled();
});

for (const theme of ["light", "dark"] as const)
  for (const width of [1280, 390, 320]) {
    test(`themed ${theme} ${width} long goal and native statuses without duplicate work`, async () => {
      fixture.theme = theme;
      fixture.width = width;
      fixture.scale = width === 320 ? 1.3 : 1;
      await page.viewport(width, 900);
      const { container, render } = mount();
      await render();
      await page.getByTestId("goal-evidence-surface").screenshot({
        path: `../../../../../../../output/goal-clear-icon-20261013/visibility/${theme}-${width}-collapsed.png`,
      });
      expect(container.textContent).not.toContain("tokens used");
      await page.getByRole("button", { name: "Show goal details" }).click();
      expect(container.textContent).toContain("4,200 tokens used");
      for (const status of [
        "active",
        "paused",
        "blocked",
        "usageLimited",
        "budgetLimited",
        "complete",
      ] as const) {
        await act(async () => setGoal(snapshot(status)));
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
        expect(container.textContent).toContain(objective);
        if (width < 720)
          for (const button of container.querySelectorAll('[role="button"]'))
            expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
        await page.getByTestId("goal-evidence-surface").screenshot({
          path: `../../../../../../../output/goal-clear-icon-20261013/visibility/${theme}-${width}-${status}.png`,
        });
      }
      await act(async () => setGoal(snapshot("paused", "unavailable")));
      await page.getByTestId("goal-evidence-surface").screenshot({
        path: `../../../../../../../output/goal-clear-icon-20261013/visibility/${theme}-${width}-unavailable.png`,
      });
      fixture.connection = "offline";
      await render();
      await page.getByTestId("goal-evidence-surface").screenshot({
        path: `../../../../../../../output/goal-clear-icon-20261013/visibility/${theme}-${width}-offline.png`,
      });
    });
  }

test.each([
  { theme: "light", width: 390 },
  { theme: "dark", width: 1280 },
])(
  "managed goal controls and recovery retain host identity at $theme/$width",
  async ({ theme, width }) => {
    fixture.theme = theme;
    fixture.width = width;
    await page.viewport(width, 800);
    const managed: AgentGoalSnapshot = {
      version: 1,
      engine: "managed",
      agentId: "coordinator",
      threadId: "coordinator",
      availability: "ready",
      workflowMode: "agent",
      workflowGoalId: "goal-id",
      goal: { objective, status: "paused", tokenBudget: null },
      error: "AGENT_GOAL_NO_PROGRESS",
    };
    await act(async () => setGoal(managed));
    const { container, render } = mount();
    await render();
    expect(container.textContent).toContain("last continuation returned no text or tool activity");
    await page.getByTestId("goal-evidence-surface").screenshot({
      path: `../../../../../../../output/goals-any-model-20261013/appearance/managed-${theme}-${width}.png`,
    });
    await expect
      .element(page.getByRole("button", { name: "Resume goal", exact: true }))
      .toBeVisible();
    await page.getByRole("button", { name: "Resume goal", exact: true }).click();
    expect(fixture.send).toHaveBeenCalledWith("coordinator", "/goal resume", { taskMode: "agent" });
    await act(async () =>
      setGoal({ ...managed, error: undefined, goal: { ...managed.goal!, status: "active" } }),
    );
    expect(container.textContent).not.toContain("Waiting for the computer");
    await page.getByRole("button", { name: "Clear goal", exact: true }).click();
    await act(async () => setGoal({ ...managed, error: undefined, goal: null }));
    expect(container.querySelector('[data-testid="agent-goal-summary"]')).toBeNull();
    expect(container.textContent).not.toContain("Goal changed");
  },
);
