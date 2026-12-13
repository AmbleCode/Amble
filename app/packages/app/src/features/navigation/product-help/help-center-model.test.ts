import * as locales from "@/i18n/test-locales";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { filterHelpSections, helpCenterSections } from "./help-center-model";
import { helpCenterEnglish } from "@/i18n/resources/help-center";
const platform = vi.hoisted(() => ({ os: "android" }));
void locales;
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return platform.os;
    },
  },
}));

test("iOS help retains allowance recovery without directing to removed membership controls", () => {
  platform.os = "ios";
  vi.stubEnv("EXPO_PUBLIC_IOS_SUBSCRIPTIONS_DISABLED", "true");
  try {
    const article = helpCenterSections(i18n.getFixedT("en"))
      .flatMap((s) => s.articles)
      .find((a) => a.id === "remote-allowance")!;
    expect(article.steps.join(" ")).not.toMatch(
      /membership|paid tier|upgrade/i,
    );
    expect(article.steps.join(" ")).toContain("direct LAN");
  } finally {
    platform.os = "android";
  }
});

const sections = helpCenterSections(i18n.getFixedT("en"));
const ids = (result: typeof sections) =>
  result.flatMap((section) => section.articles.map((a) => a.id));

test("every bundled guide has one reachable topic, actionable steps and recovery without a connection", () => {
  expect(sections).toHaveLength(10);
  expect(ids(sections)).toHaveLength(55);
  expect(new Set(ids(sections)).size).toBe(ids(sections).length);
  expect([...ids(sections)].sort()).toEqual(
    Object.keys(helpCenterEnglish.articles).sort(),
  );
  const articles = sections.flatMap((section) => section.articles);
  for (const article of articles) {
    expect(article.steps.length).toBeGreaterThanOrEqual(3);
    expect(article.steps.every((step) => step.length > 30)).toBe(true);
    expect(article.recovery.length).toBeGreaterThan(40);
  }
  expect(articles.find(({ id }) => id === "account")?.text).toBe(
    i18n.t("productHelp.accountAnswer"),
  );
  expect(articles.find(({ id }) => id === "sharing")?.text).toContain(
    "access continues afterward",
  );
});

test("search matches every term in titles or answers, ignoring case, accents and extra spaces", () => {
  expect(ids(filterHelpSections(sections, "   QR   INVITATION  "))).toContain(
    "sharing",
  );
  expect(ids(filterHelpSections(sections, "provider sign-in"))).toContain(
    "account",
  );
  expect(ids(filterHelpSections(sections, "host-key"))).toEqual([
    "environments",
  ]);
  expect(ids(filterHelpSections(sections, "monitoring"))).toEqual([
    "bot-research",
  ]);
  const french = helpCenterSections(i18n.getFixedT("fr"));
  expect(ids(filterHelpSections(french, "apercu"))).toContain("preview");
  expect(filterHelpSections(sections, "unfindable question")).toEqual([]);
  expect(filterHelpSections(sections, " \n ")).toBe(sections);
});

test.each([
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
])(
  "search uses the displayed %s help and keeps article IDs stable",
  (locale) => {
    const t = i18n.getFixedT(locale);
    const translated = helpCenterSections(t);
    expect(ids(translated)).toEqual(ids(sections));
    expect(
      i18n.exists("productHelp.searchHelp", {
        lng: locale,
        fallbackLng: false,
      }),
    ).toBe(true);
    for (const article of translated.flatMap((section) => section.articles)) {
      expect(article.title).not.toMatch(/^productHelp\./);
      expect(article.text).not.toMatch(/^productHelp\./);
      expect(article.steps.join(" ")).not.toMatch(/helpCenter\.articles/);
      expect(article.recovery).not.toMatch(/^helpCenter\./);
      expect(ids(filterHelpSections(translated, article.title))).toContain(
        article.id,
      );
    }
  },
);

test("new navigation and English fallback are explicit in every locale", () => {
  for (const locale of [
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
  ]) {
    const t = i18n.getFixedT(locale);
    expect(t("helpCenter.results", { count: 55 })).toContain("55");
    expect(t("helpCenter.articleCount", { count: 1 })).toContain("1");
    expect(t("helpCenter.articleCount", { count: 55 })).toContain("55");
    expect(
      i18n.getResource(locale, "translation", "helpCenter.articles"),
    ).toBeTypeOf("object");
    for (const key of [
      "browseTopics",
      "allTopics",
      "expandAll",
      "collapseAll",
      "englishDetails",
    ]) {
      expect(
        i18n.exists(`helpCenter.${key}`, { lng: locale, fallbackLng: false }),
      ).toBe(true);
      expect(t(`helpCenter.${key}`)).not.toMatch(/^helpCenter\./);
    }
  }
});

afterEach(() => vi.unstubAllEnvs());
