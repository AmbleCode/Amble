import { expect, expectTypeOf, test } from "vitest";
import { managerEnglish } from "../manager";
import { managerLocales, type ManagerLocale } from "./index";

function leaves(value: unknown, prefix = ""): Record<string, unknown> {
  if (value === null || typeof value !== "object") return { [prefix]: value };
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(leaves(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}
const english = leaves(managerEnglish);
const placeholders = (value: string) =>
  [...value.matchAll(/\{\{[^}]+\}\}/g)].map(([token]) => token).sort();

test("Manager locale leaves widen English literals while retaining every nested key", () => {
  expectTypeOf<ManagerLocale["startTask"]>().toEqualTypeOf<string>();
  expectTypeOf<
    ManagerLocale["state"]["awaiting_approval"]
  >().toEqualTypeOf<string>();
  expectTypeOf<
    ManagerLocale["reviewState"]["needs_rework"]
  >().toEqualTypeOf<string>();
  expect(Object.keys(managerLocales).sort()).toEqual([
    "ar",
    "de",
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
  ]);
});
test.each(Object.entries(managerLocales))(
  "%s has exact Manager key parity, usable strings and matching interpolation",
  (_code, locale) => {
    const translated = leaves(locale);
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
    expect(locale.title).toBe(managerEnglish.title);
    for (const [key, value] of Object.entries(translated)) {
      expect(typeof value, key).toBe("string");
      const text = value as string;
      expect(text.trim(), key).not.toBe("");
      expect(placeholders(text), key).toEqual(
        placeholders(english[key] as string),
      );
    }
  },
);
