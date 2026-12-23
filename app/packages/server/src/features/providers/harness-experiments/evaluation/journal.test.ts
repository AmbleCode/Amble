import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, expect, test } from "vitest";
import { createEvaluationJournal, readEvaluationRecovery } from "./journal.js";
import type { ComparisonCall, ComparisonCheckpoint } from "./runner.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const directories: string[] = [];
const freezeId = "a".repeat(64);
function path() {
  const directory = createTempDirSync("amble-evaluation-journal-", { cleanup: "manual" });
  directories.push(directory);
  return join(directory, "calls.jsonl");
}
const admission: ComparisonCall = {
  sequence: 1,
  phase: "evaluation",
  condition: "fixed",
  taskId: "task",
  callKind: "solver",
  outcome: "failed",
  settled: false,
  late: false,
  inputTokens: null,
  outputTokens: null,
  costUsd: null,
  elapsedMs: 0,
};
const settled = { ...admission, settled: true, outcome: "canceled" as const, elapsedMs: 20 };
const checkpoint = {
  version: 1,
  freezeHash: freezeId,
  elapsedMs: 20,
  phase: "evaluation",
  report: { calls: [settled] },
} as unknown as ComparisonCheckpoint;
afterEach(() => {
  for (const directory of directories.splice(0)) removeTempDirSync(directory);
});

test("a flushed unsettled admission exists before dispatch may proceed", () => {
  const file = path();
  let flushes = 0;
  const journal = createEvaluationJournal(file, freezeId, {
    sync: () => {
      flushes++;
    },
  });
  journal.recordAdmission(admission);
  expect(flushes).toBe(2); // header and pre-dispatch admission
  const lines = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(lines[1]).toMatchObject({ kind: "admission", payload: { sequence: 1, settled: false } });
  journal.close();
  expect(() => readEvaluationRecovery(file, freezeId)).toThrow("UNCERTAIN_ADMISSION");
});

test("durability failures are synchronous and permanently fail the sink closed", () => {
  const file = path();
  let flushes = 0;
  const journal = createEvaluationJournal(file, freezeId, {
    sync: () => {
      if (++flushes === 2) throw new Error("disk flush denied");
    },
  });
  let dispatched = false;
  expect(() => {
    journal.recordAdmission(admission);
    dispatched = true;
  }).toThrow("PERSISTENCE_FAILED");
  expect(dispatched).toBe(false);
  expect(() => journal.recordAdmission(admission)).toThrow("JOURNAL_UNAVAILABLE");
  journal.close();
});

test("settlement and late known usage reconcile without creating new admissions", () => {
  const file = path();
  const journal = createEvaluationJournal(file, freezeId);
  journal.recordAdmission(admission);
  journal.recordSettlement(settled);
  journal.checkpoint(checkpoint);
  journal.recordSettlement({
    ...settled,
    late: true,
    elapsedMs: 25,
    inputTokens: 20,
    outputTokens: 5,
  });
  journal.close();
  const recovered = readEvaluationRecovery(file, freezeId);
  expect(recovered.calls).toEqual([
    { ...settled, late: true, elapsedMs: 25, inputTokens: 20, outputTokens: 5 },
  ]);
  expect(recovered.checkpoint).toEqual(checkpoint);
});

test("an extra unsettled call after a checkpoint is never safe to replay", () => {
  const file = path();
  const journal = createEvaluationJournal(file, freezeId);
  journal.recordAdmission(admission);
  journal.recordSettlement(settled);
  journal.checkpoint(checkpoint);
  journal.recordAdmission({ ...admission, sequence: 2 });
  journal.close();
  expect(() => readEvaluationRecovery(file, freezeId)).toThrow("UNCERTAIN_ADMISSION");
});

test("existing evidence, corrupted chains, truncated events and wrong freezes are denied", () => {
  const file = path();
  const journal = createEvaluationJournal(file, freezeId);
  journal.recordAdmission(admission);
  journal.recordSettlement(settled);
  journal.checkpoint(checkpoint);
  journal.close();
  const original = readFileSync(file, "utf8");
  expect(() => createEvaluationJournal(file, freezeId)).toThrow();
  expect(readFileSync(file, "utf8")).toBe(original);
  expect(() => readEvaluationRecovery(file, "b".repeat(64))).toThrow("FREEZE_MISMATCH");
  writeFileSync(file, original.replace('"elapsedMs":20', '"elapsedMs":21'));
  expect(() => readEvaluationRecovery(file, freezeId)).toThrow("JOURNAL_INTEGRITY");
  writeFileSync(file, original.slice(0, -1));
  expect(() => readEvaluationRecovery(file, freezeId)).toThrow("PARTIAL_JOURNAL");
});

test("invalid identities, regressing known usage and changed outcomes cannot be journaled", () => {
  const journal = createEvaluationJournal(path(), freezeId);
  expect(() => journal.recordAdmission({ ...admission, inputTokens: -1 })).toThrow(
    "INVALID_CALL_RECORD",
  );
  journal.recordAdmission(admission);
  expect(() => journal.recordSettlement({ ...settled, taskId: "other" })).toThrow(
    "INVALID_SETTLEMENT",
  );
  journal.recordSettlement({ ...settled, inputTokens: 10 });
  expect(() => journal.recordSettlement(settled)).toThrow("INVALID_SETTLEMENT");
  expect(() =>
    journal.recordSettlement({ ...settled, inputTokens: 10, outcome: "completed" }),
  ).toThrow("INVALID_SETTLEMENT");
  journal.close();
});

test("a resumed segment inherits settled identities without dispatching or mutating old evidence", () => {
  const original = path();
  const first = createEvaluationJournal(original, freezeId);
  first.recordAdmission(admission);
  first.recordSettlement(settled);
  first.checkpoint(checkpoint);
  first.close();
  const originalBytes = readFileSync(original, "utf8");
  const resumed = path();
  const next = createEvaluationJournal(resumed, freezeId, {
    recovery: readEvaluationRecovery(original, freezeId),
  });
  next.recordAdmission({ ...admission, sequence: 2 });
  next.recordSettlement({ ...settled, sequence: 2 });
  next.close();
  expect(readEvaluationRecovery(resumed, freezeId).calls.map((row) => row.sequence)).toEqual([
    1, 2,
  ]);
  expect(readFileSync(original, "utf8")).toBe(originalBytes);
});

test("checkpoint tampering and unsettled recovery are rejected", () => {
  const file = path();
  const journal = createEvaluationJournal(file, freezeId);
  journal.recordAdmission(admission);
  journal.recordSettlement(settled);
  journal.checkpoint(checkpoint);
  journal.close();
  const directory = directories.at(-1)!;
  const snapshot = readdirSync(directory).find((name) => name.includes("checkpoint-"))!;
  writeFileSync(join(directory, snapshot), "{}");
  expect(() => readEvaluationRecovery(file, freezeId)).toThrow("CHECKPOINT_INTEGRITY");
  expect(() =>
    createEvaluationJournal(path(), freezeId, { recovery: { checkpoint, calls: [admission] } }),
  ).toThrow("UNCERTAIN_ADMISSION");
});

test("a failed settlement flush is visible to the runner", () => {
  let flushes = 0;
  const journal = createEvaluationJournal(path(), freezeId, {
    sync: () => {
      if (++flushes === 3) throw new Error("disk full");
    },
  });
  journal.recordAdmission(admission);
  expect(() => journal.recordSettlement(settled)).toThrow("PERSISTENCE_FAILED");
  journal.close();
});

test("late known usage after handle disposal is retained in the same immutable-identity log", () => {
  const file = path();
  const journal = createEvaluationJournal(file, freezeId);
  journal.recordAdmission(admission);
  journal.recordSettlement(settled);
  journal.checkpoint(checkpoint);
  journal.close();
  journal.recordSettlement({ ...settled, late: true, inputTokens: 11, elapsedMs: 23 });
  expect(readEvaluationRecovery(file, freezeId).calls[0]?.inputTokens).toBe(11);
  expect(() => journal.recordAdmission({ ...admission, sequence: 2 })).toThrow(
    "JOURNAL_UNAVAILABLE",
  );
});

test("asynchronous flush functions cannot impersonate synchronous durability", async () => {
  expect(() =>
    createEvaluationJournal(path(), freezeId, {
      sync: () => Promise.reject(new Error("async flush")),
    }),
  ).toThrow("PERSISTENCE_FAILED");
  await Promise.resolve();
});

test("an owned child process exiting after fsync leaves an uncertain admission, never a replay", () => {
  const file = path();
  // Independent of the working directory: the suite runs from the repository root or the package.
  const module = pathToFileURL(fileURLToPath(new URL("./journal.ts", import.meta.url))).href;
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
  const program = `import { createEvaluationJournal } from ${JSON.stringify(module)};
    const journal = createEvaluationJournal(${JSON.stringify(file)}, ${JSON.stringify(freezeId)});
    journal.recordAdmission(${JSON.stringify(admission)});
    process.stdout.write('flushed');
    process.exit(86);`;
  const child = spawnSync(
    process.execPath,
    ["--import", tsx, "--input-type=module", "--eval", program],
    { encoding: "utf8", timeout: 10_000 },
  );
  expect(child.stderr).toBe("");
  expect(child.status).toBe(86);
  expect(child.stdout).toBe("flushed");
  expect(() => readEvaluationRecovery(file, freezeId)).toThrow("UNCERTAIN_ADMISSION");
});
