import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";

test("reference and reflog counts use the locale's actual plural category", () => {
  const page = "panels.repository.gitTools.refsPageCount";
  const reflog = "panels.repository.gitTools.reflogObservedCount";
  expect(i18n.getFixedT("en")(page, { count: 1, total: 12 })).toBe(
    "1 reference on this page; 12 in this observation",
  );
  expect(i18n.getFixedT("en")(page, { count: 2, total: 12 })).toBe(
    "2 references on this page; 12 in this observation",
  );
  expect(i18n.getFixedT("en")(reflog, { count: 1 })).toBe(
    "1 reflog entry observed",
  );
  expect(i18n.getFixedT("ru")(page, { count: 2, total: 12 })).toBe(
    "На этой странице 2 ссылки; в этом наблюдении — 12",
  );
  expect(i18n.getFixedT("ru")(reflog, { count: 5 })).toBe(
    "Обнаружено 5 записей reflog",
  );
  expect(i18n.getFixedT("ar")(page, { count: 2, total: 12 })).toBe(
    "مرجعان في هذه الصفحة (2)؛ 12 في هذه المعاينة",
  );
  expect(i18n.getFixedT("ar")(reflog, { count: 11 })).toBe(
    "تم رصد 11 إدخالًا في سجل المراجع",
  );
  expect(i18n.getFixedT("ja")(reflog, { count: 1 })).toBe(
    "確認された reflog エントリ: 1 件",
  );
});

test("tracking scope and object identity remain explicit in every supported locale", () => {
  const ref = "refs/heads/café";
  const oid = "a".repeat(40);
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
    expect(
      t("panels.repository.gitTools.refsComparedBase", { ref, oid }),
    ).toContain(ref);
    expect(
      t("panels.repository.gitTools.refsComparedBase", { ref, oid }),
    ).toContain(oid);
    expect(
      t("panels.repository.gitTools.refsObject", { oid, type: "tag" }),
    ).toContain("tag");
    for (const key of [
      "trackingEffect",
      "refsProtectionUnknown",
      "refsNonCommit",
      "trackingInspectAgain",
      "refsNameUnsupported",
    ]) {
      const rendered = t(`panels.repository.gitTools.${key}`);
      expect(rendered).not.toContain("panels.repository");
      expect(rendered).not.toContain("{{");
    }
  }
  expect(
    i18n.getFixedT("en")("panels.repository.gitTools.trackingEffect"),
  ).toContain("does not fetch, push, or change working files");
});
