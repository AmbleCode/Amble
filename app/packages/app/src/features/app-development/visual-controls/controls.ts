import type { VisualControlDefinition, VisualControlId, VisualTokenSource } from "./types";

// A bounded set. Every option id is resolvable through `VisualTokenSource`, and
// no control accepts a free-form value: the UI can only emit what is listed
// here, so a change set is always reviewable and reproducible.
export const VISUAL_CONTROLS: readonly VisualControlDefinition[] = [
  {
    id: "padding",
    label: "Padding",
    hint: "Space inside the selected box.",
    property: "padding",
    tokenGroup: "spacing",
    options: [
      { id: "0", label: "0" },
      { id: "1", label: "4" },
      { id: "2", label: "8" },
      { id: "4", label: "16" },
      { id: "6", label: "24" },
    ],
  },
  {
    id: "fontSize",
    label: "Size",
    hint: "Text size, using the interface ramp.",
    property: "font-size",
    tokenGroup: "fontSize",
    options: [
      { id: "sm", label: "S" },
      { id: "base", label: "M" },
      { id: "lg", label: "L" },
      { id: "xl", label: "XL" },
      { id: "2xl", label: "2XL" },
    ],
  },
  {
    id: "fontWeight",
    label: "Weight",
    hint: "Text weight tier.",
    property: "font-weight",
    tokenGroup: "fontWeight",
    options: [
      { id: "normal", label: "Normal" },
      { id: "medium", label: "Medium" },
      { id: "semibold", label: "Semibold" },
      { id: "bold", label: "Bold" },
    ],
  },
  {
    id: "textAlign",
    label: "Align",
    hint: "Horizontal text alignment.",
    property: "text-align",
    tokenGroup: null,
    options: [
      { id: "left", label: "Left" },
      { id: "center", label: "Center" },
      { id: "right", label: "Right" },
    ],
  },
  {
    id: "textColor",
    label: "Text colour",
    hint: "Semantic foreground token.",
    property: "color",
    tokenGroup: "colors",
    options: [
      { id: "foreground", label: "Text" },
      { id: "foregroundMuted", label: "Muted" },
      { id: "accent", label: "Accent" },
      { id: "destructive", label: "Danger" },
    ],
  },
  {
    id: "backgroundColor",
    label: "Background",
    hint: "Semantic surface token.",
    property: "background-color",
    tokenGroup: "colors",
    options: [
      { id: "surface0", label: "S0" },
      { id: "surface1", label: "S1" },
      { id: "surface2", label: "S2" },
      { id: "surface3", label: "S3" },
    ],
  },
];

const CONTROLS_BY_ID = new Map<VisualControlId, VisualControlDefinition>(
  VISUAL_CONTROLS.map((control) => [control.id, control]),
);

export function getVisualControl(id: VisualControlId): VisualControlDefinition | undefined {
  return CONTROLS_BY_ID.get(id);
}

/** True when `optionId` is one of the control's bounded options. */
export function isBoundedOption(control: VisualControlDefinition, optionId: string): boolean {
  return control.options.some((option) => option.id === optionId);
}

/**
 * Resolve one bounded option to its CSS value. Returns null when the option is
 * not in the catalog or the token is missing from the source, so a caller never
 * emits a declaration it cannot explain.
 */
export function resolveControlValue(
  control: VisualControlDefinition,
  optionId: string,
  tokens: VisualTokenSource,
): string | null {
  if (!isBoundedOption(control, optionId)) return null;
  switch (control.tokenGroup) {
    case "spacing": {
      const value = tokens.spacing[optionId];
      return typeof value === "number" ? `${value}px` : null;
    }
    case "fontSize": {
      const value = tokens.fontSize[optionId];
      return typeof value === "number" ? `${value}px` : null;
    }
    case "fontWeight":
      return tokens.fontWeight[optionId] ?? null;
    case "colors":
      return tokens.colors[optionId] ?? null;
    default:
      return optionId;
  }
}

/**
 * Canonical React Native style property for each control, used by the live
 * surface preview where CSS property names do not apply.
 */
export const VISUAL_CONTROL_RN_STYLE_KEY: Readonly<Record<VisualControlId, string>> = {
  padding: "padding",
  fontSize: "fontSize",
  fontWeight: "fontWeight",
  textAlign: "textAlign",
  textColor: "color",
  backgroundColor: "backgroundColor",
};

/**
 * React Native values are unitless for lengths, so the resolved `16px` becomes
 * the number 16 while colours pass through unchanged.
 */
export function toReactNativeValue(controlId: VisualControlId, value: string): string | number {
  if (controlId === "padding" || controlId === "fontSize") {
    const match = /^(-?\d+(?:\.\d+)?)px$/.exec(value);
    if (match) return Number(match[1]);
  }
  return value;
}
