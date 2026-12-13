import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";
const keys = [
  "archivesShow",
  "archivesBack",
  "archivesRecovery",
  "archivesEmpty",
  "archivesOpen",
  "archivesOpenNamed",
  "archivesPrevious",
  "archivesNext",
  "archivesArchive",
  "archivesArchiveNamed",
  "archivesArchiveUnavailable",
];
test("Worktrees archive and explicit recovery controls have translated copy in every locale", () => {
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
    "zh-CN",
    "zh-TW",
  ]) {
    for (const key of keys) {
      const path = `panels.repository.${key}`;
      expect(i18n.getResource(locale, "translation", path)).toEqual(
        expect.any(String),
      );
      if (locale !== "en")
        expect(i18n.getResource(locale, "translation", path)).not.toBe(
          i18n.getResource("en", "translation", path),
        );
    }
    const translated = i18n.getFixedT(locale)(
      "panels.repository.archivesOpenNamed",
      {
        name: "Saved work",
      },
    );
    expect(translated).toContain("Saved work");
    expect(translated).not.toContain("{{");
  }
});
