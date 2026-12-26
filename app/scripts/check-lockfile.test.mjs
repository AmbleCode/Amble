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

test("accepts a reviewed tarball only with its exact hash, and nothing else from that host", () => {
  const tarball =
    "https://github.com/getpaseo/zod-aot/releases/download/v0.21.9-paseo.1/zod-aot-0.21.9-paseo.1.tgz";
  const reviewed =
    "sha512-+Ohrpy4hVcBJZEt3nYX9s7weJxbPPh+KQ/9u0up3uRPU0sabr2vTNvhliVP+Mt1NFf4s7tWzTq2IsCCSIFByvg==";
  assert.deepEqual(problems({ resolved: tarball, integrity: reviewed }), []);
  assert.equal(problems({ resolved: tarball, integrity: hash }).length, 1);
  assert.equal(problems({ resolved: tarball }).length, 1);
  const otherRelease = tarball.replace("v0.21.9-paseo.1", "v0.21.9-paseo.2");
  assert.equal(problems({ resolved: otherRelease, integrity: reviewed }).length, 1);
});
