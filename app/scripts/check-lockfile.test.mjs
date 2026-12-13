import assert from "node:assert/strict";
import { test } from "node:test";
import { lockfileProblems } from "./check-lockfile.mjs";

const hash = "sha512-AAAA";
const registry = "https://registry.npmjs.org/a/-/a-1.0.0.tgz";
const problems = (entry) => lockfileProblems({ packages: { "node_modules/a": entry } });

test("accepts a hashed registry download and a workspace link", () => {
  assert.deepEqual(problems({ resolved: registry, integrity: hash }), []);
  assert.deepEqual(problems({ resolved: "packages/a", link: true }), []);
});

test("rejects another host, plain HTTP, a git source and a missing or weak hash", () => {
  for (const resolved of [
    "https://example.com/a.tgz",
    "http://registry.npmjs.org/a/-/a-1.0.0.tgz",
    "git+ssh://git@github.com/o/a.git#abc",
  ]) {
    assert.equal(problems({ resolved, integrity: hash }).length, 1, resolved);
  }
  assert.equal(problems({ resolved: registry }).length, 1);
  assert.equal(problems({ resolved: registry, integrity: "sha1-AAAA" }).length, 1);
});
