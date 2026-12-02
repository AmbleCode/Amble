import { describe, expect, it } from "vitest";
import {
  agendaDays,
  buildMonthGrid,
  dayKeyInZone,
  shiftMonth,
  type CalendarSchedule,
} from "./calendar-model";

const utc = (value: string) => Date.parse(value);

function schedule(
  id: string,
  expression: string,
  timezone?: string,
  status: CalendarSchedule["status"] = "active",
): CalendarSchedule {
  return {
    serverId: "s1",
    id,
    cadence: { type: "cron", expression, ...(timezone ? { timezone } : {}) },
    status,
    nextRunAt: null,
    expiresAt: null,
  };
}

describe("shiftMonth", () => {
  it("wraps years in both directions", () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 5, 0)).toEqual({ year: 2026, month: 5 });
  });
});

describe("dayKeyInZone", () => {
  it("rolls the day over by zone", () => {
    expect(dayKeyInZone(utc("2026-06-01T23:30:00Z"), "UTC")).toBe("2026-06-01");
    expect(dayKeyInZone(utc("2026-06-01T23:30:00Z"), "Asia/Tokyo")).toBe("2026-06-02");
    expect(dayKeyInZone(utc("2026-06-01T01:30:00Z"), "America/Los_Angeles")).toBe("2026-05-31");
  });
});

describe("buildMonthGrid", () => {
  const base = { weekStartsOn: 0 as const, timeZone: "UTC", now: utc("2026-06-10T12:00:00Z") };

  it("lays out whole weeks and flags the month and today", () => {
    const grid = buildMonthGrid({ ...base, year: 2026, month: 5, schedules: [] });
    // June 2026 starts on a Monday and has 30 days: Sun May 31 .. Sat Jul 4.
    expect(grid.weeks).toHaveLength(5);
    expect(grid.weeks.every((week) => week.length === 7)).toBe(true);
    expect(grid.weeks[0][0].key).toBe("2026-05-31");
    expect(grid.weeks[0][0].inMonth).toBe(false);
    expect(grid.weeks[0][1].key).toBe("2026-06-01");
    expect(
      grid.weeks
        .flat()
        .filter((day) => day.isToday)
        .map((day) => day.key),
    ).toEqual(["2026-06-10"]);
  });

  it("supports Monday-first weeks", () => {
    const grid = buildMonthGrid({
      ...base,
      weekStartsOn: 1,
      year: 2026,
      month: 5,
      schedules: [],
    });
    expect(grid.weeks[0][0].key).toBe("2026-06-01");
  });

  it("places fires on their day and skips the past", () => {
    const grid = buildMonthGrid({
      ...base,
      year: 2026,
      month: 5,
      schedules: [schedule("a", "0 9 * * *")],
    });
    const byKey = new Map(grid.weeks.flat().map((day) => [day.key, day]));
    expect(byKey.get("2026-06-09")?.entries).toHaveLength(0);
    expect(byKey.get("2026-06-11")?.entries).toHaveLength(1);
    expect(byKey.get("2026-06-30")?.entries).toHaveLength(1);
    expect(byKey.get("2026-07-01")?.entries).toHaveLength(1);
  });

  it("buckets by the display zone, not the cadence zone", () => {
    // 09:00 in Tokyo is 00:00 UTC the same day, but 17:00 the day before in Los Angeles.
    const grid = buildMonthGrid({
      ...base,
      timeZone: "America/Los_Angeles",
      year: 2026,
      month: 5,
      schedules: [schedule("a", "0 9 * * *", "Asia/Tokyo")],
    });
    const byKey = new Map(grid.weeks.flat().map((day) => [day.key, day]));
    expect(byKey.get("2026-06-10")?.entries.map((entry) => entry.at)).toEqual([
      utc("2026-06-11T00:00:00Z"),
    ]);
    expect(byKey.get("2026-06-11")?.entries.map((entry) => entry.at)).toEqual([
      utc("2026-06-12T00:00:00Z"),
    ]);
  });

  it("leaves paused schedules off the grid", () => {
    const grid = buildMonthGrid({
      ...base,
      year: 2026,
      month: 5,
      schedules: [schedule("a", "0 9 * * *", undefined, "paused")],
    });
    expect(grid.weeks.flat().every((day) => day.entries.length === 0)).toBe(true);
  });

  it("orders a day's fires by time across schedules", () => {
    const grid = buildMonthGrid({
      ...base,
      year: 2026,
      month: 5,
      schedules: [schedule("late", "0 18 * * *"), schedule("early", "0 6 * * *")],
    });
    const day = grid.weeks.flat().find((entry) => entry.key === "2026-06-15");
    expect(day?.entries.map((entry) => entry.schedule.id)).toEqual(["early", "late"]);
  });

  it("reports truncation for very frequent schedules", () => {
    const grid = buildMonthGrid({
      ...base,
      year: 2026,
      month: 5,
      limit: 20,
      schedules: [schedule("busy", "* * * * *")],
    });
    expect(grid.truncated).toBe(true);
  });

  it("lists only in-month days with fires in the agenda", () => {
    const grid = buildMonthGrid({
      ...base,
      year: 2026,
      month: 5,
      schedules: [schedule("weekly", "0 9 * * 1")],
    });
    expect(agendaDays(grid).map((day) => day.key)).toEqual([
      "2026-06-15",
      "2026-06-22",
      "2026-06-29",
    ]);
  });
});
