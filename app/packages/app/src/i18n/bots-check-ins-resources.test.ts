import { describe, expect, it } from "vitest";
import { botsCheckInsResources } from "./resources/bots-check-ins";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Check-in strings", () => {
  const english = flatten(botsCheckInsResources.en);
  const locales = Object.keys(botsCheckInsResources) as Array<
    keyof typeof botsCheckInsResources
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

  it.each(locales)(
    "%s has the same nonempty keys and interpolation fields as English",
    (locale) => {
      const entries = flatten(botsCheckInsResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );

  it("has the offer, duplicate and item strings (slice 2) in every locale", () => {
    const keys = [
      "offerTitle",
      "offerBody",
      "offerFocus",
      "offerAccept",
      "offerDecline",
      "offerDeclined",
      "offerOn",
      "errDuplicate",
      "itemsTitle",
      "itemFrom",
      "itemWork",
      "itemHide",
      "itemStaged",
      "itemStagedAlready",
      "errStage",
      "itemFromBot",
    ];
    for (const locale of locales)
      for (const key of keys)
        expect(
          (botsCheckInsResources[locale] as Record<string, string>)[key],
          `${locale} ${key}`,
        ).toBeTruthy();
    expect(fields(botsCheckInsResources.en.errDuplicate)).toEqual(["name"]);
    expect(fields(botsCheckInsResources.en.offerTitle)).toEqual(["subject"]);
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
    const hasNamespace = (value: unknown): value is { botsCheckIns: unknown } =>
      typeof value === "object" && value !== null && "botsCheckIns" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasNamespace),
    );
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
