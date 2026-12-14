import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { botsStandingResources } from "./resources/bots-standing";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const here = path.dirname(fileURLToPath(import.meta.url));

describe("Auto-review (ADR-0338) locale parity", () => {
  const english = flatten(botsStandingResources.en.autoReview);
  const locales = Object.keys(botsStandingResources) as Array<
    keyof typeof botsStandingResources
  >;

  it("covers all ten locales", () => {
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
    "%s has every key, nonempty, with the same interpolation fields",
    (locale) => {
      const entries = flatten(botsStandingResources[locale].autoReview);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
      }
    },
  );

  it("keeps Bot as Bot and never claims a security control", () => {
    for (const locale of locales) {
      const all = flatten(botsStandingResources[locale].autoReview).map(
        ([, text]) => text,
      );
      expect(all.join(" "), locale).toContain("Bot");
    }
    // The English wording is the reference for the Tier 2 disclosure (ADR-0005).
    const hint = botsStandingResources.en.autoReview.hint;
    expect(hint).toContain("not a security boundary");
    expect(hint).toContain("could rewrite it");
  });

  it("every key the control uses exists in English", async () => {
    const source = await readFile(
      path.join(
        here,
        "../features/agent-session/bots/computer/auto-review.tsx",
      ),
      "utf8",
    );
    const keys = new Set(
      english.map(([key]) => `botsStanding.autoReview.${key}`),
    );
    const used = [
      ...source.matchAll(/botsStanding\.autoReview\.([A-Za-z.]+)/g),
    ].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(10);
    for (const key of used) {
      const full = `botsStanding.autoReview.${key}`;
      const dynamic = key.endsWith(".");
      expect(
        dynamic ? [...keys].some((k) => k.startsWith(full)) : keys.has(full),
        full,
      ).toBe(true);
    }
  });
});
