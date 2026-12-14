import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";
test("local protection copy in all nine locales preserves the exact local ref/project/status review", () => {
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
    const values = {
      ref: "refs/heads/long-branch",
      project: "selected-project",
      status: "unprotected",
    };
    const effect = i18n.getFixedT(locale)(
      "panels.repository.gitTools.localProtectionEffect",
      values,
    );
    for (const value of Object.values(values)) expect(effect).toContain(value);
    expect(effect).not.toContain("{{");
    for (const key of [
      "Title",
      "Help",
      "Ref",
      "Inspect",
      "Retry",
      "Save",
      "Effect",
      "ProtectedReason",
      "UnknownReason",
      "Stale",
      "Unavailable",
      "Owner",
      "UnknownResult",
      "BranchUnknownResult",
    ])
      expect(
        i18n.getResource(
          locale,
          "translation",
          `panels.repository.gitTools.localProtection${key}`,
        ),
      ).toEqual(expect.any(String));
  }
});
