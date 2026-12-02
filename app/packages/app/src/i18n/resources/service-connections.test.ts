import { describe, expect, test } from "vitest";
import {
  SERVICE_CONNECTIONS_COPY,
  withServiceConnections,
  type ServiceConnectionsCopy,
} from "./service-connections";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function flattenStrings(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  if (typeof value !== "object" || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(flattenStrings(child, prefix ? `${prefix}.${key}` : key)),
    ),
  );
}

const english = flattenStrings(SERVICE_CONNECTIONS_COPY.en);

describe("Connections locale copy", () => {
  test("every supported locale has exactly the English keys", () => {
    const englishKeys = flattenKeys(SERVICE_CONNECTIONS_COPY.en).sort();
    for (const [locale, copy] of Object.entries(SERVICE_CONNECTIONS_COPY)) {
      expect(flattenKeys(copy).sort(), locale).toEqual(englishKeys);
    }
  });

  test("no locale leaves a string empty", () => {
    for (const [locale, copy] of Object.entries(SERVICE_CONNECTIONS_COPY)) {
      for (const [key, value] of Object.entries(flattenStrings(copy))) {
        expect(value.trim(), `${locale}:${key}`).not.toBe("");
      }
    }
  });

  test("placeholders stay identical in every locale", () => {
    const pattern = /\{\{[^}]+\}\}/g;
    for (const [locale, copy] of Object.entries(SERVICE_CONNECTIONS_COPY)) {
      const strings = flattenStrings(copy);
      for (const [key, value] of Object.entries(english)) {
        const expected = [...value.matchAll(pattern)].map((match) => match[0]).sort();
        const actual = [...(strings[key] ?? "").matchAll(pattern)].map((match) => match[0]).sort();
        expect(actual, `${locale}:${key}`).toEqual(expected);
      }
    }
  });

  test("adds the copy as one namespace without replacing existing resources", () => {
    const merged = withServiceConnections({ settings: { title: "Settings" } }, "es");
    expect(merged.settings.title).toBe("Settings");
    expect(merged.serviceConnections).toEqual(SERVICE_CONNECTIONS_COPY.es);
  });

  test("English copy names the loopback and remote limits", () => {
    const copy: ServiceConnectionsCopy = SERVICE_CONNECTIONS_COPY.en;
    expect(copy.title).toBe("Connections");
    expect(copy.signInOnComputer).toContain("local callback");
    expect(copy.signInOnComputer).toContain("Other devices");
    expect(copy.unavailableReasons.oauthNotConfigured).toContain("OAuth credentials are missing");
  });
});
