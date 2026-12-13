import { describe, expect, it } from "vitest";
import { browserAgentAccessResources } from "./resources/browser-agent-access";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Browser agent access strings", () => {
  const english = flatten(browserAgentAccessResources.en);
  const locales = Object.keys(browserAgentAccessResources) as Array<
    keyof typeof browserAgentAccessResources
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
      const entries = flatten(browserAgentAccessResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );

  it("keeps the identifiers the owner types untranslated and the product named Amble", () => {
    for (const locale of locales) {
      const resources = browserAgentAccessResources[locale];
      expect(resources.listHelp, locale).toContain("agent:ID");
      expect(resources.listHelp, locale).toContain("workspace:ID");
      expect(resources.invalid, locale).toContain("{{lines}}");
      expect(resources.hintAll, locale).toContain("Amble");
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
    const hasStrings = (
      value: unknown,
    ): value is { browserAgentAccess: unknown } =>
      typeof value === "object" &&
      value !== null &&
      "browserAgentAccess" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasStrings),
    );
    expect(composed.length).toBeGreaterThanOrEqual(10);
    const composedLabels = composed.map(
      (entry) => (entry.browserAgentAccess as { label: string }).label,
    );
    for (const locale of locales) {
      expect(composedLabels, locale).toContain(
        browserAgentAccessResources[locale].label,
      );
    }
  });
});
