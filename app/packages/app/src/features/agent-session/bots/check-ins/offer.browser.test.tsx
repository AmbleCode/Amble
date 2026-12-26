/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount the card with fresh props per test. */
import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { Dot, DotChat } from "../model";
import { CheckInOfferCard } from "./offer-card";
import { CheckInsSection, useCheckIns } from "./index";
import { resetDeviceCheckInDismissalsForTests } from "./dismissals";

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
const storage = vi.hoisted(() => ({ map: new Map<string, string>() }));
vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async (key: string) => storage.map.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.map.set(key, value),
    removeItem: async (key: string) => void storage.map.delete(key),
  },
}));
const stage = vi.hoisted(() => ({ calls: [] as unknown[], result: "staged" as string }));
vi.mock("./work-on-it", () => ({
  stageWorkOnIt: async (input: unknown) => {
    stage.calls.push(input);
    if (stage.result === "error") throw new Error("DOTS_CONTEXT_TARGET_CHANGED");
    return stage.result;
  },
}));

interface HostState {
  schedules: ScheduleSummary[];
  logs: Record<string, ScheduleRun[]>;
  listError: string | null;
}
const host = vi.hoisted(() => ({
  state: { schedules: [], logs: {}, listError: null } as HostState,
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
    schedulePause: async () => ({ schedule: null, error: null }),
    scheduleResume: async () => ({ schedule: null, error: null }),
    scheduleDelete: async () => ({ error: null }),
    scheduleRunOnce: async () => ({ schedule: null, error: null }),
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
const OFFER = { subject: "Launch brief in Notion", focus: "new comments", link: null };

function OfferHarness({ offer = OFFER }: { offer?: typeof OFFER }) {
  return (
    <CheckInOfferCard serverId="host" agentId={AGENT} chat={chat} dot={dot} offer={offer} active />
  );
}
function SectionHarness() {
  const model = useCheckIns({ serverId: "host", agentId: AGENT, active: true, chat, dot });
  return <CheckInsSection model={model} onManage={vi.fn()} onOpenTasks={vi.fn()} />;
}

const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
async function mount(width: number, node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  await act(async () => root.render(node));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
function reset(patch: Partial<HostState> = {}) {
  host.state = { schedules: [], logs: {}, listError: null, ...patch };
  host.calls.length = 0;
  stage.calls.length = 0;
  stage.result = "staged";
  storage.map.clear();
  resetDeviceCheckInDismissalsForTests();
}
const schedule = (over: Partial<ScheduleSummary> = {}): ScheduleSummary => ({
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
const run = (output: string): ScheduleRun => ({
  id: "r1",
  scheduledFor: "2026-11-22T09:00:00.000Z",
  startedAt: "2026-11-22T09:00:00.000Z",
  endedAt: "2026-11-22T09:00:30.000Z",
  status: "succeeded",
  agentId: AGENT,
  output,
  error: null,
});
const text = (container: HTMLElement) => container.textContent ?? "";
const noOverflow = (container: HTMLElement) =>
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
const calls = (name: string) => host.calls.filter(([call]) => call === name);
const WIDTHS = [1440, 390] as const;

test.each(WIDTHS)(
  "an offer schedules nothing until a cadence is chosen and Turn on is pressed at %ipx",
  async (width) => {
    reset();
    const container = await mount(width, <OfferHarness />);
    await expect.element(page.getByTestId("bot-check-in-offer")).toBeVisible();
    expect(text(container)).toContain("Keep an eye on Launch brief in Notion?");
    expect(text(container)).toContain("Look for: new comments");
    // Showing the card created nothing, and Turn on waits for a cadence.
    expect(calls("create")).toHaveLength(0);
    await expect.element(page.getByTestId("bot-check-in-offer-accept")).toBeDisabled();
    await page.getByTestId("bot-check-in-offer-cadence-button").click();
    await page.getByText("Every hour", { exact: true }).click();
    await page.getByTestId("bot-check-in-offer-accept").click();
    await expect.element(page.getByTestId("bot-check-in-offer-on")).toBeVisible();
    const [, sent] = calls("create")[0] as [string, Record<string, unknown>];
    expect(sent).toMatchObject({
      name: "Check-in: Launch brief in Notion",
      taskMode: "ask",
      cadence: { type: "cron", expression: "0 * * * *" },
      target: { type: "agent", agentId: AGENT },
    });
    expect(String(sent.prompt)).toContain("Look for: new comments");
    expect(String(sent.prompt)).toContain("Look only.");
    expect(calls("create")).toHaveLength(1);
    noOverflow(container);
  },
);

test.each(WIDTHS)("Not now declines, creates nothing and is remembered at %ipx", async (width) => {
  reset();
  const container = await mount(width, <OfferHarness />);
  await page.getByTestId("bot-check-in-offer-decline").click();
  await expect.element(page.getByTestId("bot-check-in-offer-declined")).toBeVisible();
  expect(text(container)).toContain("No check-in on Launch brief in Notion.");
  expect(calls("create")).toHaveLength(0);
  // A new mount on this device reads the saved choice and does not ask again.
  await mounted.pop()!();
  resetDeviceCheckInDismissalsForTests();
  const again = await mount(width, <OfferHarness />);
  await expect.element(page.getByTestId("bot-check-in-offer-declined")).toBeVisible();
  expect(again.querySelector('[data-testid="bot-check-in-offer"]')).toBeNull();
});

test.each(WIDTHS)(
  "a subject that already has a check-in shows it and offers nothing at %ipx",
  async (width) => {
    reset({
      schedules: [schedule({ name: "Check-in: launch  BRIEF in notion", status: "paused" })],
    });
    const container = await mount(width, <OfferHarness />);
    await expect.element(page.getByTestId("bot-check-in-offer-on")).toBeVisible();
    expect(container.querySelector('[data-testid="bot-check-in-offer"]')).toBeNull();
    expect(calls("create")).toHaveLength(0);
  },
);

test.each(WIDTHS)(
  "the New check-in form refuses a duplicate and names the existing check-in at %ipx",
  async (width) => {
    reset({ schedules: [schedule()] });
    const container = await mount(width, <SectionHarness />);
    await page.getByRole("button", { name: "New check-in" }).click();
    const { userEvent } = await import("vitest/browser");
    await userEvent.fill(page.getByLabelText("What to check on"), "LAUNCH brief in Notion");
    await page.getByTestId("bot-check-in-trigger-button").click();
    await page.getByText("Only when I ask", { exact: true }).click();
    await page.getByRole("button", { name: "Save check-in" }).click();
    await expect
      .element(page.getByText(/“Check-in: Launch brief in Notion” already exists/))
      .toBeVisible();
    expect(calls("create")).toHaveLength(0);
    noOverflow(container);
  },
);

test("an offer is refused if the host refuses the schedule read", async () => {
  reset({ listError: "Permission denied: automation.manage" });
  const container = await mount(1440, <OfferHarness />);
  await act(async () => undefined);
  expect(container.querySelector('[data-testid="bot-check-in-offer"]')).toBeNull();
  expect(text(container)).toBe("");
  expect(calls("create")).toHaveLength(0);
});

test.each(WIDTHS)(
  "an item from the host-recorded run offers Work on it and Hide at %ipx",
  async (width) => {
    reset({
      schedules: [schedule()],
      logs: {
        s0: [
          run(
            "Looked at the brief. A comment from Dana is waiting.\nNeeds you: Reply to Dana about the date. token: abcdef123456",
          ),
        ],
      },
    });
    const container = await mount(width, <SectionHarness />);
    await expect.element(page.getByTestId("bot-check-in-items")).toBeVisible();
    expect(text(container)).toContain("Reply to Dana about the date.");
    expect(text(container)).not.toContain("abcdef123456");
    // Work on it stages text for the Owner to review; nothing is sent from here.
    await page.getByRole("button", { name: "Work on it" }).click();
    await expect.element(page.getByText(/Added to your message box/)).toBeVisible();
    expect(stage.calls).toHaveLength(1);
    expect(stage.calls[0]).toMatchObject({
      serverId: "host",
      item: { scheduleId: "s0", subject: "Launch brief in Notion" },
    });
    expect(calls("run-once")).toHaveLength(0);
    noOverflow(container);
    await page.getByRole("button", { name: "Hide" }).click();
    expect(container.querySelector('[data-testid="bot-check-in-items"]')).toBeNull();
  },
);

test("Work on it shows a clear error and sends nothing when staging fails", async () => {
  reset({
    schedules: [schedule()],
    logs: { s0: [run("Found something.\nNeeds you: Approve the invoice")] },
  });
  stage.result = "error";
  const container = await mount(390, <SectionHarness />);
  await page.getByRole("button", { name: "Work on it" }).click();
  await expect.element(page.getByText(/Couldn't add it to your message box/)).toBeVisible();
  expect(text(container)).toContain("DOTS_CONTEXT_TARGET_CHANGED");
  expect(calls("create")).toHaveLength(0);
});

test("a run that says nothing needs you, or failed, raises no item", async () => {
  reset({
    schedules: [schedule()],
    logs: { s0: [run("Checked. All quiet.\nNeeds you: nothing")] },
  });
  const container = await mount(1440, <SectionHarness />);
  await expect.element(page.getByTestId("bot-check-in-s0")).toBeVisible();
  expect(container.querySelector('[data-testid="bot-check-in-items"]')).toBeNull();
});
