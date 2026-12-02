import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fsyncSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { ComparisonCall, ComparisonCheckpoint } from "./runner.js";

const MAX_JOURNAL_BYTES = 32 * 1024 * 1024;
const MAX_CHECKPOINT_BYTES = 16 * 1024 * 1024;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
type EventKind = "header" | "recovery" | "admission" | "settlement" | "checkpoint";
interface JournalEvent {
  version: 1;
  index: number;
  previousHash: string;
  kind: EventKind;
  payload: unknown;
  sha256: string;
}
export interface EvaluationJournalRecovery {
  readonly checkpoint: ComparisonCheckpoint;
  readonly calls: readonly ComparisonCall[];
}

/** New journal only. Every admission is written and flushed before returning. */
export function createEvaluationJournal(
  path: string,
  freezeId: string,
  options: {
    readonly sync?: (fd: number) => void;
    readonly recovery?: EvaluationJournalRecovery;
  } = {},
) {
  if (!/^[a-f0-9]{64}$/.test(freezeId)) throw new Error("HARNESS_EVALUATION_INVALID_FREEZE");
  const fd = openSync(path, "wx");
  const identity = fstatSync(fd);
  const sync = options.sync ?? fsyncSync;
  let closed = false;
  let failed = false;
  let index = 0;
  let previousHash = "";
  let persistedBytes = 0;
  const calls = new Map<number, ComparisonCall>();
  function append(kind: EventKind, payload: unknown) {
    if (failed || (closed && kind !== "settlement"))
      throw new Error("HARNESS_EVALUATION_JOURNAL_UNAVAILABLE");
    const body = { version: 1 as const, index: index + 1, previousHash, kind, payload };
    const sha256 = hash(JSON.stringify(body));
    const line = JSON.stringify({ ...body, sha256 }) + "\n";
    let lateFd: number | undefined;
    try {
      if (closed) {
        lateFd = openSync(path, constants.O_WRONLY | constants.O_APPEND);
        const current = fstatSync(lateFd);
        if (
          current.dev !== identity.dev ||
          current.ino !== identity.ino ||
          current.size !== persistedBytes
        )
          throw new Error("HARNESS_EVALUATION_JOURNAL_CHANGED");
      }
      const target = lateFd ?? fd;
      if (fstatSync(target).size + Buffer.byteLength(line) > MAX_JOURNAL_BYTES)
        throw new Error("HARNESS_EVALUATION_JOURNAL_LIMIT");
      writeFileSync(target, line);
      flush(target);
      persistedBytes = fstatSync(target).size;
      index = body.index;
      previousHash = sha256;
    } catch (cause) {
      failed = true;
      throw new Error("HARNESS_EVALUATION_JOURNAL_PERSISTENCE_FAILED", { cause });
    } finally {
      if (lateFd !== undefined) closeSync(lateFd);
    }
  }
  function flush(target: number) {
    const result: unknown = sync(target);
    if (result !== undefined) {
      void Promise.resolve(result).catch(() => undefined);
      throw new Error("HARNESS_EVALUATION_ASYNC_DURABILITY_SINK");
    }
  }
  try {
    append("header", { freezeId });
  } catch (error) {
    closeSync(fd);
    throw error;
  }
  const journal = {
    recordAdmission(call: ComparisonCall) {
      validateCall(call);
      if (call.settled || call.sequence !== calls.size + 1)
        throw new Error("HARNESS_EVALUATION_INVALID_ADMISSION");
      append("admission", call);
      calls.set(call.sequence, { ...call });
    },
    recordSettlement(call: ComparisonCall) {
      validateCall(call);
      const previous = calls.get(call.sequence);
      validateSettlement(previous, call);
      if (JSON.stringify(previous) === JSON.stringify(call)) return;
      append("settlement", call);
      calls.set(call.sequence, { ...call });
    },
    checkpoint(checkpoint: ComparisonCheckpoint) {
      if (closed || failed) throw new Error("HARNESS_EVALUATION_JOURNAL_UNAVAILABLE");
      // The runner composes this internal hash from our external freeze plus all run options.
      if (!/^[a-f0-9]{64}$/.test(checkpoint.freezeHash))
        throw new Error("HARNESS_EVALUATION_CHECKPOINT_FREEZE_MISMATCH");
      const text = JSON.stringify(checkpoint) + "\n";
      if (Buffer.byteLength(text) > MAX_CHECKPOINT_BYTES)
        throw new Error("HARNESS_EVALUATION_CHECKPOINT_LIMIT");
      const sha256 = hash(text);
      const checkpointPath = `${path}.checkpoint-${sha256}.json`;
      let snapshot: number | undefined;
      try {
        snapshot = openSync(checkpointPath, "wx");
        writeFileSync(snapshot, text);
        flush(snapshot);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        if (readBounded(checkpointPath, MAX_CHECKPOINT_BYTES) !== text) throw error;
      } finally {
        if (snapshot !== undefined) closeSync(snapshot);
      }
      append("checkpoint", { file: basename(checkpointPath), sha256 });
    },
    close() {
      if (!closed) {
        closed = true;
        closeSync(fd);
      }
    },
  };
  try {
    if (options.recovery) {
      applyCallEvent(calls, { kind: "recovery", payload: { calls: options.recovery.calls } });
      append("recovery", { calls: options.recovery.calls });
      journal.checkpoint(options.recovery.checkpoint);
    }
    return journal;
  } catch (error) {
    journal.close();
    throw error;
  }
}

/** Read-only recovery. No inference or automatic replay, including uncertain admissions. */
export function readEvaluationRecovery(path: string, freezeId: string): EvaluationJournalRecovery {
  const text = readBounded(path, MAX_JOURNAL_BYTES);
  if (!text.endsWith("\n")) throw new Error("HARNESS_EVALUATION_PARTIAL_JOURNAL");
  let previousHash = "";
  let checkpoint: { file: string; sha256: string } | undefined;
  const calls = new Map<number, ComparisonCall>();
  for (const [index, line] of text.trimEnd().split("\n").entries()) {
    const event = readEvent(line, index + 1, previousHash);
    previousHash = event.sha256;
    if (index === 0) {
      if (
        event.kind !== "header" ||
        (event.payload as { freezeId?: unknown })?.freezeId !== freezeId
      )
        throw new Error("HARNESS_EVALUATION_JOURNAL_FREEZE_MISMATCH");
    } else if (event.kind === "checkpoint") {
      checkpoint = event.payload as typeof checkpoint;
    } else applyCallEvent(calls, event);
  }
  if ([...calls.values()].some((call) => !call.settled))
    throw new Error("HARNESS_EVALUATION_UNCERTAIN_ADMISSION");
  if (
    !checkpoint ||
    !/^[a-f0-9]{64}$/.test(checkpoint.sha256) ||
    checkpoint.file !== `${basename(path)}.checkpoint-${checkpoint.sha256}.json`
  )
    throw new Error("HARNESS_EVALUATION_CHECKPOINT_MISSING");
  const snapshot = readBounded(join(dirname(path), checkpoint.file), MAX_CHECKPOINT_BYTES);
  if (hash(snapshot) !== checkpoint.sha256)
    throw new Error("HARNESS_EVALUATION_CHECKPOINT_INTEGRITY");
  const recovered = parseJson(snapshot) as ComparisonCheckpoint;
  if (!recovered || !/^[a-f0-9]{64}$/.test(recovered.freezeHash))
    throw new Error("HARNESS_EVALUATION_CHECKPOINT_FREEZE_MISMATCH");
  return { checkpoint: recovered, calls: [...calls.values()] };
}

function readBounded(path: string, limit: number): string {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit)
    throw new Error("HARNESS_EVALUATION_INVALID_JOURNAL_FILE");
  const fd = openSync(path, "r");
  try {
    const current = fstatSync(fd);
    if (
      !current.isFile() ||
      current.dev !== stat.dev ||
      current.ino !== stat.ino ||
      current.size > limit
    )
      throw new Error("HARNESS_EVALUATION_INVALID_JOURNAL_FILE");
    const buffer = Buffer.alloc(current.size + 1);
    let count = 0;
    while (count < buffer.length) {
      const read = readSync(fd, buffer, count, buffer.length - count, count);
      if (read === 0) break;
      count += read;
    }
    if (count !== current.size) throw new Error("HARNESS_EVALUATION_INVALID_JOURNAL_FILE");
    return buffer.toString("utf8", 0, count);
  } finally {
    closeSync(fd);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new Error("HARNESS_EVALUATION_JOURNAL_INTEGRITY", { cause });
  }
}

function readEvent(text: string, index: number, previousHash: string) {
  const event = parseJson(text) as JournalEvent;
  if (!event || typeof event !== "object") throw new Error("HARNESS_EVALUATION_JOURNAL_INTEGRITY");
  const { sha256, ...body } = event;
  if (
    event.version !== 1 ||
    event.index !== index ||
    event.previousHash !== previousHash ||
    hash(JSON.stringify(body)) !== sha256
  )
    throw new Error("HARNESS_EVALUATION_JOURNAL_INTEGRITY");
  return event;
}

function applyCallEvent(
  calls: Map<number, ComparisonCall>,
  event: { kind: EventKind; payload: unknown },
) {
  if (event.kind === "recovery") {
    const recovered = (event.payload as { calls?: unknown })?.calls;
    if (calls.size !== 0 || !Array.isArray(recovered) || recovered.length > 100_000)
      throw new Error("HARNESS_EVALUATION_INVALID_RECOVERY");
    for (const call of recovered as ComparisonCall[]) {
      validateCall(call);
      if (!call.settled || call.sequence !== calls.size + 1)
        throw new Error("HARNESS_EVALUATION_UNCERTAIN_ADMISSION");
      calls.set(call.sequence, { ...call });
    }
    return;
  }
  const call = event.payload as ComparisonCall;
  validateCall(call);
  if (event.kind === "admission") {
    if (call.settled || call.sequence !== calls.size + 1)
      throw new Error("HARNESS_EVALUATION_INVALID_ADMISSION");
  } else if (event.kind === "settlement") validateSettlement(calls.get(call.sequence), call);
  else throw new Error("HARNESS_EVALUATION_JOURNAL_INTEGRITY");
  calls.set(call.sequence, call);
}

function validTaskId(taskId: unknown) {
  return taskId === null || (typeof taskId === "string" && taskId.length <= 256);
}

function validNullableMeasurement(value: unknown, integral: boolean) {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= Number.MAX_SAFE_INTEGER &&
      (!integral || Number.isSafeInteger(value)))
  );
}

function validateCall(call: ComparisonCall) {
  if (
    !call ||
    !Number.isSafeInteger(call.sequence) ||
    call.sequence < 1 ||
    call.sequence > 100_000 ||
    !["development", "selection", "evaluation"].includes(call.phase) ||
    !["baseline", "fixed", "adaptive", "local-selector", "proposer"].includes(call.condition) ||
    !["solver", "proposal", "verification"].includes(call.callKind) ||
    !["completed", "failed", "canceled"].includes(call.outcome) ||
    typeof call.settled !== "boolean" ||
    typeof call.late !== "boolean" ||
    !validTaskId(call.taskId) ||
    !Number.isSafeInteger(call.elapsedMs) ||
    call.elapsedMs < 0 ||
    [call.inputTokens, call.outputTokens].some((n) => !validNullableMeasurement(n, true)) ||
    !validNullableMeasurement(call.costUsd, false)
  )
    throw new Error("HARNESS_EVALUATION_INVALID_CALL_RECORD");
}

function validateSettlement(previous: ComparisonCall | undefined, call: ComparisonCall) {
  const keys = ["sequence", "phase", "condition", "taskId", "callKind"] as const;
  if (
    !previous ||
    !call.settled ||
    keys.some((key) => previous[key] !== call[key]) ||
    call.elapsedMs < previous.elapsedMs ||
    (previous.settled && previous.outcome !== call.outcome) ||
    (["inputTokens", "outputTokens", "costUsd"] as const).some(
      (key) => previous[key] !== null && previous[key] !== call[key],
    )
  )
    throw new Error("HARNESS_EVALUATION_INVALID_SETTLEMENT");
}
