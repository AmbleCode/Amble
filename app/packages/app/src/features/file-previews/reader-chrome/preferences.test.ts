import { describe, expect, it } from "vitest";
import {
  canDecreaseText,
  canIncreaseText,
  DEFAULT_READER_PREFERENCES,
  isDefaultPreferences,
  readerFontSize,
  readerLineFactor,
  readerLineHeight,
  readerMaxWidth,
  readerTextScale,
  resetText,
  stepText,
  textScalePercent,
  TEXT_SCALES,
} from "./preferences";

describe("reader preferences", () => {
  it("starts at 100% comfortable medium", () => {
    expect(DEFAULT_READER_PREFERENCES).toEqual({
      textStep: 1,
      lineSpacing: "comfortable",
      width: "medium",
    });
    expect(textScalePercent(DEFAULT_READER_PREFERENCES)).toBe(100);
    expect(isDefaultPreferences(DEFAULT_READER_PREFERENCES)).toBe(true);
  });

  it("steps within bounds and returns the same object at the edges", () => {
    let prefs = DEFAULT_READER_PREFERENCES;
    for (let i = 0; i < 20; i += 1) prefs = stepText(prefs, 1);
    expect(prefs.textStep).toBe(TEXT_SCALES.length - 1);
    expect(canIncreaseText(prefs)).toBe(false);
    expect(stepText(prefs, 1)).toBe(prefs);
    for (let i = 0; i < 20; i += 1) prefs = stepText(prefs, -1);
    expect(prefs.textStep).toBe(0);
    expect(canDecreaseText(prefs)).toBe(false);
    expect(stepText(prefs, -1)).toBe(prefs);
  });

  it("resets only the size", () => {
    const changed = { ...stepText(DEFAULT_READER_PREFERENCES, 1), lineSpacing: "relaxed" as const };
    const reset = resetText(changed);
    expect(reset.textStep).toBe(1);
    expect(reset.lineSpacing).toBe("relaxed");
    expect(resetText(DEFAULT_READER_PREFERENCES)).toBe(DEFAULT_READER_PREFERENCES);
  });

  it("layers on the theme size instead of replacing it", () => {
    expect(readerFontSize(16, DEFAULT_READER_PREFERENCES)).toBe(16);
    expect(readerFontSize(16, { ...DEFAULT_READER_PREFERENCES, textStep: 4 })).toBe(24);
    expect(readerFontSize(15, { ...DEFAULT_READER_PREFERENCES, textStep: 0 })).toBe(13.5);
    expect(readerLineHeight(16, DEFAULT_READER_PREFERENCES)).toBe(25.6);
    expect(readerLineHeight(16, { ...DEFAULT_READER_PREFERENCES, lineSpacing: "compact" })).toBe(
      22.4,
    );
  });

  it("exposes the scale and line factor for theme-relative styles", () => {
    expect(readerTextScale(DEFAULT_READER_PREFERENCES)).toBe(1);
    expect(readerTextScale({ ...DEFAULT_READER_PREFERENCES, textStep: 5 })).toBe(1.75);
    expect(readerTextScale({ ...DEFAULT_READER_PREFERENCES, textStep: 99 })).toBe(1.75);
    expect(readerLineFactor(DEFAULT_READER_PREFERENCES)).toBe(1.6);
    expect(readerLineFactor({ ...DEFAULT_READER_PREFERENCES, lineSpacing: "relaxed" })).toBe(1.8);
  });

  it("maps width choices to pixel columns", () => {
    expect(readerMaxWidth({ ...DEFAULT_READER_PREFERENCES, width: "narrow" })).toBe(560);
    expect(readerMaxWidth(DEFAULT_READER_PREFERENCES)).toBe(720);
    expect(readerMaxWidth({ ...DEFAULT_READER_PREFERENCES, width: "wide" })).toBe(880);
  });

  it("clamps a corrupt step when reading", () => {
    expect(readerFontSize(10, { ...DEFAULT_READER_PREFERENCES, textStep: 99 })).toBe(17.5);
    expect(readerFontSize(10, { ...DEFAULT_READER_PREFERENCES, textStep: -4 })).toBe(9);
  });
});
