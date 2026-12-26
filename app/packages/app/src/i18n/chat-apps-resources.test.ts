import "@/i18n/test-locales";
import { describe, expect, it } from "vitest";
import { chatAppsResources } from "./resources/chat-apps";
import { connectionListsResources } from "./resources/connection-lists";
import { i18n } from "./i18next";

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const base = (key: string) => key.replace(PLURAL_SUFFIX, "");
const placeholders = (text: string) =>
  [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();

const PLURAL_FORMS: Record<keyof typeof chatAppsResources, string[]> = {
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

describe("chat apps locale strings", () => {
  const english: Record<string, string> = chatAppsResources.en;
  const bases = [...new Set(Object.keys(english).map(base))].sort();
  const plurals = [
    ...new Set(
      Object.keys(english)
        .filter((key) => PLURAL_SUFFIX.test(key))
        .map(base),
    ),
  ];

  it("supplies the same nonempty keys and interpolation fields in every supported locale", () => {
    expect(Object.keys(chatAppsResources)).toHaveLength(10);
    for (const [locale, resource] of Object.entries(chatAppsResources)) {
      const localized: Record<string, string> = resource;
      expect([...new Set(Object.keys(localized).map(base))].sort(), locale).toEqual(bases);
      for (const [key, value] of Object.entries(localized)) {
        expect(value.trim(), `${locale}:${key}`).not.toBe("");
        // Arabic zero, singular and dual forms may state the number in words.
        if (locale === "ar" && /_(zero|one|two)$/.test(key)) continue;
        const reference = english[key] ?? english[`${base(key)}_other`]!;
        expect(placeholders(value), `${locale}:${key}`).toEqual(placeholders(reference));
      }
    }
  });

  it("provides every plural form each locale needs", () => {
    for (const [locale, forms] of Object.entries(PLURAL_FORMS)) {
      const keys = Object.keys(chatAppsResources[locale as keyof typeof chatAppsResources]);
      for (const plural of plurals) {
        const present = keys
          .filter((key) => PLURAL_SUFFIX.test(key) && base(key) === plural)
          .map((key) => key.replace(/^.*_/, ""))
          .sort();
        expect(present, `${locale}:${plural}`).toEqual([...forms].sort());
      }
    }
  });

  it("is served by the app's translator", () => {
    expect(i18n.getFixedT("en")("chatApps.approvedPeople", { count: 1 })).toBe("1 approved person");
    expect(i18n.getFixedT("ru")("chatApps.approvedChannels", { count: 2 })).toBe(
      "2 одобренных канала",
    );
    expect(i18n.getFixedT("es")("chatApps.otherApps")).toBe("Otras apps de chat");
  });
});

describe("connection list locale strings", () => {
  const keys = (resource: object) =>
    Object.entries(resource)
      .flatMap(([key, value]) =>
        typeof value === "string" ? [base(key)] : Object.keys(value).map((sub) => `${key}.${sub}`),
      )
      .sort();

  it("supplies the same keys in every supported locale", () => {
    expect(Object.keys(connectionListsResources)).toHaveLength(10);
    for (const [locale, resource] of Object.entries(connectionListsResources)) {
      expect([...new Set(keys(resource))], locale).toEqual([
        ...new Set(keys(connectionListsResources.en)),
      ]);
    }
  });
});
