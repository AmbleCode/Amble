import { expect, test } from "vitest";
import { parseAppLanguage } from "./locales";
import { de } from "./resources/de";
import { id } from "./resources/id";
import { it } from "./resources/it";
import { pl } from "./resources/pl";
import { tr } from "./resources/tr";
import { zhTW } from "./resources/zh-TW";

const catalogs = { de, id, it, pl, tr, "zh-TW": zhTW } as const;
const namespaces = [
  "agUiSettings",
  "browserAgentAccess",
  "botsCheckIns",
  "botsTeach",
  "cloudUsage",
  "dependencyAlerts",
  "eventTriggers",
  "manager",
  "prRepair",
  "sharedChat",
  "workspaceCleanup",
] as const;

test.each(Object.entries(catalogs))(
  "%s is a registered full catalog with every feature namespace",
  (locale, catalog) => {
    expect(parseAppLanguage(locale)).toBe(locale);
    for (const namespace of namespaces) {
      expect(catalog[namespace], `${locale}.${namespace}`).toBeTruthy();
    }
  },
);
