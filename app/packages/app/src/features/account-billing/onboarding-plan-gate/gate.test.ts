import { describe, expect, it } from "vitest";
import { relayNeedsPaidPlan } from "./gate";

describe("relayNeedsPaidPlan", () => {
  it.each(["free", "premium", "ai", "pro", "business", "enterprise"])(
    "keeps the relay offered for %s",
    (tier) => {
      expect(relayNeedsPaidPlan(tier)).toBe(false);
    },
  );
  it.each([null, undefined, "", "unknown"])(
    "keeps the relay offered when the plan is %s",
    (tier) => {
      expect(relayNeedsPaidPlan(tier)).toBe(false);
    },
  );
});
