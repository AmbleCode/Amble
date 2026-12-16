import { describe, expect, it } from "vitest";
import { chatExportResources } from "./resources/chat-export";

describe("Export chat strings", () => {
  const locales = Object.keys(chatExportResources) as Array<keyof typeof chatExportResources>;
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
  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    const entries = Object.entries(chatExportResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(Object.keys(chatExportResources.en));
    for (const [, text] of entries) expect(text.trim()).not.toBe("");
  });
});
