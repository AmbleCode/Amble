import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import ts from "typescript";

/**
 * Composition proof for the app-only viewer: the entry and landing screen must not pull
 * developer navigation, agent controls or the developer Activity chrome into the viewer
 * surface. Host authorization remains the data boundary; a direct route that the shell does
 * not compose still cannot widen a grant.
 */
const featureDir = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(featureDir, "../../../app");

const DEVELOPER_NAVIGATION = /product-navigation|DeveloperDestinations|MobileProductNavigation/;
const AGENT_CONTROLS = /agent-controls|agent-stream|AgentConversation|agent-composer/;
const ACTIVITY_CHROME = /activity-route|ActivityScreen|activity-chrome/;

function expectRestrictedNavigation(source: string) {
  const syntax = ts.createSourceFile(
    "viewer.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let withoutExitImport = source;
  for (const statement of syntax.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "@/features/navigation/product-navigation"
    )
      continue;
    const bindings = statement.importClause?.namedBindings;
    expect(statement.importClause?.name).toBeUndefined();
    expect(bindings && ts.isNamedImports(bindings)).toBe(true);
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    expect(bindings.elements.map((item) => (item.propertyName ?? item.name).text)).toEqual([
      "useAndroidLibraryExitConfirmation",
    ]);
    // Only the explicit public exit-hook import is allowed. Developer navigation,
    // dynamic/namespace imports and Activity/agent composition remain forbidden.
    withoutExitImport = withoutExitImport.replace(statement.getFullText(syntax), "");
  }
  expect(withoutExitImport).not.toMatch(DEVELOPER_NAVIGATION);
  expect(source).not.toMatch(AGENT_CONTROLS);
  expect(source).not.toMatch(ACTIVITY_CHROME);
}

describe("app-only viewer composition", () => {
  test("ViewerHome composes the app library and bounded history, no developer or agent chrome", () => {
    const home = readFileSync(resolve(featureDir, "viewer-home.tsx"), "utf8");
    expect(home).toContain("./app-library");
    expect(home).toContain("ViewerErrorHistorySection");
    expect(home).not.toMatch(DEVELOPER_NAVIGATION);
    expect(home).not.toMatch(AGENT_CONTROLS);
    expect(home).not.toMatch(ACTIVITY_CHROME);
  });

  test("the /viewer route composes ViewerHome/ReceivedAppsScreen and no activity chrome", () => {
    const route = readFileSync(resolve(appDir, "viewer.tsx"), "utf8");
    expect(route).toContain("ViewerHome");
    expect(route).toContain("ReceivedAppsScreen");
    expectRestrictedNavigation(route);
  });

  test.each([
    'import { MobileProductNavigation } from "@/features/navigation/product-navigation";',
    'import * as navigation from "@/features/navigation/product-navigation";',
    'import { useAndroidLibraryExitConfirmation, MobileProductNavigation } from "@/features/navigation/product-navigation";',
    'const navigation = import("@/features/navigation/product-navigation");',
    'import { AgentConversation } from "@/agent-controls";',
    'import { ActivityScreen } from "@/features/activity-route";',
  ])("rejects forbidden viewer composition: %s", (source) => {
    expect(() => expectRestrictedNavigation(source)).toThrow();
  });

  test("the app shell enables sidebar/activity chrome only for developer routes, not /viewer", () => {
    const layout = readFileSync(resolve(appDir, "_layout.tsx"), "utf8");
    const marker = layout.indexOf("shouldShowAppChrome");
    expect(marker).toBeGreaterThan(-1);
    const blockStart = layout.indexOf("=", marker);
    const blockEnd = layout.indexOf("return <AppContainer", blockStart);
    const chromeBlock = layout.slice(blockStart, blockEnd);
    expect(chromeBlock).toContain("isHostlessAppChromePathname(pathname)");
    expect(chromeBlock).toContain("routeHasKnownHost");
    expect(chromeBlock).not.toContain("/viewer");
    // The hostless routes live in one list, which must never name the restricted viewer route.
    const hostless = readFileSync(
      resolve(appDir, "../components/desktop-sidebar-layout.ts"),
      "utf8",
    ).slice(0, 2000);
    expect(hostless).toContain('"/open-project"');
    expect(hostless).toContain('"/new"');
    expect(hostless).not.toContain("/viewer");
    // The viewer route stays a protected screen and is intentionally reachable with saved
    // developer/owner hosts, so the explicit route keeps working for dual-role clients.
    expect(layout).toContain('<Stack.Screen name="viewer" />');
  });
});
