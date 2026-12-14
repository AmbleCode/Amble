import { describe, expect, it } from "vitest";
import { agUiSettingsResources } from "./resources/ag-ui-settings";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Remote agent (AG-UI) settings strings", () => {
  const english = flatten(agUiSettingsResources.en);
  const locales = Object.keys(agUiSettingsResources) as Array<
    keyof typeof agUiSettingsResources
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
      const entries = flatten(agUiSettingsResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );

  it("keeps the Tier 2 disclosure on the host and names Bot and AG-UI untranslated", () => {
    for (const locale of locales) {
      const resources = agUiSettingsResources[locale];
      expect(resources.disclosure, locale).toContain("{{host}}");
      expect(resources.disclosure, locale).toContain("Bot");
      expect(resources.disclosure, locale).toContain("Amble");
      expect(resources.hint, locale).toContain("Bot");
      expect(resources.hint, locale).toContain("AG-UI");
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
    const hasStrings = (value: unknown): value is { agUiSettings: unknown } =>
      typeof value === "object" && value !== null && "agUiSettings" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasStrings),
    );
    expect(composed.length).toBeGreaterThanOrEqual(10);
    const composedTitles = composed.map(
      (entry) => (entry.agUiSettings as { title: string }).title,
    );
    for (const locale of locales) {
      expect(composedTitles, locale).toContain(
        agUiSettingsResources[locale].title,
      );
    }
  });
});
