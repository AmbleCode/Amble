import { describe, expect, it } from "vitest";
import { readBundledOverlayLocale } from "@/features/navigation/i18n-overlay";
import { contextHandoffSettingResources } from "./resources/context-handoff-setting";

describe("context handoff setting strings", () => {
  const locales = Object.keys(contextHandoffSettingResources) as Array<
    keyof typeof contextHandoffSettingResources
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

  it.each(locales)("%s is complete and reaches the loaded catalog", async (locale) => {
    const strings = contextHandoffSettingResources[locale];
    expect(Object.keys(strings).sort()).toEqual(["hint", "label", "section"]);
    for (const [key, text] of Object.entries(strings)) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      if (locale !== "en") {
        const english =
          contextHandoffSettingResources.en[key as keyof typeof contextHandoffSettingResources.en];
        expect(text, `${locale} ${key}`).not.toBe(english);
      }
    }
    expect(await readBundledOverlayLocale(locale)).toMatchObject({
      contextHandoffSetting: strings,
    });
  });
});
