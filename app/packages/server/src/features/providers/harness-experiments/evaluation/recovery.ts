import { createHash } from "node:crypto";
import type { ComparisonCall, ComparisonReport } from "./runner.js";

/** Only closed phase/cell boundaries are resumable; this is not a provider retry protocol. */
export interface ComparisonCheckpoint {
  readonly version: 1;
  readonly freezeHash: string;
  readonly stateHash: string;
  readonly phase: "selection-locked" | "evaluation" | "completed";
  readonly elapsedMs: number;
  readonly report: ComparisonReport;
}

export interface ComparisonRecovery {
  readonly checkpoint: ComparisonCheckpoint;
  /** Latest durable journal row for every admission, including post-checkpoint rows. */
  readonly calls: readonly ComparisonCall[];
}

/** Stable key ordering also makes logically identical workflow objects deduplicate. */
export function checkpointHash(value: unknown): string {
  const canonical = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === "object")
      return Object.fromEntries(
        Object.entries(item)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, child]) => [key, canonical(child)]),
      );
    return item;
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
}

function unsafeRecovery(): never {
  throw new Error("HARNESS_EVALUATION_UNSAFE_RECOVERY");
}

function assertCheckpointIdentity(checkpoint: ComparisonCheckpoint, expectedHash: string): void {
  const report = checkpoint.report;
  if (
    checkpoint.version !== 1 ||
    checkpoint.freezeHash !== expectedHash ||
    !["selection-locked", "evaluation", "completed"].includes(checkpoint.phase) ||
    !Number.isSafeInteger(checkpoint.elapsedMs) ||
    checkpoint.elapsedMs < 0 ||
    !report.selectionLocked ||
    !report.accountingComplete ||
    checkpoint.stateHash !==
      checkpointHash({ phase: checkpoint.phase, elapsedMs: checkpoint.elapsedMs, report }) ||
    checkpoint.elapsedMs !== report.totals.elapsedMs
  )
    unsafeRecovery();
}

function assertCheckpointRows(report: ComparisonReport, calls: readonly ComparisonCall[]): void {
  if (
    !Array.isArray(report.calls) ||
    report.calls.length > 100_000 ||
    !Array.isArray(report.cases) ||
    report.cases.length > 30_000 ||
    !Array.isArray(report.revisions) ||
    report.revisions.length > 8 ||
    calls.length !== report.calls.length ||
    checkpointHash(calls) !== checkpointHash(report.calls)
  )
    unsafeRecovery();
  for (const [index, row] of report.calls.entries()) {
    assertSettledCall(row, index);
  }
  const cells = report.cases
    .filter((row) => row.phase === "evaluation")
    .map((row) => checkpointHash([row.phase, row.condition, row.taskId, row.repeat, row.workflow]));
  if (new Set(cells).size !== cells.length) unsafeRecovery();
}

function assertSettledCall(row: ComparisonCall, index: number): void {
  if (
    row.sequence !== index + 1 ||
    row.settled !== true ||
    !["completed", "failed", "canceled"].includes(row.outcome) ||
    !Number.isFinite(row.elapsedMs) ||
    row.elapsedMs < 0 ||
    [row.inputTokens, row.outputTokens].some(
      (value) => value !== null && (!Number.isSafeInteger(value) || value < 0),
    ) ||
    (row.costUsd !== null && (!Number.isFinite(row.costUsd) || row.costUsd < 0))
  )
    unsafeRecovery();
}

export function restoreCheckpoint(
  expectedHash: string,
  recovery: ComparisonRecovery,
): ComparisonCheckpoint {
  try {
    if (Buffer.byteLength(JSON.stringify(recovery)) > 64 * 1024 * 1024) unsafeRecovery();
    assertCheckpointIdentity(recovery.checkpoint, expectedHash);
    assertCheckpointRows(recovery.checkpoint.report, recovery.calls);
    return structuredClone(recovery.checkpoint);
  } catch {
    return unsafeRecovery();
  }
}
