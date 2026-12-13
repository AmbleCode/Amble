import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";

test("worktree counts select real locale plural forms", () => {
  const key = "panels.repository.gitTools.worktreesPageCount";
  expect(i18n.getFixedT("en")(key, { count: 1, total: 12 })).toBe(
    "1 workspace on this page; 12 admitted in this observation",
  );
  expect(i18n.getFixedT("en")(key, { count: 2, total: 12 })).toBe(
    "2 workspaces on this page; 12 admitted in this observation",
  );
  expect(i18n.getFixedT("ru")(key, { count: 2, total: 12 })).toBe(
    "На этой странице 2 рабочих пространства; разрешено при этой проверке — 12",
  );
  expect(i18n.getFixedT("ar")(key, { count: 2, total: 12 })).toBe(
    "مساحتا عمل في هذه الصفحة (2)؛ 12 مسموح بها في هذه المعاينة",
  );
  expect(i18n.getFixedT("ar")(key, { count: 0, total: 12 })).toBe(
    "لا توجد مساحات عمل في هذه الصفحة (0)؛ 12 مسموح بها في هذه المعاينة",
  );
});

test("worktree lock scope and unavailable-state explanations resolve for every locale", () => {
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
    const t = i18n.getFixedT(locale);
    for (const key of ["worktreesLockEffect", "worktreesUnlockEffect"]) {
      const result = t(`panels.repository.gitTools.${key}`, {
        name: "café+作業",
      });
      expect(result).toContain("café+作業");
      expect(result).not.toContain("{{");
    }
    for (const key of [
      "worktreesManagedOnly",
      "worktreesInspectionRequired",
      "worktreesStale",
      "worktreesInspectAgain",
      "worktreesLockUnsupported",
      "worktreesDirtyUnknown",
      "worktreesMissing",
      "worktreesOmitted",
      "worktreesInvalidMetadata",
      "worktreesAmbiguous",
      "worktreesCommitUnavailable",
    ]) {
      expect(t(`panels.repository.gitTools.${key}`)).not.toContain(
        "panels.repository",
      );
    }
  }
  expect(
    i18n.getFixedT("en")("panels.repository.gitTools.worktreesUnlockEffect", {
      name: "linked",
    }),
  ).toContain("does not remove the worktree or change its files");
  expect(
    i18n.getFixedT("en")("panels.repository.gitTools.worktreesManagedOnly"),
  ).toBe("Only registered linked worktrees support lock changes here.");
});
