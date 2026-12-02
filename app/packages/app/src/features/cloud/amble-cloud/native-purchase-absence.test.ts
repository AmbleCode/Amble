import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isAmbleCloudAvailable, isAmbleCloudPurchaseAvailable } from "./availability";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..", "..", "..");
const appRoot = join(srcRoot, "..", "..", "..");

const SOURCE_FILE = /\.(ts|tsx|js|jsx)$/;
const isTestFile = (rel: string) =>
  /\.(test|spec)\./.test(rel) || rel.split(sep).includes("testing");

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const full = join(dir, name);
    // Another process may delete a file mid-walk; a vanished path is not a source file.
    const info = statSync(full, { throwIfNoEntry: false });
    if (!info) continue;
    if (info.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("Cloud management ships on phones; Cloud purchase does not", () => {
  it("offers computer management everywhere and the purchase only on web and desktop", () => {
    expect(isAmbleCloudAvailable()).toBe(true);
    expect(isAmbleCloudPurchaseAvailable(true)).toBe(true);
    expect(isAmbleCloudPurchaseAvailable(false)).toBe(false);
  });

  it("replaces the subscription slot with a native file that carries no purchase code or copy", () => {
    const native = withoutComments(
      readFileSync(join(here, "subscription-slot.native.tsx"), "utf8"),
    );
    expect(native).not.toMatch(/import\s/);
    expect(native).not.toMatch(/["'`][^"'`]*(cloud|subscri|price|month)/i);
  });

  it("reaches the checkout and plan code only through the web subscription slot", () => {
    const importers: string[] = [];
    for (const file of walk(srcRoot)) {
      const rel = relative(srcRoot, file);
      if (!SOURCE_FILE.test(rel) || isTestFile(rel)) continue;
      if (/subscription-panel/.test(withoutComments(readFileSync(file, "utf8"))))
        importers.push(rel);
    }
    expect(importers).toEqual([join("features", "cloud", "amble-cloud", "subscription-slot.tsx")]);
  }, 60_000);

  it("keeps Amble Cloud out of the store listing sources until the owner decides otherwise", () => {
    const roots = [join(appRoot, "fastlane"), join(appRoot, "release-tools", "app-store")];
    const hits: string[] = [];
    for (const root of roots) {
      for (const file of walk(root)) {
        if (!/\.(txt|md|json|ya?ml|rb|strings|xml)$/.test(file)) continue;
        if (/amble\s+cloud|amble\s+cloud/i.test(readFileSync(file, "utf8")))
          hits.push(relative(appRoot, file));
      }
    }
    expect(hits).toEqual([]);
  });
});
