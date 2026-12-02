import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

/**
 * DM pairing codes (ADR-0202). Portions Copyright (c) 2025 Nous Research
 * (MIT): 8 characters from a 32-character alphabet without
 * 0/O/1/I, one hour expiry, one request per sender per ten minutes, three pending per platform, five
 * failed approvals then a one hour lockout. The TypeScript is original. Amble differs where the
 * owner model needs it: only a salted hash of a code is stored, a code is never logged or returned,
 * and the owner types the code the person reads out (the bot never approves itself).
 */
export const PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const PAIRING_CODE_LENGTH = 8;
export const PAIRING_TTL_MS = 3_600_000;
export const PAIRING_RATE_LIMIT_MS = 600_000;
export const PAIRING_LOCKOUT_MS = 3_600_000;
export const PAIRING_MAX_PENDING = 3;
export const PAIRING_MAX_FAILURES = 5;
const MAX_TRACKED_SENDERS = 500;

const ConnectionState = z
  .object({
    pending: z
      .array(
        z.object({ userId: z.string().max(512), codeHash: z.string().length(64), at: z.number() }),
      )
      .max(PAIRING_MAX_PENDING),
    /** sha256(userId) to the time of that sender's last request. */
    requested: z.record(z.string(), z.number()),
    failures: z.number().int().min(0),
    lockedUntil: z.number().optional(),
  })
  .strict();
const StoreState = z
  .object({ salt: z.string().length(32), connections: z.record(z.string(), ConnectionState) })
  .strict();
type Store = z.infer<typeof StoreState>;
type ConnectionRecord = z.infer<typeof ConnectionState>;

export type PairingRequestResult =
  | { kind: "issued"; code: string; expiresAt: number }
  | { kind: "rate_limited" | "full" | "locked" };
export type PairingApproveResult =
  | { outcome: "approved"; userId: string }
  | { outcome: "invalid" | "expired" | "full" }
  | { outcome: "locked"; lockedUntil: number };

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

export function createPairingStore(options: {
  file: string;
  now?: () => number;
  /** Test seam; production uses the OS random source. */
  randomIndex?: (limit: number) => number;
}) {
  const now = options.now ?? Date.now;
  const pick = options.randomIndex ?? ((limit: number) => randomInt(limit));
  let store: Store = { salt: randomBytes(16).toString("hex"), connections: {} };
  const codeHash = (connectionId: string, code: string) =>
    sha(`${store.salt}:${connectionId}:${code}`);
  const persist = () => {
    writePrivateFileAtomicSync(options.file, `${JSON.stringify(store)}\n`);
  };
  function entry(connectionId: string): ConnectionRecord {
    const current = store.connections[connectionId];
    if (current) return current;
    return (store.connections[connectionId] = { pending: [], requested: {}, failures: 0 });
  }
  function prune(record: ConnectionRecord) {
    const t = now();
    record.pending = record.pending.filter((item) => t - item.at < PAIRING_TTL_MS);
    for (const [key, at] of Object.entries(record.requested))
      if (t - at >= PAIRING_RATE_LIMIT_MS) delete record.requested[key];
    if (record.lockedUntil !== undefined && record.lockedUntil <= t) {
      delete record.lockedUntil;
      record.failures = 0;
    }
  }
  const locked = (record: ConnectionRecord) =>
    record.lockedUntil !== undefined && record.lockedUntil > now();
  function makeCode(): string {
    let code = "";
    for (let i = 0; i < PAIRING_CODE_LENGTH; i++)
      code += PAIRING_ALPHABET[pick(PAIRING_ALPHABET.length)];
    return code;
  }
  return {
    /**
     * Read the persisted store. Call once before the first request (the service does so at start);
     * until then the store is empty.
     */
    async load(): Promise<void> {
      try {
        if ((await stat(options.file)).size > 1_048_576) return;
        store = StoreState.parse(JSON.parse(await readFile(options.file, "utf8")));
      } catch {
        // A missing or unreadable store means no pending codes, never an open door.
      }
    },
    /** A stranger asked for access. Only metadata is used; no message text is read. */
    request(connectionId: string, userId: string): PairingRequestResult {
      const record = entry(connectionId);
      prune(record);
      if (locked(record)) return { kind: "locked" };
      const key = sha(userId);
      if (record.requested[key] !== undefined) return { kind: "rate_limited" };
      // The same sender asking again after the window replaces their older code.
      const others = record.pending.filter((item) => item.userId !== userId);
      if (others.length >= PAIRING_MAX_PENDING) return { kind: "full" };
      if (Object.keys(record.requested).length >= MAX_TRACKED_SENDERS)
        return { kind: "rate_limited" };
      const code = makeCode();
      const at = now();
      record.pending = [...others, { userId, codeHash: codeHash(connectionId, code), at }];
      record.requested[key] = at;
      persist();
      return { kind: "issued", code, expiresAt: at + PAIRING_TTL_MS };
    },
    /** The owner typed a code. A wrong code counts toward the lockout; a right one is consumed. */
    approve(connectionId: string, rawCode: string): PairingApproveResult {
      const record = entry(connectionId);
      prune(record);
      if (locked(record)) return { outcome: "locked", lockedUntil: record.lockedUntil! };
      const wanted = Buffer.from(codeHash(connectionId, rawCode.toUpperCase()), "hex");
      const match = record.pending.find((item) => {
        const have = Buffer.from(item.codeHash, "hex");
        return have.length === wanted.length && timingSafeEqual(have, wanted);
      });
      if (!match) {
        record.failures += 1;
        if (record.failures >= PAIRING_MAX_FAILURES) {
          record.lockedUntil = now() + PAIRING_LOCKOUT_MS;
          persist();
          return { outcome: "locked", lockedUntil: record.lockedUntil };
        }
        persist();
        return { outcome: "invalid" };
      }
      record.failures = 0;
      record.pending = record.pending.filter((item) => item !== match);
      persist();
      return { outcome: "approved", userId: match.userId };
    },
    list(connectionId: string) {
      const record = store.connections[connectionId];
      if (!record)
        return { pending: [] as { userId: string; requestedAt: number; expiresAt: number }[] };
      prune(record);
      return {
        pending: record.pending.map((item) => ({
          userId: item.userId,
          requestedAt: item.at,
          expiresAt: item.at + PAIRING_TTL_MS,
        })),
        ...(locked(record) ? { lockedUntil: record.lockedUntil! } : {}),
      };
    },
    count(connectionId: string): number {
      const record = store.connections[connectionId];
      if (!record) return 0;
      prune(record);
      return record.pending.length;
    },
    /** Drop one pending sender without approving them. Rate limits stay. */
    deny(connectionId: string, userId: string): boolean {
      const record = store.connections[connectionId];
      if (!record) return false;
      prune(record);
      const before = record.pending.length;
      record.pending = record.pending.filter((item) => item.userId !== userId);
      if (record.pending.length === before) return false;
      persist();
      return true;
    },
    /** Drop every pending code. Rate limits stay, so clearing cannot be used to re-issue at will. */
    clear(connectionId: string): number {
      const record = store.connections[connectionId];
      if (!record) return 0;
      prune(record);
      const cleared = record.pending.length;
      record.pending = [];
      persist();
      return cleared;
    },
    forget(connectionId: string) {
      if (!store.connections[connectionId]) return;
      delete store.connections[connectionId];
      persist();
    },
  };
}
export type PairingStore = ReturnType<typeof createPairingStore>;

/** What the sender is told. The code appears only in the one private reply that issues it. */
export const pairingIssuedText = (code: string) =>
  `This Amble bot is private. Your pairing code is ${code}. Give it to the owner; they approve it in Amble. It expires in 1 hour.`;
