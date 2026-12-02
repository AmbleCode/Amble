import { describe, expect, it } from "vitest";
import { activityAnswerResources } from "./resources/activity-answer";

describe("Activity answer strings", () => {
  const locales = Object.keys(activityAnswerResources) as Array<
    keyof typeof activityAnswerResources
  >;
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
    const entries = Object.entries(activityAnswerResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(Object.keys(activityAnswerResources.en));
    for (const [, text] of entries) expect(text.trim()).not.toBe("");
  });
});
