import { readdirSync, readFileSync } from "node:fs";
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

/** Generated legal text carries its own `t()` and catalog. */
const ownTranslator = /\.generated\.ts$/;

function appSources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return appSources(path);
    const source = /\.tsx?$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name);
    return source && !ownTranslator.test(entry.name) ? [path] : [];
  });
}

function isDefined(key: string): boolean {
  return [key, `${key}_one`, `${key}_other`].some((candidate) => definedKeys.has(candidate));
}

/** Literal keys passed to `t()` with no fallback text: a missing one is shown as written. */
function keysWithoutFallback(contents: string): string[] {
  const calls = contents.matchAll(/(?<![\w.])(?:i18n\.)?t\(\s*["']([\w-]+(?:\.[\w-]+)+)["']/g);
  return [...calls]
    .filter((call) => {
      const start = call.index + call[0].length;
      let end = start;
      for (let depth = 1; end < contents.length && depth > 0; end += 1) {
        if (contents[end] === "(") depth += 1;
        if (contents[end] === ")") depth -= 1;
      }
      const options = contents.slice(start, end);
      return !options.includes("defaultValue") && !/^\s*,\s*["'`]/.test(options);
    })
    .map((call) => call[1]);
}

function undefinedKeys(path: string): string[] {
  return keysWithoutFallback(readFileSync(path, "utf8"))
    .filter((key) => !isDefined(key))
    .map((key) => `${key} (${path.slice(appSourceRoot.length + 1)})`);
}

describe("translation keys used anywhere in the app", () => {
  it("defines every key that has no fallback text", () => {
    expect(appSources(appSourceRoot).flatMap(undefinedKeys)).toEqual([]);
  }, 20_000);
});
