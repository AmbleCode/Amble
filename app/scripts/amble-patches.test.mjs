import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { ambleExtraPatches } from "./amble-patches.mjs";

const lock = JSON.parse(readFileSync(path.resolve("package-lock.json"), "utf8"));
const postinstall = readFileSync(path.resolve("scripts/postinstall-patches.mjs"), "utf8");
const declared = [
  ...[...postinstall.matchAll(/nodeModulesPath: "([^"]+)",\s+patchPrefix: "([^"]+)"/g)].map(
    ([, nodeModulesPath, patchPrefix]) => ({ nodeModulesPath, patchPrefix }),
  ),
  ...ambleExtraPatches(),
];

// `@scope+name+1.2.3.patch` -> { name: "@scope/name", version: "1.2.3" }
function parsePatch(file) {
  const parts = file.slice(0, -".patch".length).split("+");
  const name = parts[0].startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0];
  return { name, version: parts[parts[0].startsWith("@") ? 2 : 1] };
}

// An entry whose directory is not in the lockfile is skipped silently, so a patch that only such an
// entry names is never applied. This happens when upstream hoisting differs from Amble's.
test("every patch for an installed version has an entry matching where it is installed", () => {
  const unapplied = [];
  for (const file of readdirSync(path.resolve("patches")).filter((f) => f.endsWith(".patch"))) {
    const { name, version } = parsePatch(file);
    const installs = Object.entries(lock.packages)
      .filter(([key, value]) => key.endsWith(`node_modules/${name}`) && value.version === version)
      .map(([key]) => key);
    for (const install of installs) {
      const applied = declared.some(
        (entry) => entry.nodeModulesPath === install && file.startsWith(entry.patchPrefix),
      );
      if (!applied) unapplied.push(`${file} at ${install}`);
    }
  }
  assert.deepEqual(unapplied, []);
});
