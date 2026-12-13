import "@/i18n/test-locales";
import { describe, expect, it } from "vitest";
import { phoneAuditResources, withPhoneAudit } from "./resources/phone-audit";
import { i18n } from "./i18next";

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function strings(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(strings(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();
const base = (key: string) => key.replace(PLURAL_SUFFIX, "");

const PLURAL_FORMS: Record<string, string[]> = {
  en: ["one", "other"],
  es: ["one", "many", "other"],
  fr: ["one", "many", "other"],
  "pt-BR": ["one", "many", "other"],
  ru: ["one", "few", "many", "other"],
  uk: ["one", "few", "many", "other"],
  ja: ["other"],
  ko: ["other"],
  "zh-CN": ["other"],
  ar: ["zero", "one", "two", "few", "many", "other"],
};

describe("phone audit locale composition", () => {
  it("preserves existing namespaces and does not mutate them", () => {
    const original = Object.freeze({
      nativeGit: Object.freeze({ title: "Repository" }),
    });
    const composed = withPhoneAudit(original, "fr");
    expect(composed.nativeGit).toBe(original.nativeGit);
    expect(composed.phoneAudit.welcome.hostComputer).toBe("Ordinateur hôte");
    expect(original).toEqual({ nativeGit: { title: "Repository" } });
  });

  it("supplies the same nonempty keys and interpolation fields in every supported locale", () => {
    const english = strings(phoneAuditResources.en);
    const englishBases = [...new Set(Object.keys(english).map(base))].sort();
    expect(Object.keys(phoneAuditResources)).toHaveLength(16);
    for (const [locale, resource] of Object.entries(phoneAuditResources)) {
      const localized = strings(resource);
      expect([...new Set(Object.keys(localized).map(base))].sort()).toEqual(
        englishBases,
      );
      for (const [key, value] of Object.entries(localized)) {
        expect(value.trim(), `${locale}:${key}`).not.toBe("");
        // Arabic singular, dual and zero forms may state the number in words.
        if (locale === "ar" && /_(zero|one|two)$/.test(key)) continue;
        const reference = english[key] ?? english[`${base(key)}_other`];
        expect(placeholders(value), `${locale}:${key}`).toEqual(
          placeholders(reference),
        );
      }
    }
  });

  it("provides every CLDR plural form each locale needs", () => {
    for (const [locale, forms] of Object.entries(PLURAL_FORMS)) {
      const localized = strings(
        phoneAuditResources[locale as keyof typeof phoneAuditResources],
      );
      const present = Object.keys(localized)
        .filter((key) => base(key) === "project.ready")
        .map((key) => key.replace(/^.*_/, ""))
        .sort();
      expect(present, locale).toEqual([...forms].sort());
    }
  });

  it("registers the namespace with the real i18next owner", () => {
    const es = i18n.getFixedT("es");
    expect(es("phoneAudit.welcome.hostComputer")).toBe(
      "Computadora anfitriona",
    );
    expect(es("phoneAudit.project.ready", { count: 1 })).toBe(
      "✓ 1 proyecto listo",
    );
    expect(i18n.getFixedT("en")("phoneAudit.project.ready", { count: 3 })).toBe(
      "✓ 3 projects ready",
    );
    expect(i18n.getFixedT("ru")("phoneAudit.project.ready", { count: 2 })).toBe(
      "✓ 2 проекта готово",
    );
    expect(i18n.getFixedT("ar")("phoneAudit.project.ready", { count: 2 })).toBe(
      "✓ مشروعان جاهزان",
    );
    expect(i18n.getFixedT("ja")("phoneAudit.pairCode.pair")).toBe("ペアリング");
  });
});
