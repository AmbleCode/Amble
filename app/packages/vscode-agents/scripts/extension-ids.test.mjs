// Marketplace ids must not change with the display name (Design.md section 1).
// The Agents extension depends on and looks up the Studio extension by its published id.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const studio = JSON.parse(read("../../vscode/package.json"));
const agents = JSON.parse(read("../package.json"));
const studioId = `${studio.publisher}.${studio.name}`;

test("the Studio extension keeps its published id", () => {
  assert.equal(studioId, "lyrestudio.amble-studio");
  assert.equal(studio.displayName, "Amble");
});

test("the Agents extension keeps its published id", () => {
  assert.equal(`${agents.publisher}.${agents.name}`, "lyrestudio.amble-agents");
});

test("Agents depends on the real Studio id", () => {
  assert.deepEqual(agents.extensionDependencies, [studioId]);
});

test("Agents looks up the real Studio id at activation", () => {
  assert.ok(read("../src/extension.ts").includes(`getExtension("${studioId}")`));
});
