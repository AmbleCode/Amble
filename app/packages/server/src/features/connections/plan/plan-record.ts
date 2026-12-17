// What this computer last learned about the plan. The verified lease is short-lived and held in
// memory, so it cannot tell a Free account from a closed desktop app or a lost network.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../server/private-files.js";
import { limitsForTier } from "../../account-billing/entitlements/index.js";

const RecordSchema = z.discriminatedUnion("plan", [
  z.strictObject({ plan: z.literal("paid"), paidUntil: z.number().int().positive() }),
  z.strictObject({ plan: z.literal("free") }),
]);
type PlanRecord = z.infer<typeof RecordSchema>;

/** Null, which is "never learned", when the record is missing or damaged. */
async function readRecord(file: string): Promise<PlanRecord | null> {
  try {
    return RecordSchema.parse(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return null;
  }
}

export async function createPlanRecord(options: {
  paseoHome: string;
  now?: () => number;
  /** The record changed; the answer to `included` may have too. */
  onChange?: () => void;
}) {
  const now = options.now ?? Date.now;
  const file = path.join(options.paseoHome, "connections-plan.json");
  let record = await readRecord(file);
  let writes: Promise<unknown> = Promise.resolve();

  function save(next: PlanRecord) {
    const text = JSON.stringify(next);
    if (text === JSON.stringify(record)) return;
    record = next;
    // A failed write only affects what a restarted host remembers.
    writes = writes.then(() => writePrivateFileAtomic(file, `${text}\n`)).catch(() => undefined);
    options.onChange?.();
  }

  return {
    /** Allowed until the computer learns otherwise, as before plans were checked. */
    included(): boolean {
      if (!record) return true;
      return record.plan === "paid" && now() < record.paidUntil;
    },
    /**
     * Every lease update: the lease it left in force, and whether it positively said Free or
     * signed out. A withdrawn or expired lease says neither and changes nothing.
     */
    observe(
      lease: { tier: string; membershipExpiresAt: number | null } | null,
      saidFree: boolean,
    ): void {
      if (lease && limitsForTier(lease.tier).connections && lease.membershipExpiresAt)
        save({ plan: "paid", paidUntil: lease.membershipExpiresAt });
      else if (saidFree) save({ plan: "free" });
    },
    /** Resolves when the record on disk is up to date. */
    saved: (): Promise<unknown> => writes,
  };
}
