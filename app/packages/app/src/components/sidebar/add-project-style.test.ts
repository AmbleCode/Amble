import { describe, expect, it } from "vitest";
import { darkTheme, lightTheme } from "@/styles/theme";
import {
  ADD_PROJECT_POINTER_MIN_HEIGHT,
  ADD_PROJECT_TOUCH_MIN_HEIGHT,
  addProjectButtonTokens,
  addProjectLabelTokens,
} from "./add-project-style";

function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe.each([
  ["dark", darkTheme],
  ["light", lightTheme],
])("Add project button in the %s theme", (_name, theme) => {
  it("uses the thin neutral border of the computer selector, not a filled surface", () => {
    expect(addProjectButtonTokens(theme).borderColor).toBe(theme.colors.border);
  });

  it("keeps Amble's 8px corners rather than the squarer shared Button", () => {
    expect(addProjectButtonTokens(theme).borderRadius).toBe(8);
    expect(addProjectButtonTokens(theme).borderRadius).toBe(theme.borderRadius.lg);
    expect(addProjectButtonTokens(theme).borderRadius).toBeGreaterThan(theme.borderRadius.base);
  });

  it("keeps Amble's regular-weight label rather than the shared Button's medium", () => {
    expect(addProjectLabelTokens(theme)).toEqual({ fontWeight: theme.fontWeight.normal });
    expect(addProjectLabelTokens(theme).fontWeight).not.toBe(theme.fontWeight.medium);
  });

  it("reads on the sidebar surface at WCAG AA for its label and icon", () => {
    expect(contrast(theme.colors.foreground, theme.colors.surfaceSidebar)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("keeps a visible border against the sidebar so it still reads as a button", () => {
    expect(contrast(theme.colors.border, theme.colors.surfaceSidebar)).toBeGreaterThan(1.1);
  });
});

it("keeps a 44px touch target on compact layouts", () => {
  expect(ADD_PROJECT_TOUCH_MIN_HEIGHT).toBeGreaterThanOrEqual(44);
  expect(ADD_PROJECT_POINTER_MIN_HEIGHT).toBeLessThan(ADD_PROJECT_TOUCH_MIN_HEIGHT);
});
