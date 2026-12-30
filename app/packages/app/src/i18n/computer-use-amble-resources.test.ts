import { describe, expect, it } from "vitest";
import { computerUseAmbleResources } from "./resources/computer-use-amble";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Amble control switch strings", () => {
  const english = flatten(computerUseAmbleResources.en);
  const locales = Object.keys(computerUseAmbleResources) as Array<
    keyof typeof computerUseAmbleResources
  >;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual([
      "ar",
      "en",
      "es",
      "fr",
      "ja",
      "ko",
      "pt-BR",
      "ru",
      "uk",
      "zh-CN",
    ]);
  });

  it.each(locales)("%s has the same nonempty keys as English and names Amble", (locale) => {
    const entries = flatten(computerUseAmbleResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of entries) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(text, `${locale} ${key}`).not.toMatch(/paseo|lyre/i);
    }
    expect(
      flatten(computerUseAmbleResources[locale]).some(([, text]) => text.includes("Amble")),
    ).toBe(true);
  });
});
