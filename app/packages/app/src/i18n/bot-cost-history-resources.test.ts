import { describe, expect, it } from "vitest";
import { botCostHistoryResources } from "./resources/bot-cost-history";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();

describe("Bot cost history strings", () => {
  const english = flatten(botCostHistoryResources.en);
  const locales = Object.keys(botCostHistoryResources) as Array<
    keyof typeof botCostHistoryResources
  >;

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
    const entries = flatten(botCostHistoryResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
    }
  });
});
