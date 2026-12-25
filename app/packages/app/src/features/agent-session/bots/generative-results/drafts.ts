// What a person has typed into a Bot's form and not sent yet. Kept on this device for the same 24
// hours as other question drafts, and on the host when it can hold it, so another device can carry
// on. Forms never ask for secrets (the schema refuses them), so nothing here is a credential.
import { z } from "zod";
import {
  PENDING_DRAFT_MAX_RECORDS,
  PENDING_DRAFT_TTL_MS,
  type PendingDraftStorage,
} from "@/features/navigation/pending-input/drafts/persistence";
import { readValidatedJson } from "@/storage/validated-storage";

export const FORM_DRAFT_KEY = "amble.bot-form-drafts.v1";

export type FormDraftValues = Record<string, string>;
export interface SavedFormDraft {
  values: FormDraftValues;
  at: number;
}

export interface FormDraftRemote {
  get(): Promise<SavedFormDraft | null>;
  set(values: FormDraftValues | null): Promise<void>;
}

export interface FormDrafts {
  /** What this app session last held, without waiting: a card scrolled back into view. */
  peek(): FormDraftValues | null;
  /** The newest saved draft, from this device or the host. */
  load(): Promise<SavedFormDraft | null>;
  /** Saves shortly after the last keystroke. Null removes the draft now. */
  save(values: FormDraftValues | null): void;
  /** Writes anything still waiting for its delay. */
  flush(): void;
}

const storedSchema = z.record(
  z.string(),
  z.object({ values: z.record(z.string(), z.string()), at: z.number() }),
);

export function createFormDraftJournal(storage: PendingDraftStorage, now = Date.now) {
  const memory = new Map<string, SavedFormDraft>();
  let queue: Promise<unknown> = Promise.resolve();
  const read = async () => (await readValidatedJson(storage, FORM_DRAFT_KEY, storedSchema)) ?? {};
  const fresh = (draft: SavedFormDraft | null | undefined) =>
    draft && draft.at > now() - PENDING_DRAFT_TTL_MS ? draft : null;
  function write(id: string, draft: SavedFormDraft | null): void {
    queue = queue
      .then(async () => {
        const rows = Object.entries(await read()).filter(([key, row]) => key !== id && fresh(row));
        if (draft) rows.push([id, draft]);
        rows.sort(([, a], [, b]) => b.at - a.at);
        const kept = rows.slice(0, PENDING_DRAFT_MAX_RECORDS);
        return storage.setItem(FORM_DRAFT_KEY, JSON.stringify(Object.fromEntries(kept)));
      })
      // A full or unavailable store leaves the draft in memory; the form still works.
      .catch(() => undefined);
  }

  return function drafts(id: string, remote: FormDraftRemote | null, delayMs = 500): FormDrafts {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let remoteQueue: Promise<unknown> = Promise.resolve();
    const push = (draft: SavedFormDraft | null) => {
      write(id, draft);
      if (remote)
        remoteQueue = remoteQueue
          .then(() => remote.set(draft?.values ?? null))
          .catch(() => undefined);
    };
    const flush = () => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      push(memory.get(id) ?? null);
    };
    return {
      peek: () => fresh(memory.get(id))?.values ?? null,
      async load() {
        await queue;
        const [local, hosted] = await Promise.all([
          read()
            .then((rows) => rows[id])
            .catch(() => undefined),
          remote ? remote.get().catch(() => null) : null,
        ]);
        let newest: SavedFormDraft | null = null;
        for (const candidate of [memory.get(id), local, hosted]) {
          const draft = fresh(candidate);
          if (draft && (!newest || draft.at > newest.at)) newest = draft;
        }
        return newest;
      },
      save(values) {
        if (values) {
          memory.set(id, { values, at: now() });
          if (timer !== null) clearTimeout(timer);
          timer = setTimeout(flush, delayMs);
          return;
        }
        if (timer !== null) clearTimeout(timer);
        timer = null;
        memory.delete(id);
        push(null);
      },
      flush,
    };
  };
}
