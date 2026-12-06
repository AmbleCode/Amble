import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// Guards visible text against the two former product names. The names are assembled from parts so
// this file does not spell them; the wire names that still do live in the protocol compat alias
// module.
const FORMER = [["Son", "g"].join(""), ["Mus", "ic"].join("")];
const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..", "..", "..");
// A literal "\n" escape precedes the word in some template strings.
const FORMER_NAME = new RegExp(
  "(?:^|[^A-Za-z0-9_]|\\\\[nrt])(?:" +
    FORMER[0] +
    "s?|" +
    FORMER[0].toUpperCase() +
    "|" +
    FORMER[1] +
    ")(?![A-Za-z0-9_])",
);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx?|mts)$/.test(name) && !/\.(test|spec)\./.test(name)) out.push(path);
  }
  return out;
}

// Imports and comments are exempt; everything else a person can read is guarded.
function isExempt(line: string): boolean {
  return (
    /^\s*(\/\/|\*|\/\*)/.test(line) ||
    /^\s*(import|export)\b.*\bfrom\b|^\s*\}\s*from\b/.test(line)
  );
}

function visibleHits(file: string): string[] {
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !isExempt(line) && FORMER_NAME.test(line))
    .map(({ line, index }) => `${file.slice(srcRoot.length + 1)}:${index + 1}: ${line.trim()}`);
}

test("locale resources do not show the former product names", () => {
  const files = [
    "help-center.ts",
    "help-center-ru.ts",
    "sidebar-tooltips.ts",
    "uk.ts",
    "amble-locale-ja.ts",
    "amble-locale-zh-CN.ts",
  ].map((name) => join(srcRoot, "i18n", "resources", name));
  expect(files.flatMap(visibleHits)).toEqual([]);
});

test("Bots feature and settings switch do not show the former product names", () => {
  const files = [...walk(here), join(srcRoot, "sidebar-nav", "model.ts")];
  expect(files.flatMap(visibleHits)).toEqual([]);
});
