import { z } from "zod";

/** Host-only continuation intent; contains no prompt, credential or approval. */
export const RestartRecoverySchema = z.object({
  turnId: z.string().optional(),
  /** Host-stamped existing dispatch identity; never an authority grant. */
  clientMessageId: z.string().min(1).max(256).optional(),
  principalId: z.string().optional(),
  requiresLiveSession: z.boolean().optional(),
});

export type RestartRecovery = z.infer<typeof RestartRecoverySchema>;

export function storedRestartRecovery(
  record: { restartRecovery?: RestartRecovery; lastStatus: string } | null | undefined,
): RestartRecovery | undefined {
  if (record?.restartRecovery) return record.restartRecovery;
  return record?.lastStatus === "running" ? {} : undefined;
}

export const RESTART_RECOVERY_FAILED = "AGENT_RESTART_RECOVERY_FAILED";
export const RESTART_RECOVERY_PROMPT =
  "<paseo-system>\n" +
  "Amble restarted while this task was running. Continue the unfinished task from this " +
  "conversation. Check what already completed before repeating actions. Preserve all " +
  "permission requirements and ask again for any unresolved approval. If the task is " +
  "already complete, report its result.\n" +
  "</paseo-system>";
