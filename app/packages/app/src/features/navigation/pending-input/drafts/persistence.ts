import { sha256 } from "@noble/hashes/sha2.js";
import { z } from "zod";
import { readValidatedJson } from "@/storage/validated-storage";
import { parseQuestionFormQuestions } from "@/components/question-form-card-core";
import type { PendingPermission } from "@/types/shared";
import { pendingInputIdentity, type PendingInputModel, type QuestionDraft } from "../model";

export const PENDING_DRAFT_KEY = "amble.pending-question-drafts.v1";
export const PENDING_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const PENDING_DRAFT_MAX_RECORDS = 32;
export const PENDING_DRAFT_MAX_BYTES = 64 * 1024;
const MAX_RECORD_BYTES = 8 * 1024;
const indexSchema = z.string().regex(/^(0|[1-9]\d{0,2})$/);
const draftSchema = z.strictObject({
  selections: z.record(indexSchema, z.array(z.number().int().min(0).max(255)).max(64)),
  otherTexts: z.record(indexSchema, z.string().max(4096)),
  activeQuestionIndex: z.number().int().min(0).max(255),
});
const recordSchema = z.strictObject({
  serverId: z.string().min(1).max(512),
  identity: z.string().regex(/^[a-f0-9]{64}$/),
  scope: z.string().regex(/^[a-f0-9]{64}$/),
  updatedAt: z.number().finite().nonnegative(),
  draft: draftSchema,
});
const envelopeSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(recordSchema).max(PENDING_DRAFT_MAX_RECORDS),
});
type DraftRecord = z.infer<typeof recordSchema>;
export interface PendingDraftLock {
  request(name: string, callback: () => Promise<void>): Promise<void>;
}
export interface PendingDraftStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
export interface PendingDraftBinding {
  serverId: string;
  scope: string;
  permission: PendingPermission;
  model: PendingInputModel;
}

/** Hash UTF-16 code units without platform encoding APIs or persisting request content. */
export function pendingDraftHash(value: string): string {
  const bytes = new Uint8Array(value.length * 2);
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    bytes[i * 2] = code & 255;
    bytes[i * 2 + 1] = code >>> 8;
  }
  return Array.from(sha256(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function canPersist(permission: PendingPermission): boolean {
  if (permission.request.kind !== "question") return false;
  const request = JSON.stringify(permission.request);
  if (request.length > 32 * 1024) return false;
  if (!parseQuestionFormQuestions(permission.request.input)) return false;
  // No secret-input contract exists in the normalized question schema. Keep
  // flagged/credential prompts memory-only rather than guessing that they are safe.
  const flagged =
    /"(?:sensitive|secret|isSecret|secureTextEntry|isPassword)"\s*:\s*true|"(?:type|inputType)"\s*:\s*"(?:password|secret)"/i;
  const credentialPrompt =
    /password|passphrase|private[ _-]?key|api[ _-]?key|access[ _-]?token|secret|credential/i;
  return !flagged.test(request) && !credentialPrompt.test(request);
}

function encodeDraft(draft: QuestionDraft): z.infer<typeof draftSchema> {
  const selections: Record<string, number[]> = {};
  for (const [index, selected] of Object.entries(draft.selections))
    selections[index] = [...selected];
  return {
    selections,
    otherTexts: draft.otherTexts,
    activeQuestionIndex: draft.activeQuestionIndex,
  };
}

function decodeDraft(record: DraftRecord, permission: PendingPermission): QuestionDraft | null {
  const questions = parseQuestionFormQuestions(permission.request.input);
  if (!questions || questions.length > 256) return null;
  const { draft } = record;
  if (draft.activeQuestionIndex >= questions.length) return null;
  const selections: QuestionDraft["selections"] = {};
  for (const [key, options] of Object.entries(draft.selections)) {
    const question = questions[Number(key)];
    if (!question || (!question.multiSelect && options.length > 1)) return null;
    if (options.some((index) => index >= question.options.length)) return null;
    selections[Number(key)] = new Set(options);
  }
  for (const key of Object.keys(draft.otherTexts)) {
    const question = questions[Number(key)];
    if (!question || (question.options.length > 0 && !question.allowOther)) return null;
  }
  return { ...draft, selections };
}

/** One reader/writer owns a bounded journal; no grants or response state enter it. */
export function createPendingDraftPersistence(
  storage: PendingDraftStorage,
  now = Date.now,
  locks: PendingDraftLock | null = null,
) {
  let records = new Map<string, DraftRecord>();
  const bindings = new Map<
    string,
    {
      binding: PendingDraftBinding;
      revision: number;
      savedRevision: number;
      restored: boolean;
      unsubscribe: () => void;
    }
  >();
  const scopes = new Map<string, string>();
  const paused = new Set<string>();
  const retiredHosts = new Set<string>();
  let hydrated = false;
  let disposed = false;
  let epoch = 0;
  interface Checkpoint {
    rows: DraftRecord[];
    removed: Set<string>;
    reset: boolean;
    hosts: Map<string, { scope: string; identities: Set<string> }>;
    retired: Set<string>;
  }
  let pending: Checkpoint | null = null;
  let previousRows = new Set<string>();
  let writing: Promise<void> | null = null;
  let storageFailed = false;
  let readFailed = false;

  function prune(): void {
    const minimum = now() - PENDING_DRAFT_TTL_MS;
    const retained = [...records.values()].filter(
      (row) => row.updatedAt > minimum && row.updatedAt <= now(),
    );
    retained.sort((a, b) => b.updatedAt - a.updatedAt);
    records = new Map();
    let bytes = 128;
    for (const row of retained.slice(0, PENDING_DRAFT_MAX_RECORDS)) {
      const size = JSON.stringify(row).length * 3;
      if (size > MAX_RECORD_BYTES || bytes + size > PENDING_DRAFT_MAX_BYTES) continue;
      records.set(row.identity, row);
      bytes += size;
    }
  }
  function checkpoint(reset = false): void {
    if (!hydrated || readFailed) return;
    const removed = new Set(pending?.removed);
    for (const identity of previousRows) if (!records.has(identity)) removed.add(identity);
    // Expiry/budget eviction is not an explicit deletion of another window's
    // newer row. Merge first, then enforce bounds against the stored timestamps.
    prune();
    previousRows = new Set(records.keys());
    const hosts = new Map<string, { scope: string; identities: Set<string> }>();
    for (const [host, scope] of scopes)
      hosts.set(host, {
        scope: pendingDraftHash(scope),
        identities: new Set(
          [...bindings]
            .filter(([, entry]) => entry.binding.serverId === host)
            .map(([identity]) => identity),
        ),
      });
    pending = {
      rows: [...records.values()],
      removed,
      reset: reset || pending?.reset === true,
      hosts,
      retired: new Set(retiredHosts),
    };
    if (writing) return;
    writing = (async () => {
      while (pending !== null) {
        const snapshot = pending;
        pending = null;
        try {
          const write = async () => {
            const merged = new Map<string, DraftRecord>();
            if (locks && !snapshot.reset) {
              const stored = await readEnvelope();
              for (const row of stored?.records ?? []) merged.set(row.identity, row);
            }
            for (const identity of snapshot.removed) merged.delete(identity);
            for (const row of snapshot.rows) {
              const stored = merged.get(row.identity);
              if (!stored || stored.updatedAt <= row.updatedAt) merged.set(row.identity, row);
            }
            for (const [identity, row] of merged) {
              const host = snapshot.hosts.get(row.serverId);
              if (
                snapshot.retired.has(row.serverId) ||
                (host && (row.scope !== host.scope || !host.identities.has(identity)))
              )
                merged.delete(identity);
            }
            // Apply the same bounds after merging another window's checkpoint.
            const own = records;
            records = merged;
            prune();
            const raw = JSON.stringify({ version: 1, records: [...records.values()] });
            records = own;
            await storage.setItem(PENDING_DRAFT_KEY, raw);
          };
          if (locks) await locks.request(`amble-pending-drafts:${PENDING_DRAFT_KEY}`, write);
          else await write();
          storageFailed = false;
        } catch {
          storageFailed = true;
        }
        if (disposed) continue;
        for (const [identity, entry] of bindings) {
          if (!canPersist(entry.binding.permission)) continue;
          const state = entry.binding.model.getState();
          const hasAnswer =
            Object.values(state.otherTexts).some(Boolean) ||
            Object.values(state.selections).some((values) => values.size > 0);
          let persistence: "memory" | "saved" | "unavailable" = "memory";
          if (hasAnswer && state.response !== "awaiting-host")
            persistence = storageFailed || !records.has(identity) ? "unavailable" : "saved";
          if (state.persistence !== persistence) entry.binding.model.update({ persistence });
        }
      }
    })().finally(() => {
      writing = null;
      if (pending !== null) checkpoint();
    });
  }
  function save(identity: string): void {
    const entry = bindings.get(identity);
    if (!entry || paused.has(entry.binding.serverId) || !hydrated || disposed) return;
    if (readFailed) {
      entry.binding.model.update({ persistence: "unavailable" });
      return;
    }
    const { binding } = entry;
    const state = binding.model.getState();
    entry.savedRevision = binding.model.getEditRevision();
    const hasAnswer =
      Object.values(state.otherTexts).some(Boolean) ||
      Object.values(state.selections).some((values) => values.size > 0);
    const draft = draftSchema.safeParse(encodeDraft(state));
    if (
      canPersist(binding.permission) &&
      hasAnswer &&
      draft.success &&
      state.response !== "awaiting-host"
    ) {
      records.set(identity, {
        identity,
        serverId: binding.serverId,
        scope: pendingDraftHash(binding.scope),
        updatedAt: now(),
        draft: draft.data,
      });
    } else records.delete(identity);
    checkpoint();
  }
  function restore(identity: string): void {
    const entry = bindings.get(identity);
    if (!entry || paused.has(entry.binding.serverId)) return;
    if (entry.restored) return;
    entry.restored = true;
    const { binding, revision } = entry;
    const record = records.get(identity);
    if (
      !record ||
      record.updatedAt <= now() - PENDING_DRAFT_TTL_MS ||
      record.updatedAt > now() ||
      record.scope !== pendingDraftHash(binding.scope) ||
      !canPersist(binding.permission)
    )
      return;
    const draft = decodeDraft(record, binding.permission);
    if (draft) binding.model.restoreDraft(draft, revision);
  }
  function readEnvelope(readGeneration?: number) {
    return readValidatedJson(
      {
        getItem: async (key) => {
          const raw = await storage.getItem(key);
          if (readGeneration !== undefined && (disposed || readGeneration !== epoch)) return null;
          if (raw !== null && raw.length * 3 > PENDING_DRAFT_MAX_BYTES) {
            await storage.removeItem(key);
            return null;
          }
          return raw;
        },
        removeItem: (key) => storage.removeItem(key),
      },
      PENDING_DRAFT_KEY,
      envelopeSchema,
    );
  }
  const readEpoch = epoch;
  const initialRead = async (): Promise<z.infer<typeof envelopeSchema> | null> => {
    let envelope: z.infer<typeof envelopeSchema> | null = null;
    const read = async () => {
      envelope = await readEnvelope(readEpoch);
    };
    if (locks) await locks.request(`amble-pending-drafts:${PENDING_DRAFT_KEY}`, read);
    else await read();
    return envelope;
  };
  const ready = initialRead()
    .then((envelope) => {
      if (disposed || epoch !== readEpoch) return undefined;
      const retained = envelope?.records.filter((row) => !retiredHosts.has(row.serverId)) ?? [];
      records = new Map(retained.map((row) => [row.identity, row]));
      prune();
      previousRows = new Set(records.keys());
      // Initial empty cached lists are not authoritative. Only reconciled hosts
      // may retire records, and only live bindings can restore them.
      for (const [host, scope] of scopes) retireUnmatched(host, scope);
      for (const identity of bindings.keys()) restore(identity);
      hydrated = true;
      for (const [identity, entry] of bindings) {
        if (entry.binding.model.getEditRevision() > 0) save(identity);
      }
      checkpoint();
      return undefined;
    })
    .catch(() => {
      if (disposed || epoch !== readEpoch) return;
      hydrated = true;
      storageFailed = true;
      readFailed = true;
      for (const entry of bindings.values())
        if (canPersist(entry.binding.permission))
          entry.binding.model.update({ persistence: "unavailable" });
    });

  function retireUnmatched(serverId: string, scope: string): void {
    for (const [identity, row] of records) {
      if (row.serverId !== serverId) continue;
      if (row.scope !== pendingDraftHash(scope) || !bindings.has(identity))
        records.delete(identity);
    }
  }
  async function drainWrites(): Promise<void> {
    let current = writing;
    while (current) {
      await current;
      current = writing;
    }
  }
  return {
    ready,
    /** Caller must supply the complete live hydrated canonical host snapshot. */
    reconcile(serverId: string, scope: string, current: readonly PendingDraftBinding[]): void {
      if (disposed) return;
      paused.delete(serverId);
      retiredHosts.delete(serverId);
      scopes.set(serverId, scope);
      const identities = new Set(
        current.map((entry) => pendingDraftHash(pendingInputIdentity(serverId, entry.permission))),
      );
      for (const [identity, entry] of bindings) {
        if (entry.binding.serverId !== serverId) continue;
        const currentBinding = current.find((candidate) => candidate.model === entry.binding.model);
        if (identities.has(identity) && entry.binding.scope === scope && currentBinding) continue;
        entry.unsubscribe();
        bindings.delete(identity);
      }
      for (const binding of current) {
        const identity = pendingDraftHash(pendingInputIdentity(serverId, binding.permission));
        if (!bindings.has(identity)) {
          const revision = binding.model.getEditRevision();
          let lastRevision = revision;
          let lastResponse = binding.model.getState().response;
          const unsubscribe = binding.model.subscribe(() => {
            const nextRevision = binding.model.getEditRevision();
            const nextResponse = binding.model.getState().response;
            if (nextRevision === lastRevision && nextResponse === lastResponse) return;
            lastRevision = nextRevision;
            lastResponse = nextResponse;
            save(identity);
          });
          bindings.set(identity, {
            binding,
            revision,
            savedRevision: 0,
            restored: false,
            unsubscribe,
          });
        }
        if (hydrated) {
          restore(identity);
          if (binding.model.getEditRevision() !== bindings.get(identity)!.savedRevision)
            save(identity);
        }
      }
      if (hydrated) {
        retireUnmatched(serverId, scope);
        checkpoint();
      }
    },
    pause(serverId: string): void {
      paused.add(serverId);
      scopes.delete(serverId);
    },
    retireHost(serverId: string): void {
      scopes.delete(serverId);
      paused.delete(serverId);
      retiredHosts.add(serverId);
      for (const [identity, entry] of bindings) {
        if (entry.binding.serverId !== serverId) continue;
        entry.unsubscribe();
        bindings.delete(identity);
      }
      for (const [identity, row] of records)
        if (row.serverId === serverId) records.delete(identity);
      // A late startup read must not resurrect a removed host.
      checkpoint();
    },
    clear(): void {
      epoch++;
      hydrated = true;
      readFailed = false;
      for (const entry of bindings.values()) entry.unsubscribe();
      bindings.clear();
      records.clear();
      scopes.clear();
      paused.clear();
      checkpoint(true);
    },
    async flush(): Promise<void> {
      await ready;
      await drainWrites();
      if (storageFailed) throw new Error("PENDING_ANSWER_STORAGE_FAILED");
    },
    dispose(): Promise<void> {
      disposed = true;
      for (const entry of bindings.values()) entry.unsubscribe();
      bindings.clear();
      // Do not wait for an abandoned startup read. Drain only checkpoints that
      // were already admitted, before a new session reader can take ownership.
      return drainWrites();
    },
  };
}
