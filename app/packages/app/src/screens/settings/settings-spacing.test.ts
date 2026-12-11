import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import * as ts from "typescript";
import { expect, it } from "vitest";

const SOURCE_ROOT = path.resolve(__dirname, "../..");
const PAGES = ["screens/settings", "features/host-presence"];

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [entryPath] : [];
  });
}

type JsxNode = ts.JsxElement | ts.JsxSelfClosingElement;

function isJsx(node: ts.Node): node is JsxNode {
  return ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
}

function opening(node: JsxNode) {
  return ts.isJsxElement(node) ? node.openingElement : node;
}

function isBareCard(node: JsxNode): boolean {
  const attributes = opening(node).attributes.getText();
  return /settingsStyles\.card\b/.test(attributes) && !/settingsStyles\.section\b/.test(attributes);
}

/** The elements an expression can produce, looking through brackets and conditions. */
function branches(expression: ts.Expression): JsxNode[] {
  if (ts.isParenthesizedExpression(expression)) return branches(expression.expression);
  if (ts.isConditionalExpression(expression)) {
    return [...branches(expression.whenTrue), ...branches(expression.whenFalse)];
  }
  if (ts.isBinaryExpression(expression)) return branches(expression.right);
  return isJsx(expression) ? [expression] : [];
}

function returnedElements(fn: ts.FunctionDeclaration): JsxNode[] {
  const found: JsxNode[] = [];
  function visit(node: ts.Node) {
    if (ts.isReturnStatement(node) && node.expression) found.push(...branches(node.expression));
    if (!ts.isFunctionLike(node) || node === fn) ts.forEachChild(node, visit);
  }
  visit(fn);
  return found;
}

const components = new Map<string, ts.FunctionDeclaration>();
for (const file of PAGES.flatMap((dir) => sourceFiles(path.join(SOURCE_ROOT, dir)))) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  source.forEachChild((node) => {
    if (ts.isFunctionDeclaration(node) && node.name) components.set(node.name.text, node);
  });
}

/** Whether a component can draw as a card with nothing keeping space around it. */
function drawsBareCard(name: string, seen = new Set<string>()): boolean {
  const fn = components.get(name);
  if (!fn || seen.has(name)) return false;
  seen.add(name);
  return returnedElements(fn).some(
    (element) => isBareCard(element) || drawsBareCard(opening(element).tagName.getText(), seen),
  );
}

/** Components stacked straight onto a settings page, outside any section. */
function stackedOnPage(fn: ts.FunctionDeclaration): string[] {
  const names: string[] = [];
  function visit(node: ts.Node) {
    if (isJsx(node)) {
      const tag = opening(node).tagName.getText();
      if (tag === "SettingsSection" || tag === "SettingsBlock") return;
      if (components.has(tag)) names.push(tag);
    }
    ts.forEachChild(node, visit);
  }
  for (const element of returnedElements(fn)) {
    if (ts.isJsxElement(element) && element.openingElement.tagName.getText() === "View") {
      if (element.openingElement.attributes.properties.length === 0) {
        element.children.forEach(visit);
      }
    }
  }
  return names;
}

// A card with no section around it sits flush against whatever follows.
it("no settings page stacks a card without the standard spacing", () => {
  const offenders: string[] = [];
  for (const [page, fn] of components) {
    if (!page.endsWith("Page")) continue;
    for (const child of stackedOnPage(fn)) {
      // Empty states that are the whole page have nothing to touch.
      if (child === "HostNotFound") continue;
      if (drawsBareCard(child)) offenders.push(`${page} > ${child}`);
    }
  }
  expect(offenders).toEqual([]);
});
