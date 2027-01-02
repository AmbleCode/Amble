import { describe, expect, it } from "vitest";
import { botExtrasResources } from "./resources/bot-extras";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Bot extras strings", () => {
  const english = flatten(botExtrasResources.en);
  const locales = Object.keys(botExtrasResources) as Array<keyof typeof botExtrasResources>;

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
      const entries = flatten(botExtrasResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
      }
    },
  );

  it("says Amble, never another product", () => {
    for (const locale of locales) {
      const all = flatten(botExtrasResources[locale])
        .map(([, text]) => text)
        .join("\n");
      expect(all, locale).not.toMatch(/muse|paseo|lyre/i);
    }
    expect(botExtrasResources.en.told.limit.approvals).toContain("Amble");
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
    const hasNamespace = (value: unknown): value is { botExtras: unknown } =>
      typeof value === "object" && value !== null && "botExtras" in value;
    const composed = catalogs.flatMap((module) => Object.values(module).filter(hasNamespace));
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
