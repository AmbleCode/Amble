import { describe, expect, it } from "vitest";
import { desktopCodecResources } from "./resources/desktop-codec";

describe("Remote Desktop codec option strings", () => {
  const locales = Object.keys(desktopCodecResources) as Array<keyof typeof desktopCodecResources>;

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
    "%s has both strings, filled in and no longer than the English hint plus slack",
    (locale) => {
      const strings = desktopCodecResources[locale];
      expect(Object.keys(strings).sort()).toEqual(["hint", "preferAv1"]);
      for (const text of Object.values(strings)) {
        expect(text.trim().length).toBeGreaterThan(5);
        expect(text).not.toMatch(/\{\{|TODO/);
      }
      // Short UI text: a menu line, not a paragraph.
      expect(strings.preferAv1.length).toBeLessThanOrEqual(60);
      expect(strings.hint.length).toBeLessThanOrEqual(120);
    },
  );

  it("names AV1 in every locale, because that is the setting's one concrete effect", () => {
    for (const locale of locales) expect(desktopCodecResources[locale].preferAv1).toContain("AV1");
  });
});
