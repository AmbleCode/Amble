import { describe, expect, it } from "vitest";
import { botsRoomTranscriptResources } from "./resources/bots-room-transcript";

const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const entries = (locale: keyof typeof botsRoomTranscriptResources) =>
  Object.entries(botsRoomTranscriptResources[locale]) as Array<
    [string, string]
  >;

describe("Room transcript strings (ADR-0186)", () => {
  const english = entries("en");
  const locales = Object.keys(botsRoomTranscriptResources) as Array<
    keyof typeof botsRoomTranscriptResources
  >;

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

  it.each(locales)(
    "%s has the same nonempty keys and interpolation fields as English",
    (locale) => {
      const list = entries(locale);
      expect(list.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of list.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );

  it("keeps Bot as Bot and carries the names through unchanged", () => {
    for (const locale of locales) {
      expect(botsRoomTranscriptResources[locale].unknownBot).toBe("Bot");
      expect(fields(botsRoomTranscriptResources[locale].handoff)).toEqual([
        "from",
        "to",
      ]);
    }
  });

  it("is composed into every locale catalog", async () => {
    const catalogs = await Promise.all([
      import("./resources/amble-locale-ar"),
      import("./resources/amble-locale-es"),
      import("./resources/amble-locale-fr"),
      import("./resources/amble-locale-ja"),
      import("./resources/amble-locale-ko"),
      import("./resources/amble-locale-pt-BR"),
      import("./resources/amble-locale-ru"),
      import("./resources/amble-locale-zh-CN"),
      import("./resources/amble-ported"),
      import("./resources/uk"),
    ]);
    const hasNamespace = (
      value: unknown,
    ): value is { botsRoomTranscript: unknown } =>
      typeof value === "object" &&
      value !== null &&
      "botsRoomTranscript" in value;
    const composed = catalogs.flatMap((module) =>
      Object.values(module).filter(hasNamespace),
    );
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
