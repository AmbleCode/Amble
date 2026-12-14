// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  LANGUAGE_OPTIONS,
  formatLanguageOptionLabel,
  parseAppLanguage,
  resolveSupportedLocale,
} from "./locales";

describe("parseAppLanguage", () => {
  it("accepts system and all supported language locales", () => {
    expect(
      [
        "system",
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
      ].map(parseAppLanguage),
    ).toEqual([
      "system",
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

  it("returns null for unknown values", () => {
    expect(parseAppLanguage("nl")).toBeNull();
    expect(parseAppLanguage(null)).toBeNull();
  });

  it("offers system plus all supported languages", () => {
    expect(LANGUAGE_OPTIONS.map((option) => option.value)).toEqual([
      "system",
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
});

describe("formatLanguageOptionLabel", () => {
  it("shows the native language name and English name in English UI", () => {
    const arabic = LANGUAGE_OPTIONS.find((option) => option.value === "ar");
    const japanese = LANGUAGE_OPTIONS.find((option) => option.value === "ja");
    const korean = LANGUAGE_OPTIONS.find((option) => option.value === "ko");
    const portuguese = LANGUAGE_OPTIONS.find(
      (option) => option.value === "pt-BR",
    );
    const spanish = LANGUAGE_OPTIONS.find((option) => option.value === "es");
    const chinese = LANGUAGE_OPTIONS.find((option) => option.value === "zh-CN");

    expect([
      formatLanguageOptionLabel(arabic!, "en", "System"),
      formatLanguageOptionLabel(japanese!, "en", "System"),
      formatLanguageOptionLabel(korean!, "en", "System"),
      formatLanguageOptionLabel(portuguese!, "en", "System"),
      formatLanguageOptionLabel(spanish!, "en", "System"),
      formatLanguageOptionLabel(chinese!, "en", "System"),
    ]).toEqual([
      "العربية - Arabic",
      "日本語 - Japanese",
      "한국어 - Korean",
      "Português brasileiro - Brazilian Portuguese",
      "Español - Spanish",
      "简体中文 - Simplified Chinese",
    ]);
  });

  it("shows the six added languages in their own script and in English", () => {
    const german = LANGUAGE_OPTIONS.find((option) => option.value === "de");
    const indonesian = LANGUAGE_OPTIONS.find((option) => option.value === "id");
    const italian = LANGUAGE_OPTIONS.find((option) => option.value === "it");
    const polish = LANGUAGE_OPTIONS.find((option) => option.value === "pl");
    const turkish = LANGUAGE_OPTIONS.find((option) => option.value === "tr");
    const traditionalChinese = LANGUAGE_OPTIONS.find(
      (option) => option.value === "zh-TW",
    );

    expect([
      formatLanguageOptionLabel(german!, "en", "System"),
      formatLanguageOptionLabel(indonesian!, "en", "System"),
      formatLanguageOptionLabel(italian!, "en", "System"),
      formatLanguageOptionLabel(polish!, "en", "System"),
      formatLanguageOptionLabel(turkish!, "en", "System"),
      formatLanguageOptionLabel(traditionalChinese!, "en", "System"),
    ]).toEqual([
      "Deutsch - German",
      "Bahasa Indonesia - Indonesian",
      "Italiano - Italian",
      "Polski - Polish",
      "Türkçe - Turkish",
      "繁體中文 - Traditional Chinese",
    ]);
    expect(formatLanguageOptionLabel(german!, "de", "System")).toBe("Deutsch");
    expect(
      formatLanguageOptionLabel(traditionalChinese!, "zh-TW", "系統"),
    ).toBe("繁體中文");
    expect(formatLanguageOptionLabel(german!, "zh-TW", "系統")).toBe(
      "Deutsch - 德語",
    );
  });

  it("shows the native language name and Chinese name in Chinese UI", () => {
    const arabic = LANGUAGE_OPTIONS.find((option) => option.value === "ar");
    const english = LANGUAGE_OPTIONS.find((option) => option.value === "en");
    const spanish = LANGUAGE_OPTIONS.find((option) => option.value === "es");

    expect([
      formatLanguageOptionLabel(arabic!, "zh-CN", "系统"),
      formatLanguageOptionLabel(english!, "zh-CN", "系统"),
      formatLanguageOptionLabel(spanish!, "zh-CN", "系统"),
    ]).toEqual(["العربية - 阿拉伯语", "English - 英语", "Español - 西班牙语"]);
  });

  it("uses a single label when both language names match", () => {
    const english = LANGUAGE_OPTIONS.find((option) => option.value === "en");
    const japanese = LANGUAGE_OPTIONS.find((option) => option.value === "ja");
    const korean = LANGUAGE_OPTIONS.find((option) => option.value === "ko");
    const portuguese = LANGUAGE_OPTIONS.find(
      (option) => option.value === "pt-BR",
    );

    expect(formatLanguageOptionLabel(english!, "en", "System")).toBe("English");
    expect(formatLanguageOptionLabel(japanese!, "ja", "システム")).toBe(
      "日本語",
    );
    expect(formatLanguageOptionLabel(korean!, "ko", "시스템")).toBe("한국어");
    expect(formatLanguageOptionLabel(portuguese!, "pt-BR", "Sistema")).toBe(
      "Português brasileiro",
    );
  });

  it("shows Ukrainian in its own script and in the active language", () => {
    const option = LANGUAGE_OPTIONS.find((entry) => entry.value === "uk")!;
    expect(formatLanguageOptionLabel(option, "en", "System")).toBe(
      "Українська - Ukrainian",
    );
    expect(formatLanguageOptionLabel(option, "uk", "Системна")).toBe(
      "Українська",
    );
    for (const locale of LANGUAGE_OPTIONS.filter(
      (entry) => entry.value !== "system",
    )) {
      expect(
        formatLanguageOptionLabel(
          option,
          locale.value as Exclude<typeof locale.value, "system">,
          "System",
        ),
      ).not.toContain("undefined");
    }
  });

  it("uses the active-language name for System", () => {
    const system = LANGUAGE_OPTIONS.find((option) => option.value === "system");

    expect(formatLanguageOptionLabel(system!, "zh-CN", "系统")).toBe("系统");
  });
});

describe("resolveSupportedLocale", () => {
  it("respects explicit language choices", () => {
    expect(resolveSupportedLocale("ar", ["en-US"])).toBe("ar");
    expect(resolveSupportedLocale("de", ["en-US"])).toBe("de");
    expect(resolveSupportedLocale("en", ["zh-CN"])).toBe("en");
    expect(resolveSupportedLocale("es", ["en-US"])).toBe("es");
    expect(resolveSupportedLocale("fr", ["en-US"])).toBe("fr");
    expect(resolveSupportedLocale("id", ["en-US"])).toBe("id");
    expect(resolveSupportedLocale("it", ["en-US"])).toBe("it");
    expect(resolveSupportedLocale("ja", ["en-US"])).toBe("ja");
    expect(resolveSupportedLocale("ko", ["en-US"])).toBe("ko");
    expect(resolveSupportedLocale("pl", ["en-US"])).toBe("pl");
    expect(resolveSupportedLocale("pt-BR", ["en-US"])).toBe("pt-BR");
    expect(resolveSupportedLocale("ru", ["en-US"])).toBe("ru");
    expect(resolveSupportedLocale("tr", ["en-US"])).toBe("tr");
    expect(resolveSupportedLocale("uk", ["en-US"])).toBe("uk");
    expect(resolveSupportedLocale("zh-CN", ["en-US"])).toBe("zh-CN");
    expect(resolveSupportedLocale("zh-TW", ["en-US"])).toBe("zh-TW");
  });

  it("maps supported system locales", () => {
    expect(resolveSupportedLocale("system", ["ar-EG"])).toBe("ar");
    expect(resolveSupportedLocale("system", ["de-DE"])).toBe("de");
    expect(resolveSupportedLocale("system", ["en-US"])).toBe("en");
    expect(resolveSupportedLocale("system", ["es-MX"])).toBe("es");
    expect(resolveSupportedLocale("system", ["fr-CA"])).toBe("fr");
    expect(resolveSupportedLocale("system", ["id-ID"])).toBe("id");
    expect(resolveSupportedLocale("system", ["it-IT"])).toBe("it");
    expect(resolveSupportedLocale("system", ["ja-JP"])).toBe("ja");
    expect(resolveSupportedLocale("system", ["ko-KR"])).toBe("ko");
    expect(resolveSupportedLocale("system", ["pl-PL"])).toBe("pl");
    expect(resolveSupportedLocale("system", ["pt-BR"])).toBe("pt-BR");
    expect(resolveSupportedLocale("system", ["pt"])).toBe("pt-BR");
    expect(resolveSupportedLocale("system", ["ru-RU"])).toBe("ru");
    expect(resolveSupportedLocale("system", ["tr-TR"])).toBe("tr");
  });

  it("maps Korean system locales to Korean", () => {
    expect(resolveSupportedLocale("system", ["ko"])).toBe("ko");
    expect(resolveSupportedLocale("system", ["ko-KR"])).toBe("ko");
    expect(resolveSupportedLocale("system", ["ko-KP"])).toBe("ko");
  });

  it.each(["uk", "uk-UA", "uk-PL", "UK-ua"])(
    "maps Ukrainian system locale %s",
    (locale) => {
      expect(resolveSupportedLocale("system", [locale])).toBe("uk");
    },
  );

  it("keeps the first supported system preference and explicit selections", () => {
    expect(resolveSupportedLocale("system", ["en-US", "uk-UA"])).toBe("en");
    expect(resolveSupportedLocale("system", ["de-DE", "uk-UA"])).toBe("de");
    expect(resolveSupportedLocale("system", ["nl-NL", "uk-UA"])).toBe("uk");
    expect(resolveSupportedLocale("en", ["uk-UA"])).toBe("en");
  });

  it("does not map non-Brazilian Portuguese system locales to Brazilian Portuguese", () => {
    expect(resolveSupportedLocale("system", ["pt-PT"])).toBe("en");
    expect(resolveSupportedLocale("system", ["pt-AO"])).toBe("en");
  });

  it("keeps English when Spanish is a secondary system language", () => {
    expect(resolveSupportedLocale("system", ["en-US", "es-GB"])).toBe("en");
  });

  it("maps Chinese system locales to Simplified Chinese", () => {
    expect(resolveSupportedLocale("system", ["zh"])).toBe("zh-CN");
    expect(resolveSupportedLocale("system", ["zh-CN"])).toBe("zh-CN");
    expect(resolveSupportedLocale("system", ["zh-Hans-US"])).toBe("zh-CN");
  });

  it("maps Traditional Chinese system locales to Traditional Chinese", () => {
    expect(resolveSupportedLocale("system", ["zh-TW"])).toBe("zh-TW");
    expect(resolveSupportedLocale("system", ["zh-Hant"])).toBe("zh-TW");
    expect(resolveSupportedLocale("system", ["zh-Hant-US"])).toBe("zh-TW");
    expect(resolveSupportedLocale("system", ["zh-HK"])).toBe("zh-TW");
    expect(resolveSupportedLocale("system", ["zh-MO"])).toBe("zh-TW");
  });

  it("maps unsupported or missing system locales to English", () => {
    expect(resolveSupportedLocale("system", ["nl-NL"])).toBe("en");
    expect(resolveSupportedLocale("system", [])).toBe("en");
  });
});
