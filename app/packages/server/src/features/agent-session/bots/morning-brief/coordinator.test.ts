import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { ScheduleBotsCoordinator } from "../schedule-guard/index.js";

const brief = (name = "Morning brief", agentId = "chief") =>
  ({
    id: "brief",
    name,
    prompt: "Brief me.",
    target: { type: "agent", agentId },
    runs: [],
  }) as unknown as StoredSchedule;

const asWritten = (schedule: StoredSchedule) => ({ schedule, outsideContent: false });

function coordinator(listSchedules: () => Promise<StoredSchedule[]>, away = false) {
  const host = {
    logger: pino({ level: "silent" }),
    listSchedules,
    personAway: async () => away,
    listAgents: () => [
      { agentId: "scout", name: "Scout", waiting: ["question"], working: false },
      { agentId: "coding", name: "Refactor", waiting: ["tool"], working: true },
    ],
  } as unknown as ConstructorParameters<typeof ScheduleBotsCoordinator>[0];
  const value = new ScheduleBotsCoordinator(host);
  value.setBotAdmission(async (agentId) => (agentId === "coding" ? "ordinary" : "run"));
  return value;
}

describe("a morning brief run", () => {
  it("adds what Bots wait on, leaving other agents out", async () => {
    const { schedule: run } = await coordinator(async () => []).withMorningBrief(
      asWritten(brief()),
      new Date(),
    );
    expect(run.prompt).toMatch(/^Brief me\.\n\nWhat your computer recorded/);
    expect(run.prompt).toContain("Scout: 1 question");
    expect(run.prompt).not.toContain("Refactor");
  });

  it("leaves other schedules and a brief outside a Bot as written", async () => {
    const value = coordinator(async () => []);
    for (const schedule of [brief("Nightly"), brief("Morning brief", "coding")]) {
      expect(await value.withMorningBrief(asWritten(schedule), new Date())).toEqual({
        schedule,
        outsideContent: false,
      });
    }
  });

  it("runs as written when the records cannot be read", async () => {
    const schedule = brief();
    const value = coordinator(async () => {
      throw new Error("unreadable");
    });
    expect(await value.withMorningBrief(asWritten(schedule), new Date())).toEqual(
      asWritten(schedule),
    );
  });

  it("is skipped while the person is away, unless they run it", async () => {
    const value = coordinator(async () => [], true);
    const skipped = await value.withMorningBrief(asWritten(brief()), new Date());
    expect(skipped.skipped).toMatch(/^Skipped while you were away/);
    const manual = await value.withMorningBrief(asWritten(brief()), new Date(), true);
    expect(manual.skipped).toBeUndefined();
    expect(manual.schedule.prompt).toContain("Scout: 1 question");
  });
});
