import { describe, expect, it } from "vitest";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import {
  AUTO_RESTART_PROMPT,
  AUTO_RESTART_PROMPT_LEGACY,
  autoRestartAccount,
  cadenceAt,
  cadenceIn,
  formatWaitingClock,
  formatWaitingCountdown,
  isAutoRestartSchedule,
  scheduleIdFromBackgroundItemId,
  waitingRows,
} from "./model";

const NOW = Date.parse("2026-12-04T21:00:00.000Z");
const CHAT = "11111111-1111-4111-8111-111111111111";

type Row = ScheduleSummary & { serverId: string; serverName: string };

function schedule(overrides: Partial<Row> = {}): Row {
  return {
    id: "schedule-1",
    name: "Auto Restart: will continue at 9:40 PM on Gemini Key",
    prompt: AUTO_RESTART_PROMPT,
    cadence: { type: "at", at: "2026-12-04T21:40:00.000Z" },
    target: { type: "agent", agentId: CHAT },
    status: "active",
    createdAt: "2026-12-04T20:00:00.000Z",
    updatedAt: "2026-12-04T20:00:00.000Z",
    nextRunAt: "2026-12-04T21:40:00.000Z",
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: 1,
    serverId: "local",
    serverName: "This computer",
    ...overrides,
  };
}

function rows(input: { schedules: Row[]; ready?: string[]; known?: boolean }) {
  return waitingRows({
    schedules: input.schedules,
    agents: new Map(
      input.known === false
        ? []
        : [[`local:${CHAT}`, { title: "Fix the parser", provider: "claude" }]],
    ),
    agentDirectoryReady: new Set(input.ready ?? ["local"]),
  });
}

describe("waitingRows", () => {
  it("recognises a continuation saved with the older prompt", () => {
    expect(
      isAutoRestartSchedule({
        name: "Auto Restart: will continue at 9:40 PM on Gemini Key",
        prompt: AUTO_RESTART_PROMPT_LEGACY,
        target: { type: "agent", agentId: CHAT },
      }),
    ).toBe(true);
  });

  it("lists a one-time schedule on an existing chat with its time and account", () => {
    const [row, ...rest] = rows({ schedules: [schedule()] });
    expect(rest).toEqual([]);
    expect(row).toMatchObject({
      kind: "waiting",
      at: "2026-12-04T21:40:00.000Z",
      title: "Fix the parser",
      account: "Gemini Key",
      serverName: "This computer",
    });
  });

  it("lists a completed automatic continuation as not sent", () => {
    const [row] = rows({
      schedules: [
        schedule({
          status: "completed",
          nextRunAt: null,
          lastRunAt: "2026-12-04T21:00:05.000Z",
        }),
      ],
    });
    expect(row).toMatchObject({ kind: "not-sent", title: "Fix the parser" });
  });

  it("does not call an ordinary finished one-time task not sent", () => {
    expect(
      rows({
        schedules: [
          schedule({
            name: "Nightly report",
            prompt: "Write the report",
            status: "completed",
            nextRunAt: null,
            lastRunAt: "2026-12-04T20:10:00.000Z",
          }),
        ],
      }),
    ).toEqual([]);
  });

  it("shows only one-time schedules on a chat, with the soonest first", () => {
    const soon = schedule({ id: "soon", nextRunAt: "2026-12-04T21:10:00.000Z" });
    const later = schedule({ id: "later", nextRunAt: "2026-12-04T22:10:00.000Z" });
    const every = schedule({
      id: "every",
      cadence: { type: "every", everyMs: 60_000 },
      nextRunAt: "2026-12-04T21:05:00.000Z",
    });
    const newAgent = schedule({
      id: "new-agent",
      target: { type: "new-agent", config: { provider: "claude", cwd: "/tmp/project" } },
      nextRunAt: "2026-12-04T21:05:00.000Z",
    });
    expect(
      rows({ schedules: [later, every, newAgent, soon] }).map((row) => row.schedule.id),
    ).toEqual(["soon", "later"]);
  });

  it("keeps a chat the host's directory has not loaded yet, and drops a gone one after it has", () => {
    expect(rows({ schedules: [schedule()], ready: [], known: false })).toHaveLength(1);
    expect(rows({ schedules: [schedule()], ready: ["local"], known: false })).toEqual([]);
  });

  it("puts waiting rows before not-sent ones, most recent not-sent first", () => {
    const waiting = schedule({ id: "waiting", nextRunAt: "2026-12-04T21:30:00.000Z" });
    const older = schedule({
      id: "older",
      status: "completed",
      nextRunAt: null,
      lastRunAt: "2026-12-04T19:00:00.000Z",
      cadence: { type: "at", at: "2026-12-04T19:40:00.000Z" },
    });
    const newer = schedule({
      id: "newer",
      status: "completed",
      nextRunAt: null,
      lastRunAt: "2026-12-04T20:00:00.000Z",
      cadence: { type: "at", at: "2026-12-04T20:40:00.000Z" },
    });
    expect(rows({ schedules: [older, waiting, newer] }).map((row) => row.schedule.id)).toEqual([
      "waiting",
      "newer",
      "older",
    ]);
  });
});

describe("account and schedule ids", () => {
  it("reads the account the continuation names, and none from an ordinary name", () => {
    expect(autoRestartAccount("Auto Restart: will continue at 9:40 PM on Gemini Key")).toBe(
      "Gemini Key",
    );
    expect(autoRestartAccount("Nightly report")).toBeNull();
    expect(autoRestartAccount(null)).toBeNull();
  });

  it("reads the schedule id the host puts in a background item", () => {
    expect(scheduleIdFromBackgroundItemId("daemon:heartbeat:abc123")).toBe("abc123");
    expect(scheduleIdFromBackgroundItemId("heartbeat:abc123")).toBe("abc123");
    expect(scheduleIdFromBackgroundItemId("daemon:usage-hold:x")).toBeNull();
  });
});

describe("time text", () => {
  it("moves a due time by ten minutes or to now", () => {
    expect(cadenceIn(NOW, 10 * 60_000)).toEqual({ type: "at", at: "2026-12-04T21:10:00.000Z" });
    expect(cadenceAt(NOW)).toEqual({ type: "at", at: "2026-12-04T21:00:00.000Z" });
  });

  it("counts down in the largest useful unit", () => {
    expect(formatWaitingCountdown("2026-12-04T20:59:00.000Z", NOW)).toBe("now");
    expect(formatWaitingCountdown("2026-12-04T21:00:30.000Z", NOW)).toBe("now");
    expect(formatWaitingCountdown("2026-12-04T21:12:00.000Z", NOW)).toBe("in 12m");
    expect(formatWaitingCountdown("2026-12-05T01:12:00.000Z", NOW)).toBe("in 4h 12m");
    expect(formatWaitingCountdown("2026-12-06T00:00:00.000Z", NOW)).toBe("in 1d 3h");
    expect(formatWaitingCountdown(null, NOW)).toBeNull();
  });

  it("shows a clock time in the app's language", () => {
    expect(formatWaitingClock("2026-12-04T21:40:00", "en-US")).toBe("9:40 PM");
    expect(formatWaitingClock(undefined, "en-US")).toBeNull();
  });
});
