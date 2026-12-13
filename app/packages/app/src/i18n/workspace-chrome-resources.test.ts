import "@/i18n/test-locales";
import { describe, expect, it } from "vitest";
import {
  workspaceChromeResources,
  withWorkspaceChrome,
} from "./resources/workspace-chrome";
import { i18n } from "./i18next";

function strings(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(strings(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const EXTRA_PLURAL_FORMS: Record<string, string[]> = {
  ar: ["zero", "two", "few", "many"],
  ru: ["few", "many"],
  uk: ["few", "many"],
};
const placeholders = (text: string) =>
  [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();

describe("workspace chrome locale composition", () => {
  it("preserves existing locale namespaces and does not mutate them", () => {
    const original = Object.freeze({
      nativeGit: Object.freeze({ title: "Repository" }),
    });
    const composed = withWorkspaceChrome(original, "es");
    expect(composed.nativeGit).toBe(original.nativeGit);
    expect(composed.workspaceChrome.chrome.remoteDesktop).toBe(
      "Escritorio remoto",
    );
    expect(original).toEqual({ nativeGit: { title: "Repository" } });
  });

  it("supplies the same nonempty keys and interpolation fields in every supported locale", () => {
    const english = strings(workspaceChromeResources.en);
    expect(Object.keys(workspaceChromeResources)).toHaveLength(16);
    expect(Object.keys(english).length).toBeGreaterThan(300);
    for (const [locale, resource] of Object.entries(workspaceChromeResources)) {
      const localized = strings(resource);
      const extras = (EXTRA_PLURAL_FORMS[locale] ?? []).flatMap((form) =>
        Object.keys(english)
          .filter((key) => key.endsWith("_other"))
          .map((key) => key.replace(/_other$/, `_${form}`)),
      );
      expect(Object.keys(localized).sort()).toEqual(
        [...Object.keys(english), ...extras].sort(),
      );
      for (const [key, value] of Object.entries(localized)) {
        expect(value.trim(), `${locale} ${key}`).not.toBe("");
        const source =
          english[key] ?? english[key.replace(PLURAL_SUFFIX, "_other")];
        // Arabic one/two forms may express the count in words.
        if (locale === "ar" && /_(zero|one|two)$/.test(key)) continue;
        expect(placeholders(value), `${locale} ${key}`).toEqual(
          placeholders(source),
        );
      }
    }
  });

  it("translates the phone workspace chrome in non-English locales", () => {
    const keys = [
      "chrome.remoteDesktop",
      "chrome.workspaceTools",
      "chrome.refreshScripts",
      "composer.placeholders.desktop",
      "panels.repository.history",
      "workspace.git.reviewBase.title",
      "settings.general.accountListSync.label",
    ];
    const english = strings(workspaceChromeResources.en);
    for (const locale of Object.keys(workspaceChromeResources)) {
      if (locale === "en") continue;
      const localized = strings(workspaceChromeResources[locale as "es"]);
      for (const key of keys) {
        expect(localized[key], `${locale} ${key}`).not.toBe(english[key]);
      }
    }
  });

  it("registers translated chrome with the real i18next owner", () => {
    const translate = i18n.getFixedT("es");
    expect(translate("workspaceChrome.chrome.workspaceTools")).toBe(
      workspaceChromeResources.es.chrome.workspaceTools,
    );
    expect(
      translate("workspaceChrome.review.structured.summary", {
        reviewed: 0,
        total: 2,
      }),
    ).toContain("0");
    expect(
      i18n.getFixedT("en")("workspaceChrome.panels.repository.history"),
    ).toBe("History");
    expect(
      i18n.getFixedT("en")("workspaceChrome.composer.placeholders.mobile"),
    ).toBe("Message, @files, /commands");
    expect(
      i18n.getFixedT("ru")(
        "workspaceChrome.workspace.fileExplorer.gitStatus.changed",
        {
          count: 3,
        },
      ),
    ).not.toContain("workspaceChrome");
  });
});
