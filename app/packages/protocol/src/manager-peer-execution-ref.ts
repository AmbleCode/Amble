import { z } from "zod";

/** Execution generation is independent of the human enrollment grant generation. */
export const ManagerPeerExecutionRefSchema = z
  .object({
    generation: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    planDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict();
export type ManagerPeerExecutionRef = z.infer<typeof ManagerPeerExecutionRefSchema>;
