import React, { act, type ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { emptyDotsData, type Dot, type DotChat } from "../model";
import { ConnectedBotPaneSections } from "./pane-sections";

const schedule: ScheduleSummary = {
  id: "heartbeat",
  name: "Bot heartbeat",
  prompt: "Do the work",
  cadence: { type: "cron", expression: "*/30 * * * *", timezone: "UTC" },
  target: { type: "agent", agentId: "agent-current" },
  status: "active",
  createdAt: "2026-11-18T10:00:00.000Z",
  updatedAt: "2026-11-18T10:00:00.000Z",
  nextRunAt: "2026-11-18T10:30:00.000Z",
  lastRunAt: null,
  pausedAt: null,
  expiresAt: null,
  maxRuns: null,
};

const client = vi.hoisted(() => ({
  scheduleList: vi.fn(async () => ({ schedules: [] as ScheduleSummary[], error: null })),
  scheduleCreate: vi.fn(async () => ({ error: null })),
  scheduleUpdate: vi.fn(async () => ({ error: null })),
  schedulePause: vi.fn(async () => ({ error: null })),
  scheduleResume: vi.fn(async () => ({ error: null })),
  // A computer without Bot knowledge: the Events card asks before it shows its connector rules.
  getLastServerInfoMessage: () => null,
}));

vi.mock("@/hooks/use-aggregated-agents", () => ({
  useAggregatedAgents: () => ({
    agents: [
      {
        id: "agent-current",
        serverId: "host",
        archivedAt: null,
        projectPlacement: {
          projectName: "Amble",
          workspaceName: "Integration",
          checkout: { isGit: true, currentBranch: "feat/cloud-environments" },
        },
      },
      {
        id: "agent-old",
        serverId: "host",
        archivedAt: new Date("2026-11-01T00:00:00.000Z"),
        projectPlacement: {
          projectName: "Amble",
          workspaceName: "Old work",
          checkout: { isGit: true, currentBranch: "fix/old" },
        },
      },
    ],
  }),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => client,
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeConnectionStatus: () => "online",
  getHostRuntimeStore: () => ({
    getClient: () => client,
    getSnapshot: () => ({}),
    subscribe: () => () => undefined,
  }),
  isHostRuntimeConnected: () => true,
  useHostRuntimeSnapshot: () => null,
  useHosts: () => [],
}));

vi.mock("@/runtime/host-features", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHostFeature: () => true,
}));
vi.mock("@/utils/device-timezone", () => ({ getDeviceTimeZone: () => "UTC" }));
vi.mock("@/components/schedules/schedule-form-sheet", () => ({
  ScheduleFormSheet: () => <div data-testid="schedule-form-stub" />,
}));

function chat(patch: Partial<DotChat>): DotChat {
  return {
    draftId: "current",
    dotId: "bot",
    pageId: null,
    title: "Current chat",
    createdAt: 3,
    serverId: "host",
    workspaceId: "work",
    agentId: "agent-current",
    ...patch,
  };
}

const dot: Dot = { id: "bot", name: "Scout", instructions: "", spaceId: null };
const current = chat({});
const older = chat({
  draftId: "older",
  title: "Older chat",
  createdAt: 1,
  agentId: "agent-old",
});
const data = {
  ...emptyDotsData(),
  dots: [dot],
  chats: [current, older],
  tasks: { bot: "Do the work" },
};
const actions = {
  openActivity: vi.fn(),
  openChat: vi.fn(),
  deleteChat: vi.fn(),
  archiveChat: vi.fn(async () => true),
};
const hostLabel = () => "Studio Mac";

// The backup list reads the computer's providers, so the pane needs the app's query client.
function withQueries(pane: ReactElement) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queries}>{pane}</QueryClientProvider>;
}

test("Bot settings shows a flat chat list and run frequency, not Activity", async () => {
  client.scheduleList.mockResolvedValue({ schedules: [schedule], error: null });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        withQueries(
          <ConnectedBotPaneSections
            dot={dot}
            data={data}
            chat={current}
            hostLabel={hostLabel}
            actions={actions}
            serverId="host"
            agentId="agent-current"
            active
            compact={false}
          />,
        ),
      ),
    );
    await expect.element(page.getByTestId("bot-settings-chats")).toBeVisible();
    await expect.element(page.getByText("feat/cloud-environments", { exact: true })).toBeVisible();
    expect(page.getByTestId("bot-settings-schedules").query()).toBeNull();
    // No session holds this chat's agent, so there is no backup list to show.
    expect(page.getByTestId("bot-settings-backups").query()).toBeNull();
    await expect
      .element(page.getByTestId("bot-settings-run-frequency-trigger"))
      .toHaveTextContent("Every 30 minutes");

    await page.getByTestId("bot-chat-archive-current").click();
    expect(actions.archiveChat).toHaveBeenCalledWith(current);

    await page.getByTestId("bot-settings-toggle-archived").click();
    await expect.element(page.getByTestId("bot-chat-row-older")).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test("a check-in on the same chat does not turn Run frequency into Manage schedules", async () => {
  client.scheduleList.mockResolvedValue({
    schedules: [
      schedule,
      {
        ...schedule,
        id: "checkin",
        name: "Check-in: Launch brief",
        cadence: { type: "cron", expression: "0 * * * *" },
      },
    ],
    error: null,
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1200, 900);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    await act(async () =>
      root.render(
        withQueries(
          <ConnectedBotPaneSections
            dot={dot}
            data={data}
            chat={current}
            hostLabel={hostLabel}
            actions={actions}
            serverId="host"
            agentId="agent-current"
            active
            compact={false}
          />,
        ),
      ),
    );
    await expect
      .element(page.getByTestId("bot-settings-run-frequency-trigger"))
      .toHaveTextContent("Every 30 minutes");
    expect(page.getByTestId("bot-settings-manage-schedules").query()).toBeNull();
    await expect.element(page.getByTestId("bot-check-in-checkin")).toBeVisible();
    // The unreadable run history is said plainly, never shown as "nothing ran".
    await expect.element(page.getByText("The run history could not be read.")).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
