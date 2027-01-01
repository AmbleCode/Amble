import { describe, expect, it, vi } from "vitest";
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

  it("reads the runs again after an unconfirmed Run now, and only then", async () => {
    const run = vi.fn<CarPlayRoutinesPort["run"]>(async () => "started");
    const detail = vi.fn<CarPlayRoutinesPort["detail"]>(async () => null);
    const list = vi.fn<CarPlayRoutinesPort["list"]>(async () => []);
    await expect(runCarPlayRoutine({ run, detail, list }, "a", "r")).resolves.toBe("started");
    expect(detail).not.toHaveBeenCalled();
    run.mockResolvedValueOnce("unconfirmed");
    await expect(runCarPlayRoutine({ run, detail, list }, "a", "r")).resolves.toBe("unconfirmed");
    expect(detail).toHaveBeenCalledWith("a", "r");
  });

  it("does not wait for a long run to end before saying it started", async () => {
    vi.useFakeTimers();
    const result = runCarPlayRoutine(
      { run: () => new Promise(() => {}), detail: async () => null, list: async () => [] },
      "a",
      "r",
    );
    await vi.advanceTimersByTimeAsync(CARPLAY_RUN_ANSWER_MS);
    await expect(result).resolves.toBe("started");
    vi.useRealTimers();
  });

  it("says each outcome without sending the driver to the iPhone", () => {
    for (const result of ["started", "running", "unconfirmed", "unavailable"] as const) {
      expect(carPlayRunMessage(result)).not.toMatch(/iPhone|phone/i);
    }
  });
});
