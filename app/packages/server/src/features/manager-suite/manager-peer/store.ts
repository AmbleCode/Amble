import { closeSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ManagerPeerBindingSchema,
  ManagerPeerEnrollmentSchema,
  ManagerPeerOperationSchema,
  ManagerPeerResultSchema,
  MANAGER_PEER_ENROLLMENT_BYTES,
  MANAGER_PEER_RESULT_BYTES,
  type ManagerPeerBinding,
  type ManagerPeerEnrollment,
  type ManagerPeerResult,
  type ManagerPeerOperation,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerEnrollmentReceipt, ManagerPeerGrant } from "./contracts.js";
import {
  assertManagerPeerBytes,
  managerPeerDigest,
  managerPeerEnvelopeDigest,
  managerPeerResourcesDigest,
} from "./digest.js";
import { ManagerPeerError } from "./errors.js";

interface Statement {
  get(...values: unknown[]): Record<string, unknown> | undefined;
  all(...values: unknown[]): Array<Record<string, unknown>>;
  run(...values: unknown[]): unknown;
}
interface Database {
  exec(sql: string): void;
  prepare(sql: string): Statement;
  close(): void;
}
const Reference = z
  .object({ principalId: z.string().min(1).max(256), generation: z.string().min(1).max(256) })
  .strict();
const Receipt = z.object({ sourceIssuer: Reference, targetPrincipal: Reference }).strict();
const Grant = z
  .object({
    binding: ManagerPeerBindingSchema,
    enrollment: ManagerPeerEnrollmentSchema,
    receipt: Receipt,
    state: z.enum(["active", "revoked"]),
  })
  .strict();

export interface ManagerPeerReservation {
  id: string;
  grantId: string;
  generation: number;
  requestId: string;
  operation: ManagerPeerOperation;
  payloadDigest: string;
  state: "running" | "unknown" | "completed";
  result?: ManagerPeerResult;
}

/** Private bounded metadata. No credentials, issuer leases, scheduler or workspace bytes. */
export class ManagerPeerStore {
  private readonly database: Database;
  private closed = false;

  constructor(file: string) {
    let opened: Database | undefined;
    try {
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      try {
        closeSync(openSync(file, "wx", 0o600));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
      const stat = lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error();
      const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
        DatabaseSync: new (filename: string) => Database;
      };
      opened = new DatabaseSync(file);
      const version = opened.prepare("PRAGMA user_version").get()?.user_version;
      if (version !== 0 && version !== 1) throw new Error();
      if (
        version === 0 &&
        opened.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().length
      )
        throw new Error();
      opened.exec(
        "PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA; PRAGMA busy_timeout=5000;",
      );
      if (
        opened.prepare("PRAGMA journal_mode").get()?.journal_mode !== "delete" ||
        opened.prepare("PRAGMA synchronous").get()?.synchronous !== 3
      )
        throw new Error();
      this.database = opened;
      if (version === 0)
        this.transaction(() =>
          this.database.exec(`
        CREATE TABLE manager_peer_grants (id TEXT PRIMARY KEY, identity TEXT UNIQUE NOT NULL, body TEXT NOT NULL);
        CREATE TABLE manager_peer_requests (grant_id TEXT NOT NULL, request_id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(grant_id,request_id));
        PRAGMA user_version=1;
      `),
        );
      this.database.prepare("SELECT 1 FROM manager_peer_grants LIMIT 1").get();
      this.database.prepare("SELECT 1 FROM manager_peer_requests LIMIT 1").get();
    } catch {
      try {
        opened?.close();
      } catch {
        /* Preserve the redacted storage diagnostic. */
      }
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    }
  }

  private transaction<T>(operation: () => T): T {
    if (this.closed) throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    let begun = false;
    try {
      this.database.exec("BEGIN IMMEDIATE");
      begun = true;
      const result = operation();
      this.database.exec("COMMIT");
      return result;
    } catch (error) {
      if (begun)
        try {
          this.database.exec("ROLLBACK");
        } catch {
          throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
        }
      if (error instanceof ManagerPeerError) throw error;
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    }
  }

  private getRow(
    table: "manager_peer_grants" | "manager_peer_requests",
    where: string,
    values: unknown[],
  ): Record<string, unknown> | undefined {
    if (this.closed) throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    try {
      return this.database.prepare(`SELECT body FROM ${table} WHERE ${where}`).get(...values);
    } catch {
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    }
  }

  private parseGrant(row: Record<string, unknown>): ManagerPeerGrant {
    try {
      if (
        typeof row.body !== "string" ||
        Buffer.byteLength(row.body) > MANAGER_PEER_ENROLLMENT_BYTES + 8192
      )
        throw new Error();
      const grant = Grant.parse(JSON.parse(row.body));
      const { binding, enrollment } = grant;
      if (
        binding.envelopeDigest !== managerPeerEnvelopeDigest(enrollment) ||
        binding.resourcesDigest !== managerPeerResourcesDigest(enrollment)
      )
        throw new Error();
      if (
        binding.sourceTaskId !== enrollment.task.id ||
        binding.sourceManagerId !== enrollment.task.managerId ||
        binding.proposalRevision !== enrollment.task.proposal.revision ||
        binding.proposalDigest !== enrollment.task.proposal.digest
      )
        throw new Error();
      for (const key of [
        "sourceHostId",
        "sourcePin",
        "targetHostId",
        "targetPin",
        "targetProjectId",
        "targetWorkspaceId",
      ] as const)
        if (binding[key] !== enrollment[key]) throw new Error();
      return grant;
    } catch {
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    }
  }

  enroll(
    enrollment: ManagerPeerEnrollment,
    receipt: ManagerPeerEnrollmentReceipt,
  ): ManagerPeerGrant {
    assertManagerPeerBytes(enrollment, MANAGER_PEER_ENROLLMENT_BYTES);
    const parsed = ManagerPeerEnrollmentSchema.parse(enrollment);
    const trusted = Receipt.parse(receipt);
    const envelopeDigest = managerPeerEnvelopeDigest(parsed);
    const identity = managerPeerDigest({ envelopeDigest, receipt: trusted });
    return this.transaction(() => {
      const existing = this.getRow("manager_peer_grants", "identity=?", [identity]);
      if (existing) {
        const grant = this.parseGrant(existing);
        if (grant.state !== "active") throw new ManagerPeerError("MANAGER_PEER_REVOKED");
        return grant;
      }
      if (
        Number(
          this.database.prepare("SELECT count(*) AS count FROM manager_peer_grants").get()?.count,
        ) >= 4096
      )
        throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
      const binding: ManagerPeerBinding = {
        version: 1,
        grantId: randomUUID(),
        generation: 1,
        sourceHostId: parsed.sourceHostId,
        sourcePin: parsed.sourcePin,
        targetHostId: parsed.targetHostId,
        targetPin: parsed.targetPin,
        sourceTaskId: parsed.task.id,
        sourceManagerId: parsed.task.managerId,
        proposalRevision: parsed.task.proposal.revision,
        proposalDigest: parsed.task.proposal.digest,
        envelopeDigest,
        resourcesDigest: managerPeerResourcesDigest(parsed),
        targetProjectId: parsed.targetProjectId,
        targetWorkspaceId: parsed.targetWorkspaceId,
        targetTaskId: `manager-peer:${identity}`,
      };
      const grant: ManagerPeerGrant = {
        binding,
        enrollment: parsed,
        receipt: trusted,
        state: "active",
      };
      this.database
        .prepare("INSERT INTO manager_peer_grants(id,identity,body) VALUES(?,?,?)")
        .run(binding.grantId, identity, JSON.stringify(grant));
      return grant;
    });
  }

  get(grantId: string): ManagerPeerGrant | undefined {
    const row = this.getRow("manager_peer_grants", "id=?", [grantId]);
    return row ? this.parseGrant(row) : undefined;
  }

  findAffected(
    selector:
      | { targetPrincipalId: string }
      | { sourceIssuerId: string }
      | { sourceHostId: string; sourceTaskId: string },
  ): ManagerPeerGrant[] {
    if (this.closed) throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    let where: string;
    let values: string[];
    if ("targetPrincipalId" in selector) {
      where = "json_extract(body,'$.receipt.targetPrincipal.principalId')=?";
      values = [selector.targetPrincipalId];
    } else if ("sourceIssuerId" in selector) {
      where = "json_extract(body,'$.receipt.sourceIssuer.principalId')=?";
      values = [selector.sourceIssuerId];
    } else {
      where =
        "json_extract(body,'$.binding.sourceHostId')=? AND json_extract(body,'$.binding.sourceTaskId')=?";
      values = [selector.sourceHostId, selector.sourceTaskId];
    }
    try {
      const rows = this.database
        .prepare(`SELECT body FROM manager_peer_grants WHERE ${where} LIMIT 4097`)
        .all(...values);
      if (rows.length > 4096) throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
      return rows.map((row) => this.parseGrant(row));
    } catch {
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    }
  }

  revoke(grantId: string): ManagerPeerGrant | undefined {
    return this.transaction(() => {
      const grant = this.get(grantId);
      if (!grant || grant.state === "revoked") return grant;
      grant.state = "revoked";
      grant.binding.generation += 1;
      this.database
        .prepare("UPDATE manager_peer_grants SET body=? WHERE id=?")
        .run(JSON.stringify(grant), grantId);
      return grant;
    });
  }

  reserve(
    binding: ManagerPeerBinding,
    requestId: string,
    operation: ManagerPeerOperation,
    payloadDigest: string,
  ): { reservation: ManagerPeerReservation; created: boolean } {
    return this.transaction(() => {
      const grant = this.get(binding.grantId);
      if (
        !grant ||
        grant.state !== "active" ||
        managerPeerDigest(grant.binding) !== managerPeerDigest(binding)
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      const row = this.getRow("manager_peer_requests", "grant_id=? AND request_id=?", [
        binding.grantId,
        requestId,
      ]);
      if (row) {
        const reservation = this.parseReservation(row);
        if (
          reservation.operation !== operation ||
          reservation.payloadDigest !== payloadDigest ||
          reservation.generation !== binding.generation
        )
          throw new ManagerPeerError("MANAGER_PEER_REQUEST_CONFLICT");
        return { reservation, created: false };
      }
      if (
        Number(
          this.database.prepare("SELECT count(*) AS count FROM manager_peer_requests").get()?.count,
        ) >= 65536
      )
        throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
      const reservation: ManagerPeerReservation = {
        id: `manager-peer-operation:${managerPeerDigest({ binding, requestId, operation, payloadDigest })}`,
        grantId: binding.grantId,
        generation: binding.generation,
        requestId,
        operation,
        payloadDigest,
        state: "running",
      };
      this.database
        .prepare("INSERT INTO manager_peer_requests(grant_id,request_id,body) VALUES(?,?,?)")
        .run(binding.grantId, requestId, JSON.stringify(reservation));
      return { reservation, created: true };
    });
  }

  private parseReservation(row: Record<string, unknown>): ManagerPeerReservation {
    try {
      if (
        typeof row.body !== "string" ||
        Buffer.byteLength(row.body) > MANAGER_PEER_RESULT_BYTES + 8192
      )
        throw new Error();
      const reservation = z
        .object({
          id: z.string().min(1).max(256),
          grantId: z.string().min(1).max(256),
          generation: z.number().int().nonnegative(),
          requestId: z.string().min(1).max(256),
          operation: ManagerPeerOperationSchema,
          payloadDigest: z.string().regex(/^[a-f0-9]{64}$/u),
          state: z.enum(["running", "unknown", "completed"]),
          result: ManagerPeerResultSchema.optional(),
        })
        .strict()
        .parse(JSON.parse(row.body));
      if ((reservation.state === "completed") !== (reservation.result !== undefined))
        throw new Error();
      if (
        reservation.result &&
        (reservation.result.reservationId !== reservation.id ||
          reservation.result.grantId !== reservation.grantId ||
          reservation.result.generation !== reservation.generation ||
          reservation.result.requestId !== reservation.requestId ||
          reservation.result.operation !== reservation.operation)
      )
        throw new Error();
      return reservation;
    } catch {
      throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
    }
  }

  finish(reservation: ManagerPeerReservation, result?: ManagerPeerResult): void {
    if (result) assertManagerPeerBytes(result, MANAGER_PEER_RESULT_BYTES);
    this.transaction(() => {
      const row = this.getRow("manager_peer_requests", "grant_id=? AND request_id=?", [
        reservation.grantId,
        reservation.requestId,
      ]);
      if (!row) throw new ManagerPeerError("MANAGER_PEER_STORAGE_FAILED");
      const current = this.parseReservation(row);
      if (current.id !== reservation.id || current.payloadDigest !== reservation.payloadDigest)
        throw new ManagerPeerError("MANAGER_PEER_REQUEST_CONFLICT");
      const updated = { ...current, state: result ? "completed" : "unknown", result };
      // Validate the complete row before committing it.
      this.parseReservation({ body: JSON.stringify(updated) });
      this.database
        .prepare("UPDATE manager_peer_requests SET body=? WHERE grant_id=? AND request_id=?")
        .run(JSON.stringify(updated), current.grantId, current.requestId);
    });
  }

  close(): void {
    if (this.closed) return;
    this.database.close();
    this.closed = true;
  }
}
