import { createHash } from "node:crypto";
import {
  ShadowChainEntrySchema,
  ShadowAnchorSchema,
  type ShadowAnchor,
  type ShadowChainEntry,
  type ShadowIntegrity,
  type ShadowLogRecord,
} from "./contracts.js";

/** The `prev` of the first entry. */
export const SHADOW_GENESIS = "0".repeat(64);
const DOMAIN = "amble-autoreview-shadow-v1";

/** Fixed key order, so the same record always hashes the same. */
export function canonicalRecord(record: ShadowLogRecord): string {
  if ("type" in record)
    return JSON.stringify([
      record.type,
      record.seq,
      record.at,
      record.botId,
      record.event,
      record.kind,
      record.digest,
      record.policyRevision,
      record.hostHash,
    ]);
  return JSON.stringify([
    record.seq,
    record.at,
    record.botId,
    record.actor,
    record.kind,
    record.verdict,
    record.decidedBy,
    record.ruleIndex,
    record.policyRevision,
    record.hostHash,
  ]);
}

export function hashRecord(prev: string, record: ShadowLogRecord): string {
  return createHash("sha256")
    .update(`${DOMAIN}\n${prev}\n${canonicalRecord(record)}`)
    .digest("hex");
}

export function makeEntry(prev: string, record: ShadowLogRecord): ShadowChainEntry {
  return { record, prev, hash: hashRecord(prev, record) };
}

/** Parse the log text. A final line with no newline is a torn write and is reported, not an entry. */
export function parseLog(text: string): { entries: unknown[]; tornTail: boolean } | null {
  if (text.length === 0) return { entries: [], tornTail: false };
  const tornTail = !text.endsWith("\n");
  const lines = text.split("\n");
  lines.pop(); // the empty string after the last newline, or the torn partial line
  const entries: unknown[] = [];
  for (const line of lines) {
    try {
      entries.push(JSON.parse(line));
    } catch {
      return null;
    }
  }
  return { entries, tornTail };
}

/**
 * Check the whole chain, then the anchor. Detects: an edited entry (hash), a deleted entry (sequence gap
 * or broken link), a reordered or duplicated entry (sequence goes back), and a shortened log when the
 * anchor is intact (`truncated`). It cannot detect a rewrite that recomputes every later hash AND the
 * anchor, nor deletion of the whole directory: someone who can write both files can forge both.
 */
export function verifyChain(
  rawEntries: readonly unknown[],
  rawAnchor: unknown | null,
): ShadowIntegrity {
  let prev = SHADOW_GENESIS;
  const hashes: string[] = [];
  for (let index = 0; index < rawEntries.length; index += 1) {
    const parsed = ShadowChainEntrySchema.safeParse(rawEntries[index]);
    if (!parsed.success) return { ok: false, code: "malformed", at: index + 1 };
    const entry = parsed.data;
    const expectedSeq = index + 1;
    if (hashRecord(entry.prev, entry.record) !== entry.hash)
      return { ok: false, code: "edited", at: expectedSeq };
    if (entry.record.seq > expectedSeq) {
      // A gap is a deletion unless the missing sequence number shows up later (then entries moved).
      const movedLater = rawEntries.some(
        (other) => (other as { record?: { seq?: unknown } } | null)?.record?.seq === expectedSeq,
      );
      return { ok: false, code: movedLater ? "reordered" : "deleted", at: expectedSeq };
    }
    if (entry.record.seq < expectedSeq) return { ok: false, code: "reordered", at: expectedSeq };
    if (entry.prev !== prev) return { ok: false, code: "reordered", at: expectedSeq };
    prev = entry.hash;
    hashes.push(entry.hash);
  }
  const count = rawEntries.length;
  if (rawAnchor === null) {
    return count === 0
      ? { ok: true, count: 0, head: SHADOW_GENESIS }
      : { ok: false, code: "anchor_missing", at: null };
  }
  const anchor = ShadowAnchorSchema.safeParse(rawAnchor);
  if (!anchor.success) return { ok: false, code: "anchor_invalid", at: null };
  return checkAnchor(anchor.data, hashes, count);
}

function checkAnchor(
  anchor: ShadowAnchor,
  hashes: readonly string[],
  count: number,
): ShadowIntegrity {
  // The anchor may lag by the entries appended after the last anchor write (a crash between the two
  // writes). It may never be ahead of the log, and the log must still hold its head at its position.
  if (anchor.count > count) return { ok: false, code: "truncated", at: count + 1 };
  const atAnchor = anchor.count === 0 ? SHADOW_GENESIS : hashes[anchor.count - 1];
  if (atAnchor !== anchor.hash) return { ok: false, code: "edited", at: anchor.count || null };
  return { ok: true, count, head: hashes[count - 1] ?? SHADOW_GENESIS };
}
