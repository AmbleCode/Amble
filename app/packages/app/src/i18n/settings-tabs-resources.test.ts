import { describe, expect, it } from "vitest";
import { settingsTabsResources } from "./resources/settings-tabs";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();

describe("Settings tab headings", () => {
  const english = flatten(settingsTabsResources.en);
  const locales = Object.keys(settingsTabsResources) as Array<keyof typeof settingsTabsResources>;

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

  it.each(locales)("%s has the same keys, fields and nonempty text as English", (locale) => {
    const entries = flatten(settingsTabsResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
    }
  });
});
