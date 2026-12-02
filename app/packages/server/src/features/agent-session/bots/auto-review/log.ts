import { createHash, randomUUID } from "node:crypto";
import { appendFile, lstat, mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  REVIEW_MAX_LOG_BYTES,
  REVIEW_MAX_LINE_BYTES,
  REVIEW_MAX_LOG_ENTRIES,
  ReviewAnchorSchema,
  ReviewChainEntrySchema,
  ReviewRecordSchema,
  type ReviewAnchor,
  type ReviewChainEntry,
  type ReviewIntegrity,
  type ReviewRecord,
  type ReviewRecordDraft,
} from "./contracts.js";

export const REVIEW_GENESIS = "0".repeat(64);
const DOMAIN = "amble-autoreview-v1";

/** Fixed key order, so the same record always hashes the same. */
function canonicalRecord(record: ReviewRecord): string {
  return JSON.stringify([
    record.seq,
    record.at,
    record.botId,
    record.surface,
    record.event,
    record.kind,
    record.digest,
    record.provider,
    record.model,
    record.guidanceRevision,
    record.reason,
    record.summary,
    record.request,
    record.ownerAnswer,
  ]);
}

function hashRecord(prev: string, record: ReviewRecord): string {
  return createHash("sha256")
    .update(`${DOMAIN}\n${prev}\n${canonicalRecord(record)}`)
    .digest("hex");
}

function makeEntry(prev: string, record: ReviewRecord): ReviewChainEntry {
  return { record, prev, hash: hashRecord(prev, record) };
}

/** A final line with no newline is a torn write and is reported, not an entry. */
function parseLog(text: string): { entries: unknown[]; tornTail: boolean } | null {
  if (text.length === 0) return { entries: [], tornTail: false };
  const tornTail = !text.endsWith("\n");
  const lines = text.split("\n");
  lines.pop();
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
 * Check the whole chain, then the anchor. Detects an edit, deletion, reorder, duplication and (while
 * the anchor survives) truncation. A writer with the host account can recompute both files; this is
 * tamper evidence, not a signature.
 */
function verifyChain(rawEntries: readonly unknown[], rawAnchor: unknown | null): ReviewIntegrity {
  let prev = REVIEW_GENESIS;
  const hashes: string[] = [];
  for (let index = 0; index < rawEntries.length; index += 1) {
    const parsed = ReviewChainEntrySchema.safeParse(rawEntries[index]);
    if (!parsed.success) return { ok: false, code: "malformed", at: index + 1 };
    const entry = parsed.data;
    const expectedSeq = index + 1;
    if (hashRecord(entry.prev, entry.record) !== entry.hash)
      return { ok: false, code: "edited", at: expectedSeq };
    if (entry.record.seq > expectedSeq) {
      const movedLater = rawEntries.some(
        (other) => (other as { record?: { seq?: unknown } } | null)?.record?.seq === expectedSeq,
      );
      return { ok: false, code: movedLater ? "reordered" : "deleted", at: expectedSeq };
    }
    if (entry.record.seq < expectedSeq || entry.prev !== prev)
      return { ok: false, code: "reordered", at: expectedSeq };
    prev = entry.hash;
    hashes.push(entry.hash);
  }
  const count = rawEntries.length;
  if (rawAnchor === null) {
    return count === 0
      ? { ok: true, count: 0, head: REVIEW_GENESIS }
      : { ok: false, code: "anchor_missing", at: null };
  }
  const anchor = ReviewAnchorSchema.safeParse(rawAnchor);
  if (!anchor.success) return { ok: false, code: "anchor_invalid", at: null };
  return checkAnchor(anchor.data, hashes, count);
}

function checkAnchor(
  anchor: ReviewAnchor,
  hashes: readonly string[],
  count: number,
): ReviewIntegrity {
  if (anchor.count > count) return { ok: false, code: "truncated", at: count + 1 };
  const atAnchor = anchor.count === 0 ? REVIEW_GENESIS : hashes[anchor.count - 1];
  if (atAnchor !== anchor.hash) return { ok: false, code: "edited", at: anchor.count || null };
  return { ok: true, count, head: hashes[count - 1] ?? REVIEW_GENESIS };
}

export interface ReviewLogSnapshot {
  integrity: ReviewIntegrity;
  records: ReviewRecord[];
  tornTail: boolean;
}

export type ReviewAppendOutcome =
  | { status: "appended"; record: ReviewRecord }
  | { status: "full" | "broken" | "failed" };

/**
 * Append-only, hash-chained decision log beside the setting: `decisions.log` and `head.json` in the
 * auto-review directory. Nothing rewrites or removes an entry. An entry is written before the action
 * it allows or denies; a failed write means the action asks.
 */
export class FileReviewLog {
  private tail: Promise<unknown> = Promise.resolve();
  private head = { count: 0, hash: REVIEW_GENESIS, bytes: 0 };
  private opened: { integrity: ReviewIntegrity } | null = null;
  constructor(private readonly directory: string) {}

  private get logFile() {
    return path.join(this.directory, "decisions.log");
  }
  private get anchorFile() {
    return path.join(this.directory, "head.json");
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private async load(repairTorn: boolean): Promise<ReviewLogSnapshot & { bytes: number }> {
    const empty = (integrity: ReviewIntegrity) => ({
      integrity,
      records: [] as ReviewRecord[],
      tornTail: false,
      bytes: 0,
    });
    let buffer: Buffer;
    try {
      const stat = await lstat(this.logFile);
      if (!stat.isFile() || stat.isSymbolicLink())
        return empty({ ok: false, code: "unreadable", at: null });
      if (stat.size > REVIEW_MAX_LOG_BYTES + REVIEW_MAX_LINE_BYTES)
        return empty({ ok: false, code: "oversized", at: null });
      buffer = await readFile(this.logFile);
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT")
        return empty({ ok: false, code: "unreadable", at: null });
      buffer = Buffer.alloc(0);
    }
    const anchor = await this.readAnchor();
    if (anchor === "unreadable") return empty({ ok: false, code: "anchor_invalid", at: null });
    const parsed = parseLog(buffer.toString("utf8"));
    if (!parsed) return empty({ ok: false, code: "malformed", at: null });
    const integrity = verifyChain(parsed.entries, anchor);
    const records = integrity.ok
      ? parsed.entries.map((entry) => ReviewChainEntrySchema.parse(entry).record)
      : [];
    let bytes = buffer.length;
    if (integrity.ok && parsed.tornTail && repairTorn) {
      const keep = buffer.lastIndexOf(0x0a) + 1;
      const handle = await open(this.logFile, "r+");
      try {
        await handle.truncate(keep);
      } finally {
        await handle.close();
      }
      bytes = keep;
    }
    return { integrity, records, tornTail: parsed.tornTail, bytes };
  }

  private async readAnchor(): Promise<unknown | null | "unreadable"> {
    try {
      const stat = await lstat(this.anchorFile);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024) return "unreadable";
      return JSON.parse(await readFile(this.anchorFile, "utf8")) as unknown;
    } catch (error) {
      return (error as NodeJS.ErrnoException)?.code === "ENOENT" ? null : "unreadable";
    }
  }

  snapshot(): Promise<ReviewLogSnapshot> {
    return this.serial(async () => {
      const { integrity, records, tornTail } = await this.load(false);
      return { integrity, records, tornTail };
    });
  }

  append(draft: ReviewRecordDraft): Promise<ReviewAppendOutcome> {
    return this.serial(async () => {
      if (!this.opened) {
        const loaded = await this.load(true);
        if (loaded.integrity.ok)
          this.head = {
            count: loaded.integrity.count,
            hash: loaded.integrity.head,
            bytes: loaded.bytes,
          };
        this.opened = { integrity: loaded.integrity };
      }
      if (!this.opened.integrity.ok) return { status: "broken" as const };
      if (this.head.count >= REVIEW_MAX_LOG_ENTRIES) return { status: "full" as const };
      // Refuse a malformed record instead of writing it: one bad line would break every later
      // verification and stop auto-review. A refused record means the action asks.
      const parsed = ReviewRecordSchema.safeParse({
        ...draft,
        seq: this.head.count + 1,
      });
      if (!parsed.success) return { status: "failed" as const };
      const record = parsed.data;
      const entry = makeEntry(this.head.hash, record);
      const line = `${JSON.stringify(entry)}\n`;
      const size = Buffer.byteLength(line);
      if (size > REVIEW_MAX_LINE_BYTES || this.head.bytes + size > REVIEW_MAX_LOG_BYTES)
        return { status: "full" as const };
      try {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        await appendFile(this.logFile, line, { mode: 0o600, flag: "a" });
      } catch {
        return { status: "failed" as const };
      }
      this.head = { count: record.seq, hash: entry.hash, bytes: this.head.bytes + size };
      await this.writeAnchor().catch(() => undefined);
      return { status: "appended" as const, record };
    });
  }

  private async writeAnchor() {
    const temporary = path.join(this.directory, `.head-${randomUUID()}.tmp`);
    try {
      await writeFile(
        temporary,
        JSON.stringify({ version: 1, count: this.head.count, hash: this.head.hash }),
        { mode: 0o600, flag: "wx" },
      );
      await rename(temporary, this.anchorFile);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }
}
