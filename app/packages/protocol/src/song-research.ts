import { z } from "zod";
import { SongResearchCaptureSchema } from "./song-knowledge.js";

const id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);
const revision = z.number().int().safe().nonnegative();
export const SongResearchTargetSchema = z.strictObject({
  serverId: id,
  agentId: id,
  dotId: id,
  workspaceId: z.string().min(1).max(4096),
});
export const SongResearchModelSchema = z.strictObject({
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(500),
  label: z.string().min(1).max(500),
});
export const SongResearchStampSchema = z.strictObject({
  bindingRevision: revision,
  pageBindingRevision: revision,
  knowledgeGeneration: revision,
  configurationRevision: z.string().min(1).max(160),
});
export const SongResearchInputSchema = z.strictObject({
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
export const SongResearchRequestSchema = z.discriminatedUnion("action", [
  SongResearchTargetSchema.extend({ action: z.literal("status") }),
  SongResearchTargetSchema.extend({
    action: z.literal("run"),
    runId: z.string().uuid(),
    stamp: SongResearchStampSchema,
    provider: z.string().min(1).max(200),
    model: z.string().min(1).max(500),
    searchServer: z.string().min(1).max(160),
    input: SongResearchInputSchema,
  }),
  SongResearchTargetSchema.extend({ action: z.literal("cancel"), runId: z.string().uuid() }),
]);
export const SongResearchStatusSchema = z.strictObject({
  type: z.literal("status"),
  target: SongResearchTargetSchema,
  stamp: SongResearchStampSchema,
  researchAllowed: z.boolean(),
  memoryAllowed: z.boolean(),
  models: z.array(SongResearchModelSchema).max(2000),
  searchServers: z.array(z.strictObject({ name: z.string().min(1).max(160) })).max(128),
});
export const SongResearchResultSchema = z.discriminatedUnion("type", [
  SongResearchStatusSchema,
  z.strictObject({
    type: z.literal("completed"),
    runId: z.string().uuid(),
    provider: z.string().min(1).max(200),
    model: z.string().min(1).max(500),
    capture: SongResearchCaptureSchema,
  }),
  z.strictObject({ type: z.literal("cancelled"), runId: z.string().uuid() }),
]);
export const SongResearchCallRequestSchema = z.strictObject({
  type: z.literal("song.research.request"),
  requestId: id,
  request: SongResearchRequestSchema,
});
export const SongResearchCallResponseSchema = z.strictObject({
  type: z.literal("song.research.response"),
  payload: z.strictObject({
    requestId: id,
    result: SongResearchResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
export type SongResearchTarget = z.infer<typeof SongResearchTargetSchema>;
export type SongResearchStamp = z.infer<typeof SongResearchStampSchema>;
export type SongResearchRequest = z.infer<typeof SongResearchRequestSchema>;
export type SongResearchResult = z.infer<typeof SongResearchResultSchema>;
export type SongResearchStatus = z.infer<typeof SongResearchStatusSchema>;
