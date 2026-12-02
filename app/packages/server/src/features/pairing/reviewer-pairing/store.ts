import { randomUUID } from "node:crypto";
import { DEVELOPER_PERMISSIONS } from "@getpaseo/protocol/developer-access";
import type {
  PairingSnapshot,
  Principal,
  PairingMetadataReader,
  PairingMetadataTransaction,
} from "../client-identity/index.js";
import {
  reviewerCodeHash,
  reviewerPolicyMessage,
  type ReviewerHostIdentity,
  type ReviewerPolicy,
  type ReviewerVerifier,
} from "./authorization.js";

const POLICIES = "lyre_reviewer_policies_v1";
const GRANTS = "lyre_reviewer_grants_v1";
export const isReviewerPrincipal = (id: string) => id.startsWith("rvw1.");
const denied = (): never => {
  throw new Error("REVIEWER_PAIRING_DENIED");
};
function tablesExist(sql: PairingMetadataReader): boolean {
  const policies = !!sql.get(
    "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
    POLICIES,
  );
  const grants = !!sql.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", GRANTS);
  if (policies !== grants) throw new Error("PAIRING_STORAGE_REPAIR_REQUIRED");
  return policies;
}
function initialize(sql: PairingMetadataTransaction) {
  if (tablesExist(sql)) return;
  sql.run(`CREATE TABLE ${POLICIES}(id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE,
    envelope TEXT NOT NULL, revoked INTEGER NOT NULL CHECK(revoked IN (0,1)))`);
  sql.run(`CREATE TABLE ${GRANTS}(grant_id TEXT PRIMARY KEY, policy_id TEXT NOT NULL)`);
}

/** Signed policy is an extra prerequisite; ordinary pairing authority remains in PairingSnapshot. */
export class ReviewerPairing {
  constructor(
    private readonly store: PairingSnapshot,
    private readonly host: ReviewerHostIdentity,
    private readonly verify: ReviewerVerifier,
  ) {}

  private policy(row: Record<string, unknown> | undefined): ReviewerPolicy | null {
    if (
      !row ||
      row.revoked !== 0 ||
      typeof row.envelope !== "string" ||
      row.envelope.length > 16384
    )
      return null;
    try {
      const policy = this.verify(JSON.parse(row.envelope), this.host);
      return policy && policy.policyId === row.id && policy.codeHash === row.code_hash
        ? policy
        : null;
    } catch {
      return null;
    }
  }

  /** Operator-only call: the repository tool holds the stopped host's normal PID lock. */
  provision(envelope: unknown, registeredProjectIds: readonly string[]): string {
    const policy = this.verify(envelope, this.host);
    if (!policy || !policy.projectIds.every((id) => registeredProjectIds.includes(id)))
      return denied();
    const encoded = JSON.stringify(envelope);
    if (encoded.length > 16384) return denied();
    this.store.transaction(
      (_state, sql) => {
        initialize(sql);
        const existing = sql.get(
          `SELECT * FROM ${POLICIES} WHERE id=? OR code_hash=?`,
          policy.policyId,
          policy.codeHash,
        );
        if (existing) {
          const installed = this.policy(existing);
          // Reinstalling the exact active authorization never rotates the code. Tombstones are final.
          if (installed && reviewerPolicyMessage(installed).equals(reviewerPolicyMessage(policy)))
            return;
          return denied();
        }
        if (Number(sql.get(`SELECT count(*) AS count FROM ${POLICIES}`)?.count) >= 32)
          throw new Error("REVIEWER_PAIRING_LIMIT_REACHED");
        sql.run(
          `INSERT INTO ${POLICIES}(id,code_hash,envelope,revoked) VALUES(?,?,?,0)`,
          policy.policyId,
          policy.codeHash,
          encoded,
        );
      },
      { keepsAccess: true },
    );
    return policy.policyId;
  }

  enroll(code: string, publicKey: string, credentialHash: string): Principal {
    const hash = reviewerCodeHash(code);
    return this.store.transaction(
      (state, sql) => {
        if (!tablesExist(sql)) return denied();
        const policy = this.policy(sql.get(`SELECT * FROM ${POLICIES} WHERE code_hash=?`, hash));
        if (!policy) return denied();
        if (state.owners.length >= 256 || state.links.length >= 512)
          throw new Error("REVIEWER_PAIRING_LIMIT_REACHED");
        const principal: Principal = {
          id: `rvw1.${randomUUID()}`,
          label: policy.label,
          hash: credentialHash,
          permissions: [...DEVELOPER_PERMISSIONS],
          projectIds: [...policy.projectIds],
          revoked: false,
          pairedBy: "Operator (review invitation)",
          pairedAt: Date.now(),
        };
        state.owners.push(principal);
        state.links.push({ family: "owner", grantId: principal.id, publicKey });
        sql.run(
          `INSERT INTO ${GRANTS}(grant_id,policy_id) VALUES(?,?)`,
          principal.id,
          policy.policyId,
        );
        return principal;
      },
      { keepsAccess: true },
    );
  }

  allowsPrincipal(principal: Principal): boolean {
    if (!isReviewerPrincipal(principal.id)) return true;
    return this.store.readMetadata((sql) => {
      if (!tablesExist(sql)) return false;
      const policy = this.policy(
        sql.get(
          `SELECT p.* FROM ${POLICIES} p JOIN ${GRANTS} g
        ON g.policy_id=p.id WHERE g.grant_id=?`,
          principal.id,
        ),
      );
      return (
        !!policy &&
        !principal.revoked &&
        principal.permissions.length === DEVELOPER_PERMISSIONS.length &&
        DEVELOPER_PERMISSIONS.every((p) => principal.permissions.includes(p)) &&
        principal.projectIds?.length === policy.projectIds.length &&
        policy.projectIds.every((id) => principal.projectIds?.includes(id))
      );
    });
  }

  /** Offline only: disable the code and every child grant in the same durable commit. */
  revoke(policyId: string): number {
    return revokeReviewerPolicy(this.store, policyId);
  }

  /** Startup removes stale review grants through the existing live-revocation owner. */
  reconcile(revoke: (id: string) => void): void {
    for (const principal of this.store.read().owners)
      if (
        !principal.revoked &&
        isReviewerPrincipal(principal.id) &&
        !this.allowsPrincipal(principal)
      )
        revoke(principal.id);
  }
}

/** Host-local offline withdrawal never requires the issuer's private key. */
export function revokeReviewerPolicy(store: PairingSnapshot, policyId: string): number {
  return store.transaction((state, sql) => {
    if (!tablesExist(sql) || !sql.get(`SELECT id FROM ${POLICIES} WHERE id=?`, policyId))
      return denied();
    sql.run(`UPDATE ${POLICIES} SET revoked=1 WHERE id=?`, policyId);
    let count = 0;
    for (const principal of state.owners) {
      if (
        !sql.get(
          `SELECT grant_id FROM ${GRANTS} WHERE policy_id=? AND grant_id=?`,
          policyId,
          principal.id,
        )
      )
        continue;
      if (!principal.revoked) count++;
      principal.revoked = true;
      principal.wakeOnLan = false;
    }
    return count;
  });
}
