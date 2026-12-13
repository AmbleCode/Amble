import "@/i18n/test-locales";
import { expect, test } from "vitest";
import { i18n } from "./i18next";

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
  "zh-CN",
  "zh-TW",
];
const prefix = "panels.repository.gitTools";
test("Desktop-style file and commit labels are localized and interpolate the actual count and branch", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    for (const key of [
      "desktopFilter",
      "desktopFilterLabel",
      "desktopFilesCount",
      "desktopFilterEmpty",
      "desktopSummary",
      "desktopCommitOptions",
      "desktopCommitBranch",
      "desktopNoChanges",
    ]) {
      const value = i18n.getResource(locale, "translation", `${prefix}.${key}`);
      expect(value).toEqual(expect.any(String));
      expect(value).not.toMatch(/\?|\uFFFD/u);
    }
    expect(t(`${prefix}.desktopFilesCount`, { count: 42 })).toContain("42");
    expect(
      t(`${prefix}.desktopCommitBranch`, { branch: "feature/exact" }),
    ).toContain("feature/exact");
    if (locale !== "en")
      expect(t(`${prefix}.desktopFilterLabel`)).not.toBe(
        i18n.getFixedT("en")(`${prefix}.desktopFilterLabel`),
      );
  }
});

test("metadata scan recovery exists in every locale without falling back to connection guidance", () => {
  for (const locale of locales) {
    const value = i18n.getResource(
      locale,
      "translation",
      `${prefix}.metadataScanLimit`,
    );
    expect(value).toEqual(expect.any(String));
    expect(value).not.toMatch(/\?{2}|\uFFFD/);
    expect(i18n.getFixedT(locale)(`${prefix}.metadataScanLimit`)).toBe(value);
    if (locale !== "en")
      expect(value).not.toBe(
        i18n.getFixedT("en")(`${prefix}.metadataScanLimit`),
      );
  }
});
test("remote tag protection and deletion have intact native text and exact review fields in all nine locales", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    const values = {
      ref: "refs/tags/release",
      oid: "a".repeat(40),
      remote: "origin",
      destination: "b".repeat(64),
      status: "protected",
      revision: "policy-one",
    };
    for (const key of [
      "remoteTagProtectionTitle",
      "remoteTagProtectionHelp",
      "remoteTagProtectionSave",
      "remoteTagProtectionRetry",
      "remoteTagProtectionEffect",
      "remoteTagDeletionTitle",
      "remoteTagDeletionDelete",
      "remoteTagDeletionHelp",
      "remoteTagDeletionInspect",
      "remoteTagDeletionReview",
      "remoteTagDeletionRetry",
      "remoteTagDeletionAbsent",
      "remoteTagDeletionEffect",
      "remoteTagDeletionAcknowledge",
    ]) {
      const value = i18n.getResource(locale, "translation", `${prefix}.${key}`);
      expect(value).toEqual(expect.any(String));
      expect(value).not.toMatch(/\?{2}|\uFFFD/);
    }
    for (const key of [
      "remoteTagProtectionEffect",
      "remoteTagDeletionEffect",
    ]) {
      const effect = t(`${prefix}.${key}`, values);
      for (const [name, value] of Object.entries(values))
        if (
          name !== (key === "remoteTagProtectionEffect" ? "revision" : "status")
        )
          expect(effect).toContain(value);
      expect(effect).not.toContain("{{");
    }
  }
});
test("remote deletion controls and exact destination/ref/OID/policy review exist in all locales", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    const values = {
      ref: "refs/heads/topic",
      oid: "a".repeat(40),
      remote: "origin",
      destination: "b".repeat(64),
      revision: "policy-one",
    };
    const effect = t(`${prefix}.remoteDeletionEffect`, values);
    for (const value of Object.values(values)) expect(effect).toContain(value);
    expect(effect).not.toContain("{{");
    for (const key of [
      "Title",
      "Delete",
      "Help",
      "Inspect",
      "Review",
      "Retry",
      "Absent",
      "Effect",
    ])
      expect(
        i18n.getResource(
          locale,
          "translation",
          `${prefix}.remoteDeletion${key}`,
        ),
      ).toEqual(expect.any(String));
  }
});
test("remote protection controls and exact destination/ref/object/status review exist in all locales", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    const values = {
      ref: "refs/heads/topic",
      oid: "a".repeat(40),
      remote: "origin",
      destination: "b".repeat(64),
      status: "protected",
    };
    const effect = t(`${prefix}.remoteProtectionEffect`, values);
    for (const value of Object.values(values)) expect(effect).toContain(value);
    expect(effect).not.toContain("{{");
    for (const key of [
      "Title",
      "Help",
      "Ref",
      "Example",
      "Decision",
      "Unknown",
      "Protected",
      "Unprotected",
      "Observed",
      "Inspect",
      "Review",
      "Retry",
      "Save",
      "Effect",
    ])
      expect(
        i18n.getResource(
          locale,
          "translation",
          `${prefix}.remoteProtection${key}`,
        ),
      ).toEqual(expect.any(String));
  }
});

test("tag publication controls and exact ref/object/remote review exist in every locale", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    const ref = "refs/tags/café+版本",
      oid = "a".repeat(40),
      remote = "origin";
    const effect = t(`${prefix}.tagPublishEffect`, { ref, oid, remote });
    expect(effect).toContain(ref);
    expect(effect).toContain(oid);
    expect(effect).toContain(remote);
    expect(effect).not.toContain("{{");
    for (const key of [
      "Title",
      "Help",
      "Remote",
      "Ref",
      "Example",
      "Inspect",
      "Review",
      "Scope",
      "Retry",
      "Effect",
    ])
      expect(
        i18n.getResource(locale, "translation", `${prefix}.tagPublish${key}`),
      ).toEqual(expect.any(String));
  }
});

test("repository fallback retains Arabic and Russian Git labels and settings translations", () => {
  for (const [locale, label] of [
    ["ar", "أدوات Git"],
    ["ru", "Инструменты Git"],
  ]) {
    const t = i18n.getFixedT(locale);
    expect(t("panels.repository.gitToolsLabel")).toBe(label);
    expect(
      i18n.getResource(locale, "translation", `${prefix}.settingsUnknown`),
    ).not.toBe(
      i18n.getResource("en", "translation", `${prefix}.settingsUnknown`),
    );
  }
});

test("settings review retains the exact selected Git key and authored value in every locale", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    const key = "user.name",
      value = "Zoë + 作業";
    const save = t(`${prefix}.settingsSaveEffect`, { key, value });
    const remove = t(`${prefix}.settingsRemoveEffect`, { key });
    expect(save).toContain(key);
    expect(save).toContain(value);
    expect(remove).toContain(key);
    expect(save).not.toContain("{{");
    expect(remove).not.toContain("{{");
    for (const name of [
      "settingsSaveEffect",
      "settingsRemoveEffect",
      "settingsUnknown",
      "settingsWorktreeUnavailable",
      "settingsRemoveScope",
      "settingsObservedScope",
    ])
      expect(
        i18n.getResource(locale, "translation", `${prefix}.${name}`),
      ).toEqual(expect.any(String));
  }
});

test("settings scope and unknown-result guidance retain the local-only review boundary", () => {
  const t = i18n.getFixedT("en");
  expect(t(`${prefix}.settingsEditScope`)).toContain(
    "Only this repository's local configuration",
  );
  expect(t(`${prefix}.settingsWorktreeOverride`)).toContain(
    "They are not edited here",
  );
  expect(t(`${prefix}.settingsIncludes`)).toContain(
    "their values were not read",
  );
  expect(t(`${prefix}.settingsUnknown`)).toBe(
    "The setting change result is unknown. Inspect fresh repository settings before another change.",
  );
});

test("remote cleanup exact base/candidate/destination/OID/policy review and eligibility are localized in all nine locales", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale),
      values = {
        ref: "refs/heads/topic",
        oid: "a".repeat(40),
        baseRef: "refs/heads/main",
        baseOid: "d".repeat(40),
        remote: "origin",
        destination: "b".repeat(64),
        revision: "policy-1",
      };
    const message = t(`${prefix}.remoteCleanupEffect`, values);
    for (const value of Object.values(values)) expect(message).toContain(value);
    expect(message).not.toContain("{{");
    for (const key of [
      "Title",
      "Delete",
      "Help",
      "Base",
      "Example",
      "Inspect",
      "Review",
      "Retry",
      "Effect",
      "Ready",
      "NotMerged",
      "Objects",
      "BaseAbsent",
      "SameBase",
    ]) {
      const copy = i18n.getResource(
        locale,
        "translation",
        `${prefix}.remoteCleanup${key}`,
      );
      expect(copy).toEqual(expect.any(String));
      expect(copy).not.toMatch(/\?\?\?/u);
    }
  }
});

test("repository maintenance recovery copy exists in every locale and keeps its placeholders", () => {
  for (const locale of locales) {
    const t = i18n.getFixedT(locale);
    for (const key of [
      "maintenanceOptimize",
      "maintenanceOrTerminal",
      "maintenanceCopyCommand",
      "maintenanceReviewTitle",
      "maintenanceReviewBody",
      "maintenanceConfirm",
      "maintenanceNotNow",
      "maintenancePlanning",
      "maintenanceRunning",
      "maintenanceStop",
      "maintenanceDone",
      "maintenanceFailed",
      "maintenanceCancelled",
      "maintenanceUnavailable",
      "maintenancePruneNote",
      "maintenancePruneCount",
      "maintenanceSkippedNote",
    ]) {
      const value = i18n.getResource(locale, "translation", `${prefix}.${key}`);
      expect(value, `${locale} ${key}`).toEqual(expect.any(String));
      expect(value).not.toMatch(/\?{2}|\uFFFD/u);
      if (locale !== "en")
        expect(t(`${prefix}.${key}`)).not.toBe(
          i18n.getFixedT("en")(`${prefix}.${key}`),
        );
    }
    expect(t(`${prefix}.maintenanceRunning`, { current: 2, total: 3 })).toMatch(
      /2/u,
    );
    expect(t(`${prefix}.maintenancePruneCount`, { count: 7 })).toMatch(/7/u);
    expect(t(`${prefix}.maintenanceDone`, { before: 1234, after: 56 })).toMatch(
      /1234/u,
    );
  }
});
