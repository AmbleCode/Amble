import "@/i18n/test-locales";
import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";
import { i18n } from "./i18next";
import { resolveSupportedLocale } from "./locales";
import { en } from "@/features/navigation/i18n-overlay/locales/en";
import { uk } from "./resources/uk";
import { readerChromeResources } from "./resources/reader-chrome";

function strings(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(strings(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

const english = strings(en);
const ukrainian = strings(uk);
const usagePluralStems = new Set([
  "providerUsage.duration.days",
  "providerUsage.duration.hours",
  "providerUsage.duration.minutes",
  "providerUsage.timing.daysAgo",
  "providerUsage.timing.hoursAgo",
  "providerUsage.timing.minutesAgo",
]);
const pluralStem = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, "");
const englishPluralKey = (key: string) =>
  usagePluralStems.has(pluralStem(key)) ? pluralStem(key) : key.replace(/_(few|many)$/, "_other");
const singularCountKeys = new Set([
  "shareIn.intro_one",
  "settings.aiAgents.tools.paste.addValid_one",
  "settings.host.modelOrchestration.crossHostTask.startOnComputers_one",
]);
const placeholders = (value: string) =>
  [...value.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();

describe("Ukrainian resources", () => {
  it("covers the final current English keys without English resource spreading", () => {
    expect(Object.keys(english).filter((key) => !(key in ukrainian))).toEqual([]);
    for (const [key, value] of Object.entries(ukrainian)) {
      expect(value.trim(), key).not.toBe("");
      expect(value, key).not.toMatch(/\?{3,}|\uFFFD/);
      expect(value, key).not.toContain("Paseo");
      if (!(key in english)) {
        expect(key, `unexpected Ukrainian key: ${key}`).toMatch(
          usagePluralStems.has(pluralStem(key)) ? /_(one|few|many|other)$/ : /_(few|many)$/,
        );
        expect(english[englishPluralKey(key)], key).toBeDefined();
      }
    }
    // Brand names, commands and literal examples can match; a partial English dictionary cannot.
    const equalEnglish = Object.entries(english).filter(([key, value]) => ukrainian[key] === value);
    expect(equalEnglish.length).toBeLessThan(Object.keys(english).length * 0.05);
  });

  it("retains every interpolation token, including native singular counts such as 21", () => {
    for (const [key, value] of Object.entries(ukrainian)) {
      const source = english[key] ?? english[englishPluralKey(key)];
      const expected = placeholders(source);
      // English hardcodes 1 here. Ukrainian's 'one' also applies to 21 and 101.
      // count is already supplied by the plural caller and declared in the English _other sibling.
      if (singularCountKeys.has(key)) {
        expect(english[key.replace(/_one$/, "_other")]).toContain("{{count}}");
        expected.push("{{count}}");
        expected.sort();
      }
      expect(placeholders(value), key).toEqual(expected);
    }
  });

  it("resolves every plural family in Ukrainian for integer and fractional counts", () => {
    const translate = i18n.getFixedT("uk");
    const plurals = new Intl.PluralRules("uk");
    const stems = new Set([
      ...Object.keys(english)
        .filter((candidate) => candidate.endsWith("_other"))
        .map((key) => key.slice(0, -"_other".length)),
      ...usagePluralStems,
    ]);
    for (const stem of stems) {
      for (const count of [0, 1, 2, 5, 11, 21, 22, 25, 101, 1.5]) {
        const category =
          count === 0 && `${stem}_zero` in ukrainian ? "zero" : plurals.select(count);
        const expectedKey = `${stem}_${category}`;
        expect(ukrainian[expectedKey], `${stem} (${count})`).toBeDefined();
        const result = translate(stem, { count, value: count, returnDetails: true });
        expect(result.usedLng, `${stem} (${count})`).toBe("uk");
        expect(result.exactUsedKey, `${stem} (${count})`).toBe(expectedKey);
        expect(result.res).toContain(String(count));
      }
    }
    expect(translate("panels.repository.gitTools.commitStagedFiles", { count: 21 })).toBe(
      "Закомітити 21 підготовлений файл",
    );
    expect(translate("panels.repository.gitTools.commitStagedFiles", { count: 22 })).toBe(
      "Закомітити 22 підготовлені файли",
    );
    expect(translate("panels.repository.gitTools.commitStagedFiles", { count: 25 })).toBe(
      "Закомітити 25 підготовлених файлів",
    );
    expect(translate("settings.aiAgents.tools.paste.addValid", { count: 21 })).toContain("21");
    expect(
      translate("settings.host.modelOrchestration.crossHostTask.startOnComputers", { count: 21 }),
    ).toContain("21");
  });

  it("uses English for a missing key without changing the selected language", async () => {
    const isolated = createInstance();
    await isolated.init({
      lng: "uk",
      fallbackLng: "en",
      resources: {
        uk: { translation: uk },
        en: { translation: { ...en, missingKeyProbe: "Fallback stays readable" } },
      },
    });
    expect(isolated.t("missingKeyProbe")).toBe("Fallback stays readable");
    expect(isolated.resolvedLanguage).toBe("uk");
  });

  it("registers actual current feature, compact, scope and plugin strings", () => {
    const translate = i18n.getFixedT("uk");
    expect(resolveSupportedLocale("system", ["uk-UA"])).toBe("uk");
    expect(translate("library.status.compact.needsInput")).toBe("Відповідь");
    expect(translate("library.title")).toBe("Ваші проєкти");
    expect(translate("settings.plugins.logs.action")).toBe("Журнали");
    expect(translate("settings.appearance.terminal.save")).toBe("Зберегти вигляд термінала");
    expect(translate("sessions.contentSearchPartial", { host: "Work laptop" })).toBe(
      "Work laptop: Пошук у збережених знімках повідомлень. Частина історії може бути відсутня.",
    );
    expect(translate("readerChrome.find.count", { current: 2, total: 8 })).toBe("2 із 8");
    expect(Object.keys(strings(readerChromeResources.uk)).sort()).toEqual(
      Object.keys(strings(readerChromeResources.en)).sort(),
    );
  });
});
