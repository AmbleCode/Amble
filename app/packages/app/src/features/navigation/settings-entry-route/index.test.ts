import { describe, expect, it } from "vitest";
import { resolveSettingsEntryRoute } from "./index";

describe("Settings entry route", () => {
  it("opens General directly on a split view", () => {
    expect(resolveSettingsEntryRoute({ isCompact: false })).toBe("/settings/general");
  });

  it("never routes a split view through the empty redirect screen", () => {
    expect(resolveSettingsEntryRoute({ isCompact: false })).not.toBe("/settings");
  });

  it("opens the Settings list on a phone", () => {
    expect(resolveSettingsEntryRoute({ isCompact: true })).toBe("/settings");
  });
});
