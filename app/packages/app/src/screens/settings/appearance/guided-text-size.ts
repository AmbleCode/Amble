import {
  DEFAULT_CODE_FONT_SIZE,
  DEFAULT_CONTENT_FONT_SIZE,
  DEFAULT_UI_BASE_FONT_SIZE,
  MAX_CODE_FONT_SIZE,
  MAX_CONTENT_FONT_SIZE,
  MAX_UI_BASE_FONT_SIZE,
  MIN_CODE_FONT_SIZE,
  MIN_CONTENT_FONT_SIZE,
  MIN_UI_BASE_FONT_SIZE,
  type AppSettings,
} from "@/hooks/use-settings";

export interface GuidedTextSizePreset {
  value: string;
  label: string;
  uiBaseFontSize: number;
  contentFontSize: number;
  codeFontSize: number;
}

export type GuidedTextSizeSettings = Pick<
  AppSettings,
  "uiBaseFontSize" | "contentFontSize" | "codeFontSize"
>;

export const CUSTOM_TEXT_SIZE = "custom";

function clampFontSize(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

// Delta-based off the platform defaults so native and web keep their own
// baseline; every value is clamped with the same bounds the numeric fields use.
export const GUIDED_TEXT_SIZE_PRESETS: readonly GuidedTextSizePreset[] = [
  {
    value: "smaller",
    label: "Smaller",
    uiBaseFontSize: clampFontSize(
      DEFAULT_UI_BASE_FONT_SIZE - 2,
      MIN_UI_BASE_FONT_SIZE,
      MAX_UI_BASE_FONT_SIZE,
    ),
    contentFontSize: clampFontSize(
      DEFAULT_CONTENT_FONT_SIZE - 2,
      MIN_CONTENT_FONT_SIZE,
      MAX_CONTENT_FONT_SIZE,
    ),
    codeFontSize: clampFontSize(DEFAULT_CODE_FONT_SIZE - 1, MIN_CODE_FONT_SIZE, MAX_CODE_FONT_SIZE),
  },
  {
    value: "default",
    label: "Default",
    uiBaseFontSize: DEFAULT_UI_BASE_FONT_SIZE,
    contentFontSize: DEFAULT_CONTENT_FONT_SIZE,
    codeFontSize: DEFAULT_CODE_FONT_SIZE,
  },
  {
    value: "larger",
    label: "Larger",
    uiBaseFontSize: clampFontSize(
      DEFAULT_UI_BASE_FONT_SIZE + 2,
      MIN_UI_BASE_FONT_SIZE,
      MAX_UI_BASE_FONT_SIZE,
    ),
    contentFontSize: clampFontSize(
      DEFAULT_CONTENT_FONT_SIZE + 2,
      MIN_CONTENT_FONT_SIZE,
      MAX_CONTENT_FONT_SIZE,
    ),
    codeFontSize: clampFontSize(DEFAULT_CODE_FONT_SIZE + 2, MIN_CODE_FONT_SIZE, MAX_CODE_FONT_SIZE),
  },
  {
    value: "largest",
    label: "Largest",
    uiBaseFontSize: clampFontSize(
      DEFAULT_UI_BASE_FONT_SIZE + 4,
      MIN_UI_BASE_FONT_SIZE,
      MAX_UI_BASE_FONT_SIZE,
    ),
    contentFontSize: clampFontSize(
      DEFAULT_CONTENT_FONT_SIZE + 4,
      MIN_CONTENT_FONT_SIZE,
      MAX_CONTENT_FONT_SIZE,
    ),
    codeFontSize: clampFontSize(DEFAULT_CODE_FONT_SIZE + 3, MIN_CODE_FONT_SIZE, MAX_CODE_FONT_SIZE),
  },
];

/** Which segment a stored triple maps to, or `CUSTOM_TEXT_SIZE` when none match. */
export function matchGuidedTextSize(settings: GuidedTextSizeSettings): string {
  const match = GUIDED_TEXT_SIZE_PRESETS.find(
    (preset) =>
      preset.uiBaseFontSize === settings.uiBaseFontSize &&
      preset.contentFontSize === settings.contentFontSize &&
      preset.codeFontSize === settings.codeFontSize,
  );
  return match ? match.value : CUSTOM_TEXT_SIZE;
}

/** The stored triple for a preset; null for `custom` (detection only, not selectable). */
export function resolveGuidedTextSize(value: string): GuidedTextSizePreset | null {
  return GUIDED_TEXT_SIZE_PRESETS.find((preset) => preset.value === value) ?? null;
}
