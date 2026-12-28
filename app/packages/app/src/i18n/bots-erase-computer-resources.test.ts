import { describe, expect, it } from "vitest";
import { botsEraseComputerResources } from "./resources/bots-erase-computer";

const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const entries = (locale: keyof typeof botsEraseComputerResources) =>
  Object.entries(botsEraseComputerResources[locale]) as Array<[string, string]>;

describe("Bot computer erase strings", () => {
  const english = entries("en");
  const locales = Object.keys(botsEraseComputerResources) as Array<
    keyof typeof botsEraseComputerResources
  >;

  it("covers all ten supported locales", () => {
    expect([...locales].sort()).toEqual([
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
      const list = entries(locale);
      expect(list.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of list.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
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
    const hasNamespace = (value: unknown): value is { botsEraseComputer: unknown } =>
      typeof value === "object" && value !== null && "botsEraseComputer" in value;
    const composed = catalogs.flatMap((module) => Object.values(module).filter(hasNamespace));
    expect(composed.length).toBeGreaterThanOrEqual(10);
    // Loading ten whole catalogs is slow on a busy machine.
  }, 60_000);
});
