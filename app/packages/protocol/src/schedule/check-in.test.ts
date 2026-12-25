import { describe, expect, it } from "vitest";
import { CHECK_IN_UNANSWERED_PAUSE_MS, checkInNeedsLine, isCheckInUnanswered } from "./check-in.js";

const created = "2026-12-01T00:00:00.000Z";
const raisedAt = "2026-12-02T00:00:00.000Z";
const due = Date.parse(raisedAt) + CHECK_IN_UNANSWERED_PAUSE_MS;
const run = (output: string) => ({ status: "succeeded", endedAt: raisedAt, output });
const schedule = { name: "Check-in: inbox", createdAt: created, runs: [run("Needs you: reply")] };

describe("check-in rules", () => {
  it("reads the last Needs you line and ignores nothing", () => {
    expect(checkInNeedsLine("Looked.\nNeeds you: reply to Sam")).toBe("reply to Sam");
    expect(checkInNeedsLine("Needs you: nothing")).toBeNull();
    expect(checkInNeedsLine(null)).toBeNull();
  });

  it("pauses only once a raised item has waited 14 days unanswered", () => {
    expect(isCheckInUnanswered(schedule, due - 1)).toBe(false);
    expect(isCheckInUnanswered(schedule, due)).toBe(true);
    expect(isCheckInUnanswered({ ...schedule, checkInAnsweredAt: raisedAt }, due)).toBe(false);
  });

  it("never pauses a quiet check-in or another schedule", () => {
    expect(isCheckInUnanswered({ ...schedule, runs: [run("Needs you: nothing")] }, due)).toBe(
      false,
    );
    expect(isCheckInUnanswered({ ...schedule, name: "Nightly build" }, due)).toBe(false);
  });
});
