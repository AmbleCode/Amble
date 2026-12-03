import type { StateStorage } from "zustand/middleware";
import {
  boundVerificationRuns,
  MAX_RUNS,
  MAX_STORAGE_CHARS,
  sanitizeVerificationRun,
  verificationRunKey,
  verificationScopeKey,
  type VerificationRun,
  type VerificationScope,
} from "./model";

export const VERIFICATION_RUNS_STORAGE_KEY = "verification-runs-v1";
export interface VerificationRunJournal {
  read(scope: VerificationScope): Promise<VerificationRun[]>;
  save(row: VerificationRun, isCurrent?: () => boolean): Promise<boolean>;
  saveReceipt(
    row: Omit<VerificationRun, "conversationId" | "artifacts">,
    isCurrent?: () => boolean,
  ): Promise<boolean>;
  saveReferences(row: VerificationRun, isCurrent?: () => boolean): Promise<boolean>;
  forget(scope: VerificationScope, runId?: string, isCurrent?: () => boolean): Promise<boolean>;
  isForgotten(scope: VerificationScope, runId: string): Promise<boolean>;
}

/** A serialized, bounded device journal. A successful save means storage has acknowledged it. */
export function createVerificationRunJournal(storage: StateStorage): VerificationRunJournal {
  let rows: VerificationRun[] = [];
  let forgotten: string[] = [];
  let hydration: Promise<void> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const ready = () => {
    if (hydration) return hydration;
    const attempt: Promise<void> = (async () => {
      const raw = await storage.getItem(VERIFICATION_RUNS_STORAGE_KEY);
      if (raw === null) return;
      if (typeof raw !== "string" || raw.length > MAX_STORAGE_CHARS)
        throw new Error("VERIFICATION_RUNS_STORAGE_INVALID");
      const value: unknown = JSON.parse(raw);
      if (
        !value ||
        typeof value !== "object" ||
        !("version" in value) ||
        value.version !== 1 ||
        !("entries" in value) ||
        !Array.isArray(value.entries) ||
        value.entries.length > MAX_RUNS
      )
        throw new Error("VERIFICATION_RUNS_STORAGE_INVALID");
      const restored = value.entries.map(sanitizeVerificationRun);
      if (restored.some((row) => row === null))
        throw new Error("VERIFICATION_RUNS_STORAGE_INVALID");
      let restoredForgotten: string[] = [];
      if ("forgotten" in value) {
        if (
          !Array.isArray(value.forgotten) ||
          value.forgotten.length > MAX_RUNS ||
          !value.forgotten.every((key) => typeof key === "string" && key.length <= 20000)
        )
          throw new Error("VERIFICATION_RUNS_STORAGE_INVALID");
        restoredForgotten = value.forgotten as string[];
      }
      rows = boundVerificationRuns(restored as VerificationRun[]);
      forgotten = restoredForgotten;
    })().catch(() => {
      // Failed reads are not empty stores. Preserve the bytes and allow a later operation to retry.
      if (hydration === attempt) hydration = undefined;
      throw new Error("VERIFICATION_RUNS_STORAGE_UNAVAILABLE");
    });
    hydration = attempt;
    return attempt;
  };
  const mutate = (update: () => VerificationRun[], isCurrent: () => boolean) => {
    const operation = queue
      .then(async () => {
        await ready();
        if (!isCurrent()) return false;
        const previousForgotten = [...forgotten];
        const next = boundVerificationRuns(update());
        let raw = JSON.stringify({ version: 1, entries: next, forgotten });
        while (raw.length > MAX_STORAGE_CHARS && next.length) {
          next.pop();
          raw = JSON.stringify({ version: 1, entries: next, forgotten });
        }
        while (raw.length > MAX_STORAGE_CHARS && forgotten.length) {
          forgotten.pop();
          raw = JSON.stringify({ version: 1, entries: next, forgotten });
        }
        try {
          await storage.setItem(VERIFICATION_RUNS_STORAGE_KEY, raw);
        } catch (error) {
          forgotten = previousForgotten;
          throw error;
        }
        rows = next;
        return isCurrent();
      })
      .catch(() => false);
    queue = operation;
    return operation;
  };
  const save = (
    row: VerificationRun,
    isCurrent: () => boolean,
    fields: "record" | "receipt" | "references",
  ) => {
    const clean = sanitizeVerificationRun(row);
    if (!clean) return Promise.resolve(false);
    return mutate(() => {
      const key = verificationRunKey(clean);
      if (forgotten.includes(key)) return rows;
      const previous = rows.find((old) => verificationRunKey(old) === key);
      // Read owned fields here, inside the serialized mutation, rather than before awaited host work.
      if (fields === "references") {
        if (!previous) return rows;
        return [
          { ...previous, conversationId: clean.conversationId, artifacts: clean.artifacts },
          ...rows.filter((old) => verificationRunKey(old) !== key),
        ];
      }
      const next =
        previous?.result?.finishedAt && !clean.result?.finishedAt
          ? previous
          : {
              ...clean,
              savedAt: previous?.savedAt ?? clean.savedAt,
              conversationId:
                fields === "receipt"
                  ? (previous?.conversationId ?? null)
                  : (clean.conversationId ?? previous?.conversationId ?? null),
              artifacts:
                fields === "receipt"
                  ? (previous?.artifacts ?? [])
                  : clean.conversationId
                    ? clean.artifacts
                    : (previous?.artifacts ?? clean.artifacts),
            };
      return [next, ...rows.filter((old) => verificationRunKey(old) !== key)];
    }, isCurrent).then(
      (saved) =>
        saved && rows.some((stored) => verificationRunKey(stored) === verificationRunKey(clean)),
    );
  };
  return {
    read: async (scope) => {
      await ready();
      await queue;
      return rows.filter((row) => verificationScopeKey(row.scope) === verificationScopeKey(scope));
    },
    save: (row, isCurrent = () => true) => save(row, isCurrent, "record"),
    saveReceipt: (row, isCurrent = () => true) =>
      save({ ...row, conversationId: null, artifacts: [] }, isCurrent, "receipt"),
    saveReferences: (row, isCurrent = () => true) => save(row, isCurrent, "references"),
    forget: (scope, runId, isCurrent = () => true) =>
      mutate(() => {
        const removed = rows.filter(
          (row) =>
            verificationScopeKey(row.scope) === verificationScopeKey(scope) &&
            (runId === undefined || row.run.runId === runId),
        );
        forgotten = [...new Set([...removed.map(verificationRunKey), ...forgotten])].slice(
          0,
          MAX_RUNS,
        );
        return rows.filter((row) => !removed.includes(row));
      }, isCurrent),
    isForgotten: async (scope, runId) => {
      await ready();
      await queue;
      return forgotten.includes(JSON.stringify([verificationScopeKey(scope), runId]));
    },
  };
}
