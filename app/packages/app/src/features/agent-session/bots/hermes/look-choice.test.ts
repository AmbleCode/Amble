import { describe, expect, it } from "vitest";
import { LOOK_CHOICES, lookChoiceOf, lookSettingsOf } from "./look-choice";

describe("the look picker", () => {
  it("round-trips every choice through the saved setting", () => {
    for (const choice of LOOK_CHOICES) expect(lookChoiceOf(lookSettingsOf(choice))).toBe(choice);
  });

  it("a schedule replaces the times of day and the other way round", () => {
    expect(lookSettingsOf("hourly")).toEqual({ lookTimes: [], lookEvery: "hourly" });
    expect(lookSettingsOf("morning-evening")).toEqual({
      lookTimes: ["morning", "evening"],
      lookEvery: null,
    });
    expect(lookSettingsOf("never")).toEqual({ lookTimes: [], lookEvery: null });
  });

  it("a saved schedule wins, and a mix with no row shows as none of them", () => {
    expect(lookChoiceOf({ lookTimes: ["evening"], lookEvery: "daily" })).toBe("daily");
    expect(lookChoiceOf({ lookTimes: ["afternoon", "evening"], lookEvery: null })).toBeNull();
  });
});
