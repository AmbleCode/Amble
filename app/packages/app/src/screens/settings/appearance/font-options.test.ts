import { expect, test } from "vitest";
import { isWeb } from "@/constants/platform";
import { DEFAULT_MONO_FONT_STACK, DEFAULT_UI_FONT_STACK } from "@/styles/theme";
import {
  SYSTEM_FONT_FAMILY_ID,
  buildFontFamilyOptions,
  fontPreviewFamily,
  matchFontFamilyOptionId,
  normalizeCustomFontFamily,
  resolveFontFamilyLabel,
  type FontFamilyKind,
} from "./font-options";

const KINDS: readonly FontFamilyKind[] = ["interface", "code"];

const PLATFORM_STACKS: Record<FontFamilyKind, string> = {
  interface: DEFAULT_UI_FONT_STACK,
  code: DEFAULT_MONO_FONT_STACK,
};

function optionsFor(kind: FontFamilyKind) {
  return buildFontFamilyOptions(kind, "System default");
}

test("the platform default leads the list and stores an empty value", () => {
  for (const kind of KINDS) {
    const [first] = optionsFor(kind);
    expect(first.id).toBe(SYSTEM_FONT_FAMILY_ID);
    expect(first.value).toBe("");
  }
});

test("option ids are unique within a kind", () => {
  for (const kind of KINDS) {
    const ids = optionsFor(kind).map((option) => option.id);
    expect(new Set(ids).size).toBe(ids.length);
  }
});

test("web family options lead with the family and fall back to the platform stack", () => {
  expect(isWeb).toBe(true);
  for (const kind of KINDS) {
    const familyOptions = optionsFor(kind).filter((option) => option.family.length > 0);
    expect(familyOptions.length).toBeGreaterThan(0);
    for (const option of familyOptions) {
      const firstFamily = option.value
        .split(",")[0]
        .trim()
        .replace(/^["']|["']$/g, "");
      expect(firstFamily).toBe(option.family);
      expect(option.value.endsWith(PLATFORM_STACKS[kind])).toBe(true);
    }
  }
});

test("matchFontFamilyOptionId maps the empty value and whitespace to the system id", () => {
  for (const kind of KINDS) {
    const options = optionsFor(kind);
    expect(matchFontFamilyOptionId(options, "")).toBe(SYSTEM_FONT_FAMILY_ID);
    expect(matchFontFamilyOptionId(options, "   ")).toBe(SYSTEM_FONT_FAMILY_ID);
  }
});

test("matchFontFamilyOptionId matches bare, quoted, and family-first stacks", () => {
  const options = optionsFor("code");
  const jetbrains = options.find((option) => option.family === "JetBrains Mono");
  expect(jetbrains).toBeDefined();
  const id = jetbrains?.id ?? "";

  expect(matchFontFamilyOptionId(options, "JetBrains Mono")).toBe(id);
  expect(matchFontFamilyOptionId(options, "'JetBrains Mono'")).toBe(id);
  expect(matchFontFamilyOptionId(options, jetbrains?.value ?? "")).toBe(id);

  const courier = options.find((option) => option.family === "Courier New");
  expect(matchFontFamilyOptionId(options, "'Courier New'")).toBe(courier?.id);
});

test("matchFontFamilyOptionId returns an empty id for an unknown family", () => {
  for (const kind of KINDS) {
    expect(matchFontFamilyOptionId(optionsFor(kind), "Some Installed Font")).toBe("");
  }
});

test("resolveFontFamilyLabel returns the option label or a trimmed custom value", () => {
  const options = optionsFor("interface");
  const arial = options.find((option) => option.family === "Arial");
  expect(resolveFontFamilyLabel(options, arial?.value ?? "")).toBe("Arial");
  expect(resolveFontFamilyLabel(options, "")).toBe("System default");
  expect(resolveFontFamilyLabel(options, "  My Custom Font  ")).toBe("My Custom Font");
});

test("normalizeCustomFontFamily wraps a bare family with the platform stack", () => {
  expect(normalizeCustomFontFamily("Arial", "interface")).toBe(`Arial, ${DEFAULT_UI_FONT_STACK}`);
  expect(normalizeCustomFontFamily("  JetBrains Mono  ", "code")).toBe(
    `'JetBrains Mono', ${DEFAULT_MONO_FONT_STACK}`,
  );
});

test("normalizeCustomFontFamily keeps an authored stack verbatim", () => {
  const stack = "Inter, system-ui, sans-serif";
  expect(normalizeCustomFontFamily(stack, "interface")).toBe(stack);
});

test("normalizeCustomFontFamily keeps whitespace-only input empty", () => {
  for (const kind of KINDS) {
    expect(normalizeCustomFontFamily("   ", kind)).toBe("");
  }
});

test("normalizeCustomFontFamily strips quotes from a bare family", () => {
  expect(normalizeCustomFontFamily('"Arial"', "interface")).toBe(`Arial, ${DEFAULT_UI_FONT_STACK}`);
});

test("fontPreviewFamily previews a family with its fallback and skips the platform default", () => {
  const options = optionsFor("interface");
  const arial = options.find((option) => option.family === "Arial");
  // The full family-first stack is the preview value, so a missing font falls back.
  expect(fontPreviewFamily(arial)).toBe(arial?.value);
  expect(fontPreviewFamily(arial)?.startsWith("Arial,")).toBe(true);
  // The platform default has no family to preview.
  expect(fontPreviewFamily(options[0])).toBeUndefined();
  expect(fontPreviewFamily(undefined)).toBeUndefined();
});
