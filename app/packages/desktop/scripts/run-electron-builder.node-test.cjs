const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isUnpackedRenameFailure,
  resolveOutputDir,
  runWithRetry,
} = require("./run-electron-builder.cjs");

const EPERM =
  "Error: EPERM: operation not permitted, rename 'C:\\x\\release\\win-unpacked.tmp' -> 'C:\\x\\release\\win-unpacked'";

function harness(results) {
  const calls = { runs: 0, cleanups: 0, sleeps: [], logs: [] };
  const run = async () => results[calls.runs++];
  const options = {
    attempts: 3,
    delayMs: 5,
    sleep: async (ms) => calls.sleeps.push(ms),
    log: (message) => calls.logs.push(message),
    cleanup: () => calls.cleanups++,
  };
  return { calls, run, options };
}

test("recognises only the win-unpacked rename failure", () => {
  assert.equal(isUnpackedRenameFailure(EPERM), true);
  assert.equal(isUnpackedRenameFailure("EPERM: unlink 'a.dll'"), false);
  assert.equal(isUnpackedRenameFailure("signing failed"), false);
});

test("retries the rename failure and stops on success", async () => {
  const { calls, run, options } = harness([
    { code: 1, output: EPERM },
    { code: 1, output: EPERM },
    { code: 0, output: "" },
  ]);
  const result = await runWithRetry(run, options);
  assert.equal(result.code, 0);
  assert.equal(calls.runs, 3);
  assert.equal(calls.cleanups, 2);
  assert.equal(calls.sleeps.length, 2);
});

test("does not retry other failures", async () => {
  const { calls, run, options } = harness([{ code: 2, output: "signing failed" }]);
  const result = await runWithRetry(run, options);
  assert.equal(result.code, 2);
  assert.equal(calls.runs, 1);
});

test("gives up after the bounded attempts with a clear message", async () => {
  const { calls, run, options } = harness([
    { code: 1, output: EPERM },
    { code: 1, output: EPERM },
    { code: 1, output: EPERM },
  ]);
  const result = await runWithRetry(run, options);
  assert.equal(result.code, 1);
  assert.equal(calls.runs, 3);
  assert.match(calls.logs.at(-1), /failed 3 times/);
});

test("cleans the output directory the caller selected, not the default one", () => {
  const path = require("node:path");
  const chosen = resolveOutputDir(["--win", "--config.directories.output=release-qa99"]);
  assert.equal(path.basename(chosen), "release-qa99");
  assert.equal(path.basename(resolveOutputDir(["--win"])), "release");
});
