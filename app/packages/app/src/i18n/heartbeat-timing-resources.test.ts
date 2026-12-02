import { describe, expect, it } from "vitest";
import { heartbeatTimingResources } from "./resources/heartbeat-timing";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Heartbeat timing strings", () => {
  const english = flatten(heartbeatTimingResources.en);
  const locales = Object.keys(heartbeatTimingResources) as Array<
    keyof typeof heartbeatTimingResources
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

  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    const entries = flatten(heartbeatTimingResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of entries) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
    }
  });
});

describe("Heartbeat timing catalog", () => {
  it("keeps the {{time}} placeholder in every locale", () => {
    for (const [locale, strings] of Object.entries(heartbeatTimingResources)) {
      expect(strings.nextIn, locale).toContain("{{time}}");
    }
  });
});
