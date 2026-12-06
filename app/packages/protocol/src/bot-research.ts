import { z } from "zod";
import { BotResearchCaptureSchema } from "./bot-knowledge.js";

const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const revision = z.number().int().safe().nonnegative();
export const BotResearchTargetSchema = z.strictObject({
  serverId: id,
  agentId: id,
  dotId: id,
  workspaceId: z.string().min(1).max(4096),
});
export const BotResearchModelSchema = z.strictObject({
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(500),
  label: z.string().min(1).max(500),
});
export const BotResearchStampSchema = z.strictObject({
  bindingRevision: revision,
  pageBindingRevision: revision,
  knowledgeGeneration: revision,
  configurationRevision: z.string().min(1).max(160),
});
export const BotResearchInputSchema = z.strictObject({
  topic: z.string().trim().min(1).max(4000),
  queries: z.array(z.string().trim().min(1).max(200)).min(1).max(3),
  urls: z
    .array(
      z
        .string()
        .url()
        .max(4096)
        .refine((value) => {
          const url = new URL(value);
          return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
        }),
    )
    .max(5),
  includeMemories: z.boolean(),
});
export const BotResearchRequestSchema = z.discriminatedUnion("action", [
  BotResearchTargetSchema.extend({ action: z.literal("status") }),
  BotResearchTargetSchema.extend({
    action: z.literal("run"),
    runId: z.string().uuid(),
    stamp: BotResearchStampSchema,
    provider: z.string().min(1).max(200),
    model: z.string().min(1).max(500),
    searchServer: z.string().min(1).max(160),
    input: BotResearchInputSchema,
  }),
  BotResearchTargetSchema.extend({ action: z.literal("cancel"), runId: z.string().uuid() }),
]);
export const BotResearchStatusSchema = z.strictObject({
  type: z.literal("status"),
  target: BotResearchTargetSchema,
  stamp: BotResearchStampSchema,
  researchAllowed: z.boolean(),
  memoryAllowed: z.boolean(),
  models: z.array(BotResearchModelSchema).max(2000),
  searchServers: z.array(z.strictObject({ name: z.string().min(1).max(160) })).max(128),
});
export const BotResearchResultSchema = z.discriminatedUnion("type", [
  BotResearchStatusSchema,
  z.strictObject({
    type: z.literal("completed"),
    runId: z.string().uuid(),
    provider: z.string().min(1).max(200),
    model: z.string().min(1).max(500),
    capture: BotResearchCaptureSchema,
  }),
  z.strictObject({ type: z.literal("cancelled"), runId: z.string().uuid() }),
]);
export const BotResearchCallRequestSchema = z.strictObject({
  type: z.literal("song.research.request"),
  requestId: id,
  request: BotResearchRequestSchema,
});
export const BotResearchCallResponseSchema = z.strictObject({
  type: z.literal("song.research.response"),
  payload: z.strictObject({
    requestId: id,
    result: BotResearchResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
export type BotResearchTarget = z.infer<typeof BotResearchTargetSchema>;
export type BotResearchStamp = z.infer<typeof BotResearchStampSchema>;
export type BotResearchRequest = z.infer<typeof BotResearchRequestSchema>;
export type BotResearchResult = z.infer<typeof BotResearchResultSchema>;
export type BotResearchStatus = z.infer<typeof BotResearchStatusSchema>;
