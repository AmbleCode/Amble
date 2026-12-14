import { describe, expect, it } from "vitest";
import { workspaceCleanupResources } from "./resources/workspace-cleanup";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("Workspace cleanup strings", () => {
  const english = flatten(workspaceCleanupResources.en);
  const locales = Object.keys(workspaceCleanupResources) as Array<
    keyof typeof workspaceCleanupResources
  >;

  it("covers every supported locale", () => {
    expect(locales.sort()).toEqual([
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
    ]);
  });

  it.each(locales)("%s has the same nonempty keys as English", (locale) => {
    const entries = flatten(workspaceCleanupResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of entries) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
    }
  });

  it("is composed into every locale catalog", async () => {
    const catalogs = await Promise.all([
      import("./resources/amble-locale-ar"),
      import("./resources/amble-locale-es"),
      import("./resources/amble-locale-fr"),
      import("./resources/amble-locale-ja"),
      import("./resources/amble-locale-ko"),
      import("./resources/amble-locale-pt-BR"),
      import("./resources/amble-locale-ru"),
      import("./resources/amble-locale-zh-CN"),
      import("./resources/amble-ported"),
      import("./resources/uk"),
    ]);
    const composed: unknown[] = [];
    for (const module of catalogs) {
      for (const value of Object.values(module)) {
        if (
          typeof value === "object" &&
          value !== null &&
          "workspaceCleanup" in value
        ) {
          composed.push(value);
        }
      }
    }
    expect(composed.length).toBeGreaterThanOrEqual(10);
  });
});
