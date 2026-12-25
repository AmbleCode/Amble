import { describe, expect, it } from "vitest";
import { localizeResources } from "@/features/navigation/i18n-overlay/localize";
import { botSettingsSentenceResources } from "./resources/bot-settings-sentences";

const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const locales = Object.keys(botSettingsSentenceResources) as Array<
  keyof typeof botSettingsSentenceResources
>;

describe("Bot settings sentences", () => {
  const english = botSettingsSentenceResources.en;

  it("covers every supported locale", () => {
    expect(locales.toSorted()).toEqual([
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

  it("has every sentence in every locale with the same placeholders", () => {
    for (const locale of locales) {
      const strings = botSettingsSentenceResources[locale];
      expect(Object.keys(strings).sort()).toEqual(Object.keys(english).sort());
      for (const [key, text] of Object.entries(strings)) {
        expect(text.trim()).not.toBe("");
        expect(fields(text)).toEqual(fields(key));
      }
    }
  });

  it("reaches the resources the app translator serves", () => {
    const served = localizeResources({}, "es") as Record<string, unknown>;
    expect(served["Role and instructions"]).toBe(
      botSettingsSentenceResources.es["Role and instructions"],
    );
  });
});
