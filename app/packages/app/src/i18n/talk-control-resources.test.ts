import { describe, expect, it } from "vitest";
import { talkControlResources } from "./resources/talk-control";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Talk, it clicks strings", () => {
  const english = flatten(talkControlResources.en);
  const locales = Object.keys(talkControlResources) as Array<keyof typeof talkControlResources>;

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

  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    const entries = flatten(talkControlResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of entries) expect(text.trim(), `${locale} ${key}`).not.toBe("");
  });
});
