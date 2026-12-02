import { describe, expect, it } from "vitest";
import { heartbeatNextRun } from "./model";

const NOW = Date.parse("2026-11-29T10:00:00.000Z");

describe("heartbeatNextRun", () => {
  it("counts down to the host's next run time, rounding up to whole seconds", () => {
    expect(heartbeatNextRun({ nextRunAt: "2026-11-29T10:04:11.200Z" }, NOW)).toEqual({
      state: "next",
      remainingMs: 252_000,
    });
  });

  it("says the run is due once its time has come", () => {
    expect(heartbeatNextRun({ nextRunAt: "2026-11-29T10:00:00.000Z" }, NOW)).toEqual({
      state: "due",
    });
    expect(heartbeatNextRun({ nextRunAt: "2026-11-29T09:59:00.000Z" }, NOW)).toEqual({
      state: "due",
    });
  });

  it("says a run is underway even when the next time is already set", () => {
    expect(
      heartbeatNextRun({ nextRunAt: "2026-11-29T10:05:00.000Z", runInProgress: true }, NOW),
    ).toEqual({ state: "running" });
  });

  it("shows nothing when an older host sends no time, or an unreadable one", () => {
    expect(heartbeatNextRun({}, NOW)).toBeNull();
    expect(heartbeatNextRun({ nextRunAt: "not a date" }, NOW)).toBeNull();
  });
});
