import { describe, expect, it } from "vitest";
import { voicePreviewResources } from "./resources/voice-preview";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Voice preview strings", () => {
  const english = flatten(voicePreviewResources.en);
  const locales = Object.keys(voicePreviewResources) as Array<
    keyof typeof voicePreviewResources
  >;

  it("covers every supported locale", () => {
    expect(locales.sort()).toEqual([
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
    ]);
  });

  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    const entries = flatten(voicePreviewResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of entries) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
    }
  });
});
