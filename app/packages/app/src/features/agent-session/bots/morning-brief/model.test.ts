import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { describe, expect, it } from "vitest";
import {
  briefCron,
  briefTimeOf,
  coveredBots,
  findLooks,
  findMorningBrief,
  LOOK_CHOICES,
  onAgent,
  leftOutAfter,
  otherMorningBriefs,
  parseBriefTime,
} from "./model";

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

  it("sees a brief on another conversation", () => {
    const other = summary({ id: "o", target: { type: "agent", agentId: "b" } });
    expect(otherMorningBriefs([other, summary({})], "a").map((entry) => entry.id)).toEqual(["o"]);
  });

  it("covers every other Bot on this computer until one is left out", () => {
    const data = {
      dots: [
        { id: "chief", name: "Chief" },
        { id: "scout", name: "Scout" },
        { id: "away", name: "Away" },
      ],
      chats: [
        { dotId: "scout", serverId: "host", agentId: "s1" },
        { dotId: "scout", serverId: "host", agentId: "s2" },
        { dotId: "away", serverId: "other", agentId: "w1" },
      ],
    };
    const [scout, ...rest] = coveredBots(data, "host", "chief", []);
    expect(rest).toEqual([]);
    expect(scout).toMatchObject({ name: "Scout", covered: true });
    const leftOut = leftOutAfter(["gone"], scout!, false);
    expect(leftOut).toEqual(["gone", "s1", "s2"]);
    expect(coveredBots(data, "host", "chief", leftOut)[0]?.covered).toBe(false);
    expect(leftOutAfter(leftOut, scout!, true)).toEqual(["gone"]);
  });

  it("finds looks and keeps them on weekdays", () => {
    const look = summary({ id: "l", name: "Chief of Staff look" });
    expect(findLooks([look, summary({})]).map((entry) => entry.id)).toEqual(["l"]);
    expect(onAgent(look, "a")).toBe(true);
    expect(onAgent(look, "b")).toBe(false);
    expect(LOOK_CHOICES.every((choice) => choice.cron.endsWith("1-5"))).toBe(true);
  });
});
