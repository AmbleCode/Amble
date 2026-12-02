import { randomUUID } from "node:crypto";
import { appendFile, lstat, mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { makeEntry, parseLog, SHADOW_GENESIS, verifyChain } from "./chain.js";
import {
  SHADOW_MAX_ENTRIES,
  SHADOW_MAX_FILE_BYTES,
  SHADOW_MAX_LINE_BYTES,
  ShadowChainEntrySchema,
  type ShadowIntegrity,
  type ShadowLogDraft,
  type ShadowLogRecord,
} from "./contracts.js";

export interface ShadowLogSnapshot {
  integrity: ShadowIntegrity;
  records: ShadowLogRecord[];
  tornTail: boolean;
}

export type ShadowAppendOutcome =
  | { status: "appended"; record: ShadowLogRecord }
  | { status: "full" | "broken" | "failed" };

/**
 * Separate, append-only, hash-chained log: `<directory>/shadow.log` (one JSON entry per line) and
 * `<directory>/head.json` (the anchor: entry count and head hash). It is NOT the run-audit store and
 * shares no file with it. Entries are only ever appended; nothing here rewrites or removes one.
 *
 * Append order: the entry first, then the anchor. A crash between the two leaves the anchor behind the
 * log, which verification accepts. An anchor ahead of the log is `truncated`. A log that fails
 * verification at open is never appended to: a broken chain must not be extended and so hidden.
 */
export class FileShadowLog {
  private tail: Promise<unknown> = Promise.resolve();
  private head = { count: 0, hash: SHADOW_GENESIS, bytes: 0 };
  private opened: { integrity: ShadowIntegrity } | null = null;
  constructor(private readonly directory: string) {}

  private get logFile() {
    return path.join(this.directory, "shadow.log");
  }
  private get anchorFile() {
    return path.join(this.directory, "head.json");
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.tail.then(operation);
    this.tail = next.catch(() => undefined);
    return next;
  }

  /** Read and verify the files. Never throws; a failure is an integrity result. */
  private async load(repairTorn: boolean): Promise<ShadowLogSnapshot & { bytes: number }> {
    const empty = (integrity: ShadowIntegrity) => ({
      integrity,
      records: [],
      tornTail: false,
      bytes: 0,
    });
    let buffer: Buffer;
    try {
      const stat = await lstat(this.logFile);
      if (!stat.isFile() || stat.isSymbolicLink())
        return empty({ ok: false, code: "unreadable", at: null });
      if (stat.size > SHADOW_MAX_FILE_BYTES + SHADOW_MAX_LINE_BYTES)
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
      ? parsed.entries.map((entry) => ShadowChainEntrySchema.parse(entry).record)
      : [];
    let bytes = buffer.length;
    if (integrity.ok && parsed.tornTail && repairTorn) {
      // A final line with no newline was never acknowledged (the anchor is written after the line).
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

  /** Verify now, from the files. */
  snapshot(): Promise<ShadowLogSnapshot> {
    return this.serial(async () => {
      const { integrity, records, tornTail } = await this.load(false);
      return { integrity, records, tornTail };
    });
  }

  /** Verify; the first call also repairs a torn tail and learns the head. Returns what was found. */
  open(): Promise<ShadowLogSnapshot> {
    return this.serial(async () => {
      const loaded = await this.load(!this.opened);
      if (!this.opened) {
        if (loaded.integrity.ok)
          this.head = {
            count: loaded.integrity.count,
            hash: loaded.integrity.head,
            bytes: loaded.bytes,
          };
        this.opened = { integrity: loaded.integrity };
      }
      return { integrity: loaded.integrity, records: loaded.records, tornTail: loaded.tornTail };
    });
  }

  append(draft: ShadowLogDraft): Promise<ShadowAppendOutcome> {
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
      if (this.head.count >= SHADOW_MAX_ENTRIES) return { status: "full" as const };
      const record = { ...draft, seq: this.head.count + 1 } as ShadowLogRecord;
      const entry = makeEntry(this.head.hash, record);
      const line = `${JSON.stringify(entry)}\n`;
      const size = Buffer.byteLength(line);
      if (size > SHADOW_MAX_LINE_BYTES || this.head.bytes + size > SHADOW_MAX_FILE_BYTES)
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
