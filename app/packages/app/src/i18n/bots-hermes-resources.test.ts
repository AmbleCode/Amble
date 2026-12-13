import { describe, expect, it } from "vitest";
import { en } from "@/features/navigation/i18n-overlay/locales/en";
import { botsHermesResources } from "./resources/bots-hermes";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("ADR-0319 Bots strings", () => {
  const english = flatten(botsHermesResources.en);
  const locales = Object.keys(botsHermesResources) as Array<
    keyof typeof botsHermesResources
  >;

  it("covers every supported locale", () => {
    expect(locales.sort()).toEqual([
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

  it("exposes the strings at the keys the panels read", () => {
    const catalog = en as unknown as {
      botCheckpoints: { title: string };
      botCurator: { title: string };
      botImport: { title: string };
    };
    expect(catalog.botCheckpoints.title).toBe(
      botsHermesResources.en.checkpoints.title,
    );
    expect(catalog.botCurator.title).toBe(botsHermesResources.en.curator.title);
    expect(catalog.botImport.title).toBe(botsHermesResources.en.import.title);
  });

  it.each(locales)(
    "%s has the same nonempty keys and interpolation fields as English",
    (locale) => {
      const entries = flatten(botsHermesResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );
});
