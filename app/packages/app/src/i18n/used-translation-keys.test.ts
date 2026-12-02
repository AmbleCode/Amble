import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { enLocalized as en } from "@/features/navigation/i18n-overlay/locales/en";

/**
 * Components whose visible copy moved between catalogs in a catalog change. A raw
 * translation key reached the Devices screen because the component still named a key the merge
 * had moved. Keep each changed component's `t()` calls resolvable against the served English
 * catalog so a rename in either place fails here instead of reaching a phone.
 */
const guardedSources = [
  "features/account-billing/onboarding-plan-gate/relay-row.tsx",
  "features/pairing/pair-device/remote-app-access.tsx",
  "features/pairing/pair-device/access-management.tsx",
  "features/knowledge-and-memory/shared-configuration/action.tsx",
  "agent-profiles/settings/agent-profiles-section.tsx",
  "devices/ways-to-connect.tsx",
] as const;

const appSourceRoot = join(__dirname, "..");

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

const definedKeys = new Set(flattenKeys(en));

function usedKeys(source: string): string[] {
  const contents = readFileSync(join(appSourceRoot, source), "utf8");
  const matches = contents.matchAll(/\bt\(\s*["']([A-Za-z0-9_.-]+)["']/g);
  return [...new Set([...matches].map((match) => match[1]))];
}

describe("translation keys used by changed components", () => {
  it.each(guardedSources)("defines every key used by %s", (source) => {
    expect(usedKeys(source).filter((key) => !definedKeys.has(key))).toEqual([]);
  });
});
