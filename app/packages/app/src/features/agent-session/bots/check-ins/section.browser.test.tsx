/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the section with fresh props per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { Dot, DotChat } from "../model";
import { CheckInsSection, useCheckIns } from "./index";

vi.mock("react-i18next", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    (typeof values?.defaultValue === "string" ? values.defaultValue : key).replace(
      /\{\{(\w+)\}\}/g,
      (_match, name: string) => String(values?.[name] ?? name),
    );
  return {
    useTranslation: () => ({ t }),
    initReactI18next: { type: "3rdParty", init: () => undefined },
  };
});

const AGENT = "11111111-1111-4111-8111-111111111111";
interface HostState {
  schedules: ScheduleSummary[];
  logs: Record<string, ScheduleRun[]>;
  listError: string | null;
  runError: string | null;
  createError: string | null;
}
const host = vi.hoisted(() => ({
  state: {
    schedules: [],
    logs: {},
    listError: null,
    runError: null,
    createError: null,
  } as HostState,
  calls: [] as Array<[string, unknown]>,
}));
const client = vi.hoisted(() => {
  const record = (name: string, arg?: unknown) => host.calls.push([name, arg]);
  return {
    scheduleList: async () => {
      record("list");
      return { schedules: host.state.schedules, error: host.state.listError };
    },
    scheduleLogs: async (arg: { id: string }) => {
      record("logs", arg);
      return { runs: host.state.logs[arg.id] ?? [], error: null };
    },
    scheduleCreate: async (arg: { name: string; cadence: unknown; target: unknown }) => {
      record("create", arg);
      if (host.state.createError) return { schedule: null, error: host.state.createError };
      const created = {
        id: `s${host.state.schedules.length + 1}`,
        name: arg.name,
        prompt: "p",
        cadence: arg.cadence,
        target: arg.target,
        status: "active",
        createdAt: "2026-11-22T08:00:00.000Z",
        updatedAt: "2026-11-22T08:00:00.000Z",
        nextRunAt: "2026-11-22T10:00:00.000Z",
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
      } as ScheduleSummary;
      host.state.schedules = [...host.state.schedules, created];
      return { schedule: created, error: null };
    },
    schedulePause: async (arg: { id: string }) => {
      record("pause", arg);
      host.state.schedules = host.state.schedules.map((s) =>
        s.id === arg.id ? { ...s, status: "paused", nextRunAt: null } : s,
      );
      return { schedule: null, error: null };
    },
    scheduleResume: async (arg: { id: string }) => {
      record("resume", arg);
      host.state.schedules = host.state.schedules.map((s) =>
        s.id === arg.id ? { ...s, status: "active" } : s,
      );
      return { schedule: null, error: null };
    },
    scheduleDelete: async (arg: { id: string }) => {
      record("delete", arg);
      host.state.schedules = host.state.schedules.filter((s) => s.id !== arg.id);
      return { error: null };
    },
    scheduleRunOnce: async (arg: { id: string }) => {
      record("run-once", arg);
      if (host.state.runError) return { schedule: null, error: host.state.runError };
      host.state.logs[arg.id] = [
        {
          id: "run-1",
          scheduledFor: "2026-11-22T09:00:00.000Z",
          startedAt: "2026-11-22T09:00:00.000Z",
          endedAt: "2026-11-22T09:00:30.000Z",
          status: "succeeded",
          agentId: AGENT,
          output: "Looked at the brief. No changes since yesterday. Nothing for you to do.",
          error: null,
        },
      ];
      return { schedule: null, error: null };
    },
  };
});
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => true,
  getHostRuntimeStore: () => ({ getClient: () => client, getSnapshot: () => ({}) }),
  isHostRuntimeConnected: () => true,
}));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/utils/device-timezone", () => ({ getDeviceTimeZone: () => "UTC" }));
vi.mock("../amble-workflows/target", () => ({
  botsConversationTarget: () => ({ agentId: AGENT, dotId: "bot" }),
  validateBotsConversationTarget: async () => client,
}));
vi.mock("../amble-workflows/schedule-enrollment", () => ({
  prepareBotsSchedule: async () => undefined,
}));

const dot: Dot = { id: "bot", name: "Scout", instructions: "", spaceId: null };
const chat = {
  draftId: "current",
  dotId: "bot",
  pageId: null,
  title: "Current chat",
  createdAt: 3,
  serverId: "host",
  workspaceId: "work",
  agentId: AGENT,
} as DotChat;
const onManage = vi.fn();
const onOpenTasks = vi.fn();

function Harness() {
  const model = useCheckIns({ serverId: "host", agentId: AGENT, active: true, chat, dot });
  return <CheckInsSection model={model} onManage={onManage} onOpenTasks={onOpenTasks} />;
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
async function mount(width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Harness />));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
function reset(patch: Partial<HostState> = {}) {
  host.state = {
    schedules: [],
    logs: {},
    listError: null,
    runError: null,
    createError: null,
    ...patch,
  };
  host.calls.length = 0;
}
const existing = (over: Partial<ScheduleSummary> = {}): ScheduleSummary => ({
  id: "s0",
  name: "Check-in: Launch brief in Notion",
  prompt: "p",
  cadence: { type: "cron", expression: "0 * * * *", timezone: "UTC" },
  target: { type: "agent", agentId: AGENT },
  status: "active",
  createdAt: "2026-11-22T00:00:00.000Z",
  updatedAt: "2026-11-22T00:00:00.000Z",
  nextRunAt: "2026-11-22T10:00:00.000Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
  ...over,
});
const text = (container: HTMLElement) => container.textContent ?? "";
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const calls = (name: string) => host.calls.filter(([call]) => call === name);
async function shot(name: string, width: number) {
  const dir = import.meta.env.VITE_AMBLE_PANE_SHOTS as string | undefined;
  if (!dir) return;
  await page.viewport(width, 900);
  await page.screenshot({ path: `${dir}/${name}.png` });
}
const WIDTHS = [1440, 390] as const;

test.each(WIDTHS)("empty list says so and offers New check-in at %ipx", async (width) => {
  reset();
  const container = await mount(width);
  await expect.element(page.getByRole("button", { name: "New check-in" })).toBeVisible();
  expect(text(container)).toContain("No check-ins yet.");
  expect(calls("create")).toHaveLength(0);
  noOverflow(container);
  await shot(`check-ins-empty-${width}`, width);
});

test.each(WIDTHS)("the form asks When to check in before anything else at %ipx", async (width) => {
  reset();
  const container = await mount(width);
  await page.getByRole("button", { name: "New check-in" }).click();
  const form = container.querySelector('[data-testid="bot-check-in-form"]');
  const when = form?.querySelector('[data-testid="bot-check-in-trigger-button"]');
  const subject = form?.querySelector('[aria-label="What to check on"]');
  expect(when).toBeTruthy();
  expect(subject).toBeTruthy();
  // The choice of When changes which fields follow, so it leads the form.
  expect(when!.compareDocumentPosition(subject!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  noOverflow(container);
});

test.each(WIDTHS)(
  "a scheduled check-in needs a chosen cadence and is saved as a look-only schedule at %ipx",
  async (width) => {
    reset();
    const container = await mount(width);
    await page.getByRole("button", { name: "New check-in" }).click();
    await userEvent.fill(page.getByLabelText("What to check on"), "Launch brief in Notion");
    await page.getByTestId("bot-check-in-trigger-button").click();
    await page.getByText("On a schedule", { exact: true }).click();
    // No default cadence: saving is refused until one is chosen, and nothing reaches the host.
    await page.getByRole("button", { name: "Save check-in" }).click();
    expect(text(container)).toContain("Choose how often.");
    expect(calls("create")).toHaveLength(0);
    await page.getByTestId("bot-check-in-cadence-button").click();
    await page.getByText("Every hour", { exact: true }).click();
    await page.getByRole("button", { name: "Save check-in" }).click();
    await expect.element(page.getByTestId("bot-check-in-s1")).toBeVisible();
    const [, sent] = calls("create")[0] as [string, Record<string, unknown>];
    expect(sent).toMatchObject({
      name: "Check-in: Launch brief in Notion",
      taskMode: "ask",
      cadence: { type: "cron", expression: "0 * * * *" },
      target: { type: "agent", agentId: AGENT },
    });
    expect(String(sent.prompt)).toContain("Look only.");
    expect(calls("pause")).toHaveLength(0);
    // The host recorded no run, so the card claims none.
    expect(text(container)).toContain("Nothing has run yet.");
    expect(text(container)).not.toMatch(/finished|failed/i);
    noOverflow(container);
    await shot(`check-ins-created-${width}`, width);
  },
);

test.each(WIDTHS)(
  "a manual check-in is saved paused and shows only what the host recorded at %ipx",
  async (width) => {
    reset();
    const container = await mount(width);
    await page.getByRole("button", { name: "New check-in" }).click();
    await userEvent.fill(page.getByLabelText("What to check on"), "Your inbox");
    await page.getByTestId("bot-check-in-trigger-button").click();
    await page.getByText("Only when I ask", { exact: true }).click();
    await page.getByRole("button", { name: "Save check-in" }).click();
    await expect.element(page.getByTestId("bot-check-in-s1")).toBeVisible();
    expect(calls("create")).toHaveLength(1);
    expect(calls("pause")).toHaveLength(1);
    expect(text(container)).toContain("Only when you ask");
    expect(text(container)).toContain("Nothing has run yet.");
    expect(page.getByRole("button", { name: "Pause" }).query()).toBeNull();
    await page.getByRole("button", { name: "Check in now" }).click();
    await expect.element(page.getByText(/Last finished/)).toBeVisible();
    expect(calls("run-once")).toHaveLength(1);
    expect(text(container)).toContain("No changes since yesterday.");
    noOverflow(container);
  },
);

test.each(WIDTHS)("a source trigger is sent to Tasks and saves nothing at %ipx", async (width) => {
  reset();
  const container = await mount(width);
  await page.getByRole("button", { name: "New check-in" }).click();
  await page.getByTestId("bot-check-in-trigger-button").click();
  await page.getByText("When something changes", { exact: true }).click();
  expect(text(container)).toContain("set up under Tasks");
  await expect.element(page.getByRole("button", { name: "Save check-in" })).toBeDisabled();
  await page.getByRole("button", { name: "Set up in Tasks" }).click();
  expect(onOpenTasks).toHaveBeenCalledTimes(1);
  expect(calls("create")).toHaveLength(0);
});

test.each(WIDTHS)(
  "credentials in the text are refused before any request at %ipx",
  async (width) => {
    reset();
    const container = await mount(width);
    await page.getByRole("button", { name: "New check-in" }).click();
    await userEvent.fill(page.getByLabelText("What to check on"), "Inbox");
    await userEvent.fill(page.getByLabelText("What to look for"), "use password: hunter2hunter2");
    await page.getByTestId("bot-check-in-trigger-button").click();
    await page.getByText("Only when I ask", { exact: true }).click();
    await page.getByRole("button", { name: "Save check-in" }).click();
    expect(text(container)).toContain("Remove passwords, keys and tokens");
    expect(calls("create")).toHaveLength(0);
  },
);

test.each(WIDTHS)("long names and long host output stay inside the card at %ipx", async (width) => {
  const subject = "Quarterly pipeline workbook ".repeat(4).trim();
  reset({
    schedules: [existing({ name: `Check-in: ${subject}` })],
    logs: {
      s0: [
        {
          id: "r",
          scheduledFor: "x",
          startedAt: "2026-11-22T09:00:00.000Z",
          endedAt: "2026-11-22T09:01:00.000Z",
          status: "succeeded",
          agentId: AGENT,
          output: `Found totals. Authorization: Bearer abcdefghijklmnopqrstuv ${"Unabbreviated-customer-name ".repeat(40)}`,
          error: null,
        },
      ],
    },
  });
  const container = await mount(width);
  await expect.element(page.getByTestId("bot-check-in-s0")).toBeVisible();
  expect(text(container)).not.toContain("abcdefghijklmnopqrstuv");
  expect(text(container)).toContain("[redacted]");
  const card = container.querySelector('[data-testid="bot-check-in-s0"]') as HTMLElement;
  expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  noOverflow(container);
  await shot(`check-ins-long-${width}`, width);
});

test.each(WIDTHS)(
  "a busy chat gives a clear message and no false result at %ipx",
  async (width) => {
    reset({
      schedules: [
        existing({ name: "Check-in (on request): Inbox", status: "paused", nextRunAt: null }),
      ],
      runError: "SCHEDULE_TARGET_BUSY: busy",
    });
    const container = await mount(width);
    await page.getByRole("button", { name: "Check in now" }).click();
    await expect.element(page.getByText(/chat is busy/)).toBeVisible();
    expect(text(container)).toContain("Nothing has run yet.");
    await shot(`check-ins-error-${width}`, width);
  },
);

test.each(WIDTHS)(
  "an unreadable list offers retry, and a refused read is denied at %ipx",
  async (width) => {
    reset({ listError: "boom" });
    const container = await mount(width);
    await expect.element(page.getByText("Couldn't read check-ins.")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(page.getByRole("button", { name: "New check-in" }).query()).toBeNull();
    reset({ listError: "Permission denied" });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect
      .element(page.getByText("Only the owner of this computer can manage check-ins."))
      .toBeVisible();
    expect(page.getByRole("button", { name: "New check-in" }).query()).toBeNull();
    expect(calls("create")).toHaveLength(0);
    noOverflow(container);
  },
);

test.each(WIDTHS)("removing needs a confirmation at %ipx", async (width) => {
  reset({ schedules: [existing()] });
  await mount(width);
  await page.getByRole("button", { name: "Remove" }).click();
  expect(calls("delete")).toHaveLength(0);
  await page.getByRole("button", { name: "Keep" }).click();
  expect(calls("delete")).toHaveLength(0);
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Yes, remove" }).click();
  await expect.element(page.getByText(/No check-ins yet/)).toBeVisible();
  expect(calls("delete")).toHaveLength(1);
});

test.each(WIDTHS)("the form works from the keyboard at %ipx", async (width) => {
  reset();
  await mount(width);
  (page.getByRole("button", { name: "New check-in" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  const input = page.getByLabelText("What to check on");
  await expect.element(input).toBeVisible();
  (input.element() as HTMLElement).focus();
  await userEvent.keyboard("Inbox");
  await expect.element(input).toHaveValue("Inbox");
  (page.getByRole("button", { name: "Cancel" }).element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByRole("button", { name: "New check-in" })).toBeVisible();
});
