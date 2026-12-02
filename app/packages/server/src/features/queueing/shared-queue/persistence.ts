import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { SharedQueueSnapshotSchema, type SharedQueueEntry } from "@getpaseo/protocol/shared-queue";

export interface PersistedSharedQueue {
  revision: number;
  sequence: number;
  entries: SharedQueueEntry[];
  retired: Array<{ sourceId: string; agentId: string; id: string }>;
  payloadKeys: Array<[string, string]>;
}

/** Atomic, bounded host metadata. Attachment bytes live in SharedQueueStaging. */
export class SharedQueuePersistence {
  constructor(
    private readonly path: string,
    private readonly onError?: (error: unknown, preservedPath: string) => void,
  ) {}

  load(): PersistedSharedQueue | null {
    let value: unknown;
    try {
      if (statSync(this.path).size > 64 * 1024 * 1024)
        throw new Error("SHARED_QUEUE_STATE_TOO_LARGE");
      value = JSON.parse(readFileSync(this.path, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      return this.preserveInvalid(error);
    }
    const snapshot = SharedQueueSnapshotSchema.safeParse(value);
    if (!snapshot.success || typeof value !== "object" || value === null) {
      return this.preserveInvalid(new Error("SHARED_QUEUE_STATE_INVALID"));
    }
    const record = value as Record<string, unknown>;
    if (
      !Number.isSafeInteger(record.sequence) ||
      (record.sequence as number) < 0 ||
      !Array.isArray(record.payloadKeys) ||
      record.payloadKeys.length > 512 ||
      record.payloadKeys.some(
        (pair) =>
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          pair.some((key) => typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key)),
      )
    ) {
      return this.preserveInvalid(new Error("SHARED_QUEUE_STATE_INVALID"));
    }
    return {
      revision: snapshot.data.revision,
      sequence: record.sequence as number,
      entries: snapshot.data.entries,
      retired: snapshot.data.retired ?? [],
      payloadKeys: record.payloadKeys as Array<[string, string]>,
    };
  }

  private preserveInvalid(error: unknown): null {
    const preservedPath = `${this.path}.invalid-${randomUUID()}`;
    renameSync(this.path, preservedPath);
    this.onError?.(error, preservedPath);
    return null;
  }

  save(state: PersistedSharedQueue): void {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const temporary = `${this.path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify(state), { mode: 0o600 });
      renameSync(temporary, this.path);
    } finally {
      rmSync(temporary, { force: true });
    }
  }
}
