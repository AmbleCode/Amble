import { describe, expect, it } from "vitest";
import { credentialPoolResources } from "./resources/credential-pool";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const codes = (text: string) =>
  [...text.matchAll(/\(([A-Z_]{6,})\)/g)].map((m) => m[1]);

describe("Credential pool strings", () => {
  const english = flatten(credentialPoolResources.en);
  const locales = Object.keys(credentialPoolResources) as Array<
    keyof typeof credentialPoolResources
  >;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual([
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

  it.each(locales)(
    "%s has the same nonempty keys, interpolation fields and diagnostic codes as English",
    (locale) => {
      const entries = flatten(credentialPoolResources[locale]);
      expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
      for (const [index, [key, text]] of entries.entries()) {
        expect(text.trim(), `${locale} ${key}`).not.toBe("");
        expect(fields(text), `${locale} ${key}`).toEqual(
          fields(english[index]![1]),
        );
        expect(codes(text), `${locale} ${key}`).toEqual(
          codes(english[index]![1]),
        );
      }
    },
  );
});
