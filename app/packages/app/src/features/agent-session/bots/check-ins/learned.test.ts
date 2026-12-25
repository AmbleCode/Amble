import { describe, expect, it } from "vitest";
import {
  cleanLearned,
  LEARNED_MAX_POINTS,
  readLearned,
  withFeedback,
  writeLearned,
} from "./learned";
import { buildCheckInPrompt } from "./model";

const prompt = buildCheckInPrompt({ subject: "Inbox", focus: "" });

describe("check-in learned points", () => {
  it("round-trips through the saved prompt and keeps the closing instruction last", () => {
    const next = writeLearned(prompt, ["Only raise invoices over $1,000", "- Skip newsletters"]);
    expect(readLearned(next)).toEqual(["Only raise invoices over $1,000", "Skip newsletters"]);
    expect(next.split("\n").at(-1)).toContain("End with one last line");
    expect(writeLearned(next, [])).toBe(prompt);
  });

  it("replaces an earlier opposite verdict", () => {
    const liked = withFeedback([], true, "Inbox", "Reply to Sam");
    expect(withFeedback(liked, false, "Inbox", "Reply to Sam")).toEqual([
      "Not worth raising (Inbox): Reply to Sam",
    ]);
  });

  it("drops credentials and keeps the newest points", () => {
    expect(cleanLearned(["password: hunter2"])).toEqual([]);
    const many = Array.from({ length: LEARNED_MAX_POINTS + 2 }, (_, index) => `point ${index}`);
    expect(cleanLearned(many)[0]).toBe("point 2");
  });
});
