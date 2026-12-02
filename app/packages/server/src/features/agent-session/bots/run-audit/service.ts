import { randomUUID } from "node:crypto";
import { z } from "zod";
import { auditEntriesToCsv } from "./csv.js";
import {
  SONG_RUN_AUDIT_MAX_BYTES,
  SONG_RUN_AUDIT_MAX_ENTRIES,
  SONG_RUN_AUDIT_QUERY_MAX_LIMIT,
  SONG_RUN_INITIATOR_KINDS,
  SONG_RUN_UNATTENDED_KINDS,
  BotsRunAuditError,
  type BotsRunAuditAccess,
  type BotsRunAuditEntry,
  type BotsRunAuditPersistence,
  type BotsRunAuditQuery,
  type BotsRunAuditState,
  type BotsRunBinding,
} from "./contracts.js";
import { redactAuditText } from "./redact.js";

const KindSchema = z.enum(SONG_RUN_INITIATOR_KINDS);
const EntrySchema = z.object({
  seq: z.number().int().nonnegative(),
  runId: z.string(),
  phase: z.enum(["started", "failed"]),
  at: z.number(),
  botId: z.string(),
  initiator: z.object({ kind: KindSchema, sourceId: z.string().nullable() }),
  action: z.string(),
  secretRequested: z.boolean(),
  detail: z.string().nullable(),
});
const StateSchema = z.object({
  nextSeq: z.number().int().nonnegative(),
  entries: z.array(EntrySchema).max(SONG_RUN_AUDIT_MAX_ENTRIES),
});
const queryShape = {
  unattended: z.boolean().optional(),
  botId: z.string().min(1).max(200).optional(),
  kind: KindSchema.optional(),
  phase: z.enum(["started", "failed"]).optional(),
  since: z.number().optional(),
  until: z.number().optional(),
  /** Pagination: only rows older than this sequence number (the last `seq` of the prior page). */
  beforeSeq: z.number().int().nonnegative().optional(),
};
const QuerySchema = z
  .object({
    ...queryShape,
    limit: z.number().int().min(1).max(SONG_RUN_AUDIT_QUERY_MAX_LIMIT).optional(),
  })
  .strict();
/** Exports are capped at the store size, not the page size. */
const ExportQuerySchema = z
  .object({
    ...queryShape,
    limit: z.number().int().min(1).max(SONG_RUN_AUDIT_MAX_ENTRIES).optional(),
  })
  .strict();

function matchesQuery(e: BotsRunAuditEntry, q: BotsRunAuditQuery): boolean {
  const unattended = SONG_RUN_UNATTENDED_KINDS.includes(e.initiator.kind);
  if (q.unattended !== undefined && q.unattended !== unattended) return false;
  if (q.kind && e.initiator.kind !== q.kind) return false;
  if (q.botId && e.botId !== q.botId) return false;
  if (q.phase && e.phase !== q.phase) return false;
  if (q.since !== undefined && e.at < q.since) return false;
  if (q.until !== undefined && e.at > q.until) return false;
  return q.beforeSeq === undefined || e.seq < q.beforeSeq;
}

export interface BotsRunAuditOptions {
  now?: () => number;
  newRunId?: () => string;
}

/**
 * Host-owned run provenance. The initiator is supplied by host code in `startRun` and copied
 * from the stored start row on failure, so a bot can neither choose nor relabel it.
 */
export class BotsRunAuditService {
  private state: BotsRunAuditState | null = null;
  private tail: Promise<unknown> = Promise.resolve();
  private readonly now: () => number;
  private readonly newRunId: () => string;

  constructor(
    private readonly persistence: BotsRunAuditPersistence,
    options: BotsRunAuditOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.newRunId = options.newRunId ?? randomUUID;
  }

  /** Writes the start row durably; callers must not perform the action if this rejects. */
  startRun(binding: BotsRunBinding): Promise<string> {
    const kind = KindSchema.safeParse(binding.initiator?.kind);
    if (!kind.success || !binding.botId || !binding.action)
      return Promise.reject(new BotsRunAuditError("SONG_RUN_AUDIT_INVALID"));
    const runId = this.newRunId();
    const sourceId = binding.initiator.sourceId;
    return this.mutate((state) => {
      this.append(state, {
        runId,
        phase: "started",
        botId: redactAuditText(binding.botId),
        initiator: {
          kind: kind.data,
          sourceId: typeof sourceId === "string" ? redactAuditText(sourceId) : null,
        },
        action: redactAuditText(binding.action),
        secretRequested: binding.secretRequested === true,
        detail: null,
      });
    }).then(() => runId);
  }

  /** Second row for a failed action. Identity comes from the stored start row, never the caller. */
  failRun(runId: string, reason: unknown): Promise<void> {
    const detail = redactAuditText(reason instanceof Error ? reason.message : String(reason));
    return this.mutate((state) => {
      const started = state.entries.find((e) => e.runId === runId && e.phase === "started");
      if (!started) throw new BotsRunAuditError("SONG_RUN_AUDIT_INVALID");
      if (state.entries.some((e) => e.runId === runId && e.phase === "failed")) return;
      this.append(state, {
        runId,
        phase: "failed",
        botId: started.botId,
        initiator: { ...started.initiator },
        action: started.action,
        secretRequested: started.secretRequested,
        detail,
      });
    });
  }

  /** Records start, runs the action, and records a failure row before rethrowing. */
  async runAudited<T>(binding: BotsRunBinding, action: (runId: string) => Promise<T>): Promise<T> {
    const runId = await this.startRun(binding);
    try {
      return await action(runId);
    } catch (error) {
      await this.failRun(runId, error).catch(() => undefined);
      throw error;
    }
  }

  /**
   * Host-internal read (not an owner RPC): the newest start row for one bot whose action is in
   * `actions`. The audit, not any model-supplied value, is the record of who started a run. An
   * unreadable store answers null so the caller fails closed.
   */
  async latestStart(botId: string, actions: readonly string[]): Promise<BotsRunAuditEntry | null> {
    try {
      const state = await this.load();
      const bot = redactAuditText(botId);
      for (let i = state.entries.length - 1; i >= 0; i -= 1) {
        const entry = state.entries[i];
        if (entry.phase === "started" && entry.botId === bot && actions.includes(entry.action))
          return { ...entry, initiator: { ...entry.initiator } };
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Owner authority is checked before the request is parsed. Newest entries first. */
  async query(access: BotsRunAuditAccess, input: unknown): Promise<BotsRunAuditEntry[]> {
    this.assertOwner(access);
    const parsed = QuerySchema.safeParse(input ?? {});
    if (!parsed.success) throw new BotsRunAuditError("SONG_RUN_AUDIT_INVALID");
    const state = await this.load();
    return this.filter(state.entries, parsed.data);
  }

  /** At most `SONG_RUN_AUDIT_MAX_ENTRIES` rows. The caller audits the export itself. */
  async exportEntries(access: BotsRunAuditAccess, input: unknown): Promise<BotsRunAuditEntry[]> {
    this.assertOwner(access);
    const parsed = ExportQuerySchema.safeParse(input ?? {});
    if (!parsed.success) throw new BotsRunAuditError("SONG_RUN_AUDIT_INVALID");
    const state = await this.load();
    return this.filter(state.entries, parsed.data, parsed.data.limit ?? SONG_RUN_AUDIT_MAX_ENTRIES);
  }

  async exportCsv(access: BotsRunAuditAccess, input: unknown): Promise<string> {
    return auditEntriesToCsv(await this.exportEntries(access, input));
  }

  private assertOwner(access: BotsRunAuditAccess): void {
    if (!access.ownerAllowed()) throw new BotsRunAuditError("SONG_RUN_AUDIT_DENIED");
  }

  private filter(
    entries: readonly BotsRunAuditEntry[],
    q: BotsRunAuditQuery,
    defaultLimit = SONG_RUN_AUDIT_QUERY_MAX_LIMIT,
  ): BotsRunAuditEntry[] {
    const limit = q.limit ?? defaultLimit;
    const out: BotsRunAuditEntry[] = [];
    for (let i = entries.length - 1; i >= 0 && out.length < limit; i -= 1) {
      if (matchesQuery(entries[i], q)) out.push(entries[i]);
    }
    return out;
  }

  private append(state: BotsRunAuditState, row: Omit<BotsRunAuditEntry, "seq" | "at">): void {
    state.entries.push({ ...row, seq: state.nextSeq, at: this.now() });
    state.nextSeq += 1;
    while (state.entries.length > SONG_RUN_AUDIT_MAX_ENTRIES) state.entries.shift();
    // Oldest rows are dropped first so a byte-bounded file keeps accepting new records.
    while (
      state.entries.length > 1 &&
      Buffer.byteLength(JSON.stringify(state)) > SONG_RUN_AUDIT_MAX_BYTES
    )
      state.entries.shift();
  }

  private async load(): Promise<BotsRunAuditState> {
    if (this.state) return this.state;
    const raw = await this.persistence.load();
    if (raw === null) {
      this.state = { nextSeq: 0, entries: [] };
      return this.state;
    }
    const parsed = StateSchema.safeParse(raw);
    // Corrupt data is never overwritten by an empty generation.
    if (!parsed.success) throw new BotsRunAuditError("SONG_RUN_AUDIT_UNAVAILABLE");
    this.state = parsed.data;
    return this.state;
  }

  /** Serialized copy-on-write: memory changes only after the atomic file write succeeds. */
  private mutate(change: (draft: BotsRunAuditState) => void): Promise<void> {
    const run = this.tail.then(() => this.apply(change));
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async apply(change: (draft: BotsRunAuditState) => void): Promise<void> {
    const current = await this.load();
    const draft: BotsRunAuditState = { nextSeq: current.nextSeq, entries: [...current.entries] };
    change(draft);
    await this.persistence.save(draft);
    this.state = draft;
  }
}
