import type { StateStorage } from "zustand/middleware";
import { emptyDotsData, readDotsData, recoverDotsData, type DotsData } from "./model";

export const DOTS_STORAGE_KEY = "amble-dots-v1";
/** The first saved copy that could not be read as it was; kept aside so nothing is destroyed. */
export const DOTS_INVALID_COPY_KEY = "amble-dots-v1-invalid-copy";
const MAX_STORED_CHARACTERS = 4_000_000;
export type DotsStatus = "loading" | "saved" | "saving" | "error" | "conflict";
export interface DotsSnapshot {
  data: DotsData;
  status: DotsStatus;
  ready: boolean;
  code: string | null;
}
export type DotsStorageLock = (action: () => Promise<void>) => Promise<void>;

/** One serialized writer; a failed write retains every edit and stops until Retry. */
export function createDotsRepository(
  storage: StateStorage,
  lock: DotsStorageLock = (run) => run(),
) {
  let snapshot: DotsSnapshot = {
    data: emptyDotsData(),
    status: "loading",
    ready: false,
    code: null,
  };
  let lastStored: string | null = null;
  let loading: Promise<void> | null = null;
  let writing: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<DotsSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  };
  const keepInvalidCopy = async (raw: string | null) => {
    if (raw === null) return;
    try {
      // Keep the first one: a later repair must not overwrite the copy that actually failed.
      if ((await storage.getItem(DOTS_INVALID_COPY_KEY)) === null)
        await storage.setItem(DOTS_INVALID_COPY_KEY, raw);
    } catch {
      /* A full store must not stop the repair; the repaired copy is still written back. */
    }
  };
  const load = (replaceSaved = false) => {
    if ((!replaceSaved && snapshot.ready) || loading) return loading ?? Promise.resolve();
    const wasReady = snapshot.ready;
    publish({ status: "loading", code: null, ready: false });
    loading = (async () => {
      try {
        const raw = await storage.getItem(DOTS_STORAGE_KEY);
        let data: DotsData;
        let repaired = false;
        try {
          if (raw && raw.length > MAX_STORED_CHARACTERS) throw new Error();
          data = raw === null ? emptyDotsData() : readDotsData(JSON.parse(raw));
        } catch {
          // The computer is the source of truth for Bots, so a device copy that fails its checks
          // is mended and written back, never shown as an error. The original is kept aside first.
          let parsed: unknown = null;
          try {
            parsed = raw === null ? null : JSON.parse(raw);
          } catch {
            parsed = null;
          }
          await keepInvalidCopy(raw);
          data = recoverDotsData(parsed) ?? emptyDotsData();
          repaired = true;
        }
        lastStored = raw;
        publish({ data, ready: true, status: "saved" });
        if (repaired) void flush();
      } catch {
        publish({ status: "error", code: "DOTS_STORAGE_READ_FAILED", ready: wasReady });
      } finally {
        loading = null;
      }
    })();
    return loading;
  };
  const flush = (): Promise<void> => {
    if (writing) return writing;
    if (!snapshot.ready || snapshot.status === "conflict") return Promise.resolve();
    publish({ status: "saving", code: null });
    writing = (async () => {
      try {
        await lock(async () => {
          let current = await storage.getItem(DOTS_STORAGE_KEY);
          if (current !== lastStored) {
            publish({ status: "conflict", code: "DOTS_STORAGE_CONFLICT" });
            return;
          }
          do {
            const data = snapshot.data;
            const raw = JSON.stringify(data);
            if (raw.length > MAX_STORED_CHARACTERS) throw new Error("DOTS_STORAGE_LIMIT");
            await storage.setItem(DOTS_STORAGE_KEY, raw);
            lastStored = raw;
            current = JSON.stringify(snapshot.data);
          } while (current !== lastStored);
          publish({ status: "saved", code: null });
        });
      } catch (error) {
        publish({
          status: "error",
          code:
            error instanceof Error && error.message === "DOTS_STORAGE_LIMIT"
              ? "DOTS_STORAGE_LIMIT"
              : "DOTS_STORAGE_WRITE_FAILED",
        });
      } finally {
        writing = null;
      }
      // An edit made after the last write but before the lock was released joined this write
      // and is not stored yet; write it now rather than leave it unsaved.
      if (snapshot.status === "saving") await flush();
    })();
    return writing;
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load,
    reloadSaved: () => load(true),
    flush,
    change: (update: (data: DotsData) => DotsData) => {
      if (!snapshot.ready) return false;
      try {
        const data = readDotsData(update(snapshot.data));
        const shouldSave = snapshot.status !== "error" && snapshot.status !== "conflict";
        // Subscribers must never treat optimistic edits as a committed receipt.
        publish({ data, ...(shouldSave ? { status: "saving" as const, code: null } : {}) });
        if (shouldSave) void flush();
        return true;
      } catch {
        publish({ status: "error", code: "DOTS_EDIT_INVALID" });
        return false;
      }
    },
  };
}
export type DotsRepository = ReturnType<typeof createDotsRepository>;
