import { expect, it } from "vitest";
import { DEPENDENCY_ALERTS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { dependencyAlertsResources } from "@/i18n/resources/dependency-alerts";

import { DEPENDENCY_ALERTS_NO_REPLY } from "./model";

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return value.trim() ? [prefix] : [];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key),
  );
}

it("has recovery text for every diagnostic code the host or app can report", () => {
  expect(Object.keys(dependencyAlertsResources.en.errors).sort()).toEqual(
    [
      ...Object.values(DEPENDENCY_ALERTS_DIAGNOSTIC_CODES),
      DEPENDENCY_ALERTS_NO_REPLY,
    ].sort(),
  );
});

it("covers every supported language with the same nonempty strings", () => {
  expect(Object.keys(dependencyAlertsResources).sort()).toEqual(
    [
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
    ].sort(),
  );
  for (const strings of Object.values(dependencyAlertsResources)) {
    expect(keys(strings)).toEqual(keys(dependencyAlertsResources.en));
  }
});
