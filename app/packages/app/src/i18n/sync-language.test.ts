// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import { ensureI18nLanguageForRender } from "./sync-language";

describe("ensureI18nLanguageForRender", () => {
  it.each(["zh-CN", "uk"] as const)("changes to %s before callers render children", (locale) => {
    const calls: string[] = [];
    const i18n = {
      language: "en",
      changeLanguage: (nextLocale: string) => {
        calls.push(nextLocale);
        i18n.language = nextLocale;
        return Promise.resolve();
      },
    };

    ensureI18nLanguageForRender(locale, i18n);

    expect(i18n.language).toBe(locale);
    expect(calls).toEqual([locale]);
  });

  it("does not call changeLanguage when the current language already matches", () => {
    const changeLanguage = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);

    ensureI18nLanguageForRender("en", {
      language: "en",
      changeLanguage,
    });

    expect(changeLanguage).not.toHaveBeenCalled();
  });
});
