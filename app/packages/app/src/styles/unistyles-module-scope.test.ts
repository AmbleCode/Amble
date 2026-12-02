// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = path.resolve(__dirname, "..");

function listSourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return listSourceFiles(entryPath);
    }
    return /\.tsx?$/.test(entry.name) ? [entryPath] : [];
  });
}

function containsEagerStyleRead(initializer: ts.Expression): boolean {
  if (ts.isFunctionLike(initializer)) {
    return false;
  }

  let found = false;

  function visit(node: ts.Node): void {
    if (node !== initializer && ts.isFunctionLike(node)) {
      return;
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text !== "StyleSheet" &&
      /styles$/i.test(node.expression.text)
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  }

  visit(initializer);
  return found;
}

function findEagerModuleStyleReads(filePath: string): string[] {
  return findEagerSourceReads(filePath, readFileSync(filePath, "utf8"));
}

function findEagerSourceReads(filePath: string, source: string): string[] {
  // Escaped identifiers can spell "styles" without the literal substring.
  // Admit every Unicode escape and retain the AST check for all candidates.
  if (!/styles|\\u/i.test(source)) {
    return [];
  }
  const sourceFile = ts.createSourceFile(
    filePath,
    source,
    ts.ScriptTarget.Latest,
    false,
    filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  return findEagerSourceFileReads(filePath, sourceFile);
}

function findEagerSourceFileReads(filePath: string, sourceFile: ts.SourceFile): string[] {
  return sourceFile.statements.flatMap((statement) => {
    if (!ts.isVariableStatement(statement)) {
      return [];
    }
    return statement.declarationList.declarations.flatMap((declaration) => {
      if (!declaration.initializer || !containsEagerStyleRead(declaration.initializer)) {
        return [];
      }
      const line =
        sourceFile.getLineAndCharacterOfPosition(declaration.getStart(sourceFile)).line + 1;
      return [`${path.relative(SOURCE_ROOT, filePath)}:${line}`];
    });
  });
}

describe("Unistyles module scope", () => {
  it.each([
    ["plain.ts", "const value = 1;", false],
    ["direct.ts", "const value = styles.item;", true],
    ["suffix.ts", "const value = localSTYLES.item;", true],
    ["escaped.ts", "const value = st\\u0079les.item;", true],
    ["escaped-prefix.ts", "const value = local\\u0053tyles.item;", true],
    ["escaped-all.ts", "const value = \\u0073\\u0074\\u0079\\u006c\\u0065\\u0073.item;", true],
    ["escaped-codepoint.ts", "const value = st\\u{79}les.item;", true],
    ["element.tsx", "const value = <View style={styles.item} />;", true],
    ["nested.ts", "const value = { item: condition ? otherStyles.item : null };", true],
    ["deferred.ts", "const value = () => styles.item;", false],
    ["deferred-nested.ts", "const value = { render() { return styles.item; } };", false],
    ["sheet.ts", "const value = StyleSheet.create;", false],
    ["literal.ts", 'const value = "styles.item";', false],
    ["regex.ts", "const value = /styles.item/;", false],
  ])("preserves the original parser policy for %s", (name, source, denied) => {
    const filePath = path.join(SOURCE_ROOT, name);
    const original = ts.createSourceFile(
      filePath,
      source,
      ts.ScriptTarget.Latest,
      true,
      name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const expected = findEagerSourceFileReads(filePath, original);
    expect(expected.length > 0).toBe(denied);
    expect(findEagerSourceReads(filePath, source)).toEqual(expected);
  });

  // Keep the full source inventory, but give each bounded batch its own timeout.
  // A growing app must not exhaust one test's budget before reporting violations.
  const sourceFiles = listSourceFiles(SOURCE_ROOT);
  const batches = Array.from({ length: Math.ceil(sourceFiles.length / 50) }, (_, index) => ({
    index,
    files: sourceFiles.slice(index * 50, (index + 1) * 50),
  }));
  it.each(batches)(
    "does not materialize style proxies before the persisted theme loads (batch $index)",
    ({ files }) => {
      const violations = files.flatMap(findEagerModuleStyleReads);

      expect(violations).toEqual([]);
    },
  );
});
