import { describe, expect, it } from "vitest";
import { resolveScheduledTurn, scheduleIdFromLabels } from "./scheduled-turn-model";

const labels = { "amble.schedule-id": "sched-1", "amble.schedule-run": "run-1" };

describe("scheduleIdFromLabels", () => {
  it("reads the schedule id label", () => {
    expect(scheduleIdFromLabels(labels)).toBe("sched-1");
    expect(scheduleIdFromLabels({})).toBeNull();
    expect(scheduleIdFromLabels(undefined)).toBeNull();
    expect(scheduleIdFromLabels({ "amble.schedule-id": "  " })).toBeNull();
  });
});

describe("resolveScheduledTurn", () => {
  const base = {
    labels,
    isFirstUserMessage: true,
    hasOlderHistory: false,
    text: "Summarise the inbox",
    schedulePrompt: null,
  };

  it("marks the first turn of a schedule run", () => {
    expect(resolveScheduledTurn(base)).toEqual({ scheduleId: "sched-1" });
  });

  it("does not mark an ordinary conversation", () => {
    expect(resolveScheduledTurn({ ...base, labels: {} })).toBeNull();
    expect(
      resolveScheduledTurn({ ...base, labels: { "amble.session-handoff": "summary" } }),
    ).toBeNull();
  });

  it("does not mark follow-up turns typed into the run", () => {
    expect(
      resolveScheduledTurn({ ...base, isFirstUserMessage: false, text: "also do X" }),
    ).toBeNull();
  });

  it("does not trust the first loaded turn while older history is unloaded", () => {
    expect(resolveScheduledTurn({ ...base, hasOlderHistory: true })).toBeNull();
  });

  it("marks by prompt text when the schedule is known, even with older history", () => {
    expect(
      resolveScheduledTurn({
        ...base,
        isFirstUserMessage: false,
        hasOlderHistory: true,
        text: "Summarise   the inbox\n",
        schedulePrompt: "Summarise the inbox",
      }),
    ).toEqual({ scheduleId: "sched-1" });
  });

  it("a known schedule whose prompt differs does not mark a later turn", () => {
    expect(
      resolveScheduledTurn({
        ...base,
        isFirstUserMessage: false,
        text: "different",
        schedulePrompt: "Summarise the inbox",
      }),
    ).toBeNull();
  });
});
