import { describe, expect, it } from "vitest";
import { relayNeedsPaidPlan } from "./gate";

describe("relayNeedsPaidPlan", () => {
  it("is true only for a Free host", () => {
    expect(relayNeedsPaidPlan("free")).toBe(true);
  });
  it.each(["premium", "ai", "pro", "business", "enterprise"])("is false for %s", (tier) => {
    expect(relayNeedsPaidPlan(tier)).toBe(false);
  });
  it.each([null, undefined, "", "unknown"])(
    "keeps the relay offered when the plan is %s",
    (tier) => {
      expect(relayNeedsPaidPlan(tier)).toBe(false);
    },
  );
});
