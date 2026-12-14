import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";

test("stash candidate and inspected counts use actual singular and plural translations", () => {
  const candidate = "panels.repository.gitTools.stashCandidatesOnPage";
  const inspected = "panels.repository.gitTools.stashScanInspectedCount";
  expect(i18n.getFixedT("en")(candidate, { count: 1 })).toBe(
    "1 recovery candidate on this page",
  );
  expect(i18n.getFixedT("en")(candidate, { count: 2 })).toBe(
    "2 recovery candidates on this page",
  );
  expect(i18n.getFixedT("en")(inspected, { count: 1 })).toBe(
    " 1 object inspected.",
  );
  expect(i18n.getFixedT("en")(inspected, { count: 2 })).toBe(
    " 2 objects inspected.",
  );
  expect(i18n.getFixedT("ru")(candidate, { count: 2 })).toBe(
    "На этой странице 2 кандидата на восстановление",
  );
  expect(i18n.getFixedT("ru")(candidate, { count: 5 })).toBe(
    "На этой странице 5 кандидатов на восстановление",
  );
  expect(i18n.getFixedT("ar")(candidate, { count: 2 })).toBe(
    "مرشحان للاستعادة في هذه الصفحة (2)",
  );
  expect(i18n.getFixedT("ar")(inspected, { count: 11 })).toBe(
    " تم فحص 11 كائنًا.",
  );
  expect(i18n.getFixedT("ja")(candidate, { count: 1 })).toBe(
    "このページの復元候補: 1 件",
  );
  expect(i18n.getFixedT("zh-CN")(inspected, { count: 3 })).toBe(
    " 已检查 3 个对象。",
  );
});

test("translated recovery confirmation retains exact selected identity and no implicit apply", () => {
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
    const text = i18n.getFixedT(locale)(
      "panels.repository.gitTools.stashRecoveryConfirmation",
      {
        oid,
      },
    );
    expect(text).toContain(oid);
    expect(text).not.toContain("{{");
    expect(text).not.toContain("panels.repository");
  }
  expect(
    i18n.getFixedT("en")(
      "panels.repository.gitTools.stashRecoveryConfirmation",
      { oid },
    ),
  ).toContain(
    "does not apply it, restore the index, or delete the source object",
  );
});
