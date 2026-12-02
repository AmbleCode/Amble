import { describe, expect, it } from "vitest";
import {
  minimumVoiceControlsRowWidth,
  shouldCondenseVoiceControls,
  showsInlineVoiceMode,
} from "./voice-controls-fit";

const base = {
  // Narrower than the touch minimum: 7 controls x (36 px disc + 0 gap) = 252 px.
  rowWidth: 240,
  sizing: "touch" as const,
  hasMultipleVoiceOptions: true,
  shared: true,
  hasUsageInRow: false,
  hasAttachment: true,
};

describe("voice controls fit", () => {
  it("condenses both voice buttons on a narrow touch row", () => {
    expect(shouldCondenseVoiceControls(base)).toBe(true);
  });
  it("keeps both buttons on a wide pointer row", () => {
    expect(shouldCondenseVoiceControls({ ...base, sizing: "pointer", rowWidth: 600 })).toBe(false);
  });
  it("never condenses before the first layout, with one option, or off the shared row", () => {
    expect(shouldCondenseVoiceControls({ ...base, rowWidth: 0 })).toBe(false);
    expect(shouldCondenseVoiceControls({ ...base, hasMultipleVoiceOptions: false })).toBe(false);
    expect(shouldCondenseVoiceControls({ ...base, shared: false })).toBe(false);
  });
  it("reserves one more control when usage sits in the row", () => {
    const without = minimumVoiceControlsRowWidth(base);
    const withUsage = minimumVoiceControlsRowWidth({ ...base, hasUsageInRow: true });
    expect(withUsage).toBeGreaterThan(without);
    expect(shouldCondenseVoiceControls({ ...base, rowWidth: without })).toBe(false);
    expect(shouldCondenseVoiceControls({ ...base, rowWidth: without, hasUsageInRow: true })).toBe(
      true,
    );
  });
});

describe("inline voice mode", () => {
  it("shows beside dictation while Send or Stop holds the trailing disc", () => {
    expect(showsInlineVoiceMode("send")).toBe(true);
    expect(showsInlineVoiceMode("active")).toBe(true);
    expect(showsInlineVoiceMode("none")).toBe(true);
  });
  it("is not repeated when the trailing disc is already voice mode", () => {
    expect(showsInlineVoiceMode("voiceMode")).toBe(false);
  });
});
