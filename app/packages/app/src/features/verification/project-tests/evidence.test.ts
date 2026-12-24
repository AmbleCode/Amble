import { afterEach, describe, expect, it, vi } from "vitest";
import { Buffer } from "buffer";
import {
  mkdtempSync as makeTempDirectory,
  writeFileSync,
  readFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve, basename } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire as requireFrom } from "node:module";
import { TEST_EVIDENCE_SCRIPT } from "./evidence-script";
import {
  parseTestEvidence,
  evidenceFreshness,
  supportedReporter,
  startTestEvidence,
  readTestEvidence,
  removeTestEvidence,
  changedContentFingerprint,
  type TestEvidenceClient,
} from "./evidence";
import { useTestEvidenceStore, testEvidenceKey } from "./store";
const fixtureDirectories: string[] = [];
function mkdtempSync(prefix: string) {
  const directory = makeTempDirectory(prefix);
  fixtureDirectories.push(directory);
  return directory;
}
afterEach(() => {
  for (const directory of fixtureDirectories.splice(0)) {
    const absolute = resolve(directory);
    if (dirname(absolute) !== resolve(tmpdir()) || !basename(absolute).startsWith("amble-"))
      throw new Error("TEST_FIXTURE_PATH_INVALID");
    rmSync(absolute, { recursive: true, force: true });
  }
});

const runId = "a".repeat(32);
const identity = { revision: "a".repeat(40), content: "b".repeat(64) };
const result = {
  version: 1,
  runId,
  reporter: "npm-exit",
  startedAt: "2026-10-08T08:00:00Z",
  finishedAt: "2026-10-08T08:01:00Z",
  status: "failed",
  exitCode: 1,
  counts: null,
  failures: [{ id: "secret", label: "private source token", file: "../../private.txt" }],
  before: identity,
  after: identity,
};
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
it("excludes only generated receipts from edit invalidation, while retaining source content changes", () => {
  const source = { path: "src/tests.ts", afterContent: "old source" };
  const original = changedContentFingerprint({ files: [source], error: null });
  expect(
    changedContentFingerprint({
      files: [source, { path: ".amble/review-evidence/result.json" }],
      error: null,
    }),
  ).toBe(original);
  expect(
    changedContentFingerprint({
      files: [{ ...source, afterContent: "new source" }],
      error: null,
    }),
  ).not.toBe(original);
  expect(changedContentFingerprint({ files: [], error: "DENIED" })).toBeNull();
});
describe("bounded project test evidence", () => {
  it("qualifies only the simple Vitest JSON script; never guesses counts from stdout", () => {
    expect(supportedReporter('{"scripts":{"test":"vitest run"}}')).toBe("vitest-json");
    for (const script of ["vitest", "vitest run && echo ok", "jest", "node --test"])
      expect(supportedReporter(JSON.stringify({ scripts: { test: script } }))).toBe("npm-exit");
    const parsed = parseTestEvidence(bytes(result), runId)!;
    expect(parsed.counts).toBeNull();
    expect(parsed.failures).toEqual([{ id: "failure-1", label: "Failed check 1", file: null }]);
    expect(JSON.stringify(parsed)).not.toContain("private");
  });
  it("rejects mismatched, oversized, false passing and invalid evidence", () => {
    expect(parseTestEvidence(bytes(result), "b".repeat(32))).toBeNull();
    expect(parseTestEvidence(new Uint8Array(16385), runId)).toBeNull();
    expect(parseTestEvidence(bytes({ ...result, status: "passed" }), runId)).toBeNull();
    expect(parseTestEvidence(bytes({ ...result, finishedAt: "yesterday" }), runId)).toBeNull();
    const parsed = parseTestEvidence(
      bytes({
        ...result,
        counts: { passed: 2, failed: 1, skipped: 0, total: 999 },
      }),
      runId,
    )!;
    expect(parsed.counts).toBeNull();
  });
  it("distinguishes content edits, commits, changes during execution and unknown identity", () => {
    const parsed = parseTestEvidence(bytes(result), runId)!;
    expect(evidenceFreshness(parsed, identity)).toBe("current");
    expect(evidenceFreshness(parsed, { ...identity, content: "c".repeat(64) })).toBe("stale");
    expect(evidenceFreshness(parsed, { ...identity, revision: "c".repeat(40) })).toBe("stale");
    expect(
      evidenceFreshness(
        { ...parsed, after: { ...identity, content: "c".repeat(64) } },
        { ...identity, content: "c".repeat(64) },
      ),
    ).toBe("stale");
    expect(evidenceFreshness(parsed, null)).toBe("unknown");
  });
  it("retains host refusal and confines reads/deletes to the exact generated path", async () => {
    const client = {
      createTerminal: vi.fn().mockResolvedValue({ terminal: null, error: "DENIED" }),
      readFile: vi.fn(),
      deleteFileEntry: vi.fn(),
    } as unknown as TestEvidenceClient;
    await expect(
      startTestEvidence({
        client,
        cwd: "/approved",
        workspaceId: "w",
        runId,
        reporter: "npm-exit",
      }),
    ).rejects.toThrow("PROJECT_TESTS_TERMINAL_UNAVAILABLE");
    expect(client.createTerminal).toHaveBeenCalledWith(
      "/approved",
      "Tests",
      undefined,
      expect.objectContaining({ command: "node", workspaceId: "w" }),
    );
    const forged = { runId, terminalId: "t", path: "../../private" };
    expect(await readTestEvidence(client, "/approved", forged)).toBeNull();
    await expect(removeTestEvidence(client, "/approved", forged)).rejects.toThrow(
      "PROJECT_TESTS_EVIDENCE_PATH_INVALID",
    );
    expect(client.readFile).not.toHaveBeenCalled();
    expect(client.deleteFileEntry).not.toHaveBeenCalled();
  });
  it("does not apply an old run result or another workspace result to the current run", () => {
    const scope = { serverId: "h", cwd: "/p", workspaceId: "w" };
    const run = {
      runId,
      terminalId: "t",
      path: `.amble/review-evidence/${runId}.json`,
    };
    useTestEvidenceStore.getState().started(scope, run);
    useTestEvidenceStore
      .getState()
      .received(scope, "old", parseTestEvidence(bytes(result), runId)!);
    expect(useTestEvidenceStore.getState().records[testEvidenceKey(scope)]?.result).toBeNull();
    expect(
      useTestEvidenceStore.getState().records[testEvidenceKey({ ...scope, serverId: "other" })],
    ).toBeUndefined();
  });
});
describe("real Node/npm evidence producer", () => {
  for (const exit of [0, 7])
    it(`records real npm exit ${exit} with unknown counts without writing source`, () => {
      const cwd = mkdtempSync(join(tmpdir(), "amble-test-evidence-"));
      writeFileSync(
        join(cwd, "package.json"),
        JSON.stringify({
          scripts: { test: `node -e "process.exit(${exit})"` },
        }),
      );
      const completed = spawnSync(
        process.execPath,
        ["-e", TEST_EVIDENCE_SCRIPT, runId, "npm-exit", "test"],
        { cwd, encoding: "utf8", timeout: 20000 },
      );
      expect(completed.error).toBeUndefined();
      expect(completed.status, completed.stderr).toBe(exit);
      const evidence = parseTestEvidence(
        readFileSync(join(cwd, `.amble/review-evidence/${runId}.json`)),
        runId,
      )!;
      expect(evidence.exitCode).toBe(exit);
      expect(evidence.status).toBe(exit === 0 ? "passed" : "failed");
      expect(evidence.counts).toBeNull();
      expect(evidence.before).toBeNull();
      expect(readFileSync(join(cwd, "package.json"), "utf8")).toContain("process.exit");
    });
  it("never overwrites an existing generated receipt", () => {
    const cwd = mkdtempSync(join(tmpdir(), "amble-test-evidence-"));
    mkdirSync(join(cwd, ".amble/review-evidence"), { recursive: true });
    const file = join(cwd, `.amble/review-evidence/${runId}.json`);
    writeFileSync(file, "existing draft");
    const completed = spawnSync(
      process.execPath,
      ["-e", TEST_EVIDENCE_SCRIPT, runId, "npm-exit", "identity"],
      { cwd, encoding: "utf8", timeout: 10000 },
    );
    expect(completed.status).not.toBe(0);
    expect(readFileSync(file, "utf8")).toBe("existing draft");
  });
});

it("captures byte identity and detects same-size edits rather than file-count guesses", async () => {
  const { runInNewContext } = await import("node:vm");
  const { createRequire } = await import("node:module");
  const load = createRequire(import.meta.url);
  const cwd = mkdtempSync(join(tmpdir(), "amble-content-identity-"));
  writeFileSync(join(cwd, "source.ts"), "one");
  let scans = 0;
  const git = {
    execFileSync: vi.fn((_name: string, args: string[]) => {
      if (args[0] === "rev-parse") {
        scans++;
        if (scans === 2) writeFileSync(join(cwd, "source.ts"), "two");
        return "a".repeat(40);
      }
      return Buffer.from("source.ts\0");
    }),
  };
  expect(() =>
    runInNewContext(TEST_EVIDENCE_SCRIPT, {
      require: (name: string) => (name === "node:child_process" ? git : load(name)),
      process: {
        argv: [process.execPath, runId, "npm-exit", "identity"],
        cwd: () => cwd,
        exit: () => {
          throw new Error("fixture-exit");
        },
      },
      Buffer,
      console,
    }),
  ).toThrow("fixture-exit");
  const receipt = parseTestEvidence(
    readFileSync(join(cwd, `.amble/review-evidence/${runId}.json`)),
    runId,
  )!;
  expect(receipt.before?.revision).toBe("a".repeat(40));
  expect(receipt.before?.content).not.toBe(receipt.after?.content);
  expect(evidenceFreshness(receipt, receipt.after)).toBe("stale");
});

describe("selected Playwright receipts", () => {
  it("admits only the plain Playwright script and rejects unsafe selection before launching", async () => {
    expect(supportedReporter('{"scripts":{"test":"playwright test"}}')).toBe("playwright-json");
    expect(supportedReporter('{"scripts":{"test":"playwright test && echo done"}}')).toBe(
      "npm-exit",
    );
    const client = { createTerminal: vi.fn() } as unknown as TestEvidenceClient;
    await expect(
      startTestEvidence({
        client,
        cwd: "/approved",
        workspaceId: "w",
        runId,
        reporter: "playwright-json",
        selectedFile: "../../outside.spec.ts",
        selectedContentHash: "a".repeat(64),
      }),
    ).rejects.toThrow("SELECTION_UNSUPPORTED");
    expect(client.createTerminal).not.toHaveBeenCalled();
  });
  it("restores selected filename metadata, but never treats missing or zero/all-skipped counts as passing", () => {
    const record = {
      ...result,
      reporter: "playwright-json",
      selection: "e2e/account.spec.ts",
      status: "passed",
      exitCode: 0,
      counts: { passed: 1, failed: 0, skipped: 0, total: 1 },
    };
    expect(parseTestEvidence(bytes(record), runId)?.selection).toBe("e2e/account.spec.ts");
    expect(parseTestEvidence(bytes(record), runId)?.status).toBe("passed");
    for (const counts of [
      null,
      { passed: 0, failed: 0, skipped: 0, total: 0 },
      { passed: 0, failed: 0, skipped: 1, total: 1 },
    ])
      expect(parseTestEvidence(bytes({ ...record, counts }), runId)?.status).toBe("unknown");
    expect(
      parseTestEvidence(bytes({ ...record, selection: "../../private.spec.ts" }), runId),
    ).toBeNull();
  });
  for (const scenario of ["passed", "failed", "flaky", "empty", "malformed", "changed"] as const)
    it(`uses a real selected CLI child and reports ${scenario} without a suite fallback`, async () => {
      const { createHash } = await import("node:crypto");
      const cwd = mkdtempSync(join(tmpdir(), "amble-selected-evidence-"));
      const pkg = join(cwd, "node_modules/@playwright/test");
      mkdirSync(pkg, { recursive: true });
      writeFileSync(
        join(cwd, "package.json"),
        JSON.stringify({ scripts: { test: "playwright test" } }),
      );
      writeFileSync(
        join(pkg, "package.json"),
        JSON.stringify({ name: "@playwright/test", exports: { "./cli": "./cli.cjs" } }),
      );
      const source = "// reviewed test\n",
        file = "selected.spec.ts";
      writeFileSync(join(cwd, file), scenario === "changed" ? "// changed test\n" : source);
      const stats = {
        expected: scenario === "passed" ? 1 : 0,
        unexpected: scenario === "failed" ? 1 : 0,
        skipped: 0,
        flaky: scenario === "flaky" ? 1 : 0,
      };
      const output = scenario === "malformed" ? "not JSON" : JSON.stringify({ stats, errors: [] });
      writeFileSync(
        join(pkg, "cli.cjs"),
        `const fs=require('node:fs');fs.writeFileSync('selected-args.json',JSON.stringify(process.argv.slice(2)));console.log(${JSON.stringify(output)});process.exitCode=${scenario === "failed" ? 1 : 0};`,
      );
      const hash = createHash("sha256").update(source).digest("hex");
      const child = spawnSync(
        process.execPath,
        ["-e", TEST_EVIDENCE_SCRIPT, runId, "playwright-json", "test", file, hash],
        { cwd, encoding: "utf8", timeout: 10000 },
      );
      const receipt = parseTestEvidence(
        readFileSync(join(cwd, `.amble/review-evidence/${runId}.json`)),
        runId,
      )!;
      let expectedStatus = "unknown";
      if (scenario === "passed") expectedStatus = "passed";
      else if (scenario === "failed") expectedStatus = "failed";
      expect(receipt.status).toBe(expectedStatus);
      expect(receipt.selection).toBe(file);
      if (scenario === "changed") {
        expect(child.status).not.toBe(0);
        expect(() => readFileSync(join(cwd, "selected-args.json"))).toThrow();
      } else {
        const args = JSON.parse(readFileSync(join(cwd, "selected-args.json"), "utf8"));
        expect(args[0]).toBe("test");
        expect(args).toContain("--no-deps");
        expect(new RegExp(args[1]).test(join(cwd, file))).toBe(true);
        expect(new RegExp(args[1]).test(join(cwd, "other.spec.ts"))).toBe(false);
      }
    });
});

it("consumes the installed Vitest structured reporter from a real npm child", () => {
  const cwd = mkdtempSync(join(tmpdir(), "amble-vitest-evidence-"));
  // The installed Vitest, wherever the workspace keeps its node_modules.
  const vitestRoot = dirname(requireFrom(import.meta.url).resolve("vitest/package.json"));
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({
      type: "module",
      scripts: {
        test: `node "${join(vitestRoot, "vitest.mjs")}" run --config vitest.config.mjs`,
      },
    }),
  );
  writeFileSync(
    join(cwd, "vitest.config.mjs"),
    'export default {test:{include:["one.test.mjs"],maxWorkers:1}}',
  );
  const importUrl = new URL(`file:///${join(vitestRoot, "dist/index.js").replace(/\\/g, "/")}`)
    .href;
  writeFileSync(
    join(cwd, "one.test.mjs"),
    `import {test,expect} from ${JSON.stringify(importUrl)}; test('works',()=>expect(1).toBe(1)); test('fails',()=>expect(1).toBe(2)); test.skip('later',()=>{});`,
  );
  const completed = spawnSync(
    process.execPath,
    ["-e", TEST_EVIDENCE_SCRIPT, runId, "vitest-json", "test"],
    { cwd, encoding: "utf8", timeout: 20000 },
  );
  expect(completed.error).toBeUndefined();
  const receipt = parseTestEvidence(
    readFileSync(join(cwd, `.amble/review-evidence/${runId}.json`)),
    runId,
  )!;
  expect(receipt.status, completed.stdout + completed.stderr).toBe("failed");
  expect(receipt.counts, completed.stdout + completed.stderr).toEqual({
    passed: 1,
    failed: 1,
    skipped: 1,
    total: 3,
  });
  expect(receipt.failures).toEqual([
    { id: "failure-1", label: "Failed check 1", file: "one.test.mjs" },
  ]);
  expect(JSON.stringify(receipt)).not.toContain("AssertionError");
  // The child has its own 20 s budget; the outer test must not cut it short at 5 s.
}, 30_000);

it("invalidates observed source edits without clearing another run or pretending a denied read succeeded", () => {
  const scope = { serverId: "h", cwd: "/watched", workspaceId: "w" };
  const run = {
    runId,
    terminalId: "t",
    path: `.amble/review-evidence/${runId}.json`,
  };
  const store = useTestEvidenceStore.getState();
  store.started(scope, run, "original");
  store.observed(scope, runId, "edited");
  expect(useTestEvidenceStore.getState().records[testEvidenceKey(scope)]?.changed).toBe(true);
  store.observed(scope, "old", null);
  expect(
    useTestEvidenceStore.getState().records[testEvidenceKey(scope)]?.observationUnavailable,
  ).toBe(false);
  store.observed(scope, runId, null);
  expect(
    useTestEvidenceStore.getState().records[testEvidenceKey(scope)]?.observationUnavailable,
  ).toBe(true);
});

it("retains actual npm execution when receipt creation fails, without overwriting another file", () => {
  const cwd = mkdtempSync(join(tmpdir(), "amble-no-receipt-"));
  mkdirSync(join(cwd, ".amble/review-evidence"), { recursive: true });
  const file = join(cwd, `.amble/review-evidence/${runId}.json`);
  writeFileSync(file, "existing user file");
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({ scripts: { test: 'node -e "process.exit(7)"' } }),
  );
  const completed = spawnSync(
    process.execPath,
    ["-e", TEST_EVIDENCE_SCRIPT, runId, "npm-exit", "test"],
    { cwd, encoding: "utf8", timeout: 20000 },
  );
  expect(completed.status, completed.stdout + completed.stderr).toBe(7);
  expect(completed.stdout).toContain("npm tests finished without saved review evidence");
  expect(readFileSync(file, "utf8")).toBe("existing user file");
});
