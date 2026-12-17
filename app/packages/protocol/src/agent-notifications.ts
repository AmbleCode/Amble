import { z } from "zod";

/** Host-local agent IDs. null means muted until explicitly resumed. */
export const AgentNotificationMutesSchema = z
  .record(
    z.string().min(1).max(512),
    z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  )
  .refine((value) => Object.keys(value).length <= 2000, "Too many agent preferences");
export type AgentNotificationMutes = z.infer<typeof AgentNotificationMutesSchema>;

export function isAgentNotificationMuted(
  mutes: AgentNotificationMutes | undefined,
  agentId: unknown,
  now = Date.now(),
): boolean {
  if (typeof agentId !== "string" || !mutes || !Object.hasOwn(mutes, agentId)) return false;
  const until = mutes[agentId];
  return until === null || (until !== undefined && until > now);
}
