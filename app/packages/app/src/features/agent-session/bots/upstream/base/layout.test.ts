// Shared Bots sources under `upstream/base/` are near-verbatim copies. They reach Amble only
// through the Bots kit and seams, so a copy never grows a dependency the rest of Bots does not
// own. This test holds that boundary and keeps `source.json` honest.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const BASE = path.dirname(fileURLToPath(import.meta.url));
const BOTS = path.resolve(BASE, "../..");
const APP_PACKAGE = path.resolve(BOTS, "../../../../package.json");
const GUARDS = new Set(["layout.test.ts", "names.test.ts"]);
const SOURCE_EXTENSIONS = /\.(?:[cm]?js|jsx|ts|tsx)$/;
const TEST_FILE = /\.(?:test|spec)\.(?:ts|tsx)$/;

// Packages a shared source may import directly. Everything else goes through the kit or seams.
const ALLOWED_PACKAGES = [
  "react",
  "@tanstack/react-query",
  "zod",
  "react-native-safe-area-context",
  "expo-clipboard",
  "expo-haptics",
  "expo-image",
  "expo-linking",
  "expo-localization",
  "expo-web-browser",
];
const TEST_ONLY_PACKAGES = ["vitest"];
const ALIAS_PREFIXES = ["@/features/agent-session/bots/kit", "@/features/agent-session/bots/seams"];
const OWN_FOLDERS = [BASE, path.join(BOTS, "kit"), path.join(BOTS, "seams")];

const SPECIFIER_PATTERNS = [
  /\b(?:import|export)\s+(?:type\s+)?[^;'"]*?\bfrom\s*["']([^"']+)["']/g,
  // A side-effect import starts its statement; `import: "import"` inside an object is not one.
  /(?:^|[;{}])\s*import\s*["']([^"']+)["']/gm,
  /\bimport\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\(\s*["']([^"']+)["']\s*\)/g,
];

function importSpecifiers(source: string): string[] {
  const found = new Set<string>();
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of source.matchAll(pattern)) found.add(match[1]!);
  }
  return [...found];
}

function isInside(folder: string, target: string): boolean {
  const relative = path.relative(folder, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function matchesPackage(specifier: string, name: string): boolean {
  return specifier === name || specifier.startsWith(`${name}/`);
}

function isAllowedImport(file: string, specifier: string): boolean {
  if (specifier.startsWith(".")) {
    const target = path.resolve(path.dirname(file), specifier);
    return OWN_FOLDERS.some((folder) => isInside(folder, target));
  }
  if (ALIAS_PREFIXES.some((prefix) => matchesPackage(specifier, prefix))) return true;
  const packages = TEST_FILE.test(file)
    ? [...ALLOWED_PACKAGES, ...TEST_ONLY_PACKAGES]
    : ALLOWED_PACKAGES;
  return packages.some((name) => matchesPackage(specifier, name));
}

function listFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const full = path.join(folder, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

/** `file: specifier` for each import in `file` that leaves the boundary. */
function importsOutside(file: string): string[] {
  const label = path.relative(BASE, file);
  return importSpecifiers(readFileSync(file, "utf8"))
    .filter((specifier) => !isAllowedImport(file, specifier))
    .map((specifier) => `${label}: ${specifier}`);
}

describe("shared Bots sources", () => {
  it("import only each other, the Bots kit, the Bots seams and the allowed packages", () => {
    const outside = listFiles(BASE)
      .filter((file) => SOURCE_EXTENSIONS.test(file) && !GUARDS.has(path.basename(file)))
      .flatMap(importsOutside);
    expect(outside).toEqual([]);
  });

  it("open no network channel of their own and hold no never-copied file", () => {
    const channel = /\bfetch\s*\(|\bnew\s+WebSocket\b|\bXMLHttpRequest\b|\bEventSource\b/;
    const neverCopied = [
      /^shared[\\/]marks[\\/]/,
      /^mobile[\\/]src[\\/]brand-logo\.tsx$/,
      /^mobile[\\/]assets[\\/]/,
      /^mobile[\\/]app[\\/]computer\.tsx$/,
    ];
    const files = listFiles(BASE).filter((file) => !GUARDS.has(path.basename(file)));
    const opening = files
      .filter((file) => SOURCE_EXTENSIONS.test(file) && !TEST_FILE.test(file))
      .filter((file) => channel.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(BASE, file));
    expect(opening).toEqual([]);
    const isNeverCopied = (file: string) => neverCopied.some((pattern) => pattern.test(file));
    const forbidden = files.map((file) => path.relative(BASE, file)).filter(isNeverCopied);
    expect(forbidden).toEqual([]);
  });

  it("allow only packages the app already ships", () => {
    const manifest = JSON.parse(readFileSync(APP_PACKAGE, "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const shipped = { ...manifest.dependencies, ...manifest.devDependencies };
    expect(ALLOWED_PACKAGES.filter((name) => !(name in shipped))).toEqual([]);
  });

  it("list in source.json only files that exist under this folder", () => {
    const record = JSON.parse(readFileSync(path.join(BASE, "source.json"), "utf8")) as {
      revision: unknown;
      files: unknown;
    };
    expect(Object.keys(record).sort()).toEqual(["files", "revision"]);
    expect(record.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(Array.isArray(record.files)).toBe(true);
    const files = record.files as string[];
    expect(files).toEqual([...new Set(files)].sort());
    for (const file of files) {
      expect(file).not.toMatch(/:\/\/|\\/);
      const full = path.resolve(BASE, file);
      expect(isInside(BASE, full), file).toBe(true);
      expect(existsSync(full), file).toBe(true);
    }
  });

  it("recognise every import form the boundary reads", () => {
    const sample = [
      'import a from "./a";',
      'import type { B } from "../../kit/components";',
      'export * from "@/features/agent-session/bots/seams/api/bots";',
      'import "react-native";',
      'const c = import("expo-router");',
      'const d = require("uniwind");',
      'export const Kind = { import: "import", bot: "bot" } as const;',
    ].join("\n");
    const file = path.join(BASE, "mobile/src/sample.ts");
    const specifiers = importSpecifiers(sample);
    expect(specifiers.sort()).toEqual(
      [
        "./a",
        "../../kit/components",
        "@/features/agent-session/bots/seams/api/bots",
        "react-native",
        "expo-router",
        "uniwind",
      ].sort(),
    );
    expect(specifiers.filter((specifier) => !isAllowedImport(file, specifier)).sort()).toEqual([
      "expo-router",
      "react-native",
      "uniwind",
    ]);
    expect(isAllowedImport(path.join(BASE, "rules.test.ts"), "vitest")).toBe(true);
    expect(isAllowedImport(path.join(BASE, "rules.ts"), "vitest")).toBe(false);
    expect(isAllowedImport(path.join(BASE, "rules.ts"), "../../model")).toBe(false);
  });
});
