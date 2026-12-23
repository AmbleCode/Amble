import { describe, expect, it } from "vitest";
import { deviceAccessResources } from "./resources/device-access";
import { PERMISSION_ROWS } from "../devices/permission-model";

function flatten(value: unknown, prefix = ""): Array<[string, string]> {
  if (typeof value === "string") return [[prefix, value]];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Device access picker strings", () => {
  const english = flatten(deviceAccessResources.en);
  const locales = Object.keys(deviceAccessResources) as Array<keyof typeof deviceAccessResources>;

  it("covers every supported locale", () => {
    expect([...locales].sort()).toEqual(
      ["ar", "en", "es", "fr", "ja", "ko", "pt-BR", "ru", "uk", "zh-CN"].sort(),
    );
  });

  it.each(locales)("%s has the same nonempty keys and placeholders as English", (locale) => {
    const entries = flatten(deviceAccessResources[locale]);
    expect(entries.map(([key]) => key)).toEqual(english.map(([key]) => key));
    for (const [index, [key, text]] of entries.entries()) {
      expect(text.trim(), `${locale} ${key}`).not.toBe("");
      expect(fields(text), `${locale} ${key}`).toEqual(fields(english[index]![1]));
    }
  });

  it("describes every level of every row in plain words", () => {
    const keys = new Set(english.map(([key]) => key));
    for (const row of PERMISSION_ROWS)
      for (const level of row.levels) {
        expect(keys.has(`desc.${row.id}.${level.id}`), `${row.id}.${level.id}`).toBe(true);
        expect(keys.has(`level.${level.id}`), level.id).toBe(true);
      }
  });
});
