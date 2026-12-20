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
    const entries = (value: object, prefix = ""): [string, string][] =>
      Object.entries(value).flatMap(([key, child]) =>
        typeof child === "string" ? [[prefix + key, child]] : entries(child, `${prefix}${key}.`),
      );
    const translated = entries(botsLiveVoiceResources[locale]);
    expect(translated.map(([key]) => key)).toEqual(
      entries(botsLiveVoiceResources.en).map(([key]) => key),
    );
    for (const [, text] of translated) {
      expect(text.trim()).not.toBe("");
    }
  });
});
