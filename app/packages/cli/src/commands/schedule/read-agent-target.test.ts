import { Command } from "commander";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { selectDaemonTarget } from "../../utils/daemon-target.js";

import { runInspectCommand } from "./inspect.js";
import { runLogsCommand } from "./logs.js";
import { runLsCommand } from "./ls.js";
import { runPauseCommand } from "./pause.js";
import type { ScheduleRecord } from "./types.js";

const connections = vi.hoisted(() => ({
  connectToDaemon: vi.fn(),
  getDaemonHost: vi.fn(() => "mock-local"),
}));
vi.mock("../../utils/client.js", () => connections);

const options = { daemonTarget: selectDaemonTarget({ home: process.cwd() }, {}) };

function record(overrides: Partial<ScheduleRecord>): ScheduleRecord {
  return {
    id: "newagent1",
    name: "Nightly review",
    prompt: "review",
    cadence: { type: "cron", expression: "0 9 * * *" },
    target: { type: "new-agent", config: { provider: "claude", cwd: process.cwd() } },
    status: "active",
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:00Z",
    nextRunAt: null,
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
    ...overrides,
  };
}

// A Bot's wake schedule is stored as an agent-target (heartbeat-shaped) record.
const botSchedule = record({
  id: "botwake1",
  name: "Bots: Arlecchino - Search & Growth Lead",
  cadence: { type: "cron", expression: "30 6 * * *", timezone: "America/Chicago" },
  target: { type: "agent", agentId: "85f72a49-4b18-4a48-93ea-903c61b5e32a" },
});
const newAgentSchedule = record({});

function mockClient() {
  const byId = new Map([botSchedule, newAgentSchedule].map((schedule) => [schedule.id, schedule]));
  const client = {
    scheduleList: vi.fn(async () => ({
      requestId: "fixture",
      schedules: [newAgentSchedule, botSchedule],
      error: null,
    })),
    scheduleInspect: vi.fn(async ({ id }: { id: string }) => ({
      requestId: "fixture",
      schedule: byId.get(id) ?? null,
      error: byId.has(id) ? null : `Schedule not found: ${id}`,
    })),
    scheduleLogs: vi.fn(async () => ({ requestId: "fixture", runs: [], error: null })),
    schedulePause: vi.fn(async () => ({
      requestId: "fixture",
      schedule: botSchedule,
      error: null,
    })),
    close: vi.fn(async () => {}),
  };
  connections.connectToDaemon.mockResolvedValue(client);
  return client;
}

describe("schedule commands read agent-target (Bot) schedules", () => {
  beforeEach(() => {
    connections.connectToDaemon.mockReset();
  });

  test("schedule ls lists Bot wake schedules next to new-agent schedules", async () => {
    mockClient();
    const result = await runLsCommand(options, new Command());
    expect(result.data.map((row) => [row.id, row.target])).toEqual([
      ["newagent1", expect.stringMatching(/^new-agent:claude/)],
      ["botwake1", "agent:85f72a4"],
    ]);
    expect(result.data[1]).toMatchObject({
      name: "Bots: Arlecchino - Search & Growth Lead",
      cadence: "cron:30 6 * * * (America/Chicago)",
    });
  });

  test("schedule inspect shows a Bot wake schedule", async () => {
    mockClient();
    const result = await runInspectCommand("botwake1", options, new Command());
    expect(result.data.some((row) => String(row.value).includes("agent:85f72a4"))).toBe(true);
  });

  test("schedule logs reads a Bot wake schedule's run history", async () => {
    const client = mockClient();
    const result = await runLogsCommand("botwake1", options, new Command());
    expect(result.data).toEqual([]);
    expect(client.scheduleLogs).toHaveBeenCalledWith({ id: "botwake1" });
  });

  test("an unknown id is still reported as not found", async () => {
    mockClient();
    await expect(runInspectCommand("missing", options, new Command())).rejects.toMatchObject({
      message: expect.stringContaining("Schedule not found: missing"),
    });
  });

  test("changing a Bot schedule from the CLI stays refused", async () => {
    const client = mockClient();
    await expect(runPauseCommand("botwake1", options, new Command())).rejects.toBeDefined();
    expect(client.schedulePause).not.toHaveBeenCalled();
  });
});
