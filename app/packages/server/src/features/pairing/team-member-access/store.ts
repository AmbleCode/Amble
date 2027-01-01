/**
 * Team link, grants and activity, kept beside pairing in the same SQLite file but outside its
 * strict snapshot, so an older build still starts and grants nothing.
 *
 * Nothing here throws inside a transaction: the pairing store treats an unknown error there as
 * damage and stops every paired device.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  PairingMetadataReader,
  PairingMetadataTransaction,
  PairingSnapshot,
} from "../client-identity/index.js";
import { TeamGrantSchema, TeamSwitchesSchema, type TeamGrant, type TeamSwitches } from "./grant.js";

const LINK = "amble_team_link_v2";
const GRANTS = "amble_team_grants_v1";
const ACTIVITY = "amble_team_activity_v1";
const MAX_GRANTS = 256;
const MAX_ACTIVITY = 5000;

export const TeamActivitySchema = z.strictObject({
  at: z.number().int().nonnegative(),
  accountId: z.string().max(64).nullable(),
  action: z.enum(["linked", "unlinked", "granted", "revoked", "admitted", "allowed", "refused"]),
  resource: z.string().max(500),
});
export type TeamActivity = z.infer<typeof TeamActivitySchema>;

export type TeamStoreChange = { grantId: string } | "all";

/** A line this build cannot read is skipped; the log must never block pairing. */
function parseActivity(record: string): TeamActivity | null {
  try {
    return TeamActivitySchema.safeParse(JSON.parse(record)).data ?? null;
  } catch {
    return null;
  }
}

function hasTables(sql: PairingMetadataReader): boolean {
  return !!sql.get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", LINK);
}

function initialize(sql: PairingMetadataTransaction) {
  if (hasTables(sql)) return;
  sql.run(
    `CREATE TABLE ${LINK}(id INTEGER PRIMARY KEY CHECK(id=1), org_id TEXT NOT NULL, owner_id TEXT NOT NULL)`,
  );
  sql.run(
    `CREATE TABLE IF NOT EXISTS ${GRANTS}(account_id TEXT PRIMARY KEY, record TEXT NOT NULL)`,
  );
  sql.run(
    `CREATE TABLE IF NOT EXISTS ${ACTIVITY}(seq INTEGER PRIMARY KEY AUTOINCREMENT, record TEXT NOT NULL)`,
  );
}

function append(sql: PairingMetadataTransaction, entry: TeamActivity) {
  sql.run(`INSERT INTO ${ACTIVITY}(record) VALUES(?)`, JSON.stringify(entry));
  sql.run(`DELETE FROM ${ACTIVITY} WHERE seq<=(SELECT max(seq) FROM ${ACTIVITY})-?`, MAX_ACTIVITY);
}

/** An unreadable or unfamiliar record is no grant. */
function parseGrant(row: Record<string, unknown> | undefined): TeamGrant | null {
  if (typeof row?.record !== "string") return null;
  try {
    const grant = TeamGrantSchema.parse(JSON.parse(row.record));
    return grant.accountId === row.account_id ? grant : null;
  } catch {
    return null;
  }
}

/**
 * Only the computer owner's own request may reach the writing methods; callers enforce that.
 * No account service reply and no teammate request can create or widen a grant.
 */
export class TeamAccessStore {
  private readonly listeners = new Set<(change: TeamStoreChange) => void>();

  constructor(
    private readonly pairing: PairingSnapshot,
    private readonly now: () => number = Date.now,
  ) {}

  onRemoved(listener: (change: TeamStoreChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private announce(change: TeamStoreChange) {
    for (const listener of this.listeners) listener(change);
  }

  linkedOrg(): string | null {
    return this.pairing.readMetadata((sql) => {
      if (!hasTables(sql)) return null;
      const row = sql.get(`SELECT org_id FROM ${LINK} WHERE id=1`);
      return typeof row?.org_id === "string" ? row.org_id : null;
    });
  }

  /** The account that shared this computer, or null when it is not shared. */
  linkedOwner(): string | null {
    return this.pairing.readMetadata((sql) => {
      if (!hasTables(sql)) return null;
      const row = sql.get(`SELECT owner_id FROM ${LINK} WHERE id=1`);
      return typeof row?.owner_id === "string" ? row.owner_id : null;
    });
  }

  /** Shares this computer with one team. Changing the team or the owner removes every grant. */
  link(orgId: string, ownerId: string): void {
    z.string().uuid().parse(orgId);
    z.string().uuid().parse(ownerId);
    const changed = this.pairing.transaction((_state, sql) => {
      initialize(sql);
      const current = sql.get(`SELECT org_id,owner_id FROM ${LINK} WHERE id=1`);
      if (current?.org_id === orgId && current.owner_id === ownerId) return false;
      sql.run(`DELETE FROM ${GRANTS}`);
      sql.run(`INSERT OR REPLACE INTO ${LINK}(id,org_id,owner_id) VALUES(1,?,?)`, orgId, ownerId);
      append(sql, { at: this.now(), accountId: null, action: "linked", resource: orgId });
      return true;
    });
    if (changed) this.announce("all");
  }

  /** Stops sharing: also the owner signing out or changing account. */
  unlink(): void {
    // Sessions close first, so a failed write cannot leave one running.
    this.announce("all");
    // A computer that never shared with a Team is not written to at sign-out.
    if (!this.pairing.readMetadata(hasTables)) return;
    this.pairing.transaction((_state, sql) => {
      sql.run(`DELETE FROM ${GRANTS}`);
      sql.run(`DELETE FROM ${LINK}`);
      append(sql, { at: this.now(), accountId: null, action: "unlinked", resource: "" });
    });
  }

  grantFor(accountId: string): TeamGrant | null {
    return this.pairing.readMetadata((sql) => {
      if (!hasTables(sql)) return null;
      const grant = parseGrant(
        sql.get(`SELECT account_id,record FROM ${GRANTS} WHERE account_id=?`, accountId),
      );
      const org = sql.get(`SELECT org_id FROM ${LINK} WHERE id=1`)?.org_id;
      return grant && grant.orgId === org ? grant : null;
    });
  }

  /** Creates or replaces one person's switches. Returns null when refused. */
  setGrant(input: {
    accountId: string;
    memberRef: string;
    label: string;
    switches: TeamSwitches;
    /** The revision the owner was looking at; null for a new person. */
    revision: number | null;
  }): TeamGrant | null {
    const accountId = z.string().uuid().safeParse(input.accountId);
    const switches = TeamSwitchesSchema.safeParse(input.switches);
    const label = TeamGrantSchema.shape.label.safeParse(input.label);
    const memberRef = TeamGrantSchema.shape.memberRef.safeParse(input.memberRef);
    if (!accountId.success || !switches.success || !label.success || !memberRef.success)
      return null;
    const saved = this.pairing.transaction((_state, sql) => {
      if (!hasTables(sql)) return null;
      const orgId = sql.get(`SELECT org_id FROM ${LINK} WHERE id=1`)?.org_id;
      if (typeof orgId !== "string") return null;
      const row = sql.get(
        `SELECT account_id,record FROM ${GRANTS} WHERE account_id=?`,
        accountId.data,
      );
      const existing = parseGrant(row);
      if (row ? existing?.revision !== input.revision : input.revision !== null) return null;
      const count = Number(sql.get(`SELECT count(*) AS count FROM ${GRANTS}`)?.count);
      if (!row && count >= MAX_GRANTS) return null;
      const grant: TeamGrant = {
        id: existing?.id ?? randomUUID(),
        orgId,
        accountId: accountId.data,
        memberRef: memberRef.data,
        label: label.data,
        isolation: "none",
        switches: switches.data,
        revision: (existing?.revision ?? 0) + 1,
        createdAt: existing?.createdAt ?? this.now(),
      };
      sql.run(
        `INSERT OR REPLACE INTO ${GRANTS}(account_id,record) VALUES(?,?)`,
        grant.accountId,
        JSON.stringify(grant),
      );
      append(sql, {
        at: this.now(),
        accountId: grant.accountId,
        action: "granted",
        resource: `revision ${grant.revision}`,
      });
      return grant;
    });
    // Anything open under the old switches closes; the person reconnects under the new ones.
    if (saved) this.announce({ grantId: saved.id });
    return saved;
  }

  /** Removing access never needs a paid plan or the account service. */
  revoke(accountId: string): void {
    const grant = this.grantFor(accountId);
    if (grant) this.announce({ grantId: grant.id });
    this.pairing.transaction((_state, sql) => {
      if (!hasTables(sql)) return;
      sql.run(`DELETE FROM ${GRANTS} WHERE account_id=?`, accountId);
      append(sql, { at: this.now(), accountId, action: "revoked", resource: "" });
    });
  }

  record(entry: Omit<TeamActivity, "at">): void {
    const parsed = TeamActivitySchema.safeParse({
      ...entry,
      resource: entry.resource.slice(0, 500),
      at: this.now(),
    });
    if (!parsed.success) return;
    this.pairing.transaction(
      (_state, sql) => {
        if (hasTables(sql)) append(sql, parsed.data);
      },
      { keepsAccess: true },
    );
  }

  /** Everyone with a grant for the shared team. */
  grants(): TeamGrant[] {
    return this.pairing.readMetadata((sql) => {
      if (!hasTables(sql)) return [];
      const org = sql.get(`SELECT org_id FROM ${LINK} WHERE id=1`)?.org_id;
      const grants: TeamGrant[] = [];
      let after = "";
      for (let index = 0; index < MAX_GRANTS; index += 1) {
        const row = sql.get(
          `SELECT account_id,record FROM ${GRANTS} WHERE account_id>? ORDER BY account_id LIMIT 1`,
          after,
        );
        if (!row) break;
        after = String(row.account_id);
        const grant = parseGrant(row);
        if (grant && grant.orgId === org) grants.push(grant);
      }
      return grants;
    });
  }

  /** Newest first. */
  activity(limit = 100): TeamActivity[] {
    return this.pairing.readMetadata((sql) => {
      if (!hasTables(sql)) return [];
      const entries: TeamActivity[] = [];
      let before = Number.MAX_SAFE_INTEGER;
      while (entries.length < Math.min(limit, 500)) {
        const row = sql.get(
          `SELECT seq,record FROM ${ACTIVITY} WHERE seq<? ORDER BY seq DESC LIMIT 1`,
          before,
        );
        if (!row) break;
        before = Number(row.seq);
        const entry = parseActivity(String(row.record));
        if (entry) entries.push(entry);
      }
      return entries;
    });
  }
}
