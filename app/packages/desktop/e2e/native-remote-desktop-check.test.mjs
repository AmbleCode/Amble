import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { fixtureColors, frameMatches } from "./native-remote-desktop-check.mjs";

const expand = (colors) => colors.flatMap((color) => Array.from({ length: 40 }, () => color));

test("a three-band video challenge binds input to this fixture and stage", () => {
  const first = fixtureColors("0123456789abcdef01234567");
  const second = fixtureColors("fedcba9876543210fedcba98");
  assert.equal(frameMatches(expand(first[0]), first[0]), true);
  assert.equal(frameMatches(expand(first[1]), first[0]), false);
  assert.equal(frameMatches(expand(first[2]), first[0]), false);
  assert.equal(frameMatches(expand(first[3]), first[2]), false);
  assert.equal(frameMatches(expand(first[3]), first[3]), true);
  assert.equal(frameMatches(expand(second[0]), first[0]), false);
  assert.equal(frameMatches(first[0], first[0]), false);
  assert.equal(frameMatches(null, first[0]), false);
  const obscured = expand(first[0]);
  obscured.splice(55, 10, ...Array.from({ length: 10 }, () => [0, 0, 0]));
  assert.equal(frameMatches(obscured, first[0]), false);
  assert.throws(() => fixtureColors("wrong"), /INVALID_TEST_NONCE/);
});

test("invalid preflight exits with one redacted machine-readable result", () => {
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL("./native-remote-desktop-check.mjs", import.meta.url)),
      "--nonce",
      "wrong",
      "--cdp",
      "http://127.0.0.1:9223",
      "--viewer-url",
      "paseo://app/h/srv_TEST/workspace/wks_TEST",
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), {
    status: "failed",
    code: "INVALID_TEST_NONCE",
    stage: "preflight",
  });
  assert.equal(result.stderr, "");
});
