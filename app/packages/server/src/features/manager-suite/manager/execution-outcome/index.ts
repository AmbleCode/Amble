import { z } from "zod";
import { ManagerExecutionWitnessSchema } from "../native-evidence/index.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
/** Exact existing private outcome journal contract; no new execution or qualification behavior. */
export const ManagerOutcomeAttemptSchema = z
  .object({
    version: z.literal(1),
    principalKey: Id,
    authorityKey: Id,
    taskId: Id,
    messageId: Id,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    resultRevision: z.number().int().nonnegative(),
    reviewDigest: Digest,
    inspectionDigest: Digest,
    state: z.enum(["reserved", "dispatching", "completed", "uncertain"]),
    witness: ManagerExecutionWitnessSchema.optional(),
  })
  .strict();
export type ManagerOutcomeAttempt = z.infer<typeof ManagerOutcomeAttemptSchema>;
export type ManagerOutcomeReservation = Omit<
  ManagerOutcomeAttempt,
  "version" | "state" | "witness"
>;
