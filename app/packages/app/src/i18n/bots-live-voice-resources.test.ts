import { describe, expect, it } from "vitest";
import { botsLiveVoiceResources } from "./resources/bots-live-voice";

type Locale = keyof typeof botsLiveVoiceResources;
const locales = Object.keys(botsLiveVoiceResources) as Locale[];

describe("Live call voice notes", () => {
  it("covers all ten supported locales", () => {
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
    expect(Object.keys(botsLiveVoiceResources[locale])).toEqual(
      Object.keys(botsLiveVoiceResources.en),
    );
    for (const text of Object.values(botsLiveVoiceResources[locale])) {
      expect(text.trim()).not.toBe("");
    }
  });
});
