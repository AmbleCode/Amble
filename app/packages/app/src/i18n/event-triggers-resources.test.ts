import { describe, expect, it } from "vitest";
import { eventTriggersResources } from "./resources/event-triggers";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Event trigger strings (ADR-0184)", () => {
  const english = flatten(eventTriggersResources.en);
  const locales = Object.keys(eventTriggersResources) as Array<
    keyof typeof eventTriggersResources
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
    "%s has the same nonempty keys and interpolation fields as English",
    (locale) => {
      const entries = flatten(eventTriggersResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );

  it("keeps Bot untranslated and the safety sentence in every language", () => {
    for (const locale of locales) {
      const resources = eventTriggersResources[locale];
      expect(resources.hint, locale).toContain("Bot");
      expect(resources.safety, locale).toContain("Bot");
      expect(resources.fieldInstruction, locale).toContain("Bot");
    }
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
    const hasStrings = (value: unknown): value is { eventTriggers: unknown } =>
      typeof value === "object" && value !== null && "eventTriggers" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasStrings),
    );
    expect(composed.length).toBeGreaterThanOrEqual(10);
    const titles = composed.map(
      (entry) => (entry.eventTriggers as { title: string }).title,
    );
    for (const locale of locales) {
      expect(titles, locale).toContain(eventTriggersResources[locale].title);
    }
  });
});
