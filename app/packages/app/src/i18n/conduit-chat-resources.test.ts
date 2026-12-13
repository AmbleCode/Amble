import { describe, expect, it } from "vitest";
import { computerControlResources } from "./resources/computer-control";
import { messageReactionsResources } from "./resources/message-reactions";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe.each([
  ["Reaction", messageReactionsResources],
  ["Computer control", computerControlResources],
] as const)("%s strings", (_name, resources) => {
  const english = flatten(resources.en);
  const locales = Object.keys(resources) as Array<keyof typeof resources>;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual([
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
    "%s has the same nonempty keys and placeholders as English",
    (locale) => {
      const entries = flatten(resources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(text.match(/\{\{\w+\}\}/g)?.sort(), `${locale} ${key}`).toEqual(
          english[index]![1].match(/\{\{\w+\}\}/g)?.sort(),
        );
      }
    },
  );
});
