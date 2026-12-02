import * as fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";

/** Caller must derive this from the freshly authorized persisted record. */
export interface AgentHistoryCacheIdentity {
  provider: string;
  nativeHandle: string;
  providerHome: string | null;
  workspaceId: string | null;
  projectId: string | null;
  cwd: string;
}
export interface AgentHistoryCacheOptions {
  directory: string;
  now?: () => number;
  filesystem?: Pick<
    typeof fs,
    | "mkdir"
    | "chmod"
    | "readdir"
    | "lstat"
    | "readFile"
    | "writeFile"
    | "rename"
    | "unlink"
    | "utimes"
  >;
  maxBytes?: number;
  maxEntryBytes?: number;
  maxItems?: number;
  ttlMs?: number;
}
export interface AgentHistoryCache {
  /** Valid only until this agent is invalidated/deleted or this cache is disposed. */
  capture(agentId: string): () => boolean;
  read(
    agentId: string,
    identity: AgentHistoryCacheIdentity,
  ): Promise<{ snapshot: AgentTimelineFetchResult; cachedAt: string } | null>;
  put(
    agentId: string,
    identity: AgentHistoryCacheIdentity,
    snapshot: AgentTimelineFetchResult,
  ): Promise<void>;
  delete(agentId: string): Promise<void>;
  prune(): Promise<void>;
  flush(): Promise<void>;
  dispose(): Promise<void>;
}

const seq = z.number().int().nonnegative();
const cachedToolFailure = "Tool failed. Refresh history for details.";
const cachedTool = z.object({
  type: z.literal("tool_call"),
  callId: z.string(),
  name: z.string(),
  detail: z.object({ type: z.literal("plain_text"), label: z.string() }),
});
const item = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("user_message"),
    text: z.string(),
    messageId: z.string().optional(),
    clientMessageId: z.string().optional(),
    removedAttachmentCount: seq.optional(),
    taskMode: z.enum(["agent", "plan", "debug", "multitask", "ask"]).optional(),
  }),
  z.object({
    type: z.literal("assistant_message"),
    text: z.string(),
    messageId: z.string().optional(),
  }),
  z.object({ type: z.literal("reasoning"), text: z.string() }),
  z.object({ type: z.literal("error"), message: z.string() }),
  z.object({
    type: z.literal("notification"),
    message: z.string(),
    level: z.enum(["info", "warning", "error"]),
  }),
  z.discriminatedUnion("status", [
    cachedTool.extend({
      status: z.enum(["running", "completed", "canceled"]),
      error: z.null(),
    }),
    cachedTool.extend({
      status: z.literal("failed"),
      // Version 1 snapshots written before this fix used null for failed tools.
      // Repair that placeholder on read without restoring private provider errors.
      error: z
        .literal(cachedToolFailure)
        .nullable()
        .transform(() => cachedToolFailure),
    }),
  ]),
  z.object({ type: z.literal("compaction"), status: z.enum(["loading", "completed"]) }),
]);
const snapshotSchema = z.object({
  epoch: z.string(),
  direction: z.literal("tail"),
  reset: z.boolean(),
  staleCursor: z.boolean(),
  gap: z.boolean(),
  window: z.object({ minSeq: seq, maxSeq: seq, nextSeq: seq }),
  hasOlder: z.boolean(),
  hasNewer: z.boolean(),
  startSeq: seq.nullable(),
  endSeq: seq.nullable(),
  rows: z.array(
    z.object({
      seq,
      timestamp: z.string(),
      item,
      turnId: z.string().optional(),
      providerMessageId: z.string().optional(),
      seqStart: seq,
      seqEnd: seq,
      sourceSeqRanges: z.array(z.object({ startSeq: seq, endSeq: seq })),
      collapsed: z.array(
        z.enum(["assistant_merge", "reasoning_merge", "tool_lifecycle", "identity"]),
      ),
    }),
  ),
});
const envelopeSchema = z.object({
  version: z.literal(1),
  identity: z.string().regex(/^[a-f0-9]{64}$/),
  savedAt: z.number().finite(),
  snapshot: snapshotSchema,
});
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
function identityKey(identity: AgentHistoryCacheIdentity): string {
  if (
    !identity.provider ||
    !identity.nativeHandle ||
    !identity.cwd ||
    [identity.providerHome, identity.workspaceId, identity.projectId].some(
      (value) => value !== null && typeof value !== "string",
    )
  )
    throw new Error("AGENT_HISTORY_CACHE_IDENTITY_INVALID");
  return hash(
    JSON.stringify([
      identity.provider,
      identity.nativeHandle,
      identity.providerHome,
      identity.workspaceId,
      identity.projectId,
      identity.cwd,
    ]),
  );
}

/** Disposable private store; never reads or removes provider transcript paths. */
export function createAgentHistoryCache(options: AgentHistoryCacheOptions): AgentHistoryCache {
  const io = options.filesystem ?? fs;
  const now = options.now ?? Date.now;
  const maxBytes = options.maxBytes ?? 32 * 1024 * 1024;
  const maxEntryBytes = Math.min(options.maxEntryBytes ?? 512 * 1024, maxBytes);
  const maxItems = options.maxItems ?? 200;
  const ttlMs = options.ttlMs ?? 7 * 24 * 60 * 60 * 1000;
  if (
    ![maxBytes, maxEntryBytes, maxItems, ttlMs].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    )
  )
    throw new Error("AGENT_HISTORY_CACHE_LIMIT_INVALID");
  const directory = path.resolve(options.directory);
  const generations = new Map<string, number>();
  const invalidated = new Set<string>();
  const tombstones = new Set<string>();
  const entries = new Map<string, { bytes: number; accessed: number; savedAt: number }>();
  let queue: Promise<void> = Promise.resolve();
  let closed = false;
  const file = (key: string) => path.join(directory, `${key}.json`);
  const tombstoneFile = (key: string) => path.join(directory, `${key}.deleted`);
  const remove = async (target: string) => {
    try {
      await io.unlink(target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  };
  const decode = async (target: string) => {
    const stat = await io.lstat(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxEntryBytes) return null;
    const parsed = envelopeSchema.safeParse(JSON.parse(await io.readFile(target, "utf8")));
    if (
      !parsed.success ||
      parsed.data.savedAt > now() ||
      now() - parsed.data.savedAt >= ttlMs ||
      parsed.data.snapshot.rows.length > maxItems
    )
      return null;
    return { envelope: parsed.data, bytes: stat.size, accessed: stat.mtimeMs };
  };
  const persistInvalidation = async (key: string) => {
    try {
      await io.writeFile(tombstoneFile(key), "", { mode: 0o600, flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    tombstones.add(key);
  };
  const clearTombstone = async (key: string) => {
    await remove(tombstoneFile(key));
    tombstones.delete(key);
  };
  const removeInvalidated = async (key: string) => {
    await remove(file(key));
    entries.delete(key);
    await clearTombstone(key);
  };
  const cleanInvalidated = async () => {
    let failure: unknown;
    for (const key of tombstones) {
      try {
        await removeInvalidated(key);
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure) throw failure;
  };
  const evict = async (replacementKey?: string) => {
    for (const [key, entry] of entries) {
      if (tombstones.has(key) && key !== replacementKey) continue;
      if (now() - entry.savedAt >= ttlMs) {
        await remove(file(key));
        entries.delete(key);
      }
    }
    let bytes = [...entries.values()].reduce((sum, entry) => sum + entry.bytes, 0);
    for (const [key, entry] of [...entries].sort((a, b) => a[1].accessed - b[1].accessed)) {
      if (bytes <= maxBytes) break;
      if (tombstones.has(key) && key !== replacementKey) continue;
      await remove(file(key));
      entries.delete(key);
      bytes -= entry.bytes;
    }
    if (bytes > maxBytes) throw new Error("AGENT_HISTORY_CACHE_LIMIT_UNAVAILABLE");
  };
  const trackInvalidated = async (key: string) => {
    try {
      const stat = await io.lstat(file(key));
      entries.set(key, { bytes: stat.size, accessed: stat.mtimeMs, savedAt: now() });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  };
  const initialize = async () => {
    await io.mkdir(directory, { recursive: true, mode: 0o700 });
    if ((await io.lstat(directory)).isSymbolicLink())
      throw new Error("AGENT_HISTORY_CACHE_DIRECTORY_INVALID");
    await io.chmod(directory, 0o700);
    const names = await io.readdir(directory);
    // A marker's presence blocks admission; never read or follow its contents.
    for (const name of names) {
      if (!/^[a-f0-9]{64}\.deleted$/.test(name)) continue;
      const key = name.slice(0, -8);
      invalidated.add(key);
      tombstones.add(key);
      await trackInvalidated(key);
    }
    for (const name of names) {
      if (/^[a-f0-9]{64}\.[a-f0-9-]+\.tmp$/.test(name)) {
        await remove(path.join(directory, name));
        continue;
      }
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const key = name.slice(0, -5);
      if (tombstones.has(key)) continue;
      let decoded = null;
      try {
        decoded = await decode(file(key));
      } catch {
        /* Corrupt disposable data is a miss. */
      }
      if (!decoded) await remove(file(key));
      else
        entries.set(key, {
          bytes: decoded.bytes,
          accessed: decoded.accessed,
          savedAt: decoded.envelope.savedAt,
        });
    }
    try {
      await cleanInvalidated();
    } catch {
      // Keep failed cleanup blocked. Explicit prune/delete still reports I/O faults.
    }
    await evict();
  };
  let ready: Promise<void> | undefined;
  function enqueue<T>(action: () => Promise<T>): Promise<T> {
    if (closed) return Promise.reject(new Error("AGENT_HISTORY_CACHE_DISPOSED"));
    const result = queue.then(async () => {
      await (ready ??= initialize());
      return action();
    });
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  const keyFor = (agentId: string) => {
    if (!agentId) throw new Error("AGENT_HISTORY_CACHE_AGENT_INVALID");
    return hash(agentId);
  };
  return {
    capture(agentId) {
      const key = keyFor(agentId);
      const generation = generations.get(key) ?? 0;
      return () => !closed && generation === (generations.get(key) ?? 0);
    },
    read(agentId, identity) {
      const key = keyFor(agentId);
      const binding = identityKey(identity);
      const generation = generations.get(key) ?? 0;
      return enqueue(async () => {
        if (invalidated.has(key)) return null;
        let decoded = null;
        try {
          decoded = await decode(file(key));
        } catch {
          /* Unavailable cache is a miss. */
        }
        if (!decoded || decoded.envelope.identity !== binding) {
          await remove(file(key));
          entries.delete(key);
          return null;
        }
        if (closed || generation !== (generations.get(key) ?? 0)) return null;
        const accessed = now();
        await io.utimes(file(key), new Date(accessed), new Date(accessed));
        if (closed || generation !== (generations.get(key) ?? 0)) return null;
        entries.set(key, { bytes: decoded.bytes, accessed, savedAt: decoded.envelope.savedAt });
        return {
          snapshot: decoded.envelope.snapshot as AgentTimelineFetchResult,
          cachedAt: new Date(decoded.envelope.savedAt).toISOString(),
        };
      });
    },
    put(agentId, identity, snapshot) {
      const key = keyFor(agentId);
      const binding = identityKey(identity);
      const generation = generations.get(key) ?? 0;
      // Copy synchronously so caller mutation cannot change a queued snapshot.
      const rows = snapshot.rows.slice(-maxItems).map((row) => {
        const source = row.item;
        let projected: unknown = source;
        if (source.type === "tool_call")
          projected = {
            type: source.type,
            callId: source.callId,
            name: source.name,
            status: source.status,
            error: source.status === "failed" ? cachedToolFailure : null,
            detail: { type: "plain_text", label: source.name },
          };
        else if (source.type === "plugin" || source.type === "todo")
          projected = {
            type: "notification",
            level: "info",
            message: "Additional history content is updating.",
          };
        else if (source.type === "user_message")
          projected = {
            ...source,
            removedAttachmentCount:
              (source.removedAttachmentCount ?? 0) +
              (source.images?.length ?? 0) +
              (source.attachments?.length ?? 0),
          };
        return {
          seq: row.seq,
          timestamp: row.timestamp,
          turnId: row.turnId,
          providerMessageId: row.providerMessageId,
          seqStart: row.seqStart,
          seqEnd: row.seqEnd,
          sourceSeqRanges: row.sourceSeqRanges,
          collapsed: row.collapsed,
          item: projected,
        };
      });
      const bounded = snapshotSchema.parse({ ...snapshot, rows });
      bounded.hasOlder ||= snapshot.rows.length > rows.length;
      const savedAt = now();
      let serialized = "";
      while (true) {
        bounded.startSeq = bounded.rows[0]?.seqStart ?? null;
        bounded.endSeq = bounded.rows.at(-1)?.seqEnd ?? null;
        serialized = JSON.stringify({ version: 1, identity: binding, savedAt, snapshot: bounded });
        if (Buffer.byteLength(serialized) <= maxEntryBytes || bounded.rows.length === 0) break;
        bounded.rows.shift();
        bounded.hasOlder = true;
      }
      return enqueue(async () => {
        if (closed || generation !== (generations.get(key) ?? 0)) return;
        if (
          Buffer.byteLength(serialized) > maxEntryBytes ||
          (!bounded.rows.length && snapshot.rows.length)
        ) {
          await remove(file(key));
          entries.delete(key);
          return;
        }
        const temporary = path.join(directory, `${key}.${randomUUID()}.tmp`);
        try {
          await io.writeFile(temporary, serialized, { mode: 0o600, flag: "wx" });
          if (closed || generation !== (generations.get(key) ?? 0)) return;
          await io.rename(temporary, file(key));
          entries.set(key, { bytes: Buffer.byteLength(serialized), accessed: now(), savedAt });
          await io.utimes(file(key), new Date(now()), new Date(now()));
          if (closed || generation !== (generations.get(key) ?? 0)) {
            await remove(file(key));
            entries.delete(key);
            return;
          }
        } finally {
          await remove(temporary);
        }
        await evict(key);
        if (closed || generation !== (generations.get(key) ?? 0) || !entries.has(key)) return;
        await clearTombstone(key);
        if (!closed && generation === (generations.get(key) ?? 0)) invalidated.delete(key);
      });
    },
    delete(agentId) {
      const key = keyFor(agentId);
      generations.set(key, (generations.get(key) ?? 0) + 1);
      invalidated.add(key);
      return enqueue(async () => {
        // Persist before unlink so a failed cleanup remains a miss after restart.
        await persistInvalidation(key);
        await removeInvalidated(key);
      });
    },
    prune() {
      return enqueue(async () => {
        await cleanInvalidated();
        await evict();
      });
    },
    flush() {
      return queue;
    },
    async dispose() {
      closed = true;
      await queue;
    },
  };
}
