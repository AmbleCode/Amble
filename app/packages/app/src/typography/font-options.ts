import { Platform } from "react-native";
import { isWeb } from "@/constants/platform";
import { DEFAULT_MONO_FONT_STACK, DEFAULT_UI_FONT_STACK } from "@/styles/theme";
import { NATIVE_MONO_FONT_FAMILIES } from "@/terminal/runtime/terminal-font";

export type FontFamilyKind = "interface" | "code";

export interface FontFamilyOption {
  id: string;
  /** Family name for matching a stored stack back to its option; empty for the platform default. */
  family: string;
  label: string;
  /** Committed settings value; "" selects the platform default stack. */
  value: string;
}

export const SYSTEM_FONT_FAMILY_ID = "system";

/** Families people commonly have installed, so the picker starts with real choices. */
const INTERFACE_FONT_FAMILIES = [
  "Arial",
  "DejaVu Sans",
  "Helvetica Neue",
  "IBM Plex Sans",
  "Inter",
  "Lato",
  "Liberation Sans",
  "Noto Sans",
  "Open Sans",
  "Roboto",
  "Segoe UI",
  "Source Sans 3",
  "Tahoma",
  "Trebuchet MS",
  "Ubuntu",
  "Verdana",
] as const;

const CODE_FONT_FAMILIES = [
  "Cascadia Code",
  "Consolas",
  "Courier New",
  "DejaVu Sans Mono",
  "Fira Code",
  "Hack",
  "IBM Plex Mono",
  "Inconsolata",
  "JetBrains Mono",
  "Liberation Mono",
  "Menlo",
  "Monaco",
  "Roboto Mono",
  "SF Mono",
  "Source Code Pro",
  "Ubuntu Mono",
] as const;

function nativeCodeFontFamilies() {
  if (Platform.OS === "ios") return NATIVE_MONO_FONT_FAMILIES.ios;
  if (Platform.OS === "android") return NATIVE_MONO_FONT_FAMILIES.android;
  return NATIVE_MONO_FONT_FAMILIES.default;
}

const NATIVE_CODE_FONT_FAMILIES = nativeCodeFontFamilies();

function optionIdForFamily(family: string): string {
  return family.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** Quote a family only when CSS needs it, so generic keywords stay generic. */
function cssFamilyName(family: string): string {
  return /^[a-zA-Z][a-zA-Z0-9-]*$/.test(family) ? family : `'${family}'`;
}

export function buildFontFamilyOptions(
  kind: FontFamilyKind,
  systemLabel: string,
): FontFamilyOption[] {
  const platformDefault: FontFamilyOption = {
    id: SYSTEM_FONT_FAMILY_ID,
    family: "",
    label: systemLabel,
    value: "",
  };
  if (!isWeb) {
    const families = kind === "code" ? NATIVE_CODE_FONT_FAMILIES : INTERFACE_FONT_FAMILIES;
    return [
      platformDefault,
      ...families.map((family) => ({
        id: optionIdForFamily(family),
        family,
        label: family,
        value: family,
      })),
    ];
  }
  // The interface row only renders on web. Both web kinds lead with the family
  // and keep the platform stack as fallback, so a missing font still renders.
  const families = kind === "interface" ? INTERFACE_FONT_FAMILIES : CODE_FONT_FAMILIES;
  const fallback = kind === "interface" ? DEFAULT_UI_FONT_STACK : DEFAULT_MONO_FONT_STACK;
  return [
    platformDefault,
    ...families.map((family) => ({
      id: optionIdForFamily(family),
      family,
      label: family,
      value: `${cssFamilyName(family)}, ${fallback}`,
    })),
  ];
}

/**
 * The CSS/native font-family a picker should use to preview an option's own
 * typeface. The platform default has no family, and a family-first stack keeps
 * its fallback, so an uninstalled font degrades instead of vanishing.
 */
export function fontPreviewFamily(option: FontFamilyOption | undefined): string | undefined {
  const value = option?.value.trim();
  return value && value.length > 0 ? value : undefined;
}

function firstFamilyName(stack: string): string {
  const [first = ""] = stack.split(",");
  return first
    .trim()
    .replace(/^["']|["']$/g, "")
    .toLowerCase();
}

/** Option id for a stored value: the system id for the default, "" for a custom stack. */
export function matchFontFamilyOptionId(
  options: readonly FontFamilyOption[],
  value: string,
): string {
  if (value.trim().length === 0) return SYSTEM_FONT_FAMILY_ID;
  const first = firstFamilyName(value);
  const match = options.find(
    (option) => option.family.length > 0 && option.family.toLowerCase() === first,
  );
  return match?.id ?? "";
}

export function resolveFontFamilyLabel(
  options: readonly FontFamilyOption[],
  value: string,
): string {
  const option = options.find(
    (candidate) => candidate.id === matchFontFamilyOptionId(options, value),
  );
  return option?.label ?? value.trim();
}

/**
 * A typed custom family becomes a family-first stack on web so an uninstalled
 * font still falls back to the platform default. A typed stack keeps its
 * authored order, and native stays a bare family name.
 */
export function normalizeCustomFontFamily(value: string, kind: FontFamilyKind): string {
  const trimmed = value.trim();
  if (!isWeb || trimmed.length === 0 || trimmed.includes(",")) return trimmed;
  const family = trimmed.replace(/["']/g, "").trim();
  if (family.length === 0) return trimmed;
  const fallback = kind === "interface" ? DEFAULT_UI_FONT_STACK : DEFAULT_MONO_FONT_STACK;
  return `${cssFamilyName(family)}, ${fallback}`;
}
