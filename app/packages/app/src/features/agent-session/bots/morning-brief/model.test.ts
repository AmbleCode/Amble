import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { describe, expect, it } from "vitest";
import { briefCron, briefTimeOf, findMorningBrief, parseBriefTime } from "./model";

const summary = (patch: Partial<ScheduleSummary>) =>
  ({
    id: "s",
    name: "Morning brief",
    status: "active",
    target: { type: "agent", agentId: "a" },
    ...patch,
  }) as ScheduleSummary;

describe("morning brief schedule", () => {
  it("reads a time of day", () => {
    expect(parseBriefTime("8")).toBe("08:00");
    expect(parseBriefTime(" 7:30 ")).toBe("07:30");
    expect(parseBriefTime("24:00")).toBeNull();
    expect(parseBriefTime("8:5")).toBeNull();
    expect(parseBriefTime("soon")).toBeNull();
  });

  it("round-trips the weekday schedule and leaves other cadences unread", () => {
    expect(briefCron("07:30")).toBe("30 7 * * 1-5");
    expect(briefTimeOf({ type: "cron", expression: "30 7 * * 1-5" })).toBe("07:30");
    expect(briefTimeOf({ type: "cron", expression: "0 9 * * *" })).toBeNull();
    expect(briefTimeOf({ type: "every", everyMs: 60_000 })).toBeNull();
  });

  it("finds the brief of this chat only", () => {
    const other = summary({ id: "o", target: { type: "agent", agentId: "b" } });
    const done = summary({ id: "d", status: "completed" });
    expect(findMorningBrief([other, done, summary({})], "a")?.id).toBe("s");
    expect(findMorningBrief([other, done], "a")).toBeNull();
  });
});
