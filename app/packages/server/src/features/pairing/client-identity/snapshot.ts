import { chmodSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import {
  DeviceSchema,
  PrincipalSchema,
  SnapshotSchema,
  type PairingState,
  type Family,
} from "./schema.js";
import {
  clearAccountSweep,
  readAccountSweep,
  withholdSwept,
  writeAccountSweep,
  type PendingAccountSweep,
} from "./account-sweep.js";

const MAX_BYTES = 2 * 1024 * 1024;
const KEEPS_ACCESS = { keepsAccess: true };
interface Statement {
  get(...parameters: unknown[]): Record<string, unknown> | undefined;
  run(...parameters: unknown[]): unknown;
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}
/** Feature metadata shares the authority transaction without exposing its connection lifecycle. */
export interface PairingMetadataReader {
  get(sql: string, ...parameters: unknown[]): Record<string, unknown> | undefined;
}
export interface PairingMetadataTransaction extends PairingMetadataReader {
  run(sql: string, ...parameters: unknown[]): void;
}
interface Sqlite {
  DatabaseSync: new (file: string, options?: { readOnly?: boolean }) => Database;
}
export interface PairingFaults {
  beforeCommit?(): void;
  afterCommit?(): void;
  beforeSweepMarker?(): void;
  /** Test seam: shortens the SQLite lock wait so contention tests need not wait five seconds. */
  busyTimeoutMs?: number;
}
const RETRY_DELAYS_MS = [10, 40];
const sleeper = new Int32Array(new SharedArrayBuffer(4));
function pause(milliseconds: number) {
  Atomics.wait(sleeper, 0, 0, milliseconds);
}
/** SQLITE_BUSY (5) and SQLITE_LOCKED (6): another connection holds the database. */
const CONTENTION_ERRORS = new Set([5, 6]);
/** SQLITE_IOERR (10) and SQLITE_FULL (13): a full disk or a failed read or write. */
const ENVIRONMENT_ERRORS = new Set([10, 13]);
/** SQLITE_IOERR_DATA and SQLITE_IOERR_CORRUPTFS report damaged storage, never a passing fault. */
const DAMAGE_ERRORS = new Set([8202, 8458]);
/** The passing fault behind an error, including extended codes, or null for anything else. */
function passingFault(error: unknown): "contention" | "environment" | null {
  for (let current = error, depth = 0; current && depth < 4; depth++) {
    const item = current as { errcode?: unknown; cause?: unknown };
    if (typeof item.errcode === "number") {
      if (DAMAGE_ERRORS.has(item.errcode)) return null;
      if (CONTENTION_ERRORS.has(item.errcode & 0xff)) return "contention";
      if (ENVIRONMENT_ERRORS.has(item.errcode & 0xff)) return "environment";
    }
    current = item.cause;
  }
  return null;
}
/** `isTransient` marks a refusal the client may retry; the store is not blocked. */
function repairRequired(cause: unknown, isTransient: boolean) {
  const error = new Error("PAIRING_STORAGE_REPAIR_REQUIRED", { cause });
  if (isTransient) (error as { transientStorage?: boolean }).transientStorage = true;
  return error;
}
function driver(): Sqlite {
  try {
    const value = createRequire(import.meta.url)("node:sqlite") as Sqlite;
    if (typeof value.DatabaseSync !== "function") throw new Error();
    return value;
  } catch {
    throw new Error("PAIRING_RUNTIME_UPDATE_REQUIRED");
  }
}
function configure(database: Database, busyTimeoutMs = 5000) {
  database.exec(
    `PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=${Math.trunc(busyTimeoutMs)};`,
  );
  if (
    database.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete" ||
    database.prepare("PRAGMA synchronous").get()?.synchronous !== 3
  )
    throw new Error();
}
function identities(state: PairingState) {
  const result = new Set<string>();
  for (const family of ["owner", "preview"] as const)
    for (const grant of family === "owner" ? state.owners : state.previews) {
      if (grant.revoked) continue;
      const link = state.links.find((item) => item.family === family && item.grantId === grant.id);
      result.add(link ? `key:${link.publicKey}` : `legacy:${family}:${grant.id}`);
    }
  return result;
}
function legacy(file: string) {
  if (!existsSync(file)) return null;
  if (statSync(file).size > MAX_BYTES) throw new Error();
  return readFileSync(file);
}
/** SQLite owns publication/recovery durability; the witness only prevents absent-DB legacy resurrection. */
export class PairingSnapshot {
  private database: Database | undefined;
  private blocked = false;
  private sweep: PendingAccountSweep | null = null;
  private sweepSaved = true;
  constructor(
    private readonly home: string,
    private readonly faults: PairingFaults = {},
    /** Saved-device limit of the verified plan; Free's 20 when nothing else is supplied. */
    private readonly deviceLimit: () => number = () => 20,
  ) {
    const sqlite = driver();
    const file = path.join(home, "client-pairings.v1.sqlite"),
      witness = file + ".activated";
    try {
      // Read before any grant is served, so an unfinished removal is never admitted.
      this.sweep = readAccountSweep(home);
      const activated = existsSync(witness),
        present = existsSync(file);
      if (activated !== present) throw new Error();
      if (activated) {
        const marker = new sqlite.DatabaseSync(witness, { readOnly: true });
        try {
          if (
            marker.prepare("SELECT version FROM migration_started WHERE id=1").get()?.version !== 1
          )
            throw new Error();
        } finally {
          marker.close();
        }
        this.database = new sqlite.DatabaseSync(file);
        configure(this.database, this.faults.busyTimeoutMs);
        this.readOnce();
        return;
      }
      const owner = legacy(path.join(home, "remote-access.json")),
        preview = legacy(path.join(home, "client-preview-access.json"));
      const state = SnapshotSchema.parse({
        version: 1,
        generation: 0,
        owners: z
          .array(PrincipalSchema)
          .max(256)
          .parse(JSON.parse(owner?.toString("utf8") ?? "[]")),
        previews: z
          .array(DeviceSchema)
          .max(256)
          .parse(JSON.parse(preview?.toString("utf8") ?? "[]")),
        links: [],
      });
      mkdirSync(home, { recursive: true });
      // A crash after this committed witness but before authority activation requires owner repair.
      // Original legacy files are deliberately retained byte-for-byte and never written again.
      const marker = new sqlite.DatabaseSync(witness);
      try {
        configure(marker);
        marker.exec(
          "BEGIN IMMEDIATE; CREATE TABLE migration_started(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL); INSERT INTO migration_started VALUES(1,1); COMMIT;",
        );
      } finally {
        marker.close();
      }
      chmodSync(witness, 0o600);
      this.database = new sqlite.DatabaseSync(file);
      configure(this.database, this.faults.busyTimeoutMs);
      this.database.exec(
        "BEGIN IMMEDIATE; CREATE TABLE authority(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,snapshot TEXT NOT NULL); CREATE TABLE legacy_backup(name TEXT PRIMARY KEY,bytes BLOB); CREATE TABLE activation(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL);",
      );
      this.database.prepare("INSERT INTO authority VALUES(1,1,?)").run(JSON.stringify(state));
      const backup = this.database.prepare("INSERT INTO legacy_backup VALUES(?,?)");
      if (owner !== null) backup.run("remote-access.json", owner);
      if (preview !== null) backup.run("client-preview-access.json", preview);
      this.database.exec("INSERT INTO activation VALUES(1,1); COMMIT;");
      chmodSync(file, 0o600);
    } catch {
      this.database?.close();
      this.database = undefined;
      throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED");
    }
  }
  private requireDatabase() {
    if (this.blocked || !this.database) throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED");
    return this.database;
  }
  /** Denies every later call until restart, for authority that could not be withdrawn. */
  block() {
    this.blocked = true;
  }
  /**
   * Contention, a full disk and a failed read are retried with bounded backoff and do not latch
   * the block; damaged storage and a failed integrity/schema check do. A call that still cannot
   * read is denied, never allowed.
   */
  read(): PairingState {
    return withholdSwept(this.readCommitted(), this.sweep);
  }
  /** The committed owner grants, including any a pending account sweep withholds. */
  storedOwners() {
    return this.readCommitted().owners;
  }
  pendingAccountSweep(): PendingAccountSweep | null {
    return this.sweep && { ...this.sweep };
  }
  /** Withholds the swept devices now and records that across restarts. Never throws. */
  beginAccountSweep(keepAccountId: string | null) {
    this.sweep = { keepAccountId };
    this.saveSweep();
  }
  /** Ends the withholding once the removal is committed. A marker that stays keeps it pending. */
  finishAccountSweep() {
    if (!this.sweep) return;
    try {
      clearAccountSweep(this.home);
    } catch {
      return;
    }
    this.sweep = null;
    this.sweepSaved = true;
  }
  /** `unsaved`: a restart would forget the removal. Each read tries to save it again. */
  accountSweepStatus(): "none" | "pending" | "unsaved" {
    if (!this.sweep) return "none";
    if (!this.sweepSaved) this.saveSweep();
    return this.sweepSaved ? "pending" : "unsaved";
  }
  private saveSweep() {
    if (!this.sweep) return;
    try {
      this.faults.beforeSweepMarker?.();
      writeAccountSweep(this.home, this.sweep.keepAccountId);
      this.sweepSaved = true;
    } catch {
      this.sweepSaved = false;
    }
  }
  private readCommitted(): PairingState {
    for (let attempt = 0; ; attempt++) {
      try {
        return this.readOnce();
      } catch (error) {
        if (!passingFault(error) || attempt >= RETRY_DELAYS_MS.length) throw error;
        pause(RETRY_DELAYS_MS[attempt]);
      }
    }
  }
  private readOnce(): PairingState {
    const database = this.requireDatabase();
    try {
      if (database.prepare("SELECT version FROM activation WHERE id=1").get()?.version !== 1)
        throw new Error();
      const row = database.prepare("SELECT version,snapshot FROM authority WHERE id=1").get();
      if (
        row?.version !== 1 ||
        typeof row.snapshot !== "string" ||
        Buffer.byteLength(row.snapshot) > MAX_BYTES
      )
        throw new Error();
      return SnapshotSchema.parse(JSON.parse(row.snapshot));
    } catch (error) {
      if (passingFault(error)) throw repairRequired(error, true);
      this.blocked = true;
      throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED", { cause: error });
    }
  }
  count() {
    return identities(this.read()).size;
  }
  readMetadata<T>(read: (metadata: PairingMetadataReader) => T): T {
    const database = this.requireDatabase();
    try {
      return read({ get: (sql, ...parameters) => database.prepare(sql).get(...parameters) });
    } catch (error) {
      if (passingFault(error)) throw repairRequired(error, true);
      this.blocked = true;
      throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED", { cause: error });
    }
  }
  /**
   * A write may remove access unless the caller declares `keepsAccess`. When a write that may
   * remove access fails for anything but contention, the store blocks, so a grant the owner tried
   * to withdraw cannot be used. A write that keeps all access fails only its own call on a full
   * disk or failed write.
   */
  transaction<T>(
    mutate: (state: PairingState, metadata: PairingMetadataTransaction) => T,
    options: { keepsAccess?: boolean } = {},
  ): T {
    const database = this.requireDatabase();
    let writing = false;
    try {
      database.exec("BEGIN IMMEDIATE");
      writing = true;
      const before = this.readOnce(),
        next = structuredClone(before),
        result = mutate(next, {
          get: (sql, ...parameters) => database.prepare(sql).get(...parameters),
          run: (sql, ...parameters) => {
            database.prepare(sql).run(...parameters);
          },
        });
      const saved = identities(next).size;
      if (saved > identities(before).size && saved > this.deviceLimit())
        throw new Error("PAIRING_LIMIT_REACHED");
      next.generation = before.generation + 1;
      SnapshotSchema.parse(next);
      const encoded = JSON.stringify(next);
      if (Buffer.byteLength(encoded) > MAX_BYTES) throw new Error();
      this.faults.beforeCommit?.();
      database.prepare("UPDATE authority SET snapshot=? WHERE id=1").run(encoded);
      database.exec("COMMIT");
      writing = false;
      this.faults.afterCommit?.();
      return result;
    } catch (error) {
      if (writing)
        try {
          database.exec("ROLLBACK");
        } catch (rollback) {
          // SQLite ends the transaction itself on a full disk or failed write.
          if (!(rollback instanceof Error && rollback.message.includes("no transaction is active")))
            this.blocked = true;
        }
      if (
        !this.blocked &&
        error instanceof Error &&
        /^(PAIRING_(LIMIT_REACHED|IDENTITY_DENIED|REAPPROVAL_REQUIRED)|OWNER_CREDENTIAL_DENIED|PREVIEW_ACCESS_DENIED|REVIEWER_PAIRING_(DENIED|LIMIT_REACHED))$/.test(
          error.message,
        )
      )
        throw error;
      const fault = passingFault(error);
      const passing =
        fault === "contention" || (fault === "environment" && options.keepsAccess === true);
      if (!this.blocked && passing) throw repairRequired(error, true);
      this.blocked = true;
      throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED", { cause: error });
    }
  }
  link(family: Family, grantId: string, publicKey: string) {
    this.transaction((state) => {
      const grant = (family === "owner" ? state.owners : state.previews).find(
        (item) => item.id === grantId && !item.revoked,
      );
      if (!grant) throw new Error("PAIRING_IDENTITY_DENIED");
      const existing = state.links.find(
        (item) => item.family === family && item.grantId === grantId,
      );
      if (existing && existing.publicKey !== publicKey)
        throw new Error("PAIRING_REAPPROVAL_REQUIRED");
      if (!existing) state.links.push({ family, grantId, publicKey });
    }, KEEPS_ACCESS);
  }
  close() {
    this.database?.close();
    this.database = undefined;
  }
}
