import { z } from "zod";

/** Host-local workspace IDs. null means off until explicitly resumed. */
export const WorkspaceNotificationMutesSchema = z
  .record(
    z.string().min(1).max(512),
    z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  )
  .refine((value) => Object.keys(value).length <= 2000, "Too many workspace preferences");
export type WorkspaceNotificationMutes = z.infer<typeof WorkspaceNotificationMutesSchema>;

export function isWorkspaceNotificationMuted(
  mutes: WorkspaceNotificationMutes | undefined,
  workspaceId: unknown,
  now = Date.now(),
): boolean {
  if (typeof workspaceId !== "string" || !mutes || !Object.hasOwn(mutes, workspaceId)) return false;
  const until = mutes[workspaceId];
  return until === null || (until !== undefined && until > now);
}
