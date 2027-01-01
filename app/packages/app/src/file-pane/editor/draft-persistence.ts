import { z } from "zod";
import type { StateStorage } from "zustand/middleware";
import { FileVersionSchema } from "@getpaseo/protocol/messages";
import type { FileEditorDraft, FileEditorModel } from "./model";

const drains = new Set<() => Promise<void>>();
let drainRevision = 0;
/** Includes mounted hydration and closed-view writes; errors prevent reload acknowledgement. */
export async function flushFileDraftPersistence(): Promise<void> {
  for (;;) {
    const revision = drainRevision;
    const current = [...drains];
    await Promise.all(current.map((drain) => drain()));
    if (revision === drainRevision && [...drains].every((drain) => current.includes(drain))) return;
  }
}

export const DraftSchema = z.object({
  content: z.string(),
  base: z.object({
    content: z.string(),
    hasBom: z.boolean(),
    version: FileVersionSchema.refine((version) => version.status === "ready"),
  }),
});

export function fileDraftKey(serverId: string, cwd: string, path: string): string {
  return "amble.file-draft.v1:" + JSON.stringify([serverId, cwd, path]);
}

export function createFileDraftStorage(backing: StateStorage) {
  const writes = new Map<string, Promise<void>>();
  return {
    async read(key: string): Promise<FileEditorDraft | null> {
      await writes.get(key);
      const raw = await backing.getItem(key);
      if (raw === null) return null;
      if (raw.length > 4 * 1024 * 1024) throw new Error("FILE_DRAFT_STORAGE_FAILED");
      const parsed = DraftSchema.parse(JSON.parse(raw));
      if (parsed.base.version.status !== "ready") throw new Error("FILE_DRAFT_STORAGE_FAILED");
      return { content: parsed.content, base: { ...parsed.base, version: parsed.base.version } };
    },
    write(key: string, draft: FileEditorDraft | null): Promise<void> {
      const previous = writes.get(key) ?? Promise.resolve();
      const next = previous
        .catch(() => undefined)
        .then(async () => {
          if (draft === null) {
            await backing.removeItem(key);
            return undefined;
          }
          const raw = JSON.stringify(draft);
          if (raw.length > 4 * 1024 * 1024) throw new Error("FILE_DRAFT_STORAGE_FAILED");
          await backing.setItem(key, raw);
          return undefined;
        });
      writes.set(key, next);
      void next
        .finally(() => {
          if (writes.get(key) === next) writes.delete(key);
        })
        .catch(() => undefined);
      return next;
    },
  };
}

export function connectFileDraftPersistence(input: {
  model: FileEditorModel;
  storage: ReturnType<typeof createFileDraftStorage>;
  key: string;
  onStorageError(failed: boolean): void;
}) {
  const { model, storage, key, onStorageError } = input;
  const generation = model.getEditGeneration();
  let stopped = false;
  let hydrating = true;
  let pending = false;
  let writing = false;
  let latest = model.getDraft();
  let recoveryDraft: FileEditorDraft | null = null;
  let failed = false;
  let hydrationFailed = false;
  let activeWrite: Promise<void> = Promise.resolve();
  let closingWrite: Promise<void> = Promise.resolve();

  const runPersist = async () => {
    if (writing || hydrating) return;
    writing = true;
    while (pending) {
      pending = false;
      try {
        await storage.write(key, latest);
        failed = false;
        if (!stopped) onStorageError(false);
      } catch {
        failed = true;
        if (!stopped) onStorageError(true);
      }
    }
    writing = false;
  };
  const persist = () => {
    if (writing) return activeWrite;
    activeWrite = runPersist();
    return activeWrite;
  };
  const unsubscribe = model.subscribe(() => {
    drainRevision++;
    if (recoveryDraft && model.getEditGeneration() === generation) {
      const draft = recoveryDraft;
      recoveryDraft = null;
      if (!model.restoreDraft(draft, generation)) {
        recoveryDraft = draft;
        return;
      }
    }
    recoveryDraft = null;
    latest = model.getDraft();
    pending = true;
    activeWrite = persist();
  });
  const ready = storage
    .read(key)
    .then((draft) => {
      const userEdited = model.getEditGeneration() !== generation;
      let restored = false;
      if (draft && !stopped) restored = model.restoreDraft(draft, generation);
      if (draft && !restored && !userEdited) recoveryDraft = draft;
      hydrating = false;
      // An inaccessible host file must not erase the existing recovery record.
      pending = userEdited || restored || (draft === null && latest !== null);
      if (!stopped) latest = model.getDraft();
      activeWrite = persist();
      return activeWrite;
    })
    .catch(() => {
      hydrating = false;
      hydrationFailed = true;
      if (!stopped) onStorageError(true);
      // A failed read cannot safely establish which draft this view should replace.
      unsubscribe();
    });
  const drain = async () => {
    await ready;
    for (;;) {
      const current = activeWrite;
      await current;
      await closingWrite;
      if (hydrationFailed) throw new Error("FILE_DRAFT_STORAGE_FAILED");
      // Explicit checkpoints retry the retained latest draft after recoverable storage failure.
      if (failed) pending = true;
      if (pending) {
        await persist();
        if (failed) throw new Error("FILE_DRAFT_STORAGE_FAILED");
        continue;
      }
      if (writing || activeWrite !== current) continue;
      break;
    }
    if (stopped) drains.delete(drain);
  };
  drains.add(drain);
  drainRevision++;
  return {
    ready,
    flush: drain,
    close() {
      if (stopped) return;
      drainRevision++;
      stopped = true;
      unsubscribe();
      // Keep this owner registered until hydration and all writes settle.
      // Continue the existing queue so its latest edit follows an in-flight write.
      if (!hydrating && pending) {
        pending = false;
        closingWrite = storage.write(key, latest).then(
          () => {
            failed = false;
            return undefined;
          },
          () => {
            failed = true;
          },
        );
        void closingWrite.catch(() => undefined);
      }
      if (!hydrating && !writing) activeWrite = persist();
      void drain().catch(() => undefined);
    },
  };
}
