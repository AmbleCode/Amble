import { z } from "zod";

// COMPAT(agentMemory): added in v0.2.6, remove the feature gate after 2027-06-01.
// The host advertises server_info.features.agentMemory; older hosts never receive these messages.
export const AgentMemoryTargetSchema = z.enum(["memory", "user"]);
export type AgentMemoryTarget = z.infer<typeof AgentMemoryTargetSchema>;

export const AgentMemorySettingsSchema = z.object({
  memoryEnabled: z.boolean(),
  userProfileEnabled: z.boolean(),
  /** When true, agent writes wait for the owner instead of being saved at once. */
  writeApproval: z.boolean(),
  /** Look back over a chat now and then and save what is worth keeping. */
  reviewEnabled: z.boolean(),
  /** Let agents search and read earlier chats. */
  sessionSearchEnabled: z.boolean(),
});
export type AgentMemorySettings = z.infer<typeof AgentMemorySettingsSchema>;

export const AgentMemoryOperationSchema = z.object({
  action: z.enum(["add", "patch", "remove"]),
  content: z.string().max(4000).optional(),
  oldText: z.string().max(4000).optional(),
});
export type AgentMemoryOperation = z.infer<typeof AgentMemoryOperationSchema>;

export const AgentMemoryStoreSchema = z.object({
  target: AgentMemoryTargetSchema,
  entries: z.array(z.string()),
  usedChars: z.number().int().nonnegative(),
  limitChars: z.number().int().positive(),
});
export type AgentMemoryStore = z.infer<typeof AgentMemoryStoreSchema>;

export const AgentMemoryPendingSchema = z.object({
  id: z.string(),
  target: AgentMemoryTargetSchema,
  operations: z.array(AgentMemoryOperationSchema),
  createdAt: z.number().int().nonnegative(),
  /** Proposed by the look back over a chat. */
  review: z.boolean().optional(),
});
export type AgentMemoryPending = z.infer<typeof AgentMemoryPendingSchema>;

/** One change to a Bot's notes, as entries gained and lost. */
export const AgentMemoryHistoryEntrySchema = z.object({
  id: z.string(),
  target: AgentMemoryTargetSchema,
  at: z.number().int().nonnegative(),
  actor: z.enum(["owner", "bot", "review"]),
  added: z.array(z.string()),
  removed: z.array(z.string()),
  undone: z.boolean(),
  /** False once a later change has touched the same notes. */
  canUndo: z.boolean(),
});
export type AgentMemoryHistoryEntry = z.infer<typeof AgentMemoryHistoryEntrySchema>;

export const AgentMemoryBotSchema = z.object({
  id: z.string(),
  name: z.string(),
  stores: z.array(AgentMemoryStoreSchema),
  pending: z.array(AgentMemoryPendingSchema),
  // COMPAT(agentMemoryBotControls): added in 0.2.10. Older hosts omit these, and a client then
  // shows no switches or history and sends neither `bot_settings` nor `undo`.
  memoryEnabled: z.boolean().optional(),
  reviewEnabled: z.boolean().optional(),
  /** Newest first. */
  history: z.array(AgentMemoryHistoryEntrySchema).optional(),
});
export type AgentMemoryBot = z.infer<typeof AgentMemoryBotSchema>;

export const AgentMemoryStateSchema = z.object({
  settings: AgentMemorySettingsSchema,
  stores: z.array(AgentMemoryStoreSchema),
  pending: z.array(AgentMemoryPendingSchema),
  bots: z.array(AgentMemoryBotSchema),
});
export type AgentMemoryState = z.infer<typeof AgentMemoryStateSchema>;

export const AgentMemoryChangeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("write"),
    botId: z.string().optional(),
    target: AgentMemoryTargetSchema,
    operation: AgentMemoryOperationSchema,
  }),
  z.object({ kind: z.literal("settings"), settings: AgentMemorySettingsSchema.partial() }),
  z.object({
    kind: z.literal("decide"),
    botId: z.string().optional(),
    pendingId: z.string(),
    approve: z.boolean(),
  }),
  z.object({
    kind: z.literal("bot_settings"),
    botId: z.string(),
    memoryEnabled: z.boolean().optional(),
    reviewEnabled: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("undo"), botId: z.string(), historyId: z.string() }),
]);
export type AgentMemoryChange = z.infer<typeof AgentMemoryChangeSchema>;

const Payload = z.object({
  requestId: z.string(),
  state: AgentMemoryStateSchema.nullable(),
  error: z.string().nullable(),
});

export const AgentMemoryGetStateRequestSchema = z.object({
  type: z.literal("agent_memory.get_state.request"),
  requestId: z.string(),
});
export const AgentMemoryGetStateResponseSchema = z.object({
  type: z.literal("agent_memory.get_state.response"),
  payload: Payload,
});
export const AgentMemoryApplyChangeRequestSchema = z.object({
  type: z.literal("agent_memory.apply_change.request"),
  requestId: z.string(),
  change: AgentMemoryChangeSchema,
});
export const AgentMemoryApplyChangeResponseSchema = z.object({
  type: z.literal("agent_memory.apply_change.response"),
  payload: Payload,
});
