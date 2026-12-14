import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";

test("submodule page counts use actual locale plural forms and retain total observations", () => {
  const key = "panels.repository.gitTools.submodulesPageCount";
  expect(i18n.getFixedT("en")(key, { count: 1, total: 12 })).toBe(
    "1 submodule on this page; 12 recorded in this observation",
  );
  expect(i18n.getFixedT("en")(key, { count: 2, total: 12 })).toBe(
    "2 submodules on this page; 12 recorded in this observation",
  );
  expect(i18n.getFixedT("ru")(key, { count: 2, total: 12 })).toBe(
    "На этой странице 2 подмодуля; записано при этой проверке — 12",
  );
  expect(i18n.getFixedT("ar")(key, { count: 2, total: 12 })).toBe(
    "وحدتان فرعيتان في هذه الصفحة (2)؛ 12 مسجلة في هذه المعاينة",
  );
  expect(i18n.getFixedT("ar")(key, { count: 0, total: 12 })).toBe(
    "لا توجد وحدات فرعية في هذه الصفحة (0)؛ 12 مسجلة في هذه المعاينة",
  );
});

test("submodule review interpolates the selected path and commit without claiming network effects", () => {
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
    const effect = t("panels.repository.gitTools.submoduleCheckoutEffect", {
      path: "vendor/café+作業",
      oid: "a".repeat(40),
    });
    expect(effect).toContain("vendor/café+作業");
    expect(effect).toContain("a".repeat(40));
    expect(effect).not.toContain("{{");
    for (const key of [
      "submoduleUnknown",
      "submoduleInspectAgain",
      "submoduleMetadataDenied",
      "submoduleTargetUnavailable",
      "submoduleRecursionUnavailable",
      "submoduleInitializationUnavailable",
      "submoduleStale",
      "submoduleUnsupported",
      "submoduleInvalidObservation",
      "submoduleInvalidConfig",
    ]) {
      expect(t(`panels.repository.gitTools.${key}`)).not.toContain(
        "panels.repository",
      );
    }
  }
  const english = i18n.getFixedT("en");
  expect(
    english("panels.repository.gitTools.submoduleCheckoutEffect", {
      path: "vendor/lib",
      oid: "b".repeat(40),
    }),
  ).toContain("Only local objects are used");
  expect(
    english("panels.repository.gitTools.submoduleCheckoutEffect", {
      path: "vendor/lib",
      oid: "b".repeat(40),
    }),
  ).toContain("parent repository's HEAD and index are preserved");
  expect(english("panels.repository.gitTools.submoduleUnknown")).toBe(
    "The checkout result is unknown. Inspect the submodule before trying again.",
  );
});
