import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const installer = readFileSync(path.join(here, "installer.nsh"), "utf8");
const builder = readFileSync(path.join(here, "../../electron-builder.yml"), "utf8");

// electron-builder's `protocols` does nothing for a Windows NSIS install.
const declared = builder
  .match(/^protocols:\r?\n(?:[ #].*\r?\n)+/m)[0]
  .match(/^ {6}- \S+/gm)
  .map((line) => line.trim().slice(2));

test("the Windows installer registers and removes every declared link scheme", () => {
  assert.ok(declared.includes("lyre"));
  for (const scheme of declared) {
    assert.ok(installer.includes(`!insertmacro lyreRegisterLink "${scheme}"`), `add ${scheme}`);
    assert.ok(installer.includes(`!insertmacro lyreRemoveLink "${scheme}"`), `remove ${scheme}`);
  }
});
