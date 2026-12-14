import "@/i18n/test-locales";
import { describe, expect, it } from "vitest";
import {
  storePublishToolsResources,
  withStorePublishTools,
} from "./resources/store-publish-tools";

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

describe("store publish tools locale composition", () => {
  it("preserves existing namespaces and does not mutate them", () => {
    const original = Object.freeze({
      nativeGit: Object.freeze({ title: "Repository" }),
    });
    const composed = withStorePublishTools(original, "fr");
    expect(composed.nativeGit).toBe(original.nativeGit);
    expect(composed.storePublishTools).toBe(storePublishToolsResources.fr);
    expect(original).toEqual({ nativeGit: { title: "Repository" } });
  });

  it("supplies the same nonempty keys and interpolation fields in every locale", () => {
    const english = strings(storePublishToolsResources.en);
    expect(Object.keys(storePublishToolsResources)).toHaveLength(16);
    expect(Object.keys(english).length).toBeGreaterThan(0);
    for (const resource of Object.values(storePublishToolsResources)) {
      const localized = strings(resource);
      const canonical = (value: Record<string, string>) =>
        [
          ...new Set(
            Object.keys(value).map((key) => key.replace(PLURAL_SUFFIX, "")),
          ),
        ].sort();
      expect(canonical(localized)).toEqual(canonical(english));
      for (const [key, value] of Object.entries(localized)) {
        expect(value.trim()).not.toBe("");
        const counterpart =
          english[key] ?? english[`${key.replace(PLURAL_SUFFIX, "")}_other`];
        // Singular-like plural forms may spell the number out instead of using {{count}}.
        const spelledOut = /_(zero|one|two)$/.test(key);
        if (counterpart !== undefined && !spelledOut) {
          expect(placeholders(value), key).toEqual(placeholders(counterpart));
        } else if (counterpart !== undefined) {
          for (const p of placeholders(value))
            expect(placeholders(counterpart), key).toContain(p);
        }
      }
    }
  });

  it("provides the plural categories each locale needs", () => {
    for (const [locale, resource] of Object.entries(
      storePublishToolsResources,
    )) {
      const bases = new Map<string, Set<string>>();
      for (const key of Object.keys(strings(resource))) {
        const match = PLURAL_SUFFIX.exec(key);
        if (!match) continue;
        const base = key.slice(0, match.index);
        bases.set(base, (bases.get(base) ?? new Set()).add(match[1]));
      }
      for (const [base, found] of bases) {
        const required = CATEGORIES[locale];
        for (const category of required) {
          expect(
            found.has(category),
            `${locale} ${base} missing _${category}`,
          ).toBe(true);
        }
      }
    }
  });
});
