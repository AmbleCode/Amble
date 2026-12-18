import { describe, expect, it } from "vitest";
import { nextScheduledWake } from "./host-composition.js";

describe("nextScheduledWake", () => {
  const list = (items: Array<{ status: string; nextRunAt: string | null }>) => ({
    list: async () => items,
  });

  it("is the earliest due time among active schedules", async () => {
    expect(
      await nextScheduledWake(
        list([
          { status: "active", nextRunAt: "2027-01-03T09:00:00.000Z" },
          { status: "paused", nextRunAt: "2027-01-01T09:00:00.000Z" },
          { status: "completed", nextRunAt: "2027-01-01T08:00:00.000Z" },
          { status: "active", nextRunAt: "2027-01-02T09:00:00.000Z" },
        ]),
      ),
    ).toBe("2027-01-02T09:00:00.000Z");
  });

  it("is null with no schedules, nothing active, or an unreadable store", async () => {
    expect(await nextScheduledWake(undefined)).toBeNull();
    expect(await nextScheduledWake(list([]))).toBeNull();
    expect(await nextScheduledWake(list([{ status: "active", nextRunAt: null }]))).toBeNull();
    expect(await nextScheduledWake(list([{ status: "active", nextRunAt: "soon" }]))).toBeNull();
    expect(
      await nextScheduledWake({
        list: async () => {
          throw new Error("disk");
        },
      }),
    ).toBeNull();
  });
});
