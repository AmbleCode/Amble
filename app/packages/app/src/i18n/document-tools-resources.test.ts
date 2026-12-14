import { describe, expect, it } from "vitest";
import { documentToolsResources } from "./resources/document-tools";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Document tools strings", () => {
  const english = flatten(documentToolsResources.en);
  const locales = Object.keys(documentToolsResources) as Array<
    keyof typeof documentToolsResources
  >;

  it("covers every supported locale", () => {
    expect(locales.toSorted()).toEqual([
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

  it.each(locales)(
    "%s has the same keys and placeholders as English",
    (locale) => {
      const entries = flatten(documentToolsResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(text.match(/\{\{\w+\}\}/g), `${locale} ${key}`).toEqual(
          english[index][1].match(/\{\{\w+\}\}/g),
        );
      }
    },
  );
});
