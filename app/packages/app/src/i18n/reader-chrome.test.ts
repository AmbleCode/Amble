import "@/i18n/test-locales";
import { describe, expect, it } from "vitest";
import {
  readerChromeResources,
  withReaderChrome,
} from "./resources/reader-chrome";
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

describe("reader chrome locale composition", () => {
  it("preserves existing locale namespaces and does not mutate them", () => {
    const original = Object.freeze({
      nativeGit: Object.freeze({ title: "Repository" }),
    });
    const composed = withReaderChrome(original, "fr");
    expect(composed.nativeGit).toBe(original.nativeGit);
    expect(composed.readerChrome.find.open).toBe("Rechercher");
    expect(original).toEqual({ nativeGit: { title: "Repository" } });
  });

  it("supplies the same nonempty keys and interpolation fields in every supported locale", () => {
    const english = strings(readerChromeResources.en);
    expect(Object.keys(readerChromeResources)).toHaveLength(16);
    expect(Object.keys(english)).toHaveLength(59);
    for (const resource of Object.values(readerChromeResources)) {
      const localized = strings(resource);
      expect(Object.keys(localized).sort()).toEqual(
        Object.keys(english).sort(),
      );
      for (const [key, value] of Object.entries(localized)) {
        expect(value.trim()).not.toBe("");
        const placeholders = (text: string) =>
          [...text.matchAll(/\{\{[^}]+\}\}/g)].map((match) => match[0]).sort();
        expect(placeholders(value)).toEqual(placeholders(english[key]));
      }
    }
  });

  it("registers translated controls with the real i18next owner", () => {
    const translate = i18n.getFixedT("es");
    expect(translate("readerChrome.toolbar.label")).toBe(
      "Herramientas de lectura",
    );
    expect(translate("readerChrome.find.count", { current: 2, total: 8 })).toBe(
      "2 de 8",
    );
    expect(translate("readerChrome.status.download")).toBe(
      "Descargar original",
    );
    expect(
      i18n.getFixedT("ja")("readerChrome.find.count", { current: 2, total: 8 }),
    ).toBe("8 件中 2 件目");
  });
});
