import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

interface PackageJson {
  activationEvents?: string[];
  contributes?: { views?: { explorer?: Array<{ id: string; when?: string }> } };
}
const read = (relative: string) =>
  JSON.parse(readFileSync(new URL(relative, import.meta.url), "utf8")) as PackageJson;
const agents = read("../package.json");
const studio = read("../../vscode/package.json");
const source = readFileSync(new URL("./extension.ts", import.meta.url), "utf8");

test("Agents activates at startup whenever the Studio Explorer view depends on its context key", () => {
  const explorer = (studio.contributes.views.explorer as Array<{ id: string; when?: string }>).find(
    (view) => view.id === "lyre.explorerAgents",
  );
  expect(explorer?.when).toContain("lyre.agents.compatibleActive");
  expect(agents.activationEvents).toContain("onStartupFinished");
});

test("Agents still sets the context key it owns", () => {
  expect(source).toContain('"lyre.agents.compatibleActive"');
});

test("startup activation does not open Studio or select/connect a host", () => {
  const body = source.slice(0, source.indexOf("const editors = new Map"));
  expect(body).not.toMatch(/api\.open\(|connection\.choose|createAgentSession|\.connect\(/);
});
