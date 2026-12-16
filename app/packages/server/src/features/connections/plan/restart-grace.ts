// The verified lease is held in memory, so a restarted host reads as Free until the first one
// arrives. This remembers only that a paid plan was verified, and until when.
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../server/private-files.js";
import { limitsForTier } from "../../account-billing/entitlements/index.js";

export const RESTART_GRACE_MS = 10 * 60_000;
const RecordSchema = z.strictObject({ paidUntil: z.number().int().positive() });

/** Zero, which is Free, when the record is missing or damaged. */
async function readPaidUntil(file: string): Promise<number> {
  try {
    return RecordSchema.parse(JSON.parse(await readFile(file, "utf8"))).paidUntil;
  } catch {
    return 0;
  }
}

export async function createRestartGrace(options: { paseoHome: string; now?: () => number }) {
  const now = options.now ?? Date.now;
  const file = path.join(options.paseoHome, "connections-plan.json");
  const bootedAt = now();
  let paidUntil = await readPaidUntil(file);
  let awaitingLease = true;
  let sawPaid = false;
  let writes: Promise<unknown> = Promise.resolve();

  function save(next: number) {
    if (next === paidUntil) return;
    paidUntil = next;
    // A failed write only costs the grace after the next restart.
    writes = writes
      .then(() =>
        next
          ? writePrivateFileAtomic(file, `${JSON.stringify({ paidUntil: next })}\n`)
          : rm(file, { force: true }),
      )
      .catch(() => undefined);
  }

  return {
    /** True only between boot and the first lease update, within both limits. */
    active: (): boolean =>
      awaitingLease && now() < Math.min(bootedAt + RESTART_GRACE_MS, paidUntil),
    /** Every lease update, with the lease it left in force. */
    observe(lease: { tier: string; membershipExpiresAt: number | null } | null): void {
      awaitingLease = false;
      const until =
        lease && limitsForTier(lease.tier).connections ? (lease.membershipExpiresAt ?? 0) : 0;
      if (until) {
        sawPaid = true;
        save(until);
      } else if (!sawPaid) {
        // The desktop also withdraws the lease when it quits, with the same message as Free.
        // Only a host that has had no paid lease since it started forgets the record.
        save(0);
      }
    },
    /** Resolves when the record on disk is up to date. */
    saved: (): Promise<unknown> => writes,
  };
}
