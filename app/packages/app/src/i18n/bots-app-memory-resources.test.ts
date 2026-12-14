import { describe, expect, it } from "vitest";
import { botsAppMemoryResources } from "./resources/bots-app-memory";

const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Bot app memory strings", () => {
  const english = Object.entries(botsAppMemoryResources.en);
  const locales = Object.keys(botsAppMemoryResources) as Array<
    keyof typeof botsAppMemoryResources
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
    "%s has the same nonempty keys and fields as English",
    (locale) => {
      const entries = Object.entries(botsAppMemoryResources[locale]) as Array<
        [string, string]
      >;
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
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
    const hasNamespace = (value: unknown) =>
      typeof value === "object" && value !== null && "botsAppMemory" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasNamespace),
    );
    expect(composed).toHaveLength(10);
  });
});
