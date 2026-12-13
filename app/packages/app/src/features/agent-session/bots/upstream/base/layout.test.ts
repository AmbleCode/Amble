// Shared Bots sources under `upstream/base/` are near-verbatim copies. They reach Amble only
// through the Bots kit and the seams made for them, so a copy never grows a dependency the rest of
// Bots does not own, and never holds the host: not the seam host, not the daemon client, not a seam
// call that sends an answer or a change without the binding layer around it. This test holds that
// boundary for every file under `upstream/base/`, screens included, and keeps `source.json` honest.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const BASE = path.dirname(fileURLToPath(import.meta.url));
const BOTS = path.resolve(BASE, "../..");
const APP_SOURCE = path.resolve(BOTS, "../../..");
const SEAMS = path.join(BOTS, "seams");
const FIXTURES = path.resolve(BASE, "../guard-fixtures");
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
const OWN_FOLDERS = [BASE, path.join(BOTS, "kit")];
// The seams a shared source may import: the binding layer, which wraps every answer and Delete in
// what only the person gives, and the read-only helpers. Never `host` (the bound host and its
// client), `person` (presses and yeses), `storage`, or `api/*` (the raw reads and writes).
const SEAMS_FOR_SHARED = new Set([
  "auth",
  "barrel",
  "errors",
  "live",
  "notifications",
  "principal",
  "queries",
  "stand-ins",
]);
const SEAM_BINDINGS = "bindings";
// Names that only the host side holds. A shared source that spells one is reaching past the seams.
const HOST_NAMES =
  /\b(?:DaemonClient|SeamClient|SeamHost|bindSeamHost|currentSeamHost|requireHost|askHost|sendToHost|respondToPermission|botOwnerApprovals|botComputer|botConnections|answeredBy|notePersonPress|pressedByPerson|takePersonPress|spendPersonPress|askToDeleteBot|spendBotDeleteConfirmation)\b|["'](?:decide_action|policy_write)["']/g;
const DAEMON_CLIENT = /^@getpaseo\/client(?:\/|$)|daemon-client/;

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

/** Where a relative or `@/` import lands; null for a package. */
function importTarget(file: string, specifier: string): string | null {
  if (specifier.startsWith(".")) return path.resolve(path.dirname(file), specifier);
  if (specifier.startsWith("@/")) return path.join(APP_SOURCE, specifier.slice(2));
  return null;
}

/** Why an import leaves the boundary, or null when it stays inside. */
function importProblem(file: string, specifier: string): string | null {
  if (DAEMON_CLIENT.test(specifier)) return "the daemon client";
  const target = importTarget(file, specifier);
  if (target === null) {
    const packages = TEST_FILE.test(file)
      ? [...ALLOWED_PACKAGES, ...TEST_ONLY_PACKAGES]
      : ALLOWED_PACKAGES;
    return packages.some((name) => matchesPackage(specifier, name)) ? null : "a package";
  }
  if (isInside(SEAMS, target)) {
    const seam = path
      .relative(SEAMS, target)
      .replaceAll("\\", "/")
      .replace(/\.(?:native\.)?(?:[cm]?js|jsx|ts|tsx)$/, "");
    if (SEAMS_FOR_SHARED.has(seam)) return null;
    if (seam.startsWith(`${SEAM_BINDINGS}/`) && !seam.slice(SEAM_BINDINGS.length + 1).includes("/"))
      return null;
    return `seams/${seam}`;
  }
  return OWN_FOLDERS.some((folder) => isInside(folder, target)) ? null : "outside Bots";
}

function isAllowedImport(file: string, specifier: string): boolean {
  return importProblem(file, specifier) === null;
}

/**
 * Every way `source`, read as if it were `file` under `upstream/base/`, reaches past the boundary:
 * an import that leaves it, or a host-side name spelled out.
 */
function boundaryProblems(file: string, source: string): string[] {
  const label = path.relative(BASE, file).replaceAll("\\", "/");
  const imports = importSpecifiers(source).flatMap((specifier) => {
    const problem = importProblem(file, specifier);
    return problem ? [`${label}: imports ${specifier} (${problem})`] : [];
  });
  // The path of a sibling import is a file name, not a use of the host: a shared model file can
  // share its name with a host method. The imports themselves are judged above.
  const code = importSpecifiers(source)
    .filter((specifier) => specifier.startsWith(".") && isAllowedImport(file, specifier))
    .reduce(
      (text, specifier) =>
        text.replaceAll(`"${specifier}"`, '""').replaceAll(`'${specifier}'`, "''"),
      source,
    );
  const names = [...new Set([...code.matchAll(HOST_NAMES)].map((match) => match[0]))].map(
    (name) => `${label}: names ${name}`,
  );
  return [...imports, ...names];
}

function listFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const full = path.join(folder, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [full];
  });
}

describe("shared Bots sources", () => {
  it("import only each other, the Bots kit, the seams made for them and the allowed packages", () => {
    const outside = listFiles(BASE)
      .filter((file) => SOURCE_EXTENSIONS.test(file) && !GUARDS.has(path.basename(file)))
      .flatMap((file) => boundaryProblems(file, readFileSync(file, "utf8")));
    expect(outside).toEqual([]);
  });

  it("still catch a host name beside an import of a file that shares it", () => {
    const screen = path.join(BASE, "mobile/app/screen.tsx");
    const sibling = 'import type { BotComputer } from "./botComputer";';
    expect(boundaryProblems(screen, sibling)).toEqual([]);
    expect(boundaryProblems(screen, `${sibling} void raw.botComputer({});`)).toEqual([
      "mobile/app/screen.tsx: names botComputer",
    ]);
    expect(boundaryProblems(screen, 'import { botComputer } from "./botComputer";')).toEqual([
      "mobile/app/screen.tsx: names botComputer",
    ]);
    expect(boundaryProblems(screen, 'void client["botComputer"]({});')).toEqual([
      "mobile/app/screen.tsx: names botComputer",
    ]);
  });

  it("catch every way a screen could reach the host, as a deliberately bad screen shows", () => {
    // The fixture sits outside `upstream/base/` and is read as if it were a screen in it.
    const fixture = readFileSync(path.join(FIXTURES, "bad-screen.tsx.txt"), "utf8");
    const problems = boundaryProblems(path.join(BASE, "mobile/app/bad-screen.tsx"), fixture);
    expect(problems.sort()).toEqual(
      [
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/seams/host (seams/host)",
        "mobile/app/bad-screen.tsx: imports ../../../../seams/host (seams/host)",
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/kit/../seams/host.ts (seams/host)",
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/seams/api/approvals (seams/api/approvals)",
        "mobile/app/bad-screen.tsx: imports ../../../../seams/api/bots (seams/api/bots)",
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/seams/api/shared (seams/api/shared)",
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/seams/person (seams/person)",
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/seams/storage (seams/storage)",
        "mobile/app/bad-screen.tsx: imports @/features/agent-session/bots/seams/bindings/../host (seams/host)",
        "mobile/app/bad-screen.tsx: imports @getpaseo/client/internal/daemon-client (the daemon client)",
        "mobile/app/bad-screen.tsx: imports @getpaseo/client (the daemon client)",
        "mobile/app/bad-screen.tsx: imports @/runtime/host-runtime (outside Bots)",
        "mobile/app/bad-screen.tsx: names DaemonClient",
        "mobile/app/bad-screen.tsx: names requireHost",
        "mobile/app/bad-screen.tsx: names currentSeamHost",
        "mobile/app/bad-screen.tsx: names respondToPermission",
        "mobile/app/bad-screen.tsx: names answeredBy",
        "mobile/app/bad-screen.tsx: names botOwnerApprovals",
        "mobile/app/bad-screen.tsx: names botComputer",
        'mobile/app/bad-screen.tsx: names "policy_write"',
        "mobile/app/bad-screen.tsx: names botConnections",
        'mobile/app/bad-screen.tsx: names "decide_action"',
        "mobile/app/bad-screen.tsx: names takePersonPress",
      ].sort(),
    );
    // The same screen importing only the binding layer and the read helpers is inside.
    const good = [
      'import { decideApproval } from "../src/api/generated/approvals/approvals";',
      'import { deleteBot } from "@/features/agent-session/bots/seams/bindings/bots";',
      'import { queries } from "@/features/agent-session/bots/seams/queries";',
      'import { ApiError } from "../../../../seams/errors";',
      'import { Button } from "@/features/agent-session/bots/kit/components";',
    ].join("\n");
    expect(boundaryProblems(path.join(BASE, "mobile/app/good-screen.tsx"), good)).toEqual([]);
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
      'export * from "@/features/agent-session/bots/seams/bindings/bots";',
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
        "@/features/agent-session/bots/seams/bindings/bots",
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
    expect(isAllowedImport(file, "@/features/agent-session/bots/seams/host")).toBe(false);
    expect(isAllowedImport(file, "@/features/agent-session/bots/seams/bindings/bots")).toBe(true);
  });
});
