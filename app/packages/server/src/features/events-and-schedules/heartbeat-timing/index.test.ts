import { describe, expect, it } from "vitest";
import { heartbeatTiming } from "./index.js";

const run = (status: "running" | "succeeded" | "failed") => ({ status });

describe("heartbeatTiming", () => {
  it("carries the stored next run time", () => {
    expect(heartbeatTiming({ nextRunAt: "2026-11-29T10:05:00.000Z", runs: [] })).toEqual({
      nextRunAt: "2026-11-29T10:05:00.000Z",
    });
  });

  it("marks a run that is underway", () => {
    expect(
      heartbeatTiming({
        nextRunAt: "2026-11-29T10:10:00.000Z",
        runs: [run("succeeded"), run("running")],
      }),
    ).toEqual({ nextRunAt: "2026-11-29T10:10:00.000Z", runInProgress: true });
  });

  it("adds nothing when the schedule has no next run and none is running", () => {
    expect(heartbeatTiming({ nextRunAt: null, runs: [run("failed")] })).toEqual({});
  });
});
