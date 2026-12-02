import { z } from "zod";
import { PromptTaskModeSchema } from "./task-mode.js";

export const PendingQueueItemSchema = z.object({
  id: z.string().min(1).max(128),
  text: z.string().max(100_000),
  taskMode: PromptTaskModeSchema.optional(),
  attachmentCount: z.number().int().min(0).max(1000),
});
export const SharedQueueEntrySchema = PendingQueueItemSchema.extend({
  agentId: z.string(),
  workspaceId: z.string().nullable(),
  agentLabel: z.string(),
  sourceId: z.string(),
  sourceLabel: z.string(),
  order: z.number().int(),
  online: z.boolean(),
  /** The host holds a staged payload and can dispatch this item without its client. */
  staged: z.boolean().optional(),
  /** The host owns an edited replacement after retiring the publisher's item. */
  hostOwned: z.boolean().optional(),
  /** A composer draft is retained but never dispatched automatically. */
  heldForEditing: z.boolean().optional(),
  /** Display metadata only; the owning host supplies the timestamp. */
  editedBy: z
    .object({
      deviceLabel: z.string().min(1).max(64),
      timestamp: z.number().int().nonnegative(),
    })
    .optional(),
  /** Display metadata only. Staged bytes are fetched through an authorized request. */
  attachmentLabels: z
    .array(
      z.object({
        kind: z.enum(["image", "file", "other"]),
        label: z.string().max(255),
        imageIndex: z.number().int().min(0).max(19).optional(),
      }),
    )
    .max(70)
    .optional(),
});
export const SharedQueueSnapshotSchema = z.object({
  revision: z.number().int(),
  entries: z.array(SharedQueueEntrySchema).max(512),
  retired: z
    .array(
      z.object({
        sourceId: z.string(),
        agentId: z.string(),
        id: z.string(),
      }),
    )
    .max(512)
    .optional(),
});
export type PendingQueueItem = z.infer<typeof PendingQueueItemSchema>;
export type SharedQueueEntry = z.infer<typeof SharedQueueEntrySchema>;
export type SharedQueueSnapshot = z.infer<typeof SharedQueueSnapshotSchema>;
