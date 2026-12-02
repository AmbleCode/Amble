// Amble regression coverage for GHSA-vfj7-8cjw-p6xm. The local MIT backport
// bounds parser/AST nesting without changing ordinary Braces 3.0.3 grammar.
import assert from "node:assert/strict";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { bracesCases, bracesContext } from "./lib/security-backports/index.mjs";

const consumers = [
  ["foundation micromatch", new URL("../package.json", import.meta.url)],
  ["root micromatch", new URL("../../package.json", import.meta.url)],
];

const resolvable = (origin) => {
  try {
    createRequire(origin).resolve("micromatch");
    return true;
  } catch {
    return false;
  }
};

for (const [label, origin] of consumers) {
  // The repository root does not install micromatch on this layout.
  if (label.startsWith("root") && !resolvable(origin)) continue;
  const consumerRequire = createRequire(origin);
  const matcherEntry = consumerRequire.resolve("micromatch");
  const matcherRequire = createRequire(matcherEntry);
  const bracesEntry = matcherRequire.resolve("braces");
  const expectedTree = realpathSync(fileURLToPath(new URL("node_modules/", origin)));
  const context = bracesContext(path.dirname(bracesEntry), consumerRequire("micromatch"));
  for (const [name, check] of Object.entries(bracesCases)) {
    test(`${label}: ${name}`, () => {
      for (const entry of [matcherEntry, bracesEntry]) {
        const relative = path.relative(expectedTree, realpathSync(entry));
        assert.ok(
          relative && !relative.startsWith("..") && !path.isAbsolute(relative),
          `${label}: consumer resolved outside its prepared dependency tree`,
        );
      }
      check(context);
    });
  }
}
