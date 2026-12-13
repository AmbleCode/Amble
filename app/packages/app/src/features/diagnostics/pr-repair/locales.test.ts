import "@/i18n/test-locales";
import { expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { prRepairEnglish, prRepairLocales } from "@/i18n/resources/pr-repair";

it("supplies every repair control/state in all supported locales with matching interpolation", () => {
  for (const locale of [
    "ar",
    "de",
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
  ]) {
    const values = prRepairLocales[locale]!;
    expect(Object.keys(values).sort()).toEqual(
      Object.keys(prRepairEnglish).sort(),
    );
    for (const key of Object.keys(
      prRepairEnglish,
    ) as (keyof typeof prRepairEnglish)[]) {
      const value = i18n.getFixedT(locale)(`prRepair.${key}`);
      expect(value).not.toBe(`prRepair.${key}`);
      expect(value).not.toBe(prRepairEnglish[key]);
      expect((values[key].match(/\{\{[^}]+\}\}/g) ?? []).sort()).toEqual(
        (prRepairEnglish[key].match(/\{\{[^}]+\}\}/g) ?? []).sort(),
      );
    }
  }
});
