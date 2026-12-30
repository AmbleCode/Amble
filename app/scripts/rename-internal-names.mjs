#!/usr/bin/env node
// Renames earlier-product names that exist only inside the TypeScript source to Amble.
//
//   node app/scripts/rename-internal-names.mjs [--write] [--typescript <dir>] [--report <file>]
//
// A name is renamed only when nothing outside the compiler can see it. It is left alone when it
// is, anywhere in the tree:
//   - a property, method or member name (so wire fields and saved JSON keys never change);
//   - part of a string, template, regular expression or JSX text (env vars, storage keys,
//     message types, headers, links, tool names);
//   - written in a file this script does not rewrite (published packages, scripts, native code,
//     configuration), so package APIs and everything that reads a name by text stay as they were.
// The new spelling must not exist yet, so no two names can merge and the change reverses exactly.
// Running it again changes nothing. See app/docs/rename-compatibility.md.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Sources that are only compiled together. Published SDK packages are deliberately absent. */
const TARGET = /^app\/packages\/(app|server|cli|desktop)\/(src|e2e)\/.+\.tsx?$/;
/** Generated sources are rebuilt from inputs this script does not rewrite. */
const GENERATED = /(\.gen|\.generated)\.tsx?$/;
/** Prose and records cannot read a name back, so they do not freeze one. */
const PROSE = /(\.(md|mdx|txt|sha256)$)|(^|\/)(legal|LICENSES)\//;
const OLD = /paseo|lyre/i;
const WORD = /[A-Za-z0-9_$]+/g;

const swap = (name) =>
  name
    .replace(/PASEO|LYRE/g, "AMBLE")
    .replace(/Paseo|Lyre/g, "Amble")
    .replace(/paseo|lyre/g, "amble");

/** Storage keys renamed with a fallback in app/packages/app/src/storage/legacy-key-fallback.ts. */
const STORAGE_KEYS = [
  "app-settings",
  "changes-preferences",
  "changes-ship-default",
  "client-id-v1",
  "create-agent-preferences",
  "daemon-registry",
  "expo-push-token",
  "external-protocols",
  "keyboard-shortcut-overrides",
  "legacy-favorites-to-agent-profiles",
  "onboarding",
  "pinned-upload-attachments",
  "plugin-device-settings",
  "plugin-execution-approval-bypass",
  "plugin-execution-approvals",
  "preferred-editor",
  "project-icon-cache",
  "review-draft-store",
  "settings",
  "settings-migrations",
  "sidebar-callout-dismissals",
  "workspace-file-cache",
  "local-project-icons",
  "shared-app-icons",
];
const STORAGE_KEY = new RegExp(
  `@(?:paseo|lyre):(?=(?:${STORAGE_KEYS.join("|")})(?![A-Za-z0-9-]))`,
  "g",
);
/** Code and tests that name a storage key. */
const KEY_USERS =
  /^(app\/packages\/(app|desktop|vscode)\/.+\.(tsx?|mjs|cjs|js)|app\/docs\/data-model\.md)$/;
/** Files that exist to name the former keys. */
const KEY_COMPAT = /\/storage\/(legacy-key|storage-key)|\/vscode-studio\/persistence\/policy\.ts$/;
const DIRECT_STORAGE = /from "@react-native-async-storage\/async-storage";/g;
/** App sources that must reach device storage through the wrapper that knows the former keys. */
const STORAGE_IMPORTERS =
  /^app\/packages\/app\/src\/(?!storage\/legacy-key).+(?<!\.(test|spec|vscode))\.tsx?$/;

export function renameStorage(file, text) {
  let next = text;
  if (KEY_USERS.test(file) && !KEY_COMPAT.test(file)) next = next.replace(STORAGE_KEY, "@amble:");
  if (STORAGE_IMPORTERS.test(file) && !GENERATED.test(file)) {
    next = next.replace(DIRECT_STORAGE, 'from "@/storage/legacy-key-storage";');
  }
  return next;
}

/**
 * Sorts every identifier of a source file into names that may be renamed (`bindings`) and names
 * that must keep their spelling (`frozen`).
 */
export function inspectSource(ts, fileName, text) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const bindings = [];
  const frozen = new Set();
  const freezeWords = (value) => {
    for (const word of value.match(WORD) ?? []) if (OLD.test(word)) frozen.add(word);
  };
  const isMemberName = (node) => {
    const parent = node.parent;
    if (ts.isPropertyAccessExpression(parent)) return parent.name === node;
    if (ts.isQualifiedName(parent)) return parent.right === node;
    if (ts.isBindingElement(parent)) {
      // `{ a }` and `{ a: b }` both read the property `a`.
      if (parent.propertyName === node) return true;
      return !parent.propertyName && ts.isObjectBindingPattern(parent.parent);
    }
    if (ts.isShorthandPropertyAssignment(parent)) return parent.name === node;
    if (
      ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isGetAccessorDeclaration(parent) ||
      ts.isSetAccessorDeclaration(parent) ||
      ts.isEnumMember(parent) ||
      ts.isJsxAttribute(parent)
    ) {
      return parent.name === node;
    }
    // A constructor parameter with a modifier declares a property as well.
    if (ts.isParameter(parent) && parent.name === node) {
      return ts.isParameterPropertyDeclaration(parent, parent.parent);
    }
    return false;
  };
  const visit = (node) => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
      const name = node.text;
      if (OLD.test(name)) {
        if (ts.isPrivateIdentifier(node) || isMemberName(node)) frozen.add(name);
        else bindings.push(name);
      }
    } else if (
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node) ||
      node.kind === ts.SyntaxKind.RegularExpressionLiteral
    ) {
      // Module specifiers are paths; a file name does not freeze the symbols it exports.
      const parent = node.parent;
      const specifier =
        (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) &&
        parent.moduleSpecifier === node;
      if (!specifier) freezeWords(node.text);
    }
    // Ambient and global declarations describe values that something else provides.
    if (ts.canHaveModifiers(node)) {
      if (ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) {
        freezeWords(node.getText(source));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { bindings, frozen };
}

/** What one `export` statement adds: the names it exports and the module it re-exports whole. */
function exportsOf(ts, node) {
  if (ts.isExportDeclaration(node)) {
    if (node.exportClause && ts.isNamedExports(node.exportClause)) {
      const elements = node.exportClause.elements;
      return { names: elements.flatMap((e) => [e.name.text, (e.propertyName ?? e.name).text]) };
    }
    return { names: [], from: node.moduleSpecifier?.text };
  }
  const exported =
    ts.canHaveModifiers(node) &&
    ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  if (!exported) return { names: [] };
  const declared = node.declarationList?.declarations.map((d) => d.name) ?? [node.name];
  return { names: declared.filter((name) => name && ts.isIdentifier(name)).map((n) => n.text) };
}

function resolveModule(files, from, specifier) {
  if (!specifier?.startsWith(".")) return undefined;
  const base = path.posix.join(path.posix.dirname(from), specifier).replace(/\.js$/, "");
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((file) => files.has(file));
}

/**
 * Names other projects can import: everything exported by an entry in the server package's export
 * map, following re-exports. The server is published, so these are its API.
 */
export function publicNames(ts, files) {
  const names = new Set();
  const manifest = files.get("app/packages/server/package.json");
  const queue = Object.values(JSON.parse(manifest ?? "{}").exports ?? {})
    .filter((entry) => entry.source)
    .map((entry) => path.posix.join("app/packages/server", entry.source));
  const seen = new Set();
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || !files.has(file)) continue;
    seen.add(file);
    const source = ts.createSourceFile(file, files.get(file), ts.ScriptTarget.Latest, true);
    for (const node of source.statements) {
      const found = exportsOf(ts, node);
      for (const name of found.names) names.add(name);
      const next = resolveModule(files, file, found.from);
      if (next) queue.push(next);
    }
  }
  return names;
}

/** Words of a file the script does not rewrite: their names have to stay. */
function wordsReadElsewhere(file, text) {
  if (PROSE.test(file) || file === "app/scripts/rename-internal-names.test.mjs") return [];
  return (text.match(WORD) ?? []).filter((word) => OLD.test(word));
}

/** Old name to new name for every name that is safe to rename. `files` is path to text. */
export function planRenames(ts, files) {
  const frozen = publicNames(ts, files);
  const bindings = new Set();
  const present = new Set();
  for (const [file, text] of files) {
    for (const word of text.match(WORD) ?? []) present.add(word);
    if (!TARGET.test(file) || GENERATED.test(file)) {
      for (const word of wordsReadElsewhere(file, text)) frozen.add(word);
    } else if (OLD.test(text)) {
      const found = inspectSource(ts, file, text);
      for (const name of found.bindings) bindings.add(name);
      for (const name of found.frozen) frozen.add(name);
    }
  }
  const targets = new Map();
  for (const name of [...bindings].sort()) {
    const next = swap(name);
    if (frozen.has(name) || next === name || present.has(next)) continue;
    targets.set(next, [...(targets.get(next) ?? []), name]);
  }
  const renames = new Map();
  for (const [next, olds] of targets) if (olds.length === 1) renames.set(olds[0], next);
  return renames;
}

export const renameText = (text, renames) =>
  text.replace(WORD, (word) => renames.get(word) ?? word);

function main() {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const flag = (name) => {
    const index = process.argv.indexOf(name);
    return index > 0 ? process.argv[index + 1] : undefined;
  };
  const require = createRequire(path.join(root, "app", "package.json"));
  const ts = require(flag("--typescript") ?? "typescript");
  const listed = execFileSync("git", ["-C", root, "ls-files", "-z"], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  const files = new Map();
  for (const file of listed.split("\0").filter(Boolean)) {
    const absolute = path.join(root, file);
    if (!fs.lstatSync(absolute, { throwIfNoEntry: false })?.isFile()) continue;
    const bytes = fs.readFileSync(absolute);
    if (bytes.subarray(0, 8000).includes(0)) continue;
    files.set(file, bytes.toString("utf8"));
  }
  const renames = planRenames(ts, files);
  const reverse = new Map([...renames].map(([before, after]) => [after, before]));
  const changed = [];
  for (const [file, text] of files) {
    let next = text;
    if (TARGET.test(file) && !GENERATED.test(file)) {
      next = renameText(text, renames);
      if (renameText(next, reverse) !== text) throw new Error(`Rename does not reverse: ${file}`);
    }
    next = renameStorage(file, next);
    if (next === text) continue;
    changed.push(file);
    if (process.argv.includes("--write")) fs.writeFileSync(path.join(root, file), next);
  }
  const report = flag("--report");
  if (report) {
    fs.writeFileSync(
      report,
      `${JSON.stringify({ names: Object.fromEntries(renames), files: changed }, null, 2)}\n`,
    );
  }
  console.log(`${renames.size} names in ${changed.length} files.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
