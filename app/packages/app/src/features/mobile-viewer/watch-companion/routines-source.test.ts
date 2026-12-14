import { describe, expect, it, vi } from "vitest";
import type { ScheduleSummary, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { uncertainSchedules } from "@/features/agent-session/bots/utility-pages/schedule-uncertainty";
import { watchQuickAsks } from "./quick-asks";
import { createWatchRoutines, type WatchRoutinePorts } from "./routines-source";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

const chat = {
  serverId: "host",
  workspaceId: "workspace",
  agentId: "agent",
  draftId: "draft",
  dotId: "bot",
};
const schedule = (id: string, patch: Partial<StoredSchedule> = {}) =>
  ({
    id,
    name: id,
    prompt: "Do it\nwith care",
    status: "active",
    target: { type: "agent", agentId: "agent" },
    nextRunAt: "2030-01-02T00:00:00.000Z",
    runs: [],
    ...patch,
  }) as unknown as StoredSchedule;

function fixture(patch: Partial<WatchRoutinePorts> = {}) {
  let inspected = schedule("daily");
  const client = {
    scheduleList: vi.fn(async () => ({
      schedules: [
        schedule("later", { nextRunAt: "2030-01-03T00:00:00.000Z" }),
        schedule("daily", { name: null }),
        schedule("done", { status: "completed" }),
        schedule("other", { target: { type: "agent", agentId: "someone" } }),
      ] as unknown as ScheduleSummary[],
      error: null,
    })),
    scheduleInspect: vi.fn(async () => ({ schedule: inspected, error: null })),
    scheduleRunOnce: vi.fn(async (): Promise<{ error: string | null }> => ({ error: null })),
  };
  const prepare = vi.fn(async () => {});
  const routines = createWatchRoutines({
    chats: () => [chat],
    client: () => client,
    computer: () => "Studio",
    prepare,
    uncertain: uncertainSchedules,
    ...patch,
  });
  return {
    routines,
    client,
    prepare,
    now: (value: StoredSchedule) => {
      inspected = value;
    },
  };
}

describe("watch routines", () => {
  it("lists the Bot's routines, soonest first", async () => {
    const test = fixture();
    await expect(test.routines.list("bot")).resolves.toEqual([
      { id: "daily", name: "Do it", paused: false, nextRunAt: Date.parse("2030-01-02") },
      { id: "later", name: "later", paused: false, nextRunAt: Date.parse("2030-01-03") },
    ]);
  });

  it("runs only a listed routine that is not already running", async () => {
    const test = fixture();
    await expect(test.routines.run("bot", "daily")).resolves.toBe("unavailable");
    await test.routines.list("bot");
    await expect(test.routines.run("bot", "daily")).resolves.toBe("started");
    expect(test.prepare).toHaveBeenCalledWith(chat);

    test.now(
      schedule("daily", {
        runs: [{ status: "running", startedAt: "2030-01-01T00:00:00.000Z", endedAt: null }],
      } as unknown as Partial<StoredSchedule>),
    );
    await expect(test.routines.detail("bot", "daily")).resolves.toMatchObject({
      running: true,
      computer: "Studio",
      lastRun: { status: "running", at: Date.parse("2030-01-01") },
    });
    await expect(test.routines.run("bot", "daily")).resolves.toBe("running");
    expect(test.client.scheduleRunOnce).toHaveBeenCalledTimes(1);
  });

  it("holds an unconfirmed run until the runs are read again", async () => {
    const test = fixture();
    await test.routines.list("bot");
    test.client.scheduleRunOnce.mockRejectedValueOnce(new Error("lost"));
    await expect(test.routines.run("bot", "daily")).resolves.toBe("unconfirmed");
    await expect(test.routines.run("bot", "daily")).resolves.toBe("unconfirmed");
    expect(test.client.scheduleRunOnce).toHaveBeenCalledTimes(1);
    await test.routines.detail("bot", "daily");
    await expect(test.routines.run("bot", "daily")).resolves.toBe("started");
  });

  it("does not run when the chat cannot be registered", async () => {
    const test = fixture({
      prepare: async () => {
        throw new Error("BOT_SCHEDULE_HOST_UPDATE_REQUIRED");
      },
    });
    await test.routines.list("bot");
    await expect(test.routines.run("bot", "daily")).resolves.toBe("unavailable");
    expect(test.client.scheduleRunOnce).not.toHaveBeenCalled();
  });
});

describe("watch quick asks", () => {
  it("sends at most six trimmed sentences and skips empty lines", () => {
    expect(watchQuickAsks([" one ", "", "  ", "a".repeat(300), "3", "4", "5", "6", "7"])).toEqual([
      "one",
      "a".repeat(200),
      "3",
      "4",
      "5",
      "6",
    ]);
  });
});
