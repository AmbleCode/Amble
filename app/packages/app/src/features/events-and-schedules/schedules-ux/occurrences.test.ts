import { describe, expect, it } from "vitest";
import {
  computeScheduleOccurrences,
  zoneOffsetMinutes,
  type OccurrenceSchedule,
} from "./occurrences";

const iso = (ms: number) => new Date(ms).toISOString();
const utc = (value: string) => Date.parse(value);

function cron(expression: string, timezone?: string): OccurrenceSchedule {
  return {
    cadence: { type: "cron", expression, ...(timezone ? { timezone } : {}) },
    status: "active",
    nextRunAt: null,
    expiresAt: null,
  };
}

function run(schedule: OccurrenceSchedule, from: string, to: string, now = utc(from)) {
  return computeScheduleOccurrences(schedule, { from: utc(from), to: utc(to) }, { now });
}

describe("zoneOffsetMinutes", () => {
  it("reads standard and daylight offsets", () => {
    expect(zoneOffsetMinutes(utc("2026-01-15T12:00:00Z"), "America/New_York")).toBe(-300);
    expect(zoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "America/New_York")).toBe(-240);
    expect(zoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), "Asia/Kolkata")).toBe(330);
    expect(zoneOffsetMinutes(utc("2026-07-15T12:00:00Z"), undefined)).toBe(0);
  });
});

describe("cron occurrences", () => {
  it("evaluates a cron without a time zone in UTC", () => {
    const { times, truncated } = run(
      cron("0 9 * * *"),
      "2026-06-01T00:00:00Z",
      "2026-06-04T00:00:00Z",
    );
    expect(times.map(iso)).toEqual([
      "2026-06-01T09:00:00.000Z",
      "2026-06-02T09:00:00.000Z",
      "2026-06-03T09:00:00.000Z",
    ]);
    expect(truncated).toBe(false);
  });

  it("honours the stored time zone", () => {
    const { times } = run(
      cron("0 9 * * *", "Asia/Tokyo"),
      "2026-06-01T00:00:00Z",
      "2026-06-03T00:00:00Z",
    );
    expect(times.map(iso)).toEqual(["2026-06-01T00:00:00.000Z", "2026-06-02T00:00:00.000Z"]);
  });

  it("handles half-hour offsets", () => {
    const { times } = run(
      cron("30 8 * * *", "Asia/Kolkata"),
      "2026-06-01T00:00:00Z",
      "2026-06-02T00:00:00Z",
    );
    expect(times.map(iso)).toEqual(["2026-06-01T03:00:00.000Z"]);
  });

  it("matches weekdays only", () => {
    // 2026-06-06 is a Saturday.
    const { times } = run(cron("0 9 * * 1-5"), "2026-06-05T00:00:00Z", "2026-06-09T00:00:00Z");
    expect(times.map(iso)).toEqual(["2026-06-05T09:00:00.000Z", "2026-06-08T09:00:00.000Z"]);
  });

  it("ORs day-of-month and day-of-week when neither is a wildcard", () => {
    // The 10th, or any Monday. 2026-06-08 is a Monday, 2026-06-10 a Wednesday.
    const { times } = run(cron("0 12 10 * 1"), "2026-06-07T00:00:00Z", "2026-06-12T00:00:00Z");
    expect(times.map(iso)).toEqual(["2026-06-08T12:00:00.000Z", "2026-06-10T12:00:00.000Z"]);
  });

  it("skips months that do not match", () => {
    const { times } = run(cron("0 0 1 3 *"), "2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z");
    expect(times.map(iso)).toEqual(["2026-03-01T00:00:00.000Z"]);
  });

  it("never lists fires before now", () => {
    const { times } = run(
      cron("0 9 * * *"),
      "2026-06-01T00:00:00Z",
      "2026-06-04T00:00:00Z",
      utc("2026-06-02T10:00:00Z"),
    );
    expect(times.map(iso)).toEqual(["2026-06-03T09:00:00.000Z"]);
  });

  it("expands multiple minutes and hours in order", () => {
    const { times } = run(cron("0,30 9,17 * * *"), "2026-06-01T00:00:00Z", "2026-06-02T00:00:00Z");
    expect(times.map(iso)).toEqual([
      "2026-06-01T09:00:00.000Z",
      "2026-06-01T09:30:00.000Z",
      "2026-06-01T17:00:00.000Z",
      "2026-06-01T17:30:00.000Z",
    ]);
  });

  it("returns nothing for an invalid cron or time zone", () => {
    expect(run(cron("nonsense"), "2026-06-01T00:00:00Z", "2026-06-02T00:00:00Z").times).toEqual([]);
    expect(
      run(cron("0 9 * * *", "Mars/Olympus"), "2026-06-01T00:00:00Z", "2026-06-02T00:00:00Z").times,
    ).toEqual([]);
  });

  it("truncates at the limit and says so", () => {
    const result = computeScheduleOccurrences(
      cron("* * * * *"),
      { from: utc("2026-06-01T00:00:00Z"), to: utc("2026-06-02T00:00:00Z") },
      { now: utc("2026-06-01T00:00:00Z"), limit: 10 },
    );
    expect(result.times).toHaveLength(10);
    expect(result.truncated).toBe(true);
  });
});

describe("daylight saving time", () => {
  it("keeps the wall time across spring forward (America/New_York)", () => {
    // 2026-03-08 02:00 EST jumps to 03:00 EDT.
    const { times } = run(
      cron("0 9 * * *", "America/New_York"),
      "2026-03-07T00:00:00Z",
      "2026-03-10T00:00:00Z",
    );
    expect(times.map(iso)).toEqual([
      "2026-03-07T14:00:00.000Z",
      "2026-03-08T13:00:00.000Z",
      "2026-03-09T13:00:00.000Z",
    ]);
  });

  it("does not fire at a wall time the spring-forward gap skips", () => {
    const { times } = run(
      cron("30 2 * * *", "America/New_York"),
      "2026-03-07T00:00:00Z",
      "2026-03-10T00:00:00Z",
    );
    expect(times.map(iso)).toEqual(["2026-03-07T07:30:00.000Z", "2026-03-09T06:30:00.000Z"]);
  });

  it("fires twice for a wall time repeated by fall back, as the daemon does", () => {
    // 2026-11-01 02:00 EDT falls back to 01:00 EST, so 01:30 happens twice.
    const { times } = run(
      cron("30 1 * * *", "America/New_York"),
      "2026-10-31T12:00:00Z",
      "2026-11-02T12:00:00Z",
    );
    expect(times.map(iso)).toEqual([
      "2026-11-01T05:30:00.000Z",
      "2026-11-01T06:30:00.000Z",
      "2026-11-02T06:30:00.000Z",
    ]);
  });

  it("follows the southern hemisphere transition (Australia/Sydney)", () => {
    // DST starts 2026-10-04 at 02:00 (+10 -> +11).
    const { times } = run(
      cron("0 9 * * *", "Australia/Sydney"),
      "2026-10-03T00:00:00Z",
      "2026-10-06T00:00:00Z",
    );
    expect(times.map(iso)).toEqual([
      "2026-10-03T22:00:00.000Z",
      "2026-10-04T22:00:00.000Z",
      "2026-10-05T22:00:00.000Z",
    ]);
  });

  it("is unaffected by DST when the cron has no time zone", () => {
    const { times } = run(cron("0 9 * * *"), "2026-03-07T00:00:00Z", "2026-03-10T00:00:00Z");
    expect(times.map(iso)).toEqual([
      "2026-03-07T09:00:00.000Z",
      "2026-03-08T09:00:00.000Z",
      "2026-03-09T09:00:00.000Z",
    ]);
  });

  it("handles a range that starts mid-transition-day", () => {
    const { times } = run(
      cron("0 * * * *", "America/New_York"),
      "2026-03-08T06:30:00Z",
      "2026-03-08T09:00:00Z",
    );
    // 07:00Z is 03:00 EDT, so the 02:00 wall hour never exists.
    expect(times.map(iso)).toEqual(["2026-03-08T07:00:00.000Z", "2026-03-08T08:00:00.000Z"]);
  });
});

describe("every occurrences", () => {
  const every = (everyMs: number, nextRunAt: string | null): OccurrenceSchedule => ({
    cadence: { type: "every", everyMs },
    status: "active",
    nextRunAt,
    expiresAt: null,
  });

  it("steps from the stored next run", () => {
    const { times } = run(
      every(6 * 3_600_000, "2026-06-01T03:00:00Z"),
      "2026-06-01T00:00:00Z",
      "2026-06-02T00:00:00Z",
    );
    expect(times.map(iso)).toEqual([
      "2026-06-01T03:00:00.000Z",
      "2026-06-01T09:00:00.000Z",
      "2026-06-01T15:00:00.000Z",
      "2026-06-01T21:00:00.000Z",
    ]);
  });

  it("fast-forwards a next run that is before the range", () => {
    const { times } = run(
      every(24 * 3_600_000, "2026-05-01T08:00:00Z"),
      "2026-06-01T00:00:00Z",
      "2026-06-03T00:00:00Z",
    );
    expect(times.map(iso)).toEqual(["2026-06-01T08:00:00.000Z", "2026-06-02T08:00:00.000Z"]);
  });

  it("has no fires without a stored next run", () => {
    expect(
      run(every(3_600_000, null), "2026-06-01T00:00:00Z", "2026-06-02T00:00:00Z").times,
    ).toEqual([]);
  });

  it("truncates a very frequent interval", () => {
    const result = computeScheduleOccurrences(
      every(60_000, "2026-06-01T00:00:00Z"),
      { from: utc("2026-06-01T00:00:00Z"), to: utc("2026-07-01T00:00:00Z") },
      { now: utc("2026-06-01T00:00:00Z"), limit: 50 },
    );
    expect(result.times).toHaveLength(50);
    expect(result.truncated).toBe(true);
  });
});

describe("one-shot occurrences", () => {
  const at = (value: string, nextRunAt: string | null): OccurrenceSchedule => ({
    cadence: { type: "at", at: value },
    status: "active",
    nextRunAt,
    expiresAt: null,
  });

  it("lists the pending time once", () => {
    const { times } = run(
      at("2026-06-10T12:00:00Z", "2026-06-10T12:00:00Z"),
      "2026-06-01T00:00:00Z",
      "2026-07-01T00:00:00Z",
    );
    expect(times.map(iso)).toEqual(["2026-06-10T12:00:00.000Z"]);
  });

  it("is outside a range that does not contain it", () => {
    expect(
      run(
        at("2026-06-10T12:00:00Z", "2026-06-10T12:00:00Z"),
        "2026-07-01T00:00:00Z",
        "2026-08-01T00:00:00Z",
      ).times,
    ).toEqual([]);
  });

  it("is gone once it has fired", () => {
    expect(
      run(at("2026-06-10T12:00:00Z", null), "2026-06-01T00:00:00Z", "2026-07-01T00:00:00Z").times,
    ).toEqual([]);
  });
});

describe("exclusions", () => {
  it("lists nothing for paused or completed schedules", () => {
    for (const status of ["paused", "completed"] as const) {
      expect(
        run({ ...cron("0 9 * * *"), status }, "2026-06-01T00:00:00Z", "2026-06-10T00:00:00Z").times,
      ).toEqual([]);
    }
  });

  it("stops at expiry and lists nothing once expired", () => {
    const expiring = { ...cron("0 9 * * *"), expiresAt: "2026-06-03T00:00:00Z" };
    expect(run(expiring, "2026-06-01T00:00:00Z", "2026-06-10T00:00:00Z").times.map(iso)).toEqual([
      "2026-06-01T09:00:00.000Z",
      "2026-06-02T09:00:00.000Z",
    ]);
    expect(
      run(expiring, "2026-06-01T00:00:00Z", "2026-06-10T00:00:00Z", utc("2026-06-04T00:00:00Z"))
        .times,
    ).toEqual([]);
  });
});
