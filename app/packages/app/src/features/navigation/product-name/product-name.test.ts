import { describe, expect, it } from "vitest";
import type { SupportedLocale } from "@/i18n/locales";
import { readBundledOverlayLocale } from "@/features/navigation/i18n-overlay";
import { brandResources, brandText } from "./product-name";
import { en } from "@/features/navigation/i18n-overlay/locales/en";

const LOCALES: readonly SupportedLocale[] = [
  "ar",
  "de",
  "en",
  "es",
  "fr",
  "id",
  "it",
  "ja",
  "ko",
  "pl",
  "pt-BR",
  "ru",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
];

function flattenStrings(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (value === null || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(flattenStrings(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

describe("product name", () => {
  it("replaces the capitalized upstream name and leaves identifiers alone", () => {
    expect(brandText("Welcome to Paseo")).toBe("Welcome to Amble");
    expect(brandText("Kept a paseo command that Paseo didn't install")).toBe(
      "Kept a paseo command that Amble didn't install",
    );
    expect(brandText("Saliendo dePaseo and PaseoCLI")).toBe(
      "Saliendo deAmble and AmbleCLI",
    );
    expect(brandText("$PASEO_PORT and paseo.json")).toBe(
      "$PASEO_PORT and paseo.json",
    );
  });

  it("brands nested resources without changing keys or interpolation", () => {
    const branded = brandResources({
      a: { b: "Paseo {{count}}", c: ["Paseo"] },
      n: 1,
    });
    expect(branded).toEqual({
      a: { b: "Amble {{count}}", c: ["Amble"] },
      n: 1,
    });
  });

  it("leaves no displayed upstream name in the English resources", () => {
    // Values only: translation keys such as `inPaseo` are identifiers and keep their name.
    const displayed = Object.values(flattenStrings(brandResources(en))).filter(
      (value) => /Paseo/.test(value),
    );
    expect(displayed).toEqual([]);
  });

  it.each(LOCALES)(
    "serves %s without the upstream product name",
    async (locale) => {
      const resource = await readBundledOverlayLocale(locale);
      expect(resource).toBeTruthy();
      const displayed = Object.entries(flattenStrings(resource)).filter(
        ([, value]) => /Paseo/.test(value),
      );
      expect(displayed).toEqual([]);
    },
  );
});
