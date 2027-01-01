import { describe, expect, it } from "vitest";
import { whenChooserResources } from "./resources/when-chooser";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("When chooser strings", () => {
  const english = flatten(whenChooserResources.en);
  const locales = Object.keys(whenChooserResources) as Array<keyof typeof whenChooserResources>;

  it("covers every supported locale", () => {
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
      const entries = flatten(whenChooserResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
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
    const hasStrings = (value: unknown): value is { whenChooser: unknown } =>
      typeof value === "object" && value !== null && "whenChooser" in value;
    const composed = catalogs.flatMap((module) => Object.values(module).filter(hasStrings));
    expect(composed.length).toBeGreaterThanOrEqual(10);
    const titles = composed.map((entry) => (entry.whenChooser as { title: string }).title);
    for (const locale of locales) {
      expect(titles, locale).toContain(whenChooserResources[locale].title);
    }
  });
});
