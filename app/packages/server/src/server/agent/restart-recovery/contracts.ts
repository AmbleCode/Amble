import { z } from "zod";
import { DEFAULT_RESUME_PROMPT } from "@getpaseo/protocol/restart-recovery";

/** Host-only continuation intent; contains no prompt, credential or approval. */
export const RestartRecoverySchema = z.object({
  turnId: z.string().optional(),
  /** Host-stamped existing dispatch identity; never an authority grant. */
  clientMessageId: z.string().min(1).max(256).optional(),
  principalId: z.string().optional(),
  routingEntryBlocked: z.boolean().optional(),
  requiresLiveSession: z.boolean().optional(),
  /** This turn is already a resume, or one was attempted. It is not resumed again. */
  resumed: z.boolean().optional(),
  /** The person pressed Stop. */
  stopped: z.boolean().optional(),
  /** The turn was paused on a permission request or a question for the person. */
  awaitingPermission: z.boolean().optional(),
});

export type RestartRecovery = z.infer<typeof RestartRecoverySchema>;

export function storedRestartRecovery(
  record: { restartRecovery?: RestartRecovery; lastStatus: string } | null | undefined,
): RestartRecovery | undefined {
  if (record?.restartRecovery) return record.restartRecovery;
  return record?.lastStatus === "running" ? {} : undefined;
}

/** Whether this unfinished turn is one that must not be continued on the host's own initiative. */
export function mustNotResume(intent: RestartRecovery | undefined): boolean {
  return Boolean(intent?.resumed || intent?.stopped || intent?.awaitingPermission);
}

export const RESTART_RECOVERY_FAILED = "AGENT_RESTART_RECOVERY_FAILED";
export const RESTART_RECOVERY_PROMPT =
  "<paseo-system>\n" +
  "Amble restarted while this task was running. Continue the unfinished task from this " +
  "conversation. Check what already completed before repeating actions. Preserve all " +
  "permission requirements and ask again for any unresolved approval. If the task is " +
  "already complete, report its result.\n" +
  "</paseo-system>";

/**
 * The prompt that continues a recovered task. A resume prompt the user changed (set, not blank and
 * not the shipped default) is sent exactly as written; otherwise the built-in prompt is sent.
 */
export function resolveRestartRecoveryPrompt(configured: string | undefined): string {
  const trimmed = configured?.trim();
  if (!configured || !trimmed || trimmed === DEFAULT_RESUME_PROMPT) return RESTART_RECOVERY_PROMPT;
  return configured;
}
