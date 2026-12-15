import { describe, expect, it } from "vitest";
import { botsReviewDelegateResources } from "./resources/bots-review-delegate";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Hand-off and review strings", () => {
  const english = flatten(botsReviewDelegateResources.en);
  const locales = Object.keys(botsReviewDelegateResources) as Array<
    keyof typeof botsReviewDelegateResources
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

  it.each(locales)(
    "%s has the same nonempty keys and interpolation fields as English",
    (locale) => {
      const entries = flatten(botsReviewDelegateResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
      }
    },
  );

  it("names a Bot and nothing that needs a plural form", () => {
    expect(fields(botsReviewDelegateResources.en.delegateCurrent)).toEqual(["name"]);
    expect(fields(botsReviewDelegateResources.en.handedOffTo)).toEqual(["name"]);
    for (const locale of locales)
      for (const [, text] of flatten(botsReviewDelegateResources[locale]))
        expect(fields(text)).toEqual(expect.not.arrayContaining(["count"]));
  });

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
    const hasNamespace = (value: unknown): value is { botsReviewDelegate: unknown } =>
      typeof value === "object" && value !== null && "botsReviewDelegate" in value;
    const composed = catalogs.flatMap((module) => Object.values(module).filter(hasNamespace));
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
