import "@/i18n/test-locales";
import { describe, expect, it } from "vitest";
import {
  storePublishResources,
  withStorePublish,
} from "./resources/store-publish";
import { i18n } from "./i18next";

function strings(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(strings(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const CATEGORIES: Record<string, string[]> = {
  ar: ["zero", "one", "two", "few", "many", "other"],
  ru: ["one", "few", "many", "other"],
  uk: ["one", "few", "many", "other"],
  de: ["one", "other"],
  en: ["one", "other"],
  es: ["one", "other"],
  fr: ["one", "other"],
  id: ["other"],
  it: ["one", "many", "other"],
  "pt-BR": ["one", "other"],
  pl: ["one", "few", "many", "other"],
  tr: ["one", "other"],
  ja: ["other"],
  ko: ["other"],
  "zh-CN": ["other"],
  "zh-TW": ["other"],
};

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();
const baseKey = (key: string) => key.replace(PLURAL_SUFFIX, "");

describe("store publish locale composition", () => {
  it("preserves existing namespaces and does not mutate them", () => {
    const original = Object.freeze({
      nativeGit: Object.freeze({ title: "Repository" }),
    });
    const composed = withStorePublish(original, "fr");
    expect(composed.nativeGit).toBe(original.nativeGit);
    expect(composed.storePublish).toBe(storePublishResources.fr);
    expect(original).toEqual({ nativeGit: { title: "Repository" } });
  });

  it("supplies the same nonempty keys and interpolation fields in every locale", () => {
    const english = strings(storePublishResources.en);
    const englishBases = new Set(Object.keys(english).map(baseKey));
    expect(Object.keys(storePublishResources)).toHaveLength(16);
    expect(Object.keys(english)).toHaveLength(290);
    for (const [locale, resource] of Object.entries(storePublishResources)) {
      const localized = strings(resource);
      expect(new Set(Object.keys(localized).map(baseKey)), locale).toEqual(
        englishBases,
      );
      for (const [key, value] of Object.entries(localized)) {
        expect(value.trim(), `${locale} ${key}`).not.toBe("");
        const counterpart = english[key] ?? english[`${baseKey(key)}_other`];
        // Singular-like plural forms may spell the number out ("one step") instead of {{count}}.
        const spelledOut =
          /_(zero|one|two)$/.test(key) && !placeholders(value).length;
        if (!spelledOut) {
          expect(placeholders(value), `${locale} ${key}`).toEqual(
            placeholders(counterpart),
          );
        }
      }
    }
  });

  it("provides the plural categories each locale needs", () => {
    for (const [locale, resource] of Object.entries(storePublishResources)) {
      const bases = new Map<string, Set<string>>();
      for (const key of Object.keys(strings(resource))) {
        const match = PLURAL_SUFFIX.exec(key);
        if (!match) continue;
        const base = key.slice(0, match.index);
        bases.set(base, (bases.get(base) ?? new Set()).add(match[1]));
      }
      expect(bases.size, locale).toBeGreaterThan(0);
      for (const [base, found] of bases) {
        expect([...found].sort(), `${locale} ${base}`).toEqual(
          [...CATEGORIES[locale]].sort(),
        );
      }
    }
  });

  it("registers translated copy with the real i18next owner", () => {
    expect(
      i18n.getFixedT("en")("storePublish.setup.finish", { count: 3 }),
    ).toBe("Finish setup · 3 remaining");
    expect(
      i18n.getFixedT("en")("storePublish.setup.remaining", { count: 1 }),
    ).toBe("1 setup step remaining");
    expect(i18n.getFixedT("es")("storePublish.steps.review")).not.toBe(
      "Review",
    );
    expect(
      i18n.getFixedT("ru")("storePublish.setup.remaining", { count: 5 }),
    ).toMatch(/5/);
    expect(
      i18n.getFixedT("ar")("storePublish.setup.remaining", { count: 2 }),
    ).toMatch(/2/);
  });
});
