import { describe, expect, it } from "vitest";
import { remoteDesktopPrivacyCurtainResources } from "./resources/remote-desktop-privacy-curtain";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Hide this computer's screen strings", () => {
  const english = flatten(remoteDesktopPrivacyCurtainResources.en);
  const locales = Object.keys(remoteDesktopPrivacyCurtainResources) as Array<
    keyof typeof remoteDesktopPrivacyCurtainResources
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

  it.each(locales)("%s has the same nonempty keys and placeholders as English", (locale) => {
    const entries = flatten(remoteDesktopPrivacyCurtainResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(text.match(/\{\{\w+\}\}/g), `${locale} ${key}`).toEqual(
        english[index]![1].match(/\{\{\w+\}\}/g),
      );
    }
  });
});

describe("Hide this computer's screen wording", () => {
  it("says Amble, never another product name, in every language", () => {
    for (const [locale, copy] of Object.entries(remoteDesktopPrivacyCurtainResources))
      for (const text of Object.values(copy)) {
        expect(text, locale).not.toMatch(/paseo|lyre/i);
      }
  });
});
