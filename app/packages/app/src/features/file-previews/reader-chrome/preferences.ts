/** Session-only reading preferences. Nothing here reads or writes storage. */
export const TEXT_SCALES = [0.9, 1, 1.15, 1.3, 1.5, 1.75] as const;
export const DEFAULT_TEXT_STEP = 1;

export const LINE_SPACINGS = { compact: 1.4, comfortable: 1.6, relaxed: 1.8 } as const;
export type LineSpacing = keyof typeof LINE_SPACINGS;

export const READING_WIDTHS = { narrow: 560, medium: 720, wide: 880 } as const;
export type ReadingWidth = keyof typeof READING_WIDTHS;

export interface ReaderPreferences {
  /** Index into TEXT_SCALES. */
  textStep: number;
  lineSpacing: LineSpacing;
  width: ReadingWidth;
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  textStep: DEFAULT_TEXT_STEP,
  lineSpacing: "comfortable",
  width: "medium",
};

const clampStep = (step: number) => Math.min(TEXT_SCALES.length - 1, Math.max(0, step));

export function stepText(preferences: ReaderPreferences, direction: 1 | -1): ReaderPreferences {
  const textStep = clampStep(preferences.textStep + direction);
  return textStep === preferences.textStep ? preferences : { ...preferences, textStep };
}

export function resetText(preferences: ReaderPreferences): ReaderPreferences {
  return preferences.textStep === DEFAULT_TEXT_STEP
    ? preferences
    : { ...preferences, textStep: DEFAULT_TEXT_STEP };
}

export const canIncreaseText = (p: ReaderPreferences) => p.textStep < TEXT_SCALES.length - 1;
export const canDecreaseText = (p: ReaderPreferences) => p.textStep > 0;
export const isDefaultPreferences = (p: ReaderPreferences) =>
  p.textStep === DEFAULT_TEXT_STEP && p.lineSpacing === "comfortable" && p.width === "medium";

export function textScalePercent(preferences: ReaderPreferences): number {
  return Math.round(TEXT_SCALES[clampStep(preferences.textStep)] * 100);
}

/** Reading size layered on a theme size (fontSize.content / lg): the Appearance base stays. */
export function readerFontSize(base: number, preferences: ReaderPreferences): number {
  return Math.round(base * TEXT_SCALES[clampStep(preferences.textStep)] * 10) / 10;
}

/** Multiplier for a theme size, for styles that read the theme inside `StyleSheet.create`. */
export function readerTextScale(preferences: ReaderPreferences): number {
  return TEXT_SCALES[clampStep(preferences.textStep)];
}

/** Line-height factor of the selected spacing. */
export function readerLineFactor(preferences: ReaderPreferences): number {
  return LINE_SPACINGS[preferences.lineSpacing];
}

export function readerLineHeight(fontSize: number, preferences: ReaderPreferences): number {
  return Math.round(fontSize * LINE_SPACINGS[preferences.lineSpacing] * 10) / 10;
}

export function readerMaxWidth(preferences: ReaderPreferences): number {
  return READING_WIDTHS[preferences.width];
}
