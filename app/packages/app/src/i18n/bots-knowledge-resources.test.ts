import { describe, expect, it } from "vitest";
import { botsKnowledgeResources } from "./resources/bots-knowledge";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const codes = (text: string) =>
  [...text.matchAll(/\(([A-Z_]{6,})\)/g)].map((m) => m[1]);

describe("Bots knowledge panel strings", () => {
  const english = flatten(botsKnowledgeResources.en);
  const locales = Object.keys(botsKnowledgeResources) as Array<
    keyof typeof botsKnowledgeResources
  >;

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
    "%s has the same nonempty keys, interpolation fields and diagnostic codes as English",
    (locale) => {
      const entries = flatten(botsKnowledgeResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
        expect(codes(text), `${locale} ${key}`).toEqual(
          codes(english[index]![1]),
        );
      }
    },
  );

  it("is composed into every locale catalog", async () => {
    const catalogs = await Promise.all([
      import("./resources/amble-locale-ar"),
      import("./resources/amble-locale-es"),
      import("./resources/amble-locale-fr"),
      import("./resources/amble-locale-ja"),
      import("./resources/amble-locale-ko"),
      import("./resources/amble-locale-pt-BR"),
      import("./resources/amble-locale-ru"),
      import("./resources/amble-locale-zh-CN"),
      import("./resources/amble-ported"),
      import("./resources/uk"),
    ]);
    const hasNamespace = (
      value: unknown,
    ): value is { botsKnowledge: unknown } =>
      typeof value === "object" && value !== null && "botsKnowledge" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasNamespace),
    );
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
