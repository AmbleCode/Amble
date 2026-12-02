// Archived workspace catalogue entries (Amble-owned).
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

export const ArchivedWorkspaceEntrySchema = z
  .object({
    id: z.string().min(1).max(200),
    projectId: z.string().min(1).max(200),
    name: z.string(),
    workspaceKind: z.enum(["directory", "local_checkout", "checkout", "worktree"]),
    branch: z.string().nullable(),
    archivedAt: z.string(),
  })
  .strict();

export type ArchivedWorkspaceEntry = z.infer<typeof ArchivedWorkspaceEntrySchema>;
