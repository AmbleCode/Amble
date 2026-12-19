import { describe, expect, it } from "vitest";
import {
  clockChangeEffect,
  clockChangeLabel,
  clockChangesForCron,
  formatClock,
  nextClockChangeForCron,
  scheduleClockPreview,
  type ScheduleClockChange,
} from "./clock-change";

const NY = "America/New_York";
const SPRING_2027 = new Date("2027-03-14T07:00:00.000Z");
const FALL_2027 = new Date("2027-11-07T06:00:00.000Z");
const DAY_MS = 86_400_000;
const windowEndingAt = (at: Date) => ({
  from: new Date(at.getTime() - DAY_MS),
  to: at,
});

describe("schedule clock change formatting", () => {
  it("formats a wall-clock time like the schedule page", () => {
    expect(formatClock("02:30")).toBe("2:30 AM");
    expect(formatClock("14:05")).toBe("2:05 PM");
    expect(formatClock("00:00")).toBe("12:00 AM");
    expect(formatClock("12:00")).toBe("12:00 PM");
  });

  it("names the wall clock either side of a daylight saving change", () => {
    expect(clockChangeLabel(SPRING_2027, 60, NY)).toBe("2:00 AM becomes 3:00 AM");
    expect(clockChangeLabel(FALL_2027, -60, NY)).toBe("2:00 AM becomes 1:00 AM");
  });

  it("describes skipped, moved, repeated and once-only times", () => {
    expect(
      clockChangeEffect(
        { deltaMinutes: 60, skipped: ["02:30"], moved: [], repeated: [], once: [] },
        NY,
      ),
    ).toBe("2:30 AM doesn't exist and is skipped");
    expect(
      clockChangeEffect(
        {
          deltaMinutes: 60,
          skipped: ["02:00", "02:15", "02:30", "02:45"],
          moved: [],
          repeated: [],
          once: [],
        },
        NY,
      ),
    ).toBe("2:00 AM to 2:45 AM don't exist and are skipped");
    expect(
      clockChangeEffect(
        { deltaMinutes: -60, skipped: [], moved: [], repeated: ["01:30"], once: [] },
        NY,
      ),
    ).toBe("1:30 AM happen twice and run twice");
    expect(
      clockChangeEffect(
        { deltaMinutes: -60, skipped: [], moved: [], repeated: [], once: ["01:30"] },
        NY,
      ),
    ).toBe("1:30 AM happens twice, runs once");
    const movedAt = new Date("2027-03-14T07:30:00.000Z");
    expect(
      clockChangeEffect(
        {
          deltaMinutes: 60,
          skipped: [],
          moved: [{ cronTime: "02:30", at: movedAt }],
          repeated: [],
          once: [],
        },
        NY,
      ),
    ).toBe("2:30 AM doesn't exist, runs at 3:30 AM");
  });
});

describe("clock changes under Amble's schedule rules", () => {
  it("skips a cron time in the spring-forward gap, and the next run skips past it", () => {
    const spring = windowEndingAt(SPRING_2027);
    const changes = clockChangesForCron("30 2 * * *", NY, spring.from, spring.to);
    expect(changes).toEqual([
      {
        at: SPRING_2027,
        deltaMinutes: 60,
        skipped: ["02:30"],
        moved: [],
        repeated: [],
        once: [],
      },
    ]);
    const described = changes[0] as ScheduleClockChange;
    expect(clockChangeEffect(described, NY)).toBe("2:30 AM doesn't exist and is skipped");

    const preview = scheduleClockPreview({
      expression: "30 2 * * *",
      timeZone: NY,
      now: new Date("2027-03-13T12:00:00.000Z"),
    });
    expect(preview.clockChange).toBe("2:30 AM doesn't exist and is skipped");
    expect(preview.clockChangeAt?.toISOString()).toBe("2027-03-14T07:00:00.000Z");
    expect(preview.next).toEqual(["2:30 AM", "2:30 AM", "2:30 AM"]);
  });

  it("runs a repeated cron time twice when the clocks go back", () => {
    const fall = windowEndingAt(FALL_2027);
    const changes = clockChangesForCron("30 1 * * *", NY, fall.from, fall.to);
    expect(changes[0]).toMatchObject({ deltaMinutes: -60, repeated: ["01:30"], skipped: [] });
    expect(clockChangeEffect(changes[0]!, NY)).toBe("1:30 AM happen twice and run twice");
  });

  it("lists only the wall times a cron matches in a skipped hour", () => {
    const spring = windowEndingAt(SPRING_2027);
    const [change] = clockChangesForCron("0,30 2 * * *", NY, spring.from, spring.to);
    expect(change?.skipped).toEqual(["02:00", "02:30"]);
  });

  it("finds no clock change that affects a cron outside the changed hours", () => {
    const from = new Date("2027-01-01T00:00:00.000Z");
    const to = new Date("2027-12-31T00:00:00.000Z");
    expect(nextClockChangeForCron("0 9 * * *", NY, from, to)).toBeNull();
    expect(nextClockChangeForCron("30 2 * * *", NY, from, to)?.at).toEqual(SPRING_2027);
  });

  it("returns nothing for an invalid expression or zone", () => {
    expect(
      clockChangesForCron(
        "not a cron",
        NY,
        new Date("2027-01-01T00:00:00Z"),
        new Date("2027-12-31T00:00:00Z"),
      ),
    ).toEqual([]);
    expect(
      clockChangesForCron(
        "30 2 * * *",
        "Not/AZone",
        new Date("2027-01-01T00:00:00Z"),
        new Date("2027-12-31T00:00:00Z"),
      ),
    ).toEqual([]);
  });
});
