import { describe, expect, it } from "vitest";
import { botsLiveVoiceResources } from "./resources/bots-live-voice";

type Locale = keyof typeof botsLiveVoiceResources;
const locales = Object.keys(botsLiveVoiceResources) as Locale[];

describe("Live call voice notes", () => {
  it("covers all ten supported locales", () => {
    expect([...locales].sort()).toEqual([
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

  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    expect(Object.keys(botsLiveVoiceResources[locale])).toEqual(
      Object.keys(botsLiveVoiceResources.en),
    );
    for (const text of Object.values(botsLiveVoiceResources[locale])) {
      expect(text.trim()).not.toBe("");
    }
  });
});
