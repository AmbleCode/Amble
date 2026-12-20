import { describe, expect, it } from "vitest";
import {
  addDays,
  buildBotCostHistoryView,
  formatCostUsd,
  summarizeBotCostPeriod,
  weekStart,
} from "./model";

const day = (
  date: string,
  costUsd: number | null,
  replies = 1,
  priced = costUsd === null ? 0 : 1,
) => ({
  date,
  replies,
  priced,
  costUsd,
});

describe("Bot cost history model", () => {
  it("finds Monday-based weeks and does calendar arithmetic", () => {
    expect(weekStart("2026-12-16")).toBe("2026-12-14");
    expect(weekStart("2026-12-20")).toBe("2026-12-14");
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("formats reported dollars without refusing small or whole amounts", () => {
    expect(formatCostUsd(14)).toBe("$14");
    expect(formatCostUsd(9)).toBe("$9");
    expect(formatCostUsd(14.2)).toBe("$14.2");
    expect(formatCostUsd(0.042)).toBe("$0.042");
    expect(formatCostUsd(0)).toBe("$0");
  });

  it("says not reported when replies exist but no provider gave a cost", () => {
    expect(summarizeBotCostPeriod([day("2026-12-16", null)], "2026-12-14", "2026-12-16")).toEqual({
      state: "not_reported",
    });
    expect(summarizeBotCostPeriod([], "2026-12-14", "2026-12-16")).toEqual({ state: "no_runs" });
    expect(
      summarizeBotCostPeriod(
        [day("2026-12-16", 4), day("2026-12-16", null), day("2026-12-31", 100)],
        "2026-12-14",
        "2026-12-20",
      ),
    ).toEqual({ state: "reported", costUsd: 4 });
  });

  it("compares this week with last week and builds a 30-day bar", () => {
    const view = buildBotCostHistoryView(
      [day("2026-12-10", 9), day("2026-12-16", 14)],
      "2026-12-16",
    );
    expect(view.thisWeek).toEqual({ state: "reported", costUsd: 14 });
    expect(view.lastWeek).toEqual({ state: "reported", costUsd: 9 });
    expect(view.comparison).toBe("up");
    expect(view.bars).toHaveLength(30);
    expect(view.bars[0]?.date).toBe("2026-11-17");
    expect(view.bars[29]?.date).toBe("2026-12-16");
    expect(view.bars[29]?.ratio).toBe(1);
    expect(view.bars[19]?.date).toBe("2026-12-06");
  });

  it("does not invent zero cost for days without provider cost", () => {
    const view = buildBotCostHistoryView(
      [day("2026-12-15", null), day("2026-12-16", 0)],
      "2026-12-16",
    );
    expect(view.bars[28]).toMatchObject({ state: "not_reported", costUsd: null, ratio: 0 });
    expect(view.bars[29]).toMatchObject({ state: "reported", costUsd: 0, ratio: 0 });
    expect(view.bars[0]).toMatchObject({ state: "no_runs", costUsd: null, ratio: 0 });
    expect(view.thisWeek).toEqual({ state: "reported", costUsd: 0 });
  });

  it("reports no comparison when last week was not reported", () => {
    const view = buildBotCostHistoryView(
      [day("2026-12-10", null), day("2026-12-16", 14)],
      "2026-12-16",
    );
    expect(view.comparison).toBeNull();
    expect(view.lastWeek).toEqual({ state: "not_reported" });
  });
});
