import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/utils/color";
import { THEME_OPTIONS } from "@/styles/theme";

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The tracking state pill: foreground text on the status tint laid over the panel card (surface1). */
function pillBackground(tint: string, surface: string): string {
  const alpha = parseInt(tint.slice(7, 9), 16) / 255;
  const fill = channels(tint);
  const base = channels(surface);
  const mixed = fill.map((value, i) => Math.round(value * alpha + base[i] * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

describe("tracking state pill contrast", () => {
  const themes = THEME_OPTIONS.filter((option) => option.name !== "auto");
  for (const option of themes) {
    const { colors } = option.theme;
    for (const tint of ["statusWarningTint", "statusSuccessTint"] as const) {
      it(`${option.name} ${tint} label meets WCAG AA`, () => {
        const background = pillBackground(colors[tint], colors.surface1);
        expect(contrastRatio(colors.foreground, background)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
