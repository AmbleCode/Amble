import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, test } from "vitest";

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

// Third-party attribution, upstream modification provenance and legal notices keep the
// upstream name. They are not Amble's product copy.
const heldFiles = new Map([
  [
    "features/agent-session/bots/upstream/source.json",
    "historical upstream modification provenance",
  ],
  ["features/account-billing/legal/legal-text.generated.ts", "third-party notices and legal text"],
  ["features/account-billing/legal/documents.generated.ts", "third-party attribution labels"],
  ["features/plugin-inventory/plugin-directory/catalog.json", "upstream plugin catalogue names"],
]);

// Executable, storage and API identifiers keep the upstream token. Renaming them would
// break saved files, settings keys or callers, so they are not visible copy.
const identifierPatterns = [
  /\binPaseo\b/g,
  // The link menu's translation key; its English text is "Open in Amble".
  /\bopenInPaseo\b/g,
  /\bisPaseoOwnedWorktree\b/g,
  /\bgetPaseoClient\b/g,
  /\bPaseoCalls\b/g,
  /\bPaseoHardwareKeyboard\b/g,
  /\bPaseoNativeTrace\b/g,
  /\bPaseoWindowLayout\b/g,
  /\bpaseo\.json\b/g,
  /\$PASEO_[A-Z0-9_]+\b/g,
  /\bX-Paseo-[A-Za-z-]+\b/g,
];

function stripIdentifiers(value: string): string {
  return identifierPatterns.reduce((text, pattern) => text.replace(pattern, ""), value);
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = join(dir, name);
    return statSync(file).isDirectory()
      ? walk(file)
      : /\.(tsx?|json)$/.test(name) && !/\.(test|spec)\./.test(name)
        ? [file]
        : [];
  });
}

function visibleHits(source: string, filename: string): string[] {
  const file = filename.endsWith(".json")
    ? ts.parseJsonText(filename, source)
    : ts.createSourceFile(
        filename,
        source,
        ts.ScriptTarget.Latest,
        true,
        filename.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
  const hits: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      // Quoted property names and diagnostic/wire tokens remain identifiers.
      if (node.parent && ts.isPropertyAssignment(node.parent) && node.parent.name === node) return;
      const value = stripIdentifiers(
        node
          .getText(file)
          .replace(/(?:https?:\/\/|mailto:)[^\s<>"'`]+/g, "")
          .replace(/\/\*[\s\S]*?\*\//g, ""),
      );
      if (/Paseo/.test(value)) {
        hits.push(
          `${filename}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}: ${value.trim().slice(0, 180)}`,
        );
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return hits;
}

function scan(files: string[]): string[] {
  return files.flatMap((file) => {
    const name = relative(srcRoot, file).replaceAll("\\", "/");
    if (heldFiles.has(name)) return [];
    const source = readFileSync(file, "utf8");
    // Most files never mention the upstream name. Avoid parsing those.
    return source.includes("Paseo") || source.includes("paseo.json")
      ? visibleHits(source, name)
      : [];
  });
}

test("Amble guard distinguishes visible text from compatibility identifiers and comments", () => {
  expect(
    visibleHits(
      '// Paseo\nimport { Paseo } from "./Paseo";\nconst PaseoTools = "lyre://host";\nconst key = "X-Paseo-Preview-Control";\nconst file = "paseo.json";\nconst port = "$PASEO_PORT";\nconst label = "In Amble";',
      "fixture.tsx",
    ),
  ).toEqual([]);
  for (const source of [
    'const title = "Paseo Cloud";',
    "<Text>Open Paseo</Text>;",
    "const title = `Hello ${name}, use Paseo`;",
    'const title = "Saliendo dePaseo";',
  ]) {
    expect(visibleHits(source, "fixture.tsx")).toHaveLength(1);
  }
  expect(visibleHits('const title = "Amble Cloud";', "fixture.tsx")).toEqual([]);
});

// The raw upstream catalogs keep the upstream name and are branded at load time; the served
// resources are checked in features/navigation/product-name/product-name.test.ts.

test("Amble feature UI and sidebar do not show the upstream product name outside held items", () => {
  expect(
    scan([...walk(join(srcRoot, "features")), join(srcRoot, "sidebar-nav", "model.ts")]),
  ).toEqual([]);
}, 30_000);

// Every other source directory (screens, components, hooks, utils, plugins, runtime and so
// on) is held to the same rule. Only the documented exceptions above remain: third-party
// attribution and legal notices. Test files, comments, imports, URLs, quoted property names
// and identifiers listed above are not scanned.
test("Amble app source outside features and i18n does not show the upstream product name", () => {
  expect(
    scan(
      walk(srcRoot).filter((file) => {
        const name = relative(srcRoot, file).replaceAll("\\", "/");
        return !name.startsWith("features/") && !name.startsWith("i18n/resources/");
      }),
    ),
  ).toEqual([]);
}, 60_000);
