import { z } from "zod";
import { ManagerProposalStepSchema } from "@getpaseo/protocol/manager";

export const ManagerExecutionPlanSchema = z
  .object({
    version: z.literal(1),
    generation: z.number().int().positive(),
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().min(1).max(8000),
    steps: z.array(ManagerProposalStepSchema).min(1).max(100),
    previousOutputsDigest: z.string().regex(/^[a-f0-9]{64}$/),
    requestId: z.string().min(1).max(256),
    inputDigest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type ManagerExecutionPlan = z.infer<typeof ManagerExecutionPlanSchema>;
