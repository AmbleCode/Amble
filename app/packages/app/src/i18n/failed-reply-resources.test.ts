import { describe, expect, it } from "vitest";
import { failedReplyResources } from "./resources/failed-reply";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Failed reply strings", () => {
  const english = flatten(failedReplyResources.en);
  const locales = Object.keys(failedReplyResources) as Array<keyof typeof failedReplyResources>;

  it("covers every supported locale", () => {
    expect(locales.sort()).toEqual([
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

  it.each(locales)("%s has the same nonempty keys and placeholders as English", (locale) => {
    const entries = flatten(failedReplyResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(text.match(/\{\{\w+\}\}/g), `${locale} ${key}`).toEqual(
        english[index]![1].match(/\{\{\w+\}\}/g),
      );
    }
  });
});
