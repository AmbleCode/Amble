import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// The owner renamed the visible product name Song to Music (2026-10-26). Code
// identifiers, routes, storage keys, test ids and wire names keep the former
// spelling; only visible text is guarded here.
const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..", "..", "..");
// A literal "\n" escape precedes the word in some template strings.
const FORMER_NAME = /(?:^|[^A-Za-z0-9_]|\\[nrt])(?:Songs?|SONG)(?![A-Za-z0-9_])/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx?|mts)$/.test(name) && !/\.(test|spec)\./.test(name)) out.push(path);
  }
  return out;
}

// Identifier lines are exempt: imports, comments, type-only references and the patterns that
// match the host's wire error codes, which keep their former SONG_ prefix.
function isExempt(line: string): boolean {
  return (
    /^\s*(\/\/|\*|\/\*)/.test(line) ||
    /^\s*(import|export)\b.*\bfrom\b|^\s*\}\s*from\b/.test(line) ||
    /SONG(?:\|[A-Z]+)?\)?_\[A-Z_\]/.test(line)
  );
}

function visibleHits(file: string): string[] {
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !isExempt(line) && FORMER_NAME.test(line))
    .map(({ line, index }) => `${file.slice(srcRoot.length + 1)}:${index + 1}: ${line.trim()}`);
}

test("Music i18n resources do not show the former Song name", () => {
  const files = ["help-center.ts", "help-center-ru.ts", "sidebar-tooltips.ts", "uk.ts"].map(
    (name) => join(srcRoot, "i18n", "resources", name),
  );
  expect(files.flatMap(visibleHits)).toEqual([]);
});

test("Music feature and settings switch do not show the former Song name", () => {
  const files = [...walk(here), join(srcRoot, "sidebar-nav", "model.ts")];
  expect(files.flatMap(visibleHits)).toEqual([]);
});
