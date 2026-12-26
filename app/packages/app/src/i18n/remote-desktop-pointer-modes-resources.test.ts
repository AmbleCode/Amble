import { describe, expect, it } from "vitest";
import { remoteDesktopPointerModesResources } from "./resources/remote-desktop-pointer-modes";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort();

describe("Remote Desktop captured mouse and pen and touch strings", () => {
  const english = flatten(remoteDesktopPointerModesResources.en);
  const locales = Object.keys(remoteDesktopPointerModesResources) as Array<
    keyof typeof remoteDesktopPointerModesResources
  >;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual([
      "ar",
      "en",
      "es",
      "fr",
      "ja",
      "ko",
      "pt-BR",
      "ru",
      "uk",
      "zh-CN",
    ]);
  });

  it.each(locales)("%s has the same nonempty keys and placeholders as English", (locale) => {
    const entries = flatten(remoteDesktopPointerModesResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [key, text] of entries) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      const reference = english.find(([name]) => name === key)![1];
      expect(placeholders(text), `${locale} ${key}`).toEqual(placeholders(reference));
    }
  });

  it("names the release shortcut wherever a capture is described", () => {
    for (const key of ["capturedMouse.hint", "capturedMouse.active"])
      expect(english.find(([name]) => name === key)![1]).toContain("{{shortcut}}");
  });
});
