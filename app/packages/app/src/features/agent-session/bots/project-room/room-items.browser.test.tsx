/* eslint-disable react-perf/jsx-no-new-object-as-prop -- Synthetic fixtures mount with fresh props per test. */
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { BotsProject, DotsData } from "../model";
import { emptyDotsData } from "../model";
import { resetDeviceCheckInDismissalsForTests } from "../check-ins/dismissals";
import { RoomItems } from "./room-items";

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
const storage = vi.hoisted(() => ({ map: new Map<string, string>() }));
vi.mock("@/storage/legacy-key-storage", () => ({
  default: {
    getItem: async (key: string) => storage.map.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.map.set(key, value),
    removeItem: async (key: string) => void storage.map.delete(key),
  },
}));
const stage = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
vi.mock("../check-ins/work-on-it", () => ({
  stageWorkOnIt: async (input: Record<string, unknown>) => {
    stage.calls.push(input);
    return "staged";
  },
}));
const host = vi.hoisted(() => ({
  schedules: [] as ScheduleSummary[],
  logs: {} as Record<string, ScheduleRun[]>,
  listError: null as string | null,
  calls: [] as string[],
}));
const client = vi.hoisted(() => ({
  scheduleList: async () => {
    host.calls.push("list");
    return { schedules: host.schedules, error: host.listError };
  },
  scheduleLogs: async (arg: { id: string }) => {
    host.calls.push(`logs:${arg.id}`);
    return { runs: host.logs[arg.id] ?? [], error: null };
  },
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => client, getSnapshot: () => ({}) }),
  isHostRuntimeConnected: () => true,
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => true,
}));

const A = "aaaaaaaa-1111-4111-8111-111111111111";
const B = "bbbbbbbb-1111-4111-8111-111111111111";
const C = "cccccccc-1111-4111-8111-111111111111";
const project: BotsProject = { id: "p", name: "Launch", spaceId: null, dotIds: ["a", "b"] };
const chat = (dotId: string, agentId: string) => ({
  draftId: `d-${dotId}`,
  dotId,
  pageId: null,
  title: dotId,
  createdAt: 1,
  serverId: "host",
  workspaceId: "work",
  agentId,
});
const data: DotsData = {
  ...emptyDotsData(),
  dots: ["a", "b", "c"].map((id, index) => ({
    id,
    name: ["Scout", "Writer", "Outsider"][index]!,
    instructions: "",
    spaceId: null,
  })),
  projects: [project],
  chats: [chat("a", A), chat("b", B), chat("c", C)],
};
const schedule = (id: string, agentId: string, name: string): ScheduleSummary => ({
  id,
  name,
  prompt: "p",
  cadence: { type: "cron", expression: "0 * * * *", timezone: "UTC" },
  target: { type: "agent", agentId },
  status: "active",
  createdAt: "2026-11-22T00:00:00.000Z",
  updatedAt: "2026-11-22T00:00:00.000Z",
  nextRunAt: "2026-11-22T10:00:00.000Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
});
const run = (output: string): ScheduleRun => ({
  id: "r",
  scheduledFor: "2026-11-22T09:00:00.000Z",
  startedAt: "2026-11-22T09:00:00.000Z",
  endedAt: "2026-11-22T09:00:30.000Z",
  status: "succeeded",
  agentId: A,
  output,
  error: null,
});
function reset() {
  host.schedules = [
    schedule("sa", A, "Check-in: Launch brief"),
    schedule("sb", B, "Check-in: Draft post"),
    schedule("sc", C, "Check-in: Not in this room"),
    schedule("sp", A, "Morning brief"),
  ];
  host.logs = {
    sa: [run("Looked.\nNeeds you: Reply to Dana")],
    sb: [run("Looked.\nNeeds you: Pick a headline")],
    sc: [run("Looked.\nNeeds you: Outsider thing")],
    sp: [run("Needs you: Not a check-in")],
  };
  host.listError = null;
  host.calls.length = 0;
  stage.calls.length = 0;
  storage.map.clear();
  resetDeviceCheckInDismissalsForTests();
}
const mounted: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (mounted.length) await mounted.pop()!();
  vi.unstubAllGlobals();
});
async function mount(width: number) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  container.style.cssText = "height:100vh;overflow:auto;padding:8px;box-sizing:border-box";
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<RoomItems data={data} project={project} />));
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
}
const WIDTHS = [1440, 390] as const;

test.each(WIDTHS)(
  "lists only this room's Bots' check-in items, named by Bot, at %ipx",
  async (width) => {
    reset();
    const container = await mount(width);
    await expect.element(page.getByTestId("song-project-items")).toBeVisible();
    const text = container.textContent ?? "";
    expect(text).toContain("From Scout's check-in on Launch brief");
    expect(text).toContain("Reply to Dana");
    expect(text).toContain("From Writer's check-in on Draft post");
    expect(text).toContain("Pick a headline");
    // Not a member, and not a check-in: never listed, and never read.
    expect(text).not.toContain("Outsider");
    expect(text).not.toContain("Not a check-in");
    expect(host.calls).not.toContain("logs:sc");
    expect(host.calls).not.toContain("logs:sp");
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
  },
);

test("Work on it stages into that Bot's own conversation, and Hide removes the item", async () => {
  reset();
  const container = await mount(1440);
  await expect.element(page.getByTestId("song-project-item-sb")).toBeVisible();
  const row = container.querySelector('[data-testid="song-project-item-sb"]')!;
  const buttons = [...row.querySelectorAll('[role="button"]')] as HTMLElement[];
  await act(async () => buttons.find((b) => b.textContent === "Work on it")!.click());
  await expect.element(page.getByText(/Added to your message box/)).toBeVisible();
  expect(stage.calls).toHaveLength(1);
  expect(stage.calls[0]).toMatchObject({
    serverId: "host",
    chat: { agentId: B, dotId: "b" },
    dot: { id: "b" },
    item: { scheduleId: "sb" },
  });
  await act(async () => buttons.find((b) => b.textContent === "Hide")!.click());
  await vi.waitFor(() =>
    expect(container.querySelector('[data-testid="song-project-item-sb"]')).toBeNull(),
  );
  expect(container.querySelector('[data-testid="song-project-item-sa"]')).not.toBeNull();
});

test("a host that refuses the schedule read lists nothing", async () => {
  reset();
  host.listError = "Permission denied: automation.manage";
  const container = await mount(1440);
  await act(async () => undefined);
  expect(container.textContent).toBe("");
});
