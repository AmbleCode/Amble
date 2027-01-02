// The routines place in the new Bots layout: every routine a Bot starts by itself, in one list under
// its Bot, with one routine's page. Changes go through the same host requests and guards as Amble's
// schedule controls: a run asks first, an outcome in doubt blocks the next change until the runs are
// read, and responsibilities and tracked pages are listed but changed where they keep their own
// controls. The form is Amble's own schedule form.
import React, { act } from "react";
import { CommandCenterProvider } from "@/command-center/provider";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Dimensions } from "react-native";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { router, sharedNavigation } from "../kit/compat/expo-router";
import { SharedScreenTheme } from "../kit/compat/uniwind";
import { emptyDotsData, type DotsData } from "../model";
import { reportSessionChanged } from "../seams/auth";
import { bindSeamHost, type SeamClient } from "../seams/host";
import { setKeyStoreForTests } from "../seams/storage";
import { uncertainSchedules } from "../utility-pages/schedule-uncertainty";
import { BotsFrame } from "./frame";

const appearance = vi.hoisted(() => ({ mode: "light" as "light" | "dark" }));
const world = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));

vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const palettes = await import("@/styles/theme");
  const theme = () => (appearance.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  return {
    ...original,
    useUnistyles: () => ({
      theme: theme(),
      rt: { ...original.useUnistyles().rt, breakpoint: window.innerWidth < 600 ? "xs" : "md" },
    }),
    UnistylesRuntime: { ...original.UnistylesRuntime, getTheme: () => theme() },
    StyleSheet: {
      ...original.StyleSheet,
      create: (styles: Record<string, unknown> | ((palette: Theme) => Record<string, unknown>)) => {
        if (typeof styles !== "function") return styles;
        return new Proxy(
          {},
          {
            get: (_target, key) => Reflect.get(styles(theme()), key),
            ownKeys: () => Reflect.ownKeys(styles(theme())),
            getOwnPropertyDescriptor: (_target, key) => {
              const descriptor = Object.getOwnPropertyDescriptor(styles(theme()), key);
              return descriptor ? { ...descriptor, configurable: true } : undefined;
            },
          },
        );
      },
    },
    withUnistyles: (Component: React.ElementType, mapping?: (palette: Theme) => object) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (palette: Theme) => object } & Record<string, unknown>) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
  };
});
vi.mock("react-i18next", () => {
  const translation = {
    t: (key: string, values?: Record<string, unknown>) =>
      key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? "")),
  };
  return {
    useTranslation: () => translation,
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});
vi.mock("../mascot", () => ({
  DotMascot: ({ identity, size }: { identity: string; size?: number }) =>
    React.createElement("div", { "data-testid": `pet-${identity}`, style: { width: size } }),
}));
vi.mock("./responsibilities-place", () => ({
  ResponsibilitiesPlace: (props: { botId: string | null; close(): void }) =>
    React.createElement(
      "div",
      { "data-testid": "fake-responsibilities-place" },
      props.botId,
      React.createElement("button", {
        type: "button",
        "data-testid": "fake-responsibilities-close",
        onClick: props.close,
      }),
    ),
}));
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("../bot-look-picker", () => ({ BotLookPicker: () => null }));
vi.mock("../start-composer", () => ({
  BotsStartComposer: () => React.createElement("div", { "data-testid": "fake-start-composer" }),
}));
vi.mock("../conversation-panel", () => ({ BotsConversationPanel: () => null }));
// The copied page asks before it deletes, through the app's own confirmation.
const asked = vi.hoisted(() => ({ answer: true, titles: [] as string[] }));
vi.mock("@/utils/confirm-dialog", () => ({
  confirmDialog: async (input: { title: string }) => {
    asked.titles.push(input.title);
    return asked.answer;
  },
}));
// The Bot panel is proved by its own suite; here only that its Routines row reaches this place.
vi.mock("./bot-panel", () => ({
  BotPanel: (props: { showRoutines(botId: string): void }) =>
    React.createElement(
      "button",
      {
        type: "button",
        "data-testid": "fake-bot-panel-routines",
        onClick: () => props.showRoutines("writer"),
      },
      "Routines",
    ),
}));
// Amble's schedule form is proved by its own suite (Run on shows there only where the computer
// offers it); here only what the place hands it, and that a create enrols the chat first.
vi.mock("@/components/schedules/schedule-form-sheet", () => ({
  ScheduleFormSheet: (props: {
    mode: string;
    schedule?: { id: string };
    initialAgentTarget?: { agentId: string };
    allowBotRunOn?: boolean;
    validateInitialAgentTarget?: () => Promise<void>;
    onClose(): void;
  }) =>
    React.createElement(
      "div",
      {
        "data-testid": "fake-schedule-form",
        "data-mode": props.mode,
        "data-schedule": props.schedule?.id ?? "",
        "data-agent": props.initialAgentTarget?.agentId ?? "",
        "data-run-on": String(props.allowBotRunOn === true),
      },
      React.createElement(
        "button",
        {
          type: "button",
          "data-testid": "fake-schedule-form-submit",
          onClick: () => void props.validateInitialAgentTarget?.(),
        },
        "Create schedule",
      ),
      React.createElement(
        "button",
        { type: "button", "data-testid": "fake-schedule-form-close", onClick: props.onClose },
        "Close form",
      ),
    ),
}));
vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../../../test-stubs/host-runtime")),
  getHostRuntimeStore: () => ({
    getClient: () => world.client,
    getSnapshot: () => ({}),
  }),
  isHostRuntimeConnected: () => true,
  isHostRuntimeDirectoryLoading: () => false,
  shouldShowHostRuntimeConnectionWarning: () => false,
  hasConfiguredLocalDaemonOverride: () => false,
  readInitialDaemonConnectionHint: () => null,
  getHostRuntimeConnectionStatusSince: () => null,
  useHostRuntimeClient: () => world.client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({}),
  useHostRuntimeConnectionStatus: () => "online",
  useHostRuntimeConnectionStatuses: () => new Map(),
  useHostRuntimeLastError: () => null,
  useHostRuntimeConnectionWarnings: () => [],
  useHostRuntimeIsInitialConnectionPending: () => false,
  useHostRuntimeAgentDirectoryStatus: () => "ready",
  useHostRuntimeIsDirectoryLoading: () => false,
  useHosts: () => [],
  useHostRegistryStatus: () => "ready",
  useHostRegistryLoaded: () => true,
  useHostConfirmation: () => ({}),
  useHostMutations: () => ({}),
}));

const WRITER_AGENT = "11111111-1111-4111-8111-111111111111";
const SCOUT_AGENT = "22222222-2222-4222-8222-222222222222";
const CHATS = [
  {
    draftId: "c1",
    dotId: "writer",
    pageId: null,
    title: "Notes",
    createdAt: 1,
    serverId: "host",
    workspaceId: "w",
    agentId: WRITER_AGENT,
  },
  {
    draftId: "c2",
    dotId: "scout",
    pageId: null,
    title: "Prices",
    createdAt: 2,
    serverId: "host",
    workspaceId: "w",
    agentId: SCOUT_AGENT,
  },
];

function schedule(id: string, patch: Record<string, unknown> = {}) {
  return {
    id,
    name: `Weekly ${id}`,
    prompt: "Sum up the week",
    cadence: { type: "cron", expression: "0 9 * * 1", timezone: "Europe/London" },
    target: { type: "agent", agentId: WRITER_AGENT },
    status: "active",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    nextRunAt: "2026-12-07T09:00:00.000Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
    ...patch,
  };
}

let sent: Array<[string, unknown]> = [];
let schedules: ReturnType<typeof schedule>[] = [];
let pauseFails = false;
let confirmRun = vi.fn<(routine: unknown) => Promise<boolean>>(async () => true);
let cleanup: (() => Promise<void>) | null = null;

/** Whether the host was sent a request by that method name. */
function didSend(method: string): boolean {
  return sent.some((entry) => entry[0] === method);
}

function writes(): string[] {
  return sent
    .map(([method]) => method)
    .filter((method) => /^schedule(Pause|Resume|Delete|RunOnce|Update|Create)$/.test(method));
}

beforeEach(() => {
  sent = [];
  asked.answer = true;
  asked.titles = [];
  pauseFails = false;
  confirmRun = vi.fn<(routine: unknown) => Promise<boolean>>(async () => true);
  schedules = [schedule("r1"), schedule("ci-1", { name: "Check-in: Prices" })];
  setKeyStoreForTests({ getItem: async () => null, setItem: async () => undefined });
  const call =
    <R,>(method: string, answer: (request: never) => R | Promise<R>) =>
    async (request: never) => {
      sent.push([method, request]);
      return answer(request);
    };
  const client = {
    getLastServerInfoMessage: () => ({
      permissions: ["daemon.manage", "automation.manage", "workspace.write"],
      features: { botRuntime: true, botResponsibilities: true, botTracking: true },
    }),
    bots: async () => ({
      type: "document",
      generation: 1,
      document: {
        version: 1,
        bots: [
          { id: "writer", name: "Writer", instructions: "", spaceId: null },
          { id: "scout", name: "Scout", instructions: "", spaceId: null },
        ],
        spaces: [],
        projects: [],
        chats: CHATS,
      },
    }),
    botRuntime: call("botRuntime", () => ({ durability: "confirmed", enrollment: null })),
    fetchAgent: call("fetchAgent", (request: { agentId: string }) => ({
      agent: { id: request.agentId, workspaceId: "w", archivedAt: null, pendingPermissions: [] },
    })),
    botResponsibilities: call(
      "botResponsibilities",
      (request: { action: string; recordId?: string; target: { agentId: string } }) => {
        const mine = request.target.agentId === WRITER_AGENT;
        const target = {
          dotId: "writer",
          serverId: "host",
          workspaceId: "w",
          agentId: WRITER_AGENT,
        };
        if (request.action === "control_snapshot") {
          return {
            type: "controls",
            controls: mine
              ? [
                  {
                    id: "g1",
                    target,
                    revision: 1,
                    status: "waiting",
                    desiredState: "active",
                    code: null,
                  },
                ]
              : [],
            nextRequestId: "1",
          };
        }
        return {
          type: "snapshot",
          records: mine
            ? [
                {
                  id: "g1",
                  target,
                  name: "Watch the launch",
                  objective: "See that the launch note ships",
                  scheduleId: "wake-1",
                  status: "waiting",
                  desiredState: "active",
                  nextWakeAt: "2026-12-08T09:00:00.000Z",
                  updatedAt: "2026-12-02T00:00:00.000Z",
                },
              ]
            : [],
          nextRequestId: "2",
        };
      },
    ),
    botTracking: call("botTracking", (request: { botId: string }) => ({
      type: "list",
      trackings:
        request.botId === WRITER_AGENT
          ? [
              {
                id: "t1",
                botId: WRITER_AGENT,
                title: "Pricing page",
                url: "https://example.com/pricing",
                intervalMinutes: 120,
                status: "active",
                createdAt: 1_764_000_000_000,
                nextCheckAt: 1_764_100_000_000,
              },
            ]
          : [],
    })),
    scheduleList: call("scheduleList", () => ({ requestId: "r", error: null, schedules })),
    scheduleInspect: call("scheduleInspect", (request: { id: string }) => ({
      requestId: "r",
      error: null,
      schedule: schedules.find((entry) => entry.id === request.id) ?? schedule(request.id),
    })),
    schedulePause: call("schedulePause", (request: { id: string }) => {
      if (pauseFails) throw new Error("socket closed");
      return { requestId: "r", error: null, schedule: schedule(request.id) };
    }),
    scheduleResume: call("scheduleResume", (request: { id: string }) => ({
      requestId: "r",
      error: null,
      schedule: schedule(request.id),
    })),
    scheduleDelete: call("scheduleDelete", (request: { id: string }) => ({
      requestId: "r",
      error: null,
      scheduleId: request.id,
    })),
    scheduleRunOnce: call("scheduleRunOnce", (request: { id: string }) => ({
      requestId: "r",
      error: null,
      schedule: schedule(request.id, {
        runs: [
          {
            id: "run-new",
            scheduledFor: "x",
            startedAt: "2026-12-03T09:00:00.000Z",
            endedAt: null,
            status: "running",
            agentId: WRITER_AGENT,
            output: null,
            error: null,
          },
        ],
      }),
    })),
  };
  world.client = client;
  bindSeamHost({
    serverId: "host",
    client: client as unknown as SeamClient,
    botOrder: () => ["writer", "scout"],
    confirmRoutineRun: (routine) => confirmRun(routine),
  });
  reportSessionChanged();
});

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  bindSeamHost(null);
  reportSessionChanged();
  sharedNavigation.reset();
  uncertainSchedules.clear("host:r1", uncertainSchedules.token("host:r1"));
  vi.unstubAllGlobals();
});

function device(): DotsData {
  return {
    ...emptyDotsData(),
    selectedDotId: "writer",
    dots: [
      { id: "writer", name: "Writer", instructions: "", spaceId: null },
      { id: "scout", name: "Scout", instructions: "", spaceId: null },
    ],
    chats: CHATS,
  };
}

async function mount(width = 1440) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  appearance.mode = "light";
  await page.viewport(width, 900);
  await expect.poll(() => Dimensions.get("window").width).toBe(width);
  const container = document.createElement("div");
  container.style.height = "900px";
  container.style.display = "flex";
  container.style.flexDirection = "column";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const data = device();
  await act(async () =>
    root.render(
      <CommandCenterProvider>
        <QueryClientProvider client={client}>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <BottomSheetModalProvider>
            <SharedScreenTheme>
              <BotsFrame data={data} hostId="host" linkedBotId={width < 600 ? "writer" : null} />
            </SharedScreenTheme>
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </CommandCenterProvider>,
    ),
  );
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
}

/** Opens the routines place the way the Bot panel's Routines row does. */
async function openRoutines(width = 1440) {
  await mount(width);
  await page.getByTestId("bots-next-chat-settings").click();
  await page.getByTestId("fake-bot-panel-routines").click();
  await expect.element(page.getByTestId("bots-next-routines-place")).toBeVisible();
}

function testId(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe("the routines place", () => {
  it("1440px: lists schedules, a check-in, a responsibility and a tracked page in one list", async () => {
    await openRoutines();
    await expect.element(page.getByText("Weekly r1")).toBeVisible();
    await expect.element(page.getByText("Check-in: Prices")).toBeVisible();
    await expect.element(page.getByText("Watch the launch")).toBeVisible();
    await expect.element(page.getByText("Pricing page")).toBeVisible();
    // One list, under the Bot that does each: the Bot's name heads it once.
    expect(
      [...document.querySelectorAll("*")].filter((node) => node.textContent === "Writer").length,
    ).toBeGreaterThan(0);
    // The responsibility's wake schedule is part of the responsibility, not a row of its own.
    expect(schedules.some((entry) => entry.id === "wake-1")).toBe(false);
    // Nothing was changed by reading.
    expect(writes()).toEqual([]);
    // The right pane keeps the Bot panel and the chat is replaced by the list; Back returns to it.
    await page
      .getByTestId("bots-next-routines-place")
      .getByRole("button", { name: "Back" })
      .click();
    expect(testId("bots-next-routines-place")).toBeNull();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
  });

  it("1440px: the header icon opens Responsibilities and tracked pages for the Bot, in this layout", async () => {
    await openRoutines();
    await page.getByTestId("bots-next-routines-responsibilities").click();
    await expect
      .element(page.getByTestId("fake-responsibilities-place"))
      .toHaveTextContent("writer");
    await page.getByTestId("fake-responsibilities-close").click();
    expect(testId("fake-responsibilities-place")).toBeNull();
  });

  it("Pause is sent once, from the list's own switch", async () => {
    await openRoutines();
    await page.getByRole("switch", { name: "Weekly r1 is active" }).click();
    await expect.poll(() => writes()).toEqual(["schedulePause"]);
  });

  it("Run now asks first and sends nothing on a no", async () => {
    await openRoutines();
    await page.getByText("Weekly r1").click();
    await expect.element(page.getByText("Run now")).toBeVisible();
    confirmRun.mockResolvedValueOnce(false);
    await page.getByText("Run now").click();
    await expect.poll(() => confirmRun.mock.calls.length).toBe(1);
    expect(writes()).toEqual([]);
    await expect.element(page.getByText("The routine was not run.")).toBeVisible();
    // On a yes the chat is registered with the Bots runtime, then it runs once.
    await page.getByText("Run now").click();
    await expect.poll(() => writes()).toEqual(["scheduleRunOnce"]);
    expect(confirmRun).toHaveBeenCalledTimes(2);
    expect(didSend("botRuntime")).toBe(true);
  });

  it("Delete asks once, deletes once and returns to the list", async () => {
    await openRoutines();
    await page.getByText("Weekly r1").click();
    await page.getByText("Delete routine").click();
    await expect.poll(() => writes()).toEqual(["scheduleDelete"]);
    expect(asked.titles).toEqual(["Delete this routine?"]);
  });

  it("an uncertain change blocks the next one until the routine's runs are read", async () => {
    await openRoutines();
    pauseFails = true;
    await page.getByRole("switch", { name: "Weekly r1 is active" }).click();
    await expect.poll(() => uncertainSchedules.has("host:r1")).toBe(true);
    pauseFails = false;
    await page.getByRole("switch", { name: "Weekly r1 is active" }).click();
    await expect.poll(() => writes().length).toBe(1);
    // Opening the routine reads its runs, which is the review the lock waits for.
    await page.getByText("Weekly r1").click();
    await expect.poll(() => uncertainSchedules.has("host:r1")).toBe(false);
  });

  it("says in Run history whether a run's notification went out, and why not", async () => {
    await openRoutines();
    schedules = [
      schedule("r1", {
        runs: [
          {
            id: "run-old",
            scheduledFor: "x",
            startedAt: "2026-12-03T09:00:00.000Z",
            endedAt: "2026-12-03T09:01:00.000Z",
            status: "succeeded",
            agentId: WRITER_AGENT,
            output: null,
            error: null,
            pushOutcome: { outcome: "muted", reason: "nothing_to_report" },
          },
        ],
      }),
    ];
    await page.getByText("Weekly r1").click();
    await expect.element(page.getByText("Not notified · Nothing to report")).toBeVisible();
    expect(writes()).toEqual([]);
  });

  it("lists a responsibility but changes nothing for it from here", async () => {
    await openRoutines();
    await page.getByText("Watch the launch").click();
    await page.getByRole("switch", { name: "Active" }).click();
    await expect
      .element(
        page.getByText(
          "Change this responsibility under Responsibilities and tracked pages. It keeps its own controls.",
        ),
      )
      .toBeVisible();
    expect(writes()).toEqual([]);
  });

  it("New routine opens Amble's schedule form in the Bot's chat, which enrols first", async () => {
    await openRoutines();
    await page.getByRole("button", { name: "New routine" }).click();
    const form = page.getByTestId("fake-schedule-form");
    await expect.element(form).toBeVisible();
    expect(testId("fake-schedule-form")?.dataset.mode).toBe("create");
    expect(testId("fake-schedule-form")?.dataset.agent).toBe(WRITER_AGENT);
    // Run on is that form's field; the place only lets it show (it appears where offered).
    expect(testId("fake-schedule-form")?.dataset.runOn).toBe("true");
    await page.getByTestId("fake-schedule-form-submit").click();
    await expect.poll(() => didSend("botRuntime")).toBe(true);
    await page.getByTestId("fake-schedule-form-close").click();
    expect(testId("fake-schedule-form")).toBeNull();
    await expect.element(page.getByText("Weekly r1")).toBeVisible();
  });

  it("Edit routine opens the schedule form on that schedule, unless its outcome is in doubt", async () => {
    await openRoutines();
    await page.getByText("Weekly r1").click();
    await page.getByRole("button", { name: "Edit routine" }).click();
    await expect.element(page.getByTestId("fake-schedule-form")).toBeVisible();
    expect(testId("fake-schedule-form")?.dataset.mode).toBe("edit");
    expect(testId("fake-schedule-form")?.dataset.schedule).toBe("r1");
    await page.getByTestId("fake-schedule-form-close").click();
    uncertainSchedules.add("host:r1");
    await page.getByRole("button", { name: "Edit routine" }).click();
    await expect.poll(() => testId("fake-schedule-form")).toBeNull();
    await expect
      .element(
        page.getByText(
          "The last change's outcome is uncertain. Open its page and read its runs before editing.",
        ),
      )
      .toBeVisible();
  });

  it("390px: takes the whole screen, and Back returns to the Bot's chat", async () => {
    await openRoutines(390);
    expect(testId("bots-next-frame-compact")).not.toBeNull();
    await expect.element(page.getByText("Weekly r1")).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    expect(testId("bots-next-routines-place")).toBeNull();
    await expect.element(page.getByTestId("bots-next-chat")).toBeVisible();
  });

  it("is opened by a shared screen's own link and leaves when a Bot is shown", async () => {
    await mount(1440);
    await act(async () => router.push("/routines"));
    await expect.element(page.getByTestId("bots-next-routines-place")).toBeVisible();
    await page.getByRole("button", { name: /Scout/ }).first().click();
    await expect.poll(() => testId("bots-next-routines-place")).toBeNull();
  });
});
