import { describe, expect, it } from "vitest";
import { sideChatResources } from "./resources/side-chat";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Side chat strings", () => {
  const english = flatten(sideChatResources.en);
  const locales = Object.keys(sideChatResources) as Array<keyof typeof sideChatResources>;

  it("covers every supported locale", () => {
    expect(locales.toSorted()).toEqual([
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

  it.each(locales)("%s has the same keys and placeholders as English", (locale) => {
    const entries = flatten(sideChatResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(text.match(/\{\{\w+\}\}/g), `${locale} ${key}`).toEqual(
        english[index][1].match(/\{\{\w+\}\}/g),
      );
    }
  });
});
