import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";
import { INSTALL_STEP_IDS } from "../features/providers/provider-setup/install-steps";

const locales = [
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
];
// Every placeholder any key uses, so an unfilled "{{" means a typo in the copy.
const params = {
  provider: "Plus",
  npm: "10.9.2",
  node: "22.20.0",
  path: "/opt/node",
  version: "18.0.0",
  minimum: "22.19",
};
const states = [
  "pending",
  "active",
  "done",
  "failed",
  "cancelled",
  "waiting",
  "declined",
];

test("install step copy resolves, interpolates the provider and is translated in every locale", () => {
  const english = i18n.getFixedT("en");
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    const keys = [
      "title",
      "retry",
      "copy",
      "copied",
      "cancel",
      "keptProgress",
      "continues",
      "found",
      "npmResult.missing",
      "npmResult.tooOld",
      "npmResult.unusable",
      "consent.title",
      "consent.missing",
      "consent.tooOld",
      "consent.unusable",
      "consent.what",
      "consent.expires",
      "consent.allow",
      "consent.deny",
      "declined.title",
      "declined.body",
      "declined.expiredBody",
      "declined.commands",
      "declined.copyCommands",
      "declined.linux",
      ...INSTALL_STEP_IDS.flatMap((id) => [`step.${id}`, `detail.${id}`]),
      ...states.map((state) => `state.${state}`),
    ];
    for (const key of keys) {
      const value = t(`installSteps.${key}`, params);
      expect(value, `${locale} ${key}`).not.toBe(`installSteps.${key}`);
      expect(value, `${locale} ${key}`).not.toContain("{{");
      if (locale !== "en")
        expect(value, `${locale} ${key}`).not.toBe(
          english(`installSteps.${key}`, params),
        );
    }
    expect(t("installSteps.step.provider", { provider: "Plus" })).toContain(
      "Plus",
    );
  }
});
