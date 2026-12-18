vi.mock("lucide-react-native", async () => await import("lucide-react"));
// NEEDS VALIDATION: composition/browser execution remains under the coordinator's HOLD.
// Real Bot responsibility UI/model; only host/session/device/confirmation boundaries are faked.
// This covers production composition behavior rather than repeating the form model's unit tests.
import React, { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  BotResponsibilitiesRequest,
  BotResponsibilitiesResult,
  BotResponsibility,
} from "@getpaseo/protocol/bot-responsibilities";
import type { DotChat } from "./model";
import type { BotsExactStopOptions, BotsExactStopResult } from "./amble-workflows";
import { BotsResponsibilityManagement } from "./responsibility-composition";
import { record as taskRecord } from "./responsibilities/test-fixture";

interface AgentObservation {
  id: string;
  workspaceId: string;
  provider: string;
  model: string | null;
  archivedAt: string | null;
}
interface Features {
  botResponsibilities: boolean;
  botSync: boolean;
  botConnections: boolean;
  botConnectionsV2: boolean;
}
interface Client {
  fetchAgent: ReturnType<
    typeof vi.fn<
      (input: { agentId: string; timeout: number }) => Promise<{ agent: AgentObservation }>
    >
  >;
  botResponsibilities: ReturnType<
    typeof vi.fn<(input: BotResponsibilitiesRequest) => Promise<BotResponsibilitiesResult>>
  >;
  getLastServerInfoMessage(): { features: Features };
}
interface Runtime {
  client: Client;
  online: boolean;
  clientGeneration: number;
  connectionEpoch: number;
}
interface Session {
  serverInfo: { features: Features };
  agents: Map<string, AgentObservation>;
  agentDetails: Map<string, AgentObservation>;
}

const environment = vi.hoisted(() => ({
  runtimes: new Map<string, Runtime>(),
  sessions: {} as Record<string, Session>,
  chats: [] as DotChat[],
  saved: new Map<string, string>(),
  confirm: vi.fn(async (_input: unknown) => true),
  exactStop: vi.fn<(_input: BotsExactStopOptions) => Promise<BotsExactStopResult>>(async () => ({
    kind: "not_requested",
  })),
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../test-stubs/host-runtime")),
  useHostRuntimeSnapshot: (serverId: string) => environment.runtimes.get(serverId),
  isHostRuntimeConnected: (runtime: Runtime | undefined) => runtime?.online === true,
  getHostRuntimeStore: () => ({
    getClient: (serverId: string) => environment.runtimes.get(serverId)?.client,
    getSnapshot: (serverId: string) => environment.runtimes.get(serverId),
  }),
  useHosts: () =>
    [...environment.runtimes.keys()].map((serverId) => ({
      serverId,
      label: serverId === "computer-A" ? "Test computer A" : "Test computer B",
    })),
}));
vi.mock("@/stores/session-store", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionStore: Object.assign(
    (selector: (state: { sessions: Record<string, Session> }) => unknown) =>
      selector({ sessions: environment.sessions }),
    { getState: () => ({ sessions: environment.sessions }) },
  ),
}));
vi.mock("./amble-workflows", () => ({
  stopExactBotsScheduleRun: (input: BotsExactStopOptions) => environment.exactStop(input),
}));
vi.mock("./device-store", () => ({
  dotsRepository: {
    getSnapshot: () => ({
      data: {
        chats: environment.chats,
        dots: [{ id: "dot", name: "Release research bot with a long descriptive name" }],
      },
    }),
  },
}));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: (input: unknown) => environment.confirm(input),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => environment.saved.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      environment.saved.set(key, value);
    },
  },
}));
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name] ?? name),
  }),
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme } = await import("@/styles/theme");
  type Theme = typeof lightTheme;
  return {
    useUnistyles: () => ({
      theme: lightTheme,
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: Record<string, unknown> | ((theme: Theme) => Record<string, unknown>)) =>
        typeof styles === "function" ? styles(lightTheme) : styles,
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Theme, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Theme, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(lightTheme, { breakpoint: "md" }),
          ...uniProps?.(lightTheme, { breakpoint: "md" }),
        });
      },
  };
});

const chatA: DotChat = {
  draftId: "draft-A",
  dotId: "dot",
  pageId: null,
  title: "Existing conversation A",
  createdAt: 1,
  serverId: "computer-A",
  workspaceId: "workspace-A",
  agentId: "4ff7eb06-e20a-4626-a550-412a54c7cd8a",
};
const chatB: DotChat = {
  ...chatA,
  draftId: "draft-B",
  title: "Existing conversation B",
  serverId: "computer-B",
  workspaceId: "workspace-B",
  agentId: "8f3d33c6-65aa-43a3-9b12-d93ca0b81d95",
};
const fixtureCleanups: Array<() => Promise<void>> = [];

beforeEach(() => {
  environment.runtimes.clear();
  environment.sessions = {};
  environment.chats = [chatA, chatB];
  environment.saved.clear();
  environment.confirm.mockReset().mockResolvedValue(true);
  environment.exactStop.mockReset().mockResolvedValue({ kind: "not_requested" });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  for (const cleanup of fixtureCleanups.splice(0)) await cleanup();
  vi.unstubAllGlobals();
});

function host(chat: DotChat, model: string, supported = true) {
  const agent: AgentObservation = {
    id: chat.agentId!,
    workspaceId: chat.workspaceId!,
    provider: "claude",
    model,
    archivedAt: null,
  };
  const features: Features = {
    botResponsibilities: supported,
    botSync: true,
    botConnections: true,
    botConnectionsV2: true,
  };
  let nextRequestId = 1;
  let loseCreateResponse = false;
  const records: BotResponsibility[] = [];
  const fetchAgent = vi.fn(async (_input: { agentId: string; timeout: number }) => ({ agent }));
  const botsResponsibilities = vi.fn(
    async (input: BotResponsibilitiesRequest): Promise<BotResponsibilitiesResult> => {
      if (input.action === "control_snapshot")
        return {
          type: "controls",
          controls: records.map(({ id, target, revision, status, desiredState }) => ({
            id,
            target,
            revision,
            status,
            desiredState,
            code: null,
          })),
          nextRequestId: String(nextRequestId),
        };
      if (input.action === "snapshot")
        return {
          type: "snapshot",
          records: records.filter((record) => record.id === input.recordId),
          nextRequestId: String(nextRequestId),
        };
      if (input.action === "recover")
        return {
          type: "recovery",
          status: records.length ? "committed" : "not_found",
          record: records[0] ?? null,
          nextRequestId: String(nextRequestId),
        };
      if (input.action !== "create") throw new Error("Unexpected mutation in composition fixture");
      const record: BotResponsibility = {
        id: `${chat.serverId}-responsibility`,
        target: input.target,
        provider: input.expectedProvider,
        model: input.expectedModel,
        name: input.name,
        objective: input.objective,
        updateCriteria: input.updateCriteria,
        sourceCeiling: input.sourceCeiling,
        revision: 1,
        status: "waiting",
        desiredState: "active",
        nextWakeAt: input.nextWakeAt,
        scheduleId: "canonical-schedule",
        activeWake: null,
        progress: "",
        lastSuccessfulCoverage: null,
        lastReport: null,
        lastMeaningfulDigest: null,
        budget: input.budget,
        wakesUsed: 0,
        cleanup: "none",
        updatedAt: new Date().toISOString(),
      };
      records.push(record);
      nextRequestId++;
      if (loseCreateResponse) {
        loseCreateResponse = false;
        throw new Error("Reply lost after host persistence");
      }
      return { type: "responsibility", record, nextRequestId: String(nextRequestId) };
    },
  );
  const client: Client = {
    fetchAgent,
    botResponsibilities: botsResponsibilities,
    getLastServerInfoMessage: () => ({ features }),
  };
  const runtime = { client, online: true, clientGeneration: 1, connectionEpoch: 1 };
  environment.runtimes.set(chat.serverId!, runtime);
  environment.sessions[chat.serverId!] = {
    serverInfo: { features },
    agents: new Map([[agent.id, agent]]),
    agentDetails: new Map(),
  };
  return {
    agent,
    features,
    runtime,
    client,
    fetchAgent,
    botResponsibilities: botsResponsibilities,
    records,
    loseNextCreateResponse: () => {
      loseCreateResponse = true;
    },
  };
}

async function mount(chat = chatA) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const actions = {
    onClose: vi.fn(),
    openConversation: vi.fn(async (_chat: DotChat, _current: () => boolean) => {}),
    openConnections: vi.fn(),
    openSchedules: vi.fn(),
  };
  let selectedCurrent = true;
  let props: ComponentProps<typeof BotsResponsibilityManagement> = {
    ...actions,
    chat,
    visible: true,
    current: () => selectedCurrent,
  };
  const render = async (patch: Partial<typeof props> = {}) => {
    props = { ...props, ...patch };
    await act(async () => renderSettled(root, <BotsResponsibilityManagement {...props} />));
  };
  await render();
  fixtureCleanups.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return {
    container,
    render,
    actions,
    setCurrent: (value: boolean) => {
      selectedCurrent = value;
    },
  };
}

async function prepareSave() {
  await page
    .getByRole("textbox", { name: "Responsibility name", exact: true })
    .fill("Reviewed responsibility");
  await page
    .getByRole("textbox", { name: "Outcome to keep on track", exact: true })
    .fill("Keep the exact selected work on track");
  await page
    .getByRole("textbox", { name: "When to send an update", exact: true })
    .fill("Report a meaningful change or required decision");
  await page
    .getByRole("textbox", { name: "Next check", exact: true })
    .fill(new Date(Date.now() + 3600_000).toISOString());
  await page.getByRole("button", { name: "Limits and sources", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Budget expiry", exact: true })
    .fill(new Date(Date.now() + 7200_000).toISOString());
  await page.getByRole("button", { name: "Review responsibility", exact: true }).click();
}

test.each([360, 1200])(
  "task management groups real states and preserves drafts and detail access at %ipx",
  async (width) => {
    await page.viewport(width, 1100);
    const a = host(chatA, "canonical-model-A");
    const mounted = await mount();
    mounted.container.style.cssText =
      "height:100vh;overflow:auto;padding:16px;box-sizing:border-box;background:#fff";
    const input = page.getByRole("textbox", { name: "Responsibility name", exact: true });
    await expect.element(input).toBeVisible();
    await expect.element(page.getByText("Give this bot a task", { exact: true })).toBeVisible();
    mounted.container.scrollTop = 0;
    await page.screenshot({
      element: mounted.container,
      path: `../../../../../../../output/bot-tasks-redesign-20261107/manage-empty-${width}-light.png`,
    });
    await input.fill("Retain this unsaved task");
    const target = {
      dotId: chatA.dotId,
      serverId: chatA.serverId!,
      workspaceId: chatA.workspaceId!,
      agentId: chatA.agentId!,
    };
    a.records.push(
      taskRecord({
        id: "scheduled",
        target,
        name: "Scheduled research",
        provider: "claude",
        model: "canonical-model-A",
      }),
    );
    await page.getByRole("button", { name: "Refresh tasks", exact: true }).click();
    await expect.element(page.getByText("Scheduled · 1", { exact: true })).toBeVisible();
    mounted.container.scrollTop = 0;
    await page.screenshot({
      element: mounted.container,
      path: `../../../../../../../output/bot-tasks-redesign-20261107/manage-one-${width}-light.png`,
    });
    for (const [id, status, desiredState] of [
      ["completed", "complete", "complete"],
      ["paused", "paused", "paused"],
      ["running", "working", "active"],
      ["attention", "blocked", "active"],
    ] as const)
      a.records.push(
        taskRecord({
          id,
          target,
          status,
          desiredState,
          provider: "claude",
          model: "canonical-model-A",
          name: `${id}: A long task title that remains readable on narrow phones while leaving room for its action menu`,
        }),
      );
    await page.getByRole("button", { name: "Refresh tasks", exact: true }).click();
    await expect.element(page.getByText("Needs attention · 1", { exact: true })).toBeVisible();
    const ids = [...mounted.container.querySelectorAll('[data-testid^="bot-responsibility-"]')].map(
      (node) => node.getAttribute("data-testid"),
    );
    expect(ids.filter((id) => id !== "bot-responsibility-form")).toEqual([
      "bot-responsibility-attention",
      "bot-responsibility-running",
      "bot-responsibility-scheduled",
      "bot-responsibility-paused",
      "bot-responsibility-completed",
    ]);
    await expect.element(input).toHaveValue("Retain this unsaved task");
    await page
      .getByTestId("bot-responsibility-scheduled")
      .getByRole("button", { name: "Task details", exact: true })
      .click();
    await expect
      .element(
        page.getByText("Last successful coverage: No successful source coverage recorded", {
          exact: true,
        }),
      )
      .toBeVisible();
    await page
      .getByTestId("bot-responsibility-scheduled")
      .getByRole("button", { name: "Hide task details", exact: true })
      .click();
    await page.getByRole("button", { name: "Task options", exact: true }).click();
    await page.getByRole("menuitem", { name: "Advanced schedules", exact: true }).click();
    expect(mounted.actions.openSchedules).toHaveBeenCalledWith(chatA);
    await expect.element(input).toHaveValue("Retain this unsaved task");
    await page.getByRole("button", { name: "Hide task form", exact: true }).click();
    await page.getByRole("button", { name: "Add a task", exact: true }).click();
    await expect.element(input).toHaveValue("Retain this unsaved task");
    await page.getByRole("button", { name: "Hide task form", exact: true }).click();
    expect(mounted.container.scrollWidth).toBeLessThanOrEqual(width);
    mounted.container.scrollTop = 0;
    await page.screenshot({
      element: mounted.container,
      path: `../../../../../../../output/bot-tasks-redesign-20261107/manage-many-${width}-light.png`,
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    expect(mounted.actions.onClose).toHaveBeenCalledOnce();
  },
);

test("inspects the selected host's canonical model and routes saves/navigation to that exact saved chat", async () => {
  const a = host(chatA, "canonical-model-A");
  const b = host(chatB, "canonical-model-B");
  const mounted = await mount(chatB);
  await prepareSave();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await expect.element(page.getByText("Responsibility saved", { exact: true })).toBeVisible();
  expect(mounted.container.textContent).toContain("Test computer B");
  expect(a.fetchAgent).not.toHaveBeenCalled();
  expect(a.botResponsibilities).not.toHaveBeenCalled();
  expect(b.fetchAgent).toHaveBeenCalledWith({ agentId: chatB.agentId, timeout: 10_000 });
  expect(
    b.botResponsibilities.mock.calls.find(([request]) => request.action === "create")![0],
  ).toMatchObject({
    target: {
      dotId: chatB.dotId,
      serverId: chatB.serverId,
      workspaceId: chatB.workspaceId,
      agentId: chatB.agentId,
    },
    expectedProvider: "claude",
    expectedModel: "canonical-model-B",
  });
  await page.getByRole("button", { name: "Task options", exact: true }).click();
  await page.getByRole("menuitem", { name: "Open full workspace", exact: true }).click();
  expect(mounted.actions.openConversation).toHaveBeenCalledWith(chatB, expect.any(Function));
});

test("a late canonical inspection from a previous host cannot mount its panel or issue its snapshot", async () => {
  const a = host(chatA, "PRIVATE-OLD-MODEL");
  const b = host(chatB, "canonical-model-B");
  let finish!: (value: { agent: AgentObservation }) => void;
  a.fetchAgent.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const mounted = await mount(chatA);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await mounted.render({ chat: chatB });
  await expect
    .element(page.getByRole("textbox", { name: "Responsibility name", exact: true }))
    .toBeVisible();
  await act(async () => finish({ agent: a.agent }));
  expect(mounted.container.textContent).not.toContain("PRIVATE-OLD-MODEL");
  expect(a.botResponsibilities).not.toHaveBeenCalled();
  expect(b.botResponsibilities).toHaveBeenCalledWith(
    expect.objectContaining({
      action: "control_snapshot",
      target: expect.objectContaining({ serverId: chatB.serverId }),
    }),
  );
});

test("reopening the same route discards a held inspection from its earlier visibility generation", async () => {
  const a = host(chatA, "current-model");
  let finish!: (value: { agent: AgentObservation }) => void;
  a.fetchAgent.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const mounted = await mount();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  await mounted.render({ visible: false });
  await mounted.render({ visible: true });
  await expect
    .element(page.getByRole("textbox", { name: "Responsibility name", exact: true }))
    .toBeVisible();
  await act(async () => finish({ agent: { ...a.agent, model: "PRIVATE-OLD-INSPECTION" } }));
  expect(mounted.container.textContent).not.toContain("PRIVATE-OLD-INSPECTION");
  expect(
    a.botResponsibilities.mock.calls.filter(([request]) => request.action === "control_snapshot"),
  ).toHaveLength(1);
});

test("saved-link replacement during confirmation prevents dispatch through the real composition guard", async () => {
  const a = host(chatA, "canonical-model-A");
  let finish!: (value: boolean) => void;
  environment.confirm.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await mount();
  await prepareSave();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  environment.chats = [{ ...chatA, workspaceId: "replacement-workspace" }, chatB];
  await act(async () => finish(true));
  expect(a.botResponsibilities.mock.calls.some(([request]) => request.action === "create")).toBe(
    false,
  );
});

test("lost dispatch acknowledgement survives composition unmount/reinspection without creating a replacement", async () => {
  const a = host(chatA, "canonical-model-A");
  a.loseNextCreateResponse();
  const mounted = await mount();
  await prepareSave();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await expect
    .element(page.getByText("Inspect the original request", { exact: true }))
    .toBeVisible();
  await vi.waitFor(() => {
    expect(
      a.botResponsibilities.mock.calls.filter(([request]) => request.action === "create"),
    ).toHaveLength(1);
  });
  const scope = JSON.stringify([chatA.dotId, chatA.serverId, chatA.workspaceId, chatA.agentId]);
  const raw = environment.saved.get(
    "amble-bot-responsibility-draft-v1:" + encodeURIComponent(scope),
  );
  expect(raw).toBeDefined();
  const journal = JSON.parse(raw!);
  expect(journal.pending.request).toMatchObject({ action: "create", requestId: "1" });
  await mounted.render({ visible: false });
  await mounted.render({ visible: true });
  await expect.element(page.getByText("Original request confirmed", { exact: true })).toBeVisible();
  expect(a.records).toHaveLength(1);
  expect(
    a.botResponsibilities.mock.calls.filter(([request]) => request.action === "create"),
  ).toHaveLength(1);
  expect(
    a.botResponsibilities.mock.calls.find(([request]) => request.action === "recover")![0],
  ).toMatchObject({ requestId: "1", expectedDigest: journal.pending.digest });
});

test("a foreign or archived canonical inspection never exposes responsibility data", async () => {
  const a = host(chatA, "canonical-model-A");
  a.fetchAgent.mockResolvedValue({
    agent: { ...a.agent, workspaceId: "foreign-workspace", archivedAt: new Date().toISOString() },
  });
  const mounted = await mount();
  await vi.waitFor(() =>
    expect(mounted.container.textContent).toContain("BOT_RESPONSIBILITY_TARGET_UNAVAILABLE"),
  );
  expect(a.botResponsibilities).not.toHaveBeenCalled();
  expect(mounted.container.querySelector('[aria-label="Responsibility name"]')).toBeNull();
});

test("an older host receives no new RPC and shows update guidance for its existing selected conversation", async () => {
  const a = host(chatA, "canonical-model-A", false);
  const mounted = await mount();
  expect(a.fetchAgent).not.toHaveBeenCalled();
  expect(a.botResponsibilities).not.toHaveBeenCalled();
  expect(mounted.container.textContent).toContain(
    "Quit and relaunch Amble on Test computer A to finish the update.",
  );
  expect(mounted.container.textContent).not.toContain("Choose an existing Bots conversation");
});

test("an initially offline execution computer is identified without treating its selected conversation as missing", async () => {
  const a = host(chatA, "canonical-model-A");
  a.runtime.online = false;
  const mounted = await mount();
  expect(a.fetchAgent).not.toHaveBeenCalled();
  expect(a.botResponsibilities).not.toHaveBeenCalled();
  expect(mounted.container.textContent).toMatch(/offline/i);
  expect(mounted.container.textContent).toContain("Test computer A");
  expect(mounted.container.textContent).not.toContain(chatA.serverId);
  expect(mounted.container.textContent).not.toContain("Choose an existing Bots conversation");
});

test("a missing canonical cache still uses the freshly inspected model for exact expected-model admission", async () => {
  const a = host(chatA, "fresh-host-model");
  environment.sessions[chatA.serverId!].agents.clear();
  await mount();
  await prepareSave();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await expect.element(page.getByText("Responsibility saved", { exact: true })).toBeVisible();
  expect(
    a.botResponsibilities.mock.calls.find(([request]) => request.action === "create")![0],
  ).toMatchObject({ expectedModel: "fresh-host-model" });
});

test("a canonical model replacement during confirmation is caught synchronously before dispatch", async () => {
  const a = host(chatA, "original-model");
  let finish!: (value: boolean) => void;
  environment.confirm.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await mount();
  await prepareSave();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  environment.sessions[chatA.serverId!].agents.set(a.agent.id, {
    ...a.agent,
    model: "replacement-model",
  });
  await act(async () => finish(true));
  expect(a.botResponsibilities.mock.calls.some(([request]) => request.action === "create")).toBe(
    false,
  );
});

test("a same-client transport epoch replacement during confirmation does not dispatch on the new connection", async () => {
  const a = host(chatA, "original-model");
  let finish!: (value: boolean) => void;
  environment.confirm.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await mount();
  await prepareSave();
  await page.getByRole("button", { name: "Save responsibility", exact: true }).click();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  environment.runtimes.set(chatA.serverId!, {
    ...a.runtime,
    connectionEpoch: a.runtime.connectionEpoch + 1,
  });
  await act(async () => finish(true));
  expect(a.botResponsibilities.mock.calls.some(([request]) => request.action === "create")).toBe(
    false,
  );
});

test("workspace navigation receives a scope fence that cannot revive after a held save and same-route reopen", async () => {
  host(chatA, "canonical-model-A");
  const mounted = await mount();
  const navigated = vi.fn();
  let finish!: () => void;
  mounted.actions.openConversation.mockImplementationOnce(async (selected, current) => {
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    if (current()) navigated(selected);
  });
  await page.getByRole("button", { name: "Task options", exact: true }).click();
  await page.getByRole("menuitem", { name: "Open full workspace", exact: true }).click();
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  const current = mounted.actions.openConversation.mock.calls[0][1];
  expect(current()).toBe(true);
  await mounted.render({ visible: false });
  await mounted.render({ visible: true });
  expect(current()).toBe(false);
  await act(async () => finish());
  expect(navigated).not.toHaveBeenCalled();
});

test("running responsibilities admit exact-stop only through the scoped existing owner with one confirmation", async () => {
  const a = host(chatA, "canonical-model-A");
  await a.botResponsibilities({
    action: "create",
    requestId: "1",
    target: {
      dotId: chatA.dotId,
      serverId: chatA.serverId!,
      workspaceId: chatA.workspaceId!,
      agentId: chatA.agentId!,
    },
    expectedProvider: "claude",
    expectedModel: a.agent.model,
    name: "Already running responsibility",
    objective: "Existing reviewed work",
    updateCriteria: "Required decisions",
    sourceCeiling: [],
    nextWakeAt: new Date(Date.now() + 3600_000).toISOString(),
    budget: { maxWakes: 2, expiresAt: new Date(Date.now() + 7200_000).toISOString() },
  });
  a.records[0] = {
    ...a.records[0],
    status: "working",
    activeWake: {
      id: "wake",
      revision: 1,
      scheduleId: "canonical-schedule",
      runId: "captured-run",
      phase: "admitted",
    },
  };
  a.botResponsibilities.mockClear();
  environment.exactStop.mockImplementationOnce(async (input) => {
    expect(input.client).toBe(a.client);
    expect(input.isCurrent()).toBe(true);
    expect(input).toMatchObject({
      target: {
        dotId: chatA.dotId,
        draftId: chatA.draftId,
        serverId: chatA.serverId,
        agentId: chatA.agentId,
        workspaceId: chatA.workspaceId,
      },
      scheduleId: "canonical-schedule",
      runId: "captured-run",
    });
    await input.confirm({
      title: "Stop this run?",
      message: "Exact existing-owner review",
      confirmLabel: "Stop this run",
      destructive: true,
    });
    return { kind: "not_requested" };
  });
  const mounted = await mount();
  await page.getByRole("button", { name: /^Task actions:/ }).click();
  await page.getByRole("menuitem", { name: "Stop this exact run", exact: true }).click();
  await vi.waitFor(() => expect(environment.exactStop).toHaveBeenCalledTimes(1));
  expect(environment.confirm).toHaveBeenCalledTimes(1);
  expect(
    a.botResponsibilities.mock.calls.some(
      ([request]) => !["snapshot", "control_snapshot"].includes(request.action),
    ),
  ).toBe(false);
  const scope = environment.exactStop.mock.calls[0][0].isCurrent;
  await mounted.render({ visible: false });
  await mounted.render({ visible: true });
  expect(scope()).toBe(false);
});

// Use the same settled presentation as the shared menu browser suite.
function renderSettled(root: Root, node: React.ReactNode) {
  root.render(
    <>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      {node}
    </>,
  );
}
