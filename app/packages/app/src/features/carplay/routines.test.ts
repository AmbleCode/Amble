import { describe, expect, it, vi } from "vitest";
import {
  createWatchRoutines,
  type WatchRoutineClient,
} from "@/features/mobile-viewer/watch-companion/routines-source";
import {
  carPlayRunMessage,
  CARPLAY_MAX_ROUTINES,
  CARPLAY_RUN_ANSWER_MS,
  readCarPlayRoutines,
  runCarPlayRoutine,
  type CarPlayRoutinesPort,
} from "./routines";

const now = Date.parse("2030-01-01T08:00:00Z");

const port = (
  rows: Record<string, { id: string; name: string; paused?: boolean; at?: number }[]>,
) => ({
  list: vi.fn(async (botId: string) =>
    (rows[botId] ?? []).map(({ id, name, paused, at }) =>
      Object.assign(
        { id, name, paused: paused ?? false },
        at === undefined ? null : { nextRunAt: at },
      ),
    ),
  ),
});

describe("car routines", () => {
  it("lists every Bot's routines soonest first and names the Bot", async () => {
    const rows = await readCarPlayRoutines(
      port({
        a: [{ id: "late", name: "Late", at: now + 3 * 86_400_000 }],
        b: [
          { id: "soon", name: "Soon", at: now + 60_000 },
          { id: "off", name: "Off", paused: true },
        ],
      }),
      [
        { id: "a", name: "Scout" },
        { id: "b", name: "Atlas" },
      ],
      now,
    );
    expect(rows.map((row) => row.id)).toEqual(["soon", "late", "off"]);
    expect(rows[0]).toMatchObject({ botId: "b", title: "Soon" });
    expect(rows[0]!.detail).toMatch(/^Atlas · Next /);
    expect(rows[2]!.detail).toBe("Atlas · Paused");
  });

  it("stays within the car's rows and skips a Bot whose computer fails", async () => {
    const many = port({
      a: Array.from({ length: 20 }, (_, index) => ({ id: `r${index}`, name: `R${index}` })),
    });
    const failing = {
      list: async (botId: string) => {
        if (botId === "gone") throw new Error("offline");
        return many.list(botId);
      },
    };
    const rows = await readCarPlayRoutines(failing, [
      { id: "gone", name: "Gone" },
      { id: "a", name: "Scout" },
    ]);
    expect(rows).toHaveLength(CARPLAY_MAX_ROUTINES);
  });

  const runPort = (over: Partial<CarPlayRoutinesPort> = {}): CarPlayRoutinesPort => ({
    list: async () => [],
    review: async () => "clear",
    run: async () => "started",
    ...over,
  });

  it("looks up an unconfirmed run before running again", async () => {
    const run = vi.fn<CarPlayRoutinesPort["run"]>(async () => "started");
    for (const [seen, expected] of [
      ["ran", "ran"],
      ["running", "running"],
      ["unchecked", "unconfirmed"],
    ] as const) {
      const car = runPort({ run, review: async () => seen });
      await expect(runCarPlayRoutine(car, "a", "r", vi.fn())).resolves.toBe(expected);
    }
    expect(run).not.toHaveBeenCalled();
    await expect(runCarPlayRoutine(runPort({ run }), "a", "r", vi.fn())).resolves.toBe("started");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not run a finished first run a second time on retry", async () => {
    const schedule = {
      id: "r",
      name: "R",
      prompt: "p",
      status: "active",
      nextRunAt: null,
      target: { type: "agent", agentId: "agent" },
      runs: [] as { id: string; status: string; startedAt: string; endedAt: string | null }[],
    };
    const marks = new Set<string>();
    const scheduleRunOnce = vi.fn(async () => {
      const at = new Date(now).toISOString();
      schedule.runs.push({ id: "1", status: "succeeded", startedAt: at, endedAt: at });
      throw new Error("disconnected");
    });
    const client = {
      scheduleList: async () => ({ schedules: [schedule], error: null }),
      scheduleInspect: async () => ({ schedule: structuredClone(schedule), error: null }),
      scheduleRunOnce,
    } as unknown as WatchRoutineClient;
    const car = createWatchRoutines({
      chats: () => [{ serverId: "host", agentId: "agent" } as never],
      client: () => client,
      computer: () => "Host",
      prepare: async () => {},
      uncertain: {
        has: (key) => marks.has(key),
        token: () => 1,
        add: (key) => void marks.add(key),
        clear: (key) => void marks.delete(key),
      },
    });
    await car.list("a");
    const tap = () => runCarPlayRoutine(car, "a", "r", vi.fn());
    await expect(tap()).resolves.toBe("unconfirmed");
    await expect(tap()).resolves.toBe("ran");
    expect(scheduleRunOnce).toHaveBeenCalledTimes(1);
  });

  it("does not claim a run started without an answer, and reports a later refusal", async () => {
    vi.useFakeTimers();
    let answer!: (result: "unconfirmed" | "started") => void;
    const car = runPort({ run: () => new Promise((resolve) => (answer = resolve)) });
    const onLate = vi.fn();
    const result = runCarPlayRoutine(car, "a", "r", onLate);
    await vi.advanceTimersByTimeAsync(CARPLAY_RUN_ANSWER_MS);
    await expect(result).resolves.toBe("sent");
    expect(carPlayRunMessage("sent")).not.toBe(carPlayRunMessage("started"));
    answer("unconfirmed");
    await vi.advanceTimersByTimeAsync(0);
    expect(onLate).toHaveBeenCalledWith("unconfirmed");

    const again = runCarPlayRoutine(car, "a", "r", onLate);
    await vi.advanceTimersByTimeAsync(CARPLAY_RUN_ANSWER_MS);
    await again;
    answer("started");
    await vi.advanceTimersByTimeAsync(0);
    expect(onLate).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("says each outcome without sending the driver to the iPhone", () => {
    for (const result of [
      "started",
      "running",
      "unconfirmed",
      "unavailable",
      "sent",
      "ran",
    ] as const) {
      expect(carPlayRunMessage(result)).not.toMatch(/iPhone|phone/i);
    }
  });
});
